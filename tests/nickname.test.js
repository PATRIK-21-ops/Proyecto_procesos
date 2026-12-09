import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../servidor/app.js';
import { UserRepositoryMemory } from '../servidor/repositories/userRepository.memory.js';
import { ScoreRepositoryMemory } from '../servidor/repositories/scoreRepository.memory.js';
import { UserService } from '../servidor/services/userService.js';
import { ScoreService } from '../servidor/services/scoreService.js';

// El nickname identifica al jugador en el ranking público: no pueden compartirlo dos cuentas.
const PASSWORD = 'marine-password-123';
let repo;
let service;
let ana;
let beto;

beforeEach(async () => {
  repo = new UserRepositoryMemory();
  service = new UserService(repo, { bcryptRounds: 4 });
  ana = await service.register({ email: 'ana@hellfall.test', password: PASSWORD, nickname: 'Titan-472' });
  beto = await service.register({ email: 'beto@hellfall.test', password: PASSWORD });
});

describe('Nickname único', () => {
  it('no deja poner el nickname de otra cuenta, aunque cambien las mayúsculas', async () => {
    await expect(service.updateNickname({ id: beto.id }, 'Titan-472')).rejects.toMatchObject({ status: 409, code: 'NICKNAME_TAKEN' });
    await expect(service.updateNickname({ id: beto.id }, '  titan-472 ')).rejects.toMatchObject({ code: 'NICKNAME_TAKEN' });
    expect((await repo.findById(beto.id)).nickname).not.toBe('Titan-472');
  });

  it('cada cuenta puede volver a guardar su propio nickname o cambiarle las mayúsculas', async () => {
    const updated = await service.updateNickname({ id: ana.id }, 'TITAN-472');
    expect(updated.nickname).toBe('TITAN-472');
  });

  it('el registro rechaza un nickname que ya está en uso', async () => {
    await expect(service.register({ email: 'carla@hellfall.test', password: PASSWORD, nickname: 'titan-472' }))
      .rejects.toMatchObject({ status: 409, code: 'NICKNAME_TAKEN' });
    expect(await repo.findByEmail('carla@hellfall.test')).toBeNull();
  });

  it('el nickname de una cuenta eliminada queda libre', async () => {
    await service.deleteUser({ id: ana.id, role: 'user' }, ana.id);
    const updated = await service.updateNickname({ id: beto.id }, 'Titan-472');
    expect(updated.nickname).toBe('Titan-472');
  });

  it('POST /api/scores no deja guardar la puntuación con el nickname de otro jugador', async () => {
    const app = createApp({
      userService: service,
      scoreService: new ScoreService(new ScoreRepositoryMemory(repo)),
      sessionSecret: 'unit-test-session-secret-long-enough',
      production: false,
      logger: pino({ level: 'silent' })
    });
    const agent = request.agent(app);
    const csrf = (await agent.get('/api/auth/csrf')).body.csrfToken;
    await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({ email: 'beto@hellfall.test', password: PASSWORD });
    const token = (await agent.get('/api/auth/me')).body.csrfToken;

    const response = await agent.post('/api/scores').set('X-CSRF-Token', token)
      .send({ kills: 5, durationMs: 20000, sector: 2, nickname: 'Titan-472' });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('NICKNAME_TAKEN');
    expect((await repo.findById(beto.id)).nickname).not.toBe('Titan-472');
    expect((await request(app).get('/api/scores/top')).body.scores).toHaveLength(0);
  });
});
