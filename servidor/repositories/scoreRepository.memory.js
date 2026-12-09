import { randomUUID } from 'node:crypto';
import { generateRandomNickname } from '../utils/nickname.js';
import { badRequest } from '../utils/AppError.js';

const MADRID_DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });

export class ScoreRepositoryMemory {
  constructor(userRepository) {
    this.userRepository = userRepository;
    this.scores = [];
    this.pendingCreate = Promise.resolve();
  }

  create(input) {
    // Serializa también los awaits del usuario: un replay no puede cambiar su nickname.
    const result = this.pendingCreate.then(() => this.#createScore(input));
    this.pendingCreate = result.catch(() => {});
    return result;
  }

  async #createScore({ userId, kills, points, durationMs, nickname, sector = 1, isDaily = false, jti = null }) {
    if (jti !== null && this.scores.some((score) => score.jti === jti)) {
      throw badRequest('Esta sesión de partida ya fue utilizada para guardar una puntuación.', 'MATCH_TOKEN_REPLAYED');
    }
    const user = await this.userRepository.findById(userId);
    const resolvedNickname = (typeof nickname === 'string' && nickname.trim())
      ? nickname.trim()
      : (user?.nickname || generateRandomNickname());
    const safeSector = Math.max(1, Math.min(10, Number.parseInt(sector, 10) || 1));
    const score = {
      id: randomUUID(),
      userId,
      kills,
      points,
      durationMs,
      nickname: resolvedNickname,
      sector: safeSector,
      isDaily: Boolean(isDaily),
      createdAt: new Date().toISOString()
    };
    if (user && (nickname || !user.nickname)) {
      await this.userRepository.update(userId, { nickname: resolvedNickname });
    }
    this.scores.push({ ...score, jti });
    return { ...score };
  }

  async mine(userId) {
    const user = await this.userRepository.findById(userId);
    if (!user || user.status === 'deleted') return [];
    return this.scores
      .filter((score) => score.userId === userId)
      .map(({ jti, ...score }) => ({ ...score, nickname: score.nickname || user.nickname || 'Slayer', sector: score.sector || 1 }))
      .sort((a, b) => b.points - a.points || a.durationMs - b.durationMs);
  }

  async top(limitOrOpts = 10) {
    const opts = typeof limitOrOpts === 'number' ? { limit: limitOrOpts } : (limitOrOpts || {});
    const safeLimit = Math.max(1, Math.min(200, Number.parseInt(opts.limit ?? 10, 10) || 10));
    const period = ['day', 'week', 'all'].includes(opts.period) ? opts.period : 'all';
    const dailyOnly = Boolean(opts.dailyOnly);
    const todayMadrid = MADRID_DATE_FMT.format(new Date());
    const weekAgoMs = Date.now() - 7 * 86400 * 1000;

    const compareScores = (a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (a.durationMs !== b.durationMs) return a.durationMs - b.durationMs;
      const timeA = Date.parse(a.createdAt || 0) || 0;
      const timeB = Date.parse(b.createdAt || 0) || 0;
      return timeA - timeB;
    };

    const users = await this.userRepository.list();
    const byId = new Map(users.map((user) => [user.id, user]));
    const best = new Map();
    for (const score of this.scores) {
      if ((score.points || 0) <= 0) continue;
      if (dailyOnly && !score.isDaily) continue;
      if (period === 'day') {
        const d = MADRID_DATE_FMT.format(new Date(score.createdAt));
        if (d !== todayMadrid) continue;
      } else if (period === 'week') {
        if (Date.parse(score.createdAt) < weekAgoMs) continue;
      }
      const user = byId.get(score.userId);
      if (!user || user.status === 'deleted') continue;
      const current = best.get(score.userId);
      if (!current || compareScores(score, current) < 0) {
        best.set(score.userId, {
          userId: user.id,
          nickname: user.nickname || score.nickname || null,
          email: user.email,
          points: score.points,
          kills: score.kills,
          sector: score.sector || 1,
          durationMs: score.durationMs,
          createdAt: score.createdAt
        });
      }
    }
    return [...best.values()].sort(compareScores).slice(0, safeLimit);
  }

  async personalStats(userId, { recentLimit = 10 } = {}) {
    const user = await this.userRepository.findById(userId);
    const own = (!user || user.status === 'deleted') ? [] : this.scores.filter((score) => score.userId === userId);
    const days = new Set(own.map((score) => MADRID_DATE_FMT.format(new Date(score.createdAt))));
    const chronological = own
      .map((score, index) => ({ score, index }))
      .sort((a, b) => Date.parse(a.score.createdAt) - Date.parse(b.score.createdAt) || a.index - b.index)
      .map(({ score }) => score);
    return {
      matchesPlayed: own.length,
      totalKills: own.reduce((acc, s) => acc + (s.kills || 0), 0),
      totalPoints: own.reduce((acc, s) => acc + (s.points || 0), 0),
      bestPoints: own.reduce((max, s) => Math.max(max, s.points || 0), 0),
      maxSector: own.reduce((max, s) => Math.max(max, s.sector || 1), 0),
      totalDurationMs: own.reduce((acc, s) => acc + (s.durationMs || 0), 0),
      dailyMatches: own.filter((s) => s.isDaily).length, // isDaily lo decide el servidor al guardar (ScoreService)
      playedDays: [...days].sort(),
      recent: chronological.slice(-recentLimit).map((s) => ({
        points: s.points,
        kills: s.kills,
        sector: s.sector || 1,
        isDaily: Boolean(s.isDaily),
        createdAt: s.createdAt
      }))
    };
  }

  async stats() {
    const users = await this.userRepository.list();
    const activeIds = new Set(users.filter((u) => u.status !== 'deleted').map((u) => u.id));
    const validScores = this.scores.filter((s) => activeIds.has(s.userId));
    return {
      matchesPlayed: validScores.length,
      totalKills: validScores.reduce((acc, s) => acc + (s.kills || 0), 0),
      maxSector: validScores.reduce((max, s) => Math.max(max, s.sector || 1), 0),
      registeredPlayers: activeIds.size
    };
  }
}
