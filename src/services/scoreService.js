import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { badRequest, unauthorized } from '../utils/AppError.js';
import { isValidNickname, normalizeNickname } from '../utils/nickname.js';

const MAX_MATCH_DURATION_MS = 24 * 60 * 60 * 1000;
const MATCH_TOKEN_TTL_MS = MAX_MATCH_DURATION_MS + 60 * 1000;
const DURATION_SKEW_TOLERANCE_MS = 5000;
const MIN_DURATION_PER_SECTOR_MS = 1000;

/**
 * El servidor calcula los puntos a partir del número de bajas y de los bonus de combo,
 * y valida límites verosímiles de ritmo, sector alcanzado, duración y token de sesión de partida.
 * Como el motor de juego corre en el navegador, esta capa frena envíos manipulados triviales,
 * pero no equivale a un servidor autoritativo competitivo.
 */
export function formatPublicAlias(email) {
  if (typeof email !== 'string' || !email.includes('@')) return 'Slayer';
  const local = email.split('@')[0].trim();
  if (!local) return 'Slayer';
  return `${local.slice(0, 3)}***`;
}

const MADRID_DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
const DAY_MS = 86400 * 1000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(day) {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return null;
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  // Date.UTC "corrige" fechas imposibles (2026-02-31 pasa a marzo): si no coincide al volver, se descarta
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return Math.round(date.getTime() / DAY_MS);
}

/**
 * Calcula las rachas de días jugados a partir de fechas de calendario 'YYYY-MM-DD' (hora de España).
 * - bestStreak: la secuencia más larga de días consecutivos.
 * - currentStreak: la racha que sigue viva; cuenta si se jugó hoy o ayer (aún se puede prolongar hoy).
 */
