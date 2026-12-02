/**
 * Reglas puras del calendario de juego (zona horaria Europe/Madrid) y cálculo de rachas.
 */
export const MADRID_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const DAY_MS = 86_400 * 1000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Convierte una fecha 'YYYY-MM-DD' en número entero de días UTC tras validar el calendario real.
 * Devuelve null para formatos inválidos o fechas imposibles (p. ej. '2026-02-31').
 */
export function parseMadridDayNumber(day) {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return null;
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return Math.round(date.getTime() / DAY_MS);
}

/** Formatea una fecha Date como 'YYYY-MM-DD' en horario de España. */
export function formatMadridDay(date = new Date()) {
  return MADRID_DATE_FMT.format(date);
}

/**
 * Calcula las rachas de días jugados a partir de fechas de calendario 'YYYY-MM-DD' (hora de España).
 * - bestStreak: secuencia más larga de días consecutivos en todo el historial.
 * - currentStreak: racha activa al día `today` (sigue viva si se jugó hoy o ayer).
 */
export function computePlayStreaks(days, today) {
  const uniqueDays = [...new Set((days || []).map(parseMadridDayNumber).filter((n) => n !== null))].sort((a, b) => a - b);
  if (!uniqueDays.length) return { currentStreak: 0, bestStreak: 0 };

  let bestStreak = 1;
  let currentRun = 1;
  for (let i = 1; i < uniqueDays.length; i += 1) {
    currentRun = uniqueDays[i] - uniqueDays[i - 1] === 1 ? currentRun + 1 : 1;
    bestStreak = Math.max(bestStreak, currentRun);
  }

  const todayNumber = parseMadridDayNumber(today);
  const lastPlayedDay = uniqueDays[uniqueDays.length - 1];
  const isAlive = todayNumber !== null && (todayNumber - lastPlayedDay === 0 || todayNumber - lastPlayedDay === 1);
  return { currentStreak: isAlive ? currentRun : 0, bestStreak };
}
