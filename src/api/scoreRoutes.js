import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function scoreRoutes({ userService, scoreService, sessionSecret = null, logger }) {
  const router = Router();
  router.get('/mine', requireAuth(userService), asyncHandler(async (req, res) => {
    const scores = await scoreService.mine({ id: req.currentUser.id, role: req.currentUser.role });
    res.json({ scores });
  }));

  router.get('/mine/stats', requireAuth(userService), asyncHandler(async (req, res) => {
    const stats = await scoreService.personalStats({ id: req.currentUser.id, role: req.currentUser.role });
    res.json({ stats });
  }));

  router.get('/top', asyncHandler(async (req, res) => {
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '10', 10) || 10));
    const period = ['day', 'week', 'all'].includes(req.query.period) ? req.query.period : 'all';
    const dailyOnly = req.query.dailyOnly === 'true' || req.query.dailyOnly === '1';
    const viewerUserId = req.session?.userId || null;
    const summary = await scoreService.rankingSummary({ limit, period, dailyOnly, viewerUserId });
    res.json(summary);
  }));

  router.get('/stats', asyncHandler(async (_req, res) => {
    res.json({ stats: await scoreService.stats() });
  }));

  router.post('/session', requireAuth(userService), csrfProtection, asyncHandler(async (req, res) => {
    const sessionData = scoreService.issueMatchSession(
      { id: req.currentUser.id, role: req.currentUser.role },
      { isDaily: Boolean(req.body?.isDaily) },
      sessionSecret
    );
    res.status(201).json(sessionData);
  }));

  router.post('/', requireAuth(userService), csrfProtection, asyncHandler(async (req, res) => {
    // El nickname enviado con la puntuación pasa a ser el del perfil: tampoco puede ser el de otro jugador
    if (typeof req.body?.nickname === 'string') {
      await userService.assertNicknameAvailable(req.body.nickname, req.currentUser.id);
    }
    const score = await scoreService.submit(
      { id: req.currentUser.id, role: req.currentUser.role },
      req.body || {},
      { sessionSecret }
    );
    logger.info({ event: 'score.submitted', userId: req.currentUser.id, kills: score.kills, points: score.points }, 'Puntuación guardada');
    res.status(201).json({ score });
  }));
  return router;
}
