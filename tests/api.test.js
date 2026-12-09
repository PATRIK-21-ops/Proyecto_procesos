import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../servidor/app.js';
import { UserRepositoryMemory } from '../servidor/repositories/userRepository.memory.js';
import { ScoreRepositoryMemory } from '../servidor/repositories/scoreRepository.memory.js';
import { UserService } from '../servidor/services/userService.js';
import { ScoreService } from '../servidor/services/scoreService.js';
import { ChallengeService } from '../servidor/services/challengeService.js';

let app, repo, userService, admin, user;
const logger = pino({ level: 'silent' });
const ADMIN_PASSWORD = 'admin-password-1234';
const USER_PASSWORD = 'marine-password-123';

async function csrf(agent) {
  const response = await agent.get('/api/auth/csrf');
  expect(response.status).toBe(200);
  return response.body.csrfToken;
}
async function login(agent, email, password) {
  let token = await csrf(agent);
  const response = await agent.post('/api/auth/login').set('X-CSRF-Token', token).send({ email, password });
  return response;
}

beforeEach(async () => {
  repo = new UserRepositoryMemory();
  userService = new UserService(repo, { bcryptRounds: 4 });
  const scoreRepo = new ScoreRepositoryMemory(repo);
  app = createApp({ userService, scoreService: new ScoreService(scoreRepo), sessionSecret: 'unit-test-session-secret-long-enough', production: false, logger });
  admin = await userService.ensureAdmin('admin@hellfall.test', ADMIN_PASSWORD);
  user = await userService.register({ email: 'player@hellfall.test', password: USER_PASSWORD });
});

