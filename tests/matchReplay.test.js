import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScoreRepositoryMemory } from '../servidor/repositories/scoreRepository.memory.js';
import { ScoreService } from '../servidor/services/scoreService.js';
import { UserRepositoryMemory } from '../servidor/repositories/userRepository.memory.js';

const actor = { id: 'replay-player' };
const options = {
  sessionSecret: 'isolated-match-replay-test-secret',
  requireMatchToken: true,
  now: () => 1_700_000_000_000
};
const payload = { kills: 1, durationMs: 1000, sector: 1 };

describe('Persistencia del identificador de partida en memoria', () => {
  let repository;
  let service;
  beforeEach(() => {
    repository = new ScoreRepositoryMemory({
      findById: async () => ({ ...actor, nickname: 'ReplayPlayer', status: 'active' }),
      update: async () => {}
    });
    service = new ScoreService(repository, options);
  });

  it('guarda el primer envío y rechaza el segundo sin duplicar la puntuación', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    const saved = await service.submit(actor, { ...payload, matchToken });
    expect(saved.points).toBe(100);
    expect(saved).not.toHaveProperty('jti');
    expect((await service.mine(actor))[0]).not.toHaveProperty('jti');
    await expect(service.submit(actor, { ...payload, matchToken }))
      .rejects.toMatchObject({ status: 400, code: 'MATCH_TOKEN_REPLAYED' });
    expect(repository.scores).toHaveLength(1);
  });

  it('rechaza el reenvío tras reconstruir el servicio con el mismo repositorio', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    await service.submit(actor, { ...payload, matchToken });
    const restarted = new ScoreService(repository, options);
    await expect(restarted.submit(actor, { ...payload, matchToken }))
      .rejects.toMatchObject({ code: 'MATCH_TOKEN_REPLAYED' });
    expect(repository.scores).toHaveLength(1);
  });

  it.each([false, true])('solo guarda una puntuación concurrente (otro servicio: %s)', async (otherService) => {
    const { matchToken } = service.issueMatchSession(actor);
    const other = otherService ? new ScoreService(repository, options) : service;
    const results = await Promise.allSettled([
      service.submit(actor, { ...payload, matchToken }),
      other.submit(actor, { ...payload, matchToken })
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')?.reason.code).toBe('MATCH_TOKEN_REPLAYED');
    expect(repository.scores).toHaveLength(1);
  });

  it('conserva la protección después de guardar más de 5000 partidas todavía vigentes', async () => {
    const first = service.issueMatchSession(actor).matchToken;
    await service.submit(actor, { ...payload, matchToken: first });
    for (let i = 0; i < 5001; i++) {
      const { matchToken } = service.issueMatchSession(actor);
      await service.submit(actor, { ...payload, matchToken });
    }
    await expect(service.submit(actor, { ...payload, matchToken: first }))
      .rejects.toMatchObject({ code: 'MATCH_TOKEN_REPLAYED' });
    expect(repository.scores).toHaveLength(5002);
  });

  it('permite reintentar si el guardado falla antes de insertar la puntuación', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    vi.spyOn(repository, 'create').mockRejectedValueOnce(new Error('fallo de escritura temporal'));
    await expect(service.submit(actor, { ...payload, matchToken })).rejects.toThrow('fallo de escritura temporal');
    expect(repository.scores).toHaveLength(0);
    await expect(service.submit(actor, { ...payload, matchToken })).resolves.toMatchObject({ points: 100 });
    expect(repository.scores).toHaveLength(1);
  });

  it('mantiene compatibles varias puntuaciones históricas sin identificador', async () => {
    await repository.create({ ...payload, userId: actor.id, points: 100 });
    await repository.create({ ...payload, userId: actor.id, points: 200 });
    expect(await service.mine(actor)).toHaveLength(2);
  });

  it('sigue rechazando firma incorrecta, otro usuario, caducidad, modo y duración', async () => {
    const { matchToken, expiresAt } = service.issueMatchSession(actor);
    await expect(service.submit(actor, { ...payload, matchToken: matchToken + 'x' }))
      .rejects.toMatchObject({ code: 'INVALID_MATCH_TOKEN' });
    await expect(service.submit({ id: 'other-player' }, { ...payload, matchToken }))
      .rejects.toMatchObject({ code: 'INVALID_MATCH_TOKEN' });
    const expired = new ScoreService(repository, { ...options, now: () => expiresAt + 1 });
    await expect(expired.submit(actor, { ...payload, matchToken }))
      .rejects.toMatchObject({ code: 'MATCH_TOKEN_EXPIRED' });
    await expect(service.submit(actor, { ...payload, matchToken, isDaily: true }))
      .rejects.toMatchObject({ code: 'MATCH_MODE_MISMATCH' });
    await expect(service.submit(actor, { ...payload, matchToken, durationMs: 10000 }))
      .rejects.toMatchObject({ code: 'IMPLAUSIBLE_SCORE' });
    expect(repository.scores).toHaveLength(0);
    await expect(service.submit(actor, { ...payload, matchToken })).resolves.toMatchObject({ points: 100 });
  });
});

describe('Nickname y guardado de puntuaciones en memoria', () => {
  let users;
  let repository;
  let service;

  beforeEach(async () => {
    users = new UserRepositoryMemory();
    await users.create({ id: actor.id, email: 'replay@test.invalid', passwordHash: 'unused', nickname: 'OriginalPlayer' });
    repository = new ScoreRepositoryMemory(users);
    service = new ScoreService(repository, options);
  });

  it('un replay rechazado no cambia el nickname aceptado', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    await service.submit(actor, { ...payload, matchToken, nickname: 'AcceptedPlayer' });
    await expect(service.submit(actor, { ...payload, matchToken, nickname: 'RejectedPlayer' }))
      .rejects.toMatchObject({ code: 'MATCH_TOKEN_REPLAYED' });
    expect((await users.findById(actor.id)).nickname).toBe('AcceptedPlayer');
    expect(repository.scores).toHaveLength(1);
  });

  it('dos reenvíos concurrentes solo aplican el nickname de la puntuación aceptada', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    const other = new ScoreService(repository, options);
    const results = await Promise.allSettled([
      service.submit(actor, { ...payload, matchToken, nickname: 'FirstPlayer' }),
      other.submit(actor, { ...payload, matchToken, nickname: 'SecondPlayer' })
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected').reason.code).toBe('MATCH_TOKEN_REPLAYED');
    const accepted = results.find((result) => result.status === 'fulfilled').value;
    expect((await users.findById(actor.id)).nickname).toBe(accepted.nickname);
    expect(repository.scores).toHaveLength(1);
  });

  it('si falla la actualización del usuario no guarda puntuación y admite reintento', async () => {
    const { matchToken } = service.issueMatchSession(actor);
    vi.spyOn(users, 'update').mockRejectedValueOnce(new Error('fallo temporal de usuario'));
    await expect(service.submit(actor, { ...payload, matchToken, nickname: 'AcceptedPlayer' }))
      .rejects.toThrow('fallo temporal de usuario');
    expect(repository.scores).toHaveLength(0);
    expect((await users.findById(actor.id)).nickname).toBe('OriginalPlayer');
    await expect(service.submit(actor, { ...payload, matchToken, nickname: 'AcceptedPlayer' }))
      .resolves.toMatchObject({ nickname: 'AcceptedPlayer' });
  });
});
