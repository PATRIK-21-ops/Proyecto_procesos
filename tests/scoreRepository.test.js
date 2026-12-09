import { describe, it, expect } from 'vitest';
import { UserRepositoryMemory } from '../servidor/repositories/userRepository.memory.js';
import { ScoreRepositoryMemory } from '../servidor/repositories/scoreRepository.memory.js';
import { ScoreRepositoryPg } from '../servidor/repositories/scoreRepository.pg.js';
import { UserService } from '../servidor/services/userService.js';

describe('ScoreRepository tie-breakers y consistencia de fila en top()', () => {
  it('ScoreRepositoryMemory ordena B antes que A usando solo los datos de la mejor partida de cada jugador', async () => {
    const userRepo = new UserRepositoryMemory();
    const userService = new UserService(userRepo, { bcryptRounds: 4 });
    const scoreRepo = new ScoreRepositoryMemory(userRepo);

    const playerA = await userService.register({ email: 'playera@test.local', password: 'marine-password-123' });
    const playerB = await userService.register({ email: 'playerb@test.local', password: 'marine-password-123' });

    await scoreRepo.create({ userId: playerA.id, kills: 50, points: 5000, durationMs: 300000, sector: 6, nickname: 'JugadorA' });
    await scoreRepo.create({ userId: playerA.id, kills: 30, points: 3000, durationMs: 20000, sector: 2, nickname: 'JugadorA' });
    await scoreRepo.create({ userId: playerB.id, kills: 50, points: 5000, durationMs: 100000, sector: 7, nickname: 'JugadorB' });

    scoreRepo.scores[0].createdAt = '2026-11-28T10:00:00.000Z';
    scoreRepo.scores[1].createdAt = '2026-11-30T12:00:00.000Z';
    scoreRepo.scores[2].createdAt = '2026-11-29T15:00:00.000Z';

    const top = await scoreRepo.top(10);
    expect(top).toHaveLength(2);
    expect(top[0]).toMatchObject({
      userId: playerB.id,
      nickname: 'JugadorB',
      points: 5000,
      durationMs: 100000,
      sector: 7,
      createdAt: '2026-11-29T15:00:00.000Z'
    });
    expect(top[1]).toMatchObject({
      userId: playerA.id,
      nickname: 'JugadorA',
      points: 5000,
      kills: 50,
      durationMs: 300000,
      sector: 6,
      createdAt: '2026-11-28T10:00:00.000Z'
    });
  });

  it('ScoreRepositoryMemory desempata partidas del mismo jugador por menor duración y luego fecha anterior', async () => {
    const userRepo = new UserRepositoryMemory();
    const userService = new UserService(userRepo, { bcryptRounds: 4 });
    const scoreRepo = new ScoreRepositoryMemory(userRepo);

    const player = await userService.register({ email: 'tie@test.local', password: 'marine-password-123' });
    await scoreRepo.create({ userId: player.id, kills: 50, points: 5000, durationMs: 250000, sector: 4, nickname: 'SlayerTie' });
    await scoreRepo.create({ userId: player.id, kills: 50, points: 5000, durationMs: 150000, sector: 5, nickname: 'SlayerTie' });
    scoreRepo.scores[0].createdAt = '2026-11-28T09:00:00.000Z';
    scoreRepo.scores[1].createdAt = '2026-11-29T09:00:00.000Z';

    const top = await scoreRepo.top(10);
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({
      points: 5000,
      durationMs: 150000,
      sector: 5,
      createdAt: '2026-11-29T09:00:00.000Z'
    });
  });

  it('ScoreRepositoryPg consulta DISTINCT ON (u.id) evitando mezclar MIN(duration_ms) o MAX(created_at) de partidas distintas', async () => {
    const capturedQueries = [];
    const dataset = [
      { user_id: 'a', nickname: 'JugadorA', email: 'a@test.local', points: 5000, kills: 50, sector: 6, duration_ms: 300000, created_at: new Date('2026-11-28T10:00:00.000Z') },
      { user_id: 'a', nickname: 'JugadorA', email: 'a@test.local', points: 3000, kills: 30, sector: 2, duration_ms: 20000, created_at: new Date('2026-11-30T12:00:00.000Z') },
      { user_id: 'b', nickname: 'JugadorB', email: 'b@test.local', points: 5000, kills: 50, sector: 7, duration_ms: 100000, created_at: new Date('2026-11-29T15:00:00.000Z') }
    ];

    const fakePool = {
      async query(sql, params) {
        capturedQueries.push({ sql, params });
        // Simula fielmente SELECT DISTINCT ON (u.id) + ORDER BY externo de Postgres sobre las filas de entrada.
        const byUser = new Map();
        const sortedForDistinct = [...dataset].sort(
          (x, y) =>
            x.user_id.localeCompare(y.user_id) ||
            y.points - x.points ||
            x.duration_ms - y.duration_ms ||
            x.created_at.getTime() - y.created_at.getTime()
        );
        for (const row of sortedForDistinct) {
          if (!byUser.has(row.user_id)) byUser.set(row.user_id, row);
        }
        const ordered = [...byUser.values()]
          .sort((x, y) => y.points - x.points || x.duration_ms - y.duration_ms || x.created_at.getTime() - y.created_at.getTime())
          .slice(0, params[0]);
        return { rows: ordered };
      }
    };

    const pgRepo = new ScoreRepositoryPg(fakePool);
    const top = await pgRepo.top(10);

    expect(capturedQueries).toHaveLength(1);
    const { sql, params } = capturedQueries[0];
    expect(params).toEqual([10]);
    expect(sql).toContain('SELECT DISTINCT ON (u.id)');
    expect(sql).toContain('ORDER BY u.id, s.points DESC, s.duration_ms ASC, s.created_at ASC');
    expect(sql).toContain('ORDER BY best.points DESC, best.duration_ms ASC, best.created_at ASC');
    expect(sql).not.toContain('MIN(s.duration_ms)');
    expect(sql).not.toContain('MAX(s.created_at)');

    expect(top).toHaveLength(2);
    expect(top[0]).toMatchObject({ userId: 'b', points: 5000, durationMs: 100000, sector: 7 });
    expect(top[1]).toMatchObject({
      userId: 'a',
      points: 5000,
      durationMs: 300000,
      sector: 6,
      createdAt: '2026-11-28T10:00:00.000Z'
    });
  });
});
