import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { ScoreRepositoryPg } from '../servidor/repositories/scoreRepository.pg.js';
import { ScoreService } from '../servidor/services/scoreService.js';
import { initPostgres } from '../servidor/config/database.js';
import { postgresTestConnection } from './helpers/postgresTestConfig.js';

// En CI es obligatoria; en local la integración es opt-in y usa un esquema aislado.
const connectionString = postgresTestConnection();
const actor = { id: 'replay-player' };
const options = {
  sessionSecret: 'isolated-postgres-match-replay-secret',
  requireMatchToken: true,
  now: () => 1_700_000_000_000
};
const payload = { kills: 1, durationMs: 1000, sector: 1 };

describe.skipIf(!connectionString)('Identificador de partida con PostgreSQL real', () => {
  const schemaName = 'match_replay_' + randomUUID().replaceAll('-', '');
  let admin;
  let pool;
  let repository;
  let service;
  let schema;

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString });
    await admin.query('CREATE SCHEMA ' + schemaName);
    pool = new pg.Pool({ connectionString, options: '-c search_path=' + schemaName });
    schema = await readFile(new URL('../servidor/sql/schema.sql', import.meta.url), 'utf8');
    // Simula un esquema anterior a la migración con dos puntuaciones históricas.
    await pool.query(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY, email VARCHAR(254) NOT NULL, nickname VARCHAR(24),
        password_hash TEXT NOT NULL, role VARCHAR(16) NOT NULL DEFAULT 'user',
        status VARCHAR(16) NOT NULL DEFAULT 'active', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE scores (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
        kills INTEGER NOT NULL CHECK (kills >= 0), points INTEGER NOT NULL CHECK (points >= 0),
        duration_ms INTEGER NOT NULL CHECK (duration_ms >= 1000), nickname VARCHAR(24),
        sector INTEGER NOT NULL DEFAULT 1, is_daily BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      INSERT INTO users (id, email, nickname, password_hash)
        VALUES ('replay-player', 'replay@test.invalid', 'ReplayPlayer', 'unused-test-hash');
      INSERT INTO scores (id, user_id, kills, points, duration_ms)
        VALUES ('legacy-1', 'replay-player', 1, 100, 1000), ('legacy-2', 'replay-player', 2, 200, 1000);
    `);
    await pool.end();
    pool = null;
    class ScopedPool extends pg.Pool {
      constructor(config) {
        super({ ...config, options: '-c search_path=' + schemaName });
      }
    }
    pool = await initPostgres({ connectionString, pgSsl: 'disable', PoolClass: ScopedPool, maxAttempts: 1 });
    await pool.query(schema); // Segunda aplicación: también debe ser idempotente.
  });

  afterAll(async () => {
    await pool?.end();
    if (admin) {
      await admin.query('DROP SCHEMA IF EXISTS ' + schemaName + ' CASCADE');
      await admin.end();
    }
  });

  beforeEach(() => {
    repository = new ScoreRepositoryPg(pool);
    service = new ScoreService(repository, options);
  });

  it('migra sin perder históricos y permite varios identificadores NULL', async () => {
    const { rows } = await pool.query("SELECT id, jti FROM scores WHERE id LIKE 'legacy-%' ORDER BY id");
    expect(rows).toEqual([{ id: 'legacy-1', jti: null }, { id: 'legacy-2', jti: null }]);
    const index = await pool.query(
      'SELECT indisvalid, indisunique FROM pg_index WHERE indexrelid = $1::regclass',
      [schemaName + '.scores_jti_unique']
    );
    expect(index.rows).toEqual([{ indisvalid: true, indisunique: true }]);
    const old = await repository.create({ ...payload, userId: actor.id, points: 100 });
    expect(old.points).toBe(100);
    expect(old).not.toHaveProperty('jti');
    expect((await repository.mine(actor.id)).length).toBeGreaterThanOrEqual(3);
  });

  it('mantiene la protección al cerrar el pool y recrear repositorio y servicio', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    const jti = JSON.parse(Buffer.from(matchToken.split('.')[0], 'base64url')).jti;
    const saved = await service.submit(actor, { ...payload, matchToken });
    expect(saved).not.toHaveProperty('jti');
    expect((await service.mine(actor)).find((score) => score.id === saved.id)).not.toHaveProperty('jti');
    await pool.end();
    pool = new pg.Pool({ connectionString, options: '-c search_path=' + schemaName });
    const restarted = new ScoreService(new ScoreRepositoryPg(pool), options);
    await expect(restarted.submit(actor, { ...payload, matchToken }))
      .rejects.toMatchObject({ status: 400, code: 'MATCH_TOKEN_REPLAYED' });
    const { rows } = await pool.query('SELECT jti, points FROM scores WHERE jti = $1', [jti]);
    expect(rows).toEqual([{ jti, points: 100 }]);
  });

  it('solo inserta una puntuación en dos envíos concurrentes con repositorios independientes', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    const otherPool = new pg.Pool({ connectionString, options: '-c search_path=' + schemaName });
    try {
      const other = new ScoreService(new ScoreRepositoryPg(otherPool), options);
      const results = await Promise.allSettled([
        service.submit(actor, { ...payload, matchToken, nickname: 'FirstPlayer' }),
        other.submit(actor, { ...payload, matchToken, nickname: 'SecondPlayer' })
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find((r) => r.status === 'rejected')?.reason).toMatchObject({
        status: 400, code: 'MATCH_TOKEN_REPLAYED'
      });
      const accepted = results.find((r) => r.status === 'fulfilled').value;
      expect((await pool.query('SELECT nickname FROM users WHERE id = $1', [actor.id])).rows[0].nickname)
        .toBe(accepted.nickname);
      const jti = JSON.parse(Buffer.from(matchToken.split('.')[0], 'base64url')).jti;
      const { rows } = await pool.query('SELECT count(*)::int AS count FROM scores WHERE jti = $1', [jti]);
      expect(rows[0].count).toBe(1);
    } finally {
      await otherPool.end();
    }
  });

  it('el índice único protege incluso inserciones SQL que no pasan por el servicio', async () => {
    const jti = randomUUID();
    await repository.create({ ...payload, userId: actor.id, points: 100, jti });
    await expect(pool.query(
      'INSERT INTO scores (id, user_id, kills, points, duration_ms, jti) VALUES ($1, $2, 1, 100, 1000, $3)',
      [randomUUID(), actor.id, jti]
    )).rejects.toMatchObject({ code: '23505', constraint: 'scores_jti_unique' });
  });

  it('un INSERT rechazado no consume el identificador ni convierte otros errores en replay', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    const jti = JSON.parse(Buffer.from(matchToken.split('.')[0], 'base64url')).jti;
    const originalNickname = (await pool.query('SELECT nickname FROM users WHERE id = $1', [actor.id])).rows[0].nickname;
    await pool.query('ALTER TABLE scores ADD CONSTRAINT replay_test_reject CHECK (points <> 100) NOT VALID');
    try {
      await expect(service.submit(actor, { ...payload, matchToken, nickname: 'RejectedPlayer' }))
        .rejects.toMatchObject({ code: '23514', constraint: 'replay_test_reject' });
      const { rows } = await pool.query('SELECT count(*)::int AS count FROM scores WHERE jti = $1', [jti]);
      expect(rows[0].count).toBe(0);
      expect((await pool.query('SELECT nickname FROM users WHERE id = $1', [actor.id])).rows[0].nickname)
        .toBe(originalNickname);
    } finally {
      await pool.query('ALTER TABLE scores DROP CONSTRAINT replay_test_reject');
    }
    await expect(service.submit(actor, { ...payload, matchToken })).resolves.toMatchObject({ points: 100 });
  });

  it('rechaza un replay sin cambiar el nickname del usuario', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    await service.submit(actor, { ...payload, matchToken, nickname: 'AcceptedPlayer' });
    await expect(service.submit(actor, { ...payload, matchToken, nickname: 'RejectedPlayer' }))
      .rejects.toMatchObject({ code: 'MATCH_TOKEN_REPLAYED' });
    const { rows } = await pool.query('SELECT nickname FROM users WHERE id = $1', [actor.id]);
    expect(rows[0].nickname).toBe('AcceptedPlayer');
  });

  it('revierte puntuación y jti si falla la actualización del nickname y permite reintentar', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    const jti = JSON.parse(Buffer.from(matchToken.split('.')[0], 'base64url')).jti;
    const originalNickname = (await pool.query('SELECT nickname FROM users WHERE id = $1', [actor.id])).rows[0].nickname;
    await pool.query(`
      CREATE FUNCTION reject_test_nickname() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.nickname = 'BlockedPlayer' THEN RAISE EXCEPTION 'fallo temporal de nickname'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER reject_test_nickname BEFORE UPDATE ON users
        FOR EACH ROW EXECUTE FUNCTION reject_test_nickname();
    `);
    try {
      await expect(service.submit(actor, { ...payload, matchToken, nickname: 'BlockedPlayer' }))
        .rejects.toMatchObject({ code: 'P0001' });
      expect((await pool.query('SELECT count(*)::int AS count FROM scores WHERE jti = $1', [jti])).rows[0].count).toBe(0);
      expect((await pool.query('SELECT nickname FROM users WHERE id = $1', [actor.id])).rows[0].nickname).toBe(originalNickname);
    } finally {
      await pool.query('DROP TRIGGER reject_test_nickname ON users; DROP FUNCTION reject_test_nickname()');
    }
    await expect(service.submit(actor, { ...payload, matchToken, nickname: 'RecoveredPlayer' }))
      .resolves.toMatchObject({ nickname: 'RecoveredPlayer' });
    expect((await pool.query('SELECT count(*)::int AS count FROM scores WHERE jti = $1', [jti])).rows[0].count).toBe(1);
  });

  it('la rotación del secreto en el corte rechaza un token antiguo ya usado por una versión sin jti', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    // Simula la escritura antigua: la puntuación no conserva el identificador.
    const legacy = await repository.create({ ...payload, userId: actor.id, points: 100 });
    const rotated = new ScoreService(repository, { ...options, sessionSecret: 'new-isolated-deployment-secret' });
    const before = (await pool.query('SELECT count(*)::int AS count FROM scores')).rows[0].count;
    await expect(rotated.submit(actor, { ...payload, matchToken }))
      .rejects.toMatchObject({ code: 'INVALID_MATCH_TOKEN' });
    expect((await pool.query('SELECT count(*)::int AS count FROM scores')).rows[0].count).toBe(before);
    expect((await pool.query('SELECT jti FROM scores WHERE id = $1', [legacy.id])).rows[0].jti).toBeNull();
    const fresh = rotated.issueMatchSession(actor).matchToken;
    await rotated.submit(actor, { ...payload, matchToken: fresh });
    await expect(rotated.submit(actor, { ...payload, matchToken: fresh }))
      .rejects.toMatchObject({ code: 'MATCH_TOKEN_REPLAYED' });
  });
});
