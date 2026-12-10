import { badRequest, unauthorized } from '../utils/AppError.js';
import { MatchSessionManager } from '../domain/matchSession.js';
import {
  calculateScorePoints,
  computeViewerRank,
  formatPublicAlias,
  normalizeRankingQuery,
  sanitizeRankingRows,
  validateScoreInput,
  validateScorePlausibility
} from '../domain/scoreRules.js';
import { computePlayStreaks, formatMadridDay } from '../domain/streaks.js';

export { computePlayStreaks, formatPublicAlias };

/**
 * Servicio de aplicación para puntuaciones, ranking comunitario y progresión personal.
 * Coordina las reglas de dominio (`servidor/domain/*`), sesiones de partida y el desafío diario
 * sobre cualquier repositorio de puntuaciones compatible (memoria o PostgreSQL).
 */
export class ScoreService {
  constructor(
    scoreRepository,
    {
      maxKills = 100000,
      maxPlausibleKills = 10000,
      maxKillsPerSecond = 3.5,
      baseKillBurst = 15,
      challengeService = null,
      sessionSecret = null,
      requireMatchToken = false,
      now = () => Date.now()
    } = {}
  ) {
    this.scoreRepository = scoreRepository;
    this.maxKills = maxKills;
    this.plausibilityLimits = { maxKills, maxPlausibleKills, maxKillsPerSecond, baseKillBurst };
    this.challengeService = challengeService;
    this.requireMatchToken = Boolean(requireMatchToken);
    this.matchSessions = new MatchSessionManager({ sessionSecret, now });
  }

  /** Comprueba si el envío corresponde exactamente al desafío diario de hoy firmado por el servidor. */
  _isTodayChallenge(dailyChallenge) {
    if (!this.challengeService || !dailyChallenge || typeof dailyChallenge !== 'object') return false;
    const { date, seed } = this.challengeService.today();
    return dailyChallenge.date === date && dailyChallenge.seed === seed;
  }

  /** Emite un `matchToken` firmado de un solo uso al iniciar partida o desafío diario. */
  issueMatchSession(actor, { isDaily = false } = {}, overrideSecret = null) {
    return this.matchSessions.issue(actor, { isDaily }, overrideSecret);
  }

  /** Valida reglas, verosimilitud, token de sesión y desafío diario antes de guardar la partida. */
  async submit(actor, payload = {}, options = {}) {
    if (!actor?.id) throw unauthorized();
    const { isDaily = false, dailyChallenge = null, matchToken } = payload;
    const { kills, durationMs, bonusPoints, parsedSector, cleanNickname } = validateScoreInput(payload, {
      maxKills: this.maxKills
    });
    validateScorePlausibility({ kills, durationMs, parsedSector }, this.plausibilityLimits);

    const hasToken = matchToken !== undefined && matchToken !== null && matchToken !== '';
    if (this.requireMatchToken && !hasToken) {
      throw badRequest('Debes iniciar una partida desde el juego para registrar puntuación.', 'MATCH_TOKEN_REQUIRED');
    }
    const jti = hasToken
      ? this.matchSessions.verify(actor, matchToken, {
          durationMs,
          isDaily: Boolean(dailyChallenge || isDaily),
          overrideSecret: options?.sessionSecret || null
        })
      : null;

    const points = calculateScorePoints({ kills, bonusPoints });
    return this.scoreRepository.create({
      userId: actor.id,
      jti,
      kills,
      points,
      durationMs,
      nickname: cleanNickname,
      sector: parsedSector,
      isDaily: this._isTodayChallenge(dailyChallenge)
    });
  }

  /** Devuelve las mejores puntuaciones históricas del jugador autenticado. */
  async mine(actor) {
    if (!actor?.id) throw unauthorized();
    return this.scoreRepository.mine(actor.id);
  }

  /** Calcula totales personales, rachas (zona Europe/Madrid) y las 10 partidas recientes. */
  async personalStats(actor, { now = new Date() } = {}) {
    if (!actor?.id) throw unauthorized();
    const raw = typeof this.scoreRepository.personalStats === 'function'
      ? await this.scoreRepository.personalStats(actor.id, { recentLimit: 10 })
      : null;
    const matchesPlayed = raw?.matchesPlayed || 0;
    const totalPoints = raw?.totalPoints || 0;
    const { currentStreak, bestStreak } = computePlayStreaks(raw?.playedDays || [], formatMadridDay(now));
    return {
      matchesPlayed,
      totalKills: raw?.totalKills || 0,
      totalPoints,
      bestPoints: raw?.bestPoints || 0,
      averagePoints: matchesPlayed > 0 ? Math.round(totalPoints / matchesPlayed) : 0,
      maxSector: raw?.maxSector || 0,
      totalDurationMs: raw?.totalDurationMs || 0,
      dailyMatches: raw?.dailyMatches || 0,
      daysPlayed: (raw?.playedDays || []).length,
      currentStreak,
      bestStreak,
      recent: (raw?.recent || []).slice(-10)
    };
  }

  _sanitizeRows(rows, viewerUserId = null) {
    return sanitizeRankingRows(rows, viewerUserId);
  }

  /** Lista el top público filtrado sin exponer correos ni identificadores internos. */
  async top(limit = 10, options = {}) {
    const { limit: safeLimit, period, dailyOnly } = normalizeRankingQuery({ limit, ...options });
    const viewerUserId = options.viewerUserId || null;
    const repoArg = (period === 'all' && !dailyOnly && !viewerUserId) ? safeLimit : { limit: safeLimit, period, dailyOnly };
    const rows = await this.scoreRepository.top(repoArg);
    return sanitizeRankingRows(rows, viewerUserId).slice(0, safeLimit);
  }

  /** Genera la tabla pública y la posición relativa del usuario autenticado a partir de los filtros. */
  async rankingSummary(query = {}) {
    const { limit: safeLimit, period, dailyOnly } = normalizeRankingQuery(query);
    const viewerUserId = query?.viewerUserId || null;
    const fetchLimit = viewerUserId ? Math.max(safeLimit, 150) : safeLimit;
    const rows = await this.scoreRepository.top({ limit: fetchLimit, period, dailyOnly });
    const filtered = rows.filter((row) => (row.points ?? 0) > 0);
    return {
      scores: sanitizeRankingRows(filtered.slice(0, safeLimit), viewerUserId),
      viewerRank: computeViewerRank(filtered, viewerUserId)
    };
  }

  /** Devuelve las estadísticas agregadas globales de la comunidad. */
  async stats() {
    if (typeof this.scoreRepository.stats !== 'function') {
      return { matchesPlayed: 0, totalKills: 0, maxSector: 0, registeredPlayers: 0 };
    }
    return this.scoreRepository.stats();
  }
}