export function computePlayStreaks(days, today) {
  const unique = [...new Set((days || []).map(dayNumber).filter((n) => n !== null))].sort((a, b) => a - b);
  if (!unique.length) return { currentStreak: 0, bestStreak: 0 };
  let bestStreak = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i += 1) {
    run = unique[i] - unique[i - 1] === 1 ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
  }
  const todayNumber = dayNumber(today);
  const last = unique[unique.length - 1];
  // `run` es la longitud de la racha que termina en el último día jugado.
  const alive = todayNumber !== null && (todayNumber - last === 0 || todayNumber - last === 1);
  return { currentStreak: alive ? run : 0, bestStreak };
}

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
    this.maxPlausibleKills = maxPlausibleKills;
    this.maxKillsPerSecond = maxKillsPerSecond;
    this.baseKillBurst = baseKillBurst;
    this.challengeService = challengeService;
    this.sessionSecret = sessionSecret;
    this.requireMatchToken = Boolean(requireMatchToken);
    this.now = now;
    this.usedMatchTokens = new Map();
  }

  /**
   * Una partida cuenta como desafío diario solo si se jugó con el reto de HOY:
   * la fecha y la semilla que envía el cliente tienen que coincidir con las que calcula el servidor.
   * No se acepta un `isDaily` suelto del cliente.
   */
  _isTodayChallenge(dailyChallenge) {
    if (!this.challengeService || !dailyChallenge || typeof dailyChallenge !== 'object') return false;
    const { date, seed } = this.challengeService.today();
    return dailyChallenge.date === date && dailyChallenge.seed === seed;
  }

  _pruneUsedMatchTokens(nowMs) {
    for (const [jti, expiresAt] of this.usedMatchTokens.entries()) {
      if (expiresAt <= nowMs) this.usedMatchTokens.delete(jti);
    }
    while (this.usedMatchTokens.size > 5000) {
      const oldestKey = this.usedMatchTokens.keys().next().value;
      if (!oldestKey) break;
      this.usedMatchTokens.delete(oldestKey);
    }
  }

  _signPayload(encodedPayload, secret) {
    return createHmac('sha256', secret).update(encodedPayload).digest();
  }

  issueMatchSession(actor, { isDaily = false } = {}, overrideSecret = null) {
    if (!actor?.id) throw unauthorized();
    const secret = this.sessionSecret || overrideSecret;
    if (!secret) throw new Error('ScoreService necesita sessionSecret para emitir sesiones de partida.');
    const startedAt = this.now();
    const payload = {
      jti: randomBytes(16).toString('hex'),
      userId: String(actor.id),
      isDaily: Boolean(isDaily),
      startedAt
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = this._signPayload(encoded, secret).toString('base64url');
    return {
      matchToken: `${encoded}.${signature}`,
      startedAt,
      expiresAt: startedAt + MATCH_TOKEN_TTL_MS
    };
  }

  _verifyAndConsumeMatchToken(actor, matchToken, { durationMs, isDaily, overrideSecret = null }) {
    const secret = this.sessionSecret || overrideSecret;
    if (!secret || typeof matchToken !== 'string') {
      throw badRequest('El token de sesión de partida no es válido.', 'INVALID_MATCH_TOKEN');
    }
    const parts = matchToken.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw badRequest('El token de sesión de partida no tiene un formato válido.', 'INVALID_MATCH_TOKEN');
    }
    const [encoded, providedSig] = parts;
    const expectedDigest = this._signPayload(encoded, secret);
    let providedDigest;
    try {
      providedDigest = Buffer.from(providedSig, 'base64url');
    } catch {
      throw badRequest('El token de sesión de partida no es válido.', 'INVALID_MATCH_TOKEN');
    }
    if (providedDigest.length !== expectedDigest.length || !timingSafeEqual(providedDigest, expectedDigest)) {
      throw badRequest('La firma del token de partida no es válida.', 'INVALID_MATCH_TOKEN');
    }
    let payload;
    try {
      payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch {
      throw badRequest('El contenido del token de partida no es válido.', 'INVALID_MATCH_TOKEN');
    }
    if (!payload?.jti || !payload?.userId || !Number.isInteger(payload.startedAt)) {
      throw badRequest('El token de partida está incompleto.', 'INVALID_MATCH_TOKEN');
    }
    if (String(payload.userId) !== String(actor.id)) {
      throw badRequest('El token de partida no corresponde al usuario actual.', 'INVALID_MATCH_TOKEN');
    }
    const nowMs = this.now();
    if (nowMs - payload.startedAt > MATCH_TOKEN_TTL_MS || payload.startedAt > nowMs + DURATION_SKEW_TOLERANCE_MS) {
      throw badRequest('La sesión de partida ha caducado; inicia una nueva partida.', 'MATCH_TOKEN_EXPIRED');
    }
    this._pruneUsedMatchTokens(nowMs);
    if (this.usedMatchTokens.has(payload.jti)) {
      throw badRequest('Esta sesión de partida ya fue utilizada para guardar una puntuación.', 'MATCH_TOKEN_REPLAYED');
    }
    if (Boolean(payload.isDaily) !== Boolean(isDaily)) {
      throw badRequest('El modo de partida no coincide con la sesión iniciada.', 'MATCH_MODE_MISMATCH');
    }
    const serverElapsedMs = Math.max(0, nowMs - payload.startedAt);
    if (durationMs > serverElapsedMs + DURATION_SKEW_TOLERANCE_MS) {
      throw badRequest('La duración declarada supera el tiempo real transcurrido desde el inicio de la partida.', 'IMPLAUSIBLE_SCORE');
    }
    this.usedMatchTokens.set(payload.jti, payload.startedAt + MATCH_TOKEN_TTL_MS);
  }

  _validatePlausibility({ kills, durationMs, parsedSector }) {
    const maxRunKills = Math.min(this.maxKills, this.maxPlausibleKills);
    if (kills > maxRunKills) {
      throw badRequest(`Las bajas enviadas (${kills}) superan el máximo verosímil de una partida (${maxRunKills}).`, 'IMPLAUSIBLE_SCORE');
    }
    const durationSeconds = durationMs / 1000;
    const maxForDuration = this.baseKillBurst + Math.ceil(durationSeconds * this.maxKillsPerSecond);
    if (kills > maxForDuration) {
      throw badRequest(
        `El ritmo de bajas (${kills} en ${Math.round(durationSeconds)} s) no cuadra con una partida real (máx. ${maxForDuration}).`,
        'IMPLAUSIBLE_SCORE'
      );
    }
    const minSectorDurationMs = parsedSector * MIN_DURATION_PER_SECTOR_MS;
    if (durationMs < minSectorDurationMs) {
      throw badRequest(
        `No es posible alcanzar el sector ${parsedSector} en menos de ${parsedSector} s.`,
        'IMPLAUSIBLE_SCORE'
      );
    }
  }

  async submit(actor, { kills, durationMs, bonusPoints = 0, nickname, sector = 1, isDaily = false, dailyChallenge = null, matchToken } = {}, options = {}) {
    if (!actor?.id) throw unauthorized();
    if (!Number.isInteger(kills) || kills < 0 || kills > this.maxKills) {
      throw badRequest(`Las bajas deben ser un entero no negativo (máx. ${this.maxKills}).`, 'INVALID_KILLS');
    }
    if (!Number.isInteger(durationMs) || durationMs < 1000 || durationMs > MAX_MATCH_DURATION_MS) {
      throw badRequest('La duración de la partida no es válida.', 'INVALID_DURATION');
    }
    if (!Number.isInteger(bonusPoints) || bonusPoints < 0 || bonusPoints > kills * 250) {
      throw badRequest('Los puntos extra de combo no son válidos.', 'INVALID_BONUS_POINTS');
    }
    const parsedSector = sector === undefined || sector === null ? 1 : Number(sector);
    if (!Number.isInteger(parsedSector) || parsedSector < 1 || parsedSector > 10) {
      throw badRequest('El sector alcanzado debe estar entre 1 y 10.', 'INVALID_SECTOR');
    }
    this._validatePlausibility({ kills, durationMs, parsedSector });

    let cleanNickname;
    if (nickname !== undefined && nickname !== null) {
      cleanNickname = normalizeNickname(nickname);
      if (!isValidNickname(cleanNickname)) {
        throw badRequest('El nickname debe tener entre 2 y 24 caracteres válidos (letras, números, espacios, _, -, .).', 'INVALID_NICKNAME');
      }
    }

    const hasToken = matchToken !== undefined && matchToken !== null && matchToken !== '';
    if (this.requireMatchToken && !hasToken) {
      throw badRequest('Debes iniciar una partida desde el juego para registrar puntuación.', 'MATCH_TOKEN_REQUIRED');
    }
    if (hasToken) {
      this._verifyAndConsumeMatchToken(actor, matchToken, {
        durationMs,
        isDaily: Boolean(dailyChallenge || isDaily),
        overrideSecret: options?.sessionSecret || null
      });
    }

    const points = kills * 100 + bonusPoints;
    return this.scoreRepository.create({
      userId: actor.id,
      kills,
      points,
      durationMs,
      nickname: cleanNickname,
      sector: parsedSector,
      isDaily: this._isTodayChallenge(dailyChallenge)
    });
  }

  async mine(actor) {
    if (!actor?.id) throw unauthorized();
    return this.scoreRepository.mine(actor.id);
  }

  async personalStats(actor, { now = new Date() } = {}) {
    if (!actor?.id) throw unauthorized();
    const raw = typeof this.scoreRepository.personalStats === 'function'
      ? await this.scoreRepository.personalStats(actor.id, { recentLimit: 10 })
      : null;
    const matchesPlayed = raw?.matchesPlayed || 0;
    const totalPoints = raw?.totalPoints || 0;
    const dailyMatches = raw?.dailyMatches || 0;

    const dailyMatchRate = matchesPlayed > 0
      ? Math.round((dailyMatches / matchesPlayed) * 100)
      : 0;
    const { currentStreak, bestStreak } = computePlayStreaks(raw?.playedDays || [], MADRID_DATE_FMT.format(now));
    return {
      matchesPlayed,
      totalKills: raw?.totalKills || 0,
      totalPoints,
      bestPoints: raw?.bestPoints || 0,
      averagePoints: matchesPlayed > 0 ? Math.round(totalPoints / matchesPlayed) : 0,
      maxSector: raw?.maxSector || 0,
      totalDurationMs: raw?.totalDurationMs || 0,
      dailyMatches,
      dailyMatchRate,
      daysPlayed: (raw?.playedDays || []).length,
      currentStreak,
      bestStreak,
      recent: (raw?.recent || []).slice(-10)
    };
  }

  _sanitizeRows(rows, viewerUserId = null) {
    return (rows || [])
      .filter((row) => (row.points ?? 0) > 0)
      .map(({ userId, email, nickname, ...rest }) => {
        const publicName = normalizeNickname(nickname) || formatPublicAlias(email);
        return {
          ...rest,
          sector: rest.sector || 1,
          nickname: publicName,
          alias: publicName,
          isCurrentUser: Boolean(viewerUserId && userId && userId === viewerUserId)
        };
      });
  }

  async top(limit = 10, { period = 'all', dailyOnly = false, viewerUserId = null } = {}) {
    const repoArg = (period === 'all' && !dailyOnly && !viewerUserId) ? limit : { limit, period, dailyOnly };
    const rows = await this.scoreRepository.top(repoArg);
    return this._sanitizeRows(rows, viewerUserId).slice(0, limit);
  }

  async rankingSummary({ limit = 10, period = 'all', dailyOnly = false, viewerUserId = null } = {}) {
    const safeLimit = Math.max(1, Math.min(50, Number.parseInt(limit, 10) || 10));
    const fetchLimit = viewerUserId ? Math.max(safeLimit, 150) : safeLimit;
    const rows = await this.scoreRepository.top({ limit: fetchLimit, period, dailyOnly });
    const filtered = rows.filter((row) => (row.points ?? 0) > 0);
    let viewerRank = null;
    if (viewerUserId) {
      const idx = filtered.findIndex((row) => row.userId && row.userId === viewerUserId);
      if (idx !== -1) {
        const me = filtered[idx];
        const above = idx > 0 ? filtered[idx - 1] : null;
        viewerRank = {
          rank: idx + 1,
          totalRanked: filtered.length,
          points: me.points,
          nextRank: idx > 0 ? idx : null,
          pointsToNextRank: above ? Math.max(1, above.points - me.points + 1) : 0
        };
      }
    }
    return {
      scores: this._sanitizeRows(filtered.slice(0, safeLimit), viewerUserId),
      viewerRank
    };
  }

  async stats() {
    if (typeof this.scoreRepository.stats !== 'function') {
      return { matchesPlayed: 0, totalKills: 0, maxSector: 0, registeredPlayers: 0 };
    }
    return this.scoreRepository.stats();
  }
}
