import { badRequest } from '../utils/AppError.js';
import { isValidNickname, normalizeNickname } from '../utils/nickname.js';
import { MATCH_DURATION_MAX_MS } from './matchSession.js';

export const MIN_DURATION_PER_SECTOR_MS = 1000;
const VALID_PERIODS = ['day', 'week', 'all'];

/** Construye un alias público enmascarando el correo si falta un nickname guardado. */
export function formatPublicAlias(email) {
  if (typeof email !== 'string' || !email.includes('@')) return 'Slayer';
  const local = email.split('@')[0].trim();
  if (!local) return 'Slayer';
  return `${local.slice(0, 3)}***`;
}

/** Calcula la puntuación oficial exclusivamente en el servidor a partir de bajas y combos. */
export function calculateScorePoints({ kills, bonusPoints = 0 }) {
  return kills * 100 + bonusPoints;
}

/** Normaliza los filtros del ranking público (límite 1–50, periodo y modo diario). */
export function normalizeRankingQuery({ limit = 10, period = 'all', dailyOnly = false } = {}) {
  const safeLimit = Math.max(1, Math.min(50, Number.parseInt(limit ?? 10, 10) || 10));
  const safePeriod = VALID_PERIODS.includes(period) ? period : 'all';
  const safeDailyOnly = dailyOnly === true || dailyOnly === 'true' || dailyOnly === '1';
  return { limit: safeLimit, period: safePeriod, dailyOnly: safeDailyOnly };
}

/** Valida tipos y rangos estructurales de la petición de puntuación. */
export function validateScoreInput({ kills, durationMs, bonusPoints = 0, nickname, sector = 1 } = {}, { maxKills = 100000 } = {}) {
  if (!Number.isInteger(kills) || kills < 0 || kills > maxKills) {
    throw badRequest(`Las bajas deben ser un entero no negativo (máx. ${maxKills}).`, 'INVALID_KILLS');
  }
  if (!Number.isInteger(durationMs) || durationMs < 1000 || durationMs > MATCH_DURATION_MAX_MS) {
    throw badRequest('La duración de la partida no es válida.', 'INVALID_DURATION');
  }
  if (!Number.isInteger(bonusPoints) || bonusPoints < 0 || bonusPoints > kills * 250) {
    throw badRequest('Los puntos extra de combo no son válidos.', 'INVALID_BONUS_POINTS');
  }
  const parsedSector = sector === undefined || sector === null ? 1 : Number(sector);
  if (!Number.isInteger(parsedSector) || parsedSector < 1 || parsedSector > 10) {
    throw badRequest('El sector alcanzado debe estar entre 1 y 10.', 'INVALID_SECTOR');
  }

  let cleanNickname;
  if (nickname !== undefined && nickname !== null) {
    cleanNickname = normalizeNickname(nickname);
    if (!isValidNickname(cleanNickname)) {
      throw badRequest('El nickname debe tener entre 2 y 24 caracteres válidos (letras, números, espacios, _, -, .).', 'INVALID_NICKNAME');
    }
  }
  return { kills, durationMs, bonusPoints, parsedSector, cleanNickname };
}

/** Comprueba que las bajas, ritmo por segundo y progreso por sectores cuadren con una partida real. */
export function validateScorePlausibility(
  { kills, durationMs, parsedSector },
  { maxKills = 100000, maxPlausibleKills = 10000, maxKillsPerSecond = 3.5, baseKillBurst = 15 } = {}
) {
  const maxRunKills = Math.min(maxKills, maxPlausibleKills);
  if (kills > maxRunKills) {
    throw badRequest(`Las bajas enviadas (${kills}) superan el máximo verosímil de una partida (${maxRunKills}).`, 'IMPLAUSIBLE_SCORE');
  }
  const durationSeconds = durationMs / 1000;
  const maxForDuration = baseKillBurst + Math.ceil(durationSeconds * maxKillsPerSecond);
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

/** Filtra marcas de 0 pts y oculta userId/email antes de enviar filas al cliente. */
export function sanitizeRankingRows(rows, viewerUserId = null) {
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

/** Calcula la posición y distancia al siguiente puesto para el jugador conectado. */
export function computeViewerRank(filteredRows, viewerUserId) {
  if (!viewerUserId) return null;
  const idx = filteredRows.findIndex((row) => row.userId && row.userId === viewerUserId);
  if (idx === -1) return null;
  const current = filteredRows[idx];
  const above = idx > 0 ? filteredRows[idx - 1] : null;
  return {
    rank: idx + 1,
    totalRanked: filteredRows.length,
    points: current.points,
    nextRank: idx > 0 ? idx : null,
    pointsToNextRank: above ? Math.max(1, above.points - current.points + 1) : 0
  };
}