describe('API HTTP', () => {
  it('expone health check', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });

  it('no acepta modificación sin token CSRF', async () => {
    const agent = request.agent(app);
    const response = await agent.post('/api/auth/login').send({ email: 'player@hellfall.test', password: USER_PASSWORD });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_TOKEN_REQUIRED');
  });

  it('registra, inicia sesión y mantiene la sesión al consultar /me', async () => {
    const agent = request.agent(app);
    const token = await csrf(agent);
    const registerResponse = await agent.post('/api/auth/register').set('X-CSRF-Token', token).send({ email: 'new@hellfall.test', password: USER_PASSWORD });
    expect(registerResponse.status).toBe(201);
    expect(registerResponse.body.user.email).toBe('new@hellfall.test');
    const loginResponse = await login(agent, 'new@hellfall.test', USER_PASSWORD);
    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.user.role).toBe('user');
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('new@hellfall.test');
  });

  it('requiere autenticación para consultar el perfil', async () => {
    const response = await request(app).get('/api/auth/me');
    expect(response.status).toBe(401);
  });

  it('usuario normal no puede listar usuarios', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const response = await agent.get('/api/users');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ADMIN_REQUIRED');
  });

  it('administrador puede listar usuarios', async () => {
    const agent = request.agent(app);
    await login(agent, 'admin@hellfall.test', ADMIN_PASSWORD);
    const response = await agent.get('/api/users');
    expect(response.status).toBe(200);
    expect(response.body.users.map((item) => item.email)).toContain('player@hellfall.test');
    expect(response.body.users[0]).not.toHaveProperty('passwordHash');
  });

  it('usuario no puede eliminar la cuenta de otro usuario', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');
    const response = await agent.delete(`/api/users/${admin.id}`).set('X-CSRF-Token', me.body.csrfToken).send({});
    expect(response.status).toBe(403);
  });

  it('usuario puede guardar una puntuación autenticado y el servidor calcula el total', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');
    const response = await agent.post('/api/scores').set('X-CSRF-Token', me.body.csrfToken).send({ kills: 3, durationMs: 12000, points: 999999 });
    expect(response.status).toBe(201);
    expect(response.body.score.points).toBe(300);
  });

  it('rechaza número de bajas fuera del límite', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');
    const response = await agent.post('/api/scores').set('X-CSRF-Token', me.body.csrfToken).send({ kills: 1000000, durationMs: 12000 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_KILLS');
  });

  it('suma los bonus de combo al total calculado en el servidor', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');
    const response = await agent.post('/api/scores').set('X-CSRF-Token', me.body.csrfToken).send({ kills: 4, durationMs: 20000, bonusPoints: 850, points: 1 });
    expect(response.status).toBe(201);
    expect(response.body.score.points).toBe(1250);
  });

  it('rechaza bonus de combo desproporcionado', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');
    const response = await agent.post('/api/scores').set('X-CSRF-Token', me.body.csrfToken).send({ kills: 2, durationMs: 5000, bonusPoints: 100000 });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_BONUS_POINTS');
  });

  it('cerrar sesión invalida el acceso protegido', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');
    const out = await agent.post('/api/auth/logout').set('X-CSRF-Token', me.body.csrfToken).send({});
    expect(out.status).toBe(200);
    const again = await agent.get('/api/auth/me');
    expect(again.status).toBe(401);
  });
  
  it('permite actualizar nickname vía PATCH /api/users/me/nickname, guardarlo en POST /api/scores y mostrarlo sin email en /api/scores/top', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');
    expect(me.body.user.nickname).toBeTruthy();

    const nickRes = await agent.patch('/api/users/me/nickname').set('X-CSRF-Token', me.body.csrfToken).send({ nickname: 'PatrikPhobos' });
    expect(nickRes.status).toBe(200);
    expect(nickRes.body.user.nickname).toBe('PatrikPhobos');

    const saveRes = await agent.post('/api/scores').set('X-CSRF-Token', me.body.csrfToken).send({ kills: 7, bonusPoints: 100, durationMs: 18000, sector: 6, isDaily: true, nickname: 'DoomSlayerX' });
    expect(saveRes.status).toBe(201);
    expect(saveRes.body.score.nickname).toBe('DoomSlayerX');
    expect(saveRes.body.score.sector).toBe(6);

    const topRes = await agent.get('/api/scores/top?period=day');
    expect(topRes.status).toBe(200);
    expect(topRes.body.scores[0].nickname).toBe('DoomSlayerX');
    expect(topRes.body.scores[0].sector).toBe(6);
    expect(topRes.body.scores[0].isCurrentUser).toBe(true);
    expect(topRes.body.scores[0].email).toBeUndefined();
    expect(topRes.body.viewerRank.rank).toBe(1);

    const statsRes = await request(app).get('/api/scores/stats');
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats.matchesPlayed).toBe(1);
    expect(statsRes.body.stats.maxSector).toBe(6);
  });

  it('GET /api/auth/google redirige a Google cuando está configurado', async () => {
  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CALLBACK_URL = 'http://localhost:8080/api/auth/google/callback';

  const oauthAgent = request.agent(app);
  const res = await oauthAgent.get('/api/auth/google');
  expect(res.status).toBe(302);
  expect(res.headers.location).toContain('accounts.google.com/o/oauth2/v2/auth');
  expect(res.headers.location).toContain('state=');

  const invalidCallback = await oauthAgent.get('/api/auth/google/callback?code=fake-code&state=wrong-state');
  expect(invalidCallback.status).toBe(302);
  expect(invalidCallback.headers.location).toBe('/?error=oauth_invalid_state');
});

  it('ordena GET /api/scores/top comparando la mejor partida de cada jugador y no el mínimo global de sus duraciones', async () => {
    await userService.register({ email: 'playerb@hellfall.test', password: USER_PASSWORD });

    const agentA = request.agent(app);
    await login(agentA, 'player@hellfall.test', USER_PASSWORD);
    const csrfA = (await agentA.get('/api/auth/me')).body.csrfToken;
    await agentA.post('/api/scores').set('X-CSRF-Token', csrfA).send({ kills: 50, bonusPoints: 0, durationMs: 300000, sector: 5, nickname: 'JugadorA' });
    await agentA.post('/api/scores').set('X-CSRF-Token', csrfA).send({ kills: 30, bonusPoints: 0, durationMs: 20000, sector: 2, nickname: 'JugadorA' });

    const agentB = request.agent(app);
    await login(agentB, 'playerb@hellfall.test', USER_PASSWORD);
    const csrfB = (await agentB.get('/api/auth/me')).body.csrfToken;
    await agentB.post('/api/scores').set('X-CSRF-Token', csrfB).send({ kills: 50, bonusPoints: 0, durationMs: 100000, sector: 6, nickname: 'JugadorB' });

    const topRes = await request(app).get('/api/scores/top');
    expect(topRes.status).toBe(200);
    expect(topRes.body.scores).toHaveLength(2);
    expect(topRes.body.scores[0]).toMatchObject({ nickname: 'JugadorB', points: 5000, durationMs: 100000 });
    expect(topRes.body.scores[1]).toMatchObject({ nickname: 'JugadorA', points: 5000, durationMs: 300000 });
  });

  it('rechaza payloads manipulados en POST /api/scores y exige sesión de partida válida cuando requireMatchToken está activo', async () => {
    const agent = request.agent(app);
    await login(agent, 'player@hellfall.test', USER_PASSWORD);
    const me = await agent.get('/api/auth/me');

    const forged = await agent
      .post('/api/scores')
      .set('X-CSRF-Token', me.body.csrfToken)
      .send({ kills: 50000, durationMs: 60000, bonusPoints: 0, sector: 1 });
    expect(forged.status).toBe(400);
    expect(forged.body.error.code).toBe('IMPLAUSIBLE_SCORE');

    let strictClockMs = 1_700_000_000_000;
    const strictUserRepo = new UserRepositoryMemory();
    const strictUserService = new UserService(strictUserRepo, { bcryptRounds: 4 });
    const strictScoreRepo = new ScoreRepositoryMemory(strictUserRepo);
    const strictChallengeService = new ChallengeService({ secret: 'unit-test-session-secret-long-enough' });
    const strictScoreService = new ScoreService(strictScoreRepo, {
      challengeService: strictChallengeService,
      sessionSecret: 'unit-test-session-secret-long-enough',
      requireMatchToken: true,
      now: () => strictClockMs
    });
    const strictApp = createApp({
      userService: strictUserService,
      scoreService: strictScoreService,
      challengeService: strictChallengeService,
      sessionSecret: 'unit-test-session-secret-long-enough',
      production: false,
      logger
    });
    await strictUserService.register({ email: 'strict@hellfall.test', password: USER_PASSWORD });

    const strictAgent = request.agent(strictApp);
    await login(strictAgent, 'strict@hellfall.test', USER_PASSWORD);
    const strictMe = await strictAgent.get('/api/auth/me');

    const withoutToken = await strictAgent
      .post('/api/scores')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ kills: 5, durationMs: 10000, bonusPoints: 0, sector: 1 });
    expect(withoutToken.status).toBe(400);
    expect(withoutToken.body.error.code).toBe('MATCH_TOKEN_REQUIRED');

    const sessionRes = await strictAgent
      .post('/api/scores/session')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ isDaily: false });
    expect(sessionRes.status).toBe(201);
    const { matchToken } = sessionRes.body;

    const tooFast = await strictAgent
      .post('/api/scores')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ kills: 5, durationMs: 30000, bonusPoints: 0, sector: 1, matchToken });
    expect(tooFast.status).toBe(400);
    expect(tooFast.body.error.code).toBe('IMPLAUSIBLE_SCORE');

    strictClockMs += 31_000;
    const valid = await strictAgent
      .post('/api/scores')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ kills: 5, durationMs: 30000, bonusPoints: 0, sector: 1, matchToken });
    expect(valid.status).toBe(201);
    expect(valid.body.score).not.toHaveProperty('jti');
    const strictMine = await strictAgent.get('/api/scores/mine');
    expect(strictMine.body.scores[0]).not.toHaveProperty('jti');

    const replay = await strictAgent
      .post('/api/scores')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ kills: 5, durationMs: 30000, bonusPoints: 0, sector: 1, matchToken });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('MATCH_TOKEN_REPLAYED');

    // Impide convertir una sesión normal en desafío diario y permite el flujo diario válido
    const normalSession = await strictAgent
      .post('/api/scores/session')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ isDaily: false });
    const todayChallenge = (await strictAgent.get('/api/challenge/today')).body;
    strictClockMs += 15_000;
    const forgedDaily = await strictAgent
      .post('/api/scores')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ kills: 5, durationMs: 12000, bonusPoints: 0, sector: 1, dailyChallenge: todayChallenge, matchToken: normalSession.body.matchToken });
    expect(forgedDaily.status).toBe(400);
    expect(forgedDaily.body.error.code).toBe('MATCH_MODE_MISMATCH');

    const dailySession = await strictAgent
      .post('/api/scores/session')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ isDaily: true });
    strictClockMs += 15_000;
    const validDaily = await strictAgent
      .post('/api/scores')
      .set('X-CSRF-Token', strictMe.body.csrfToken)
      .send({ kills: 5, durationMs: 12000, bonusPoints: 0, sector: 2, dailyChallenge: todayChallenge, matchToken: dailySession.body.matchToken });
    expect(validDaily.status).toBe(201);
    expect(validDaily.body.score.isDaily).toBe(true);

    const statsRes = await strictAgent.get('/api/scores/mine/stats');
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats).toMatchObject({ matchesPlayed: 2, dailyMatches: 1, maxSector: 2 });
  });
});
