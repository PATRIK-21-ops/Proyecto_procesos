import { ApiError } from '../api/apiClient.js';

/** Utilidades compartidas de DOM, formato y notificaciones (capa de presentación). */
export const $ = (selector) => document.querySelector(selector);

let noticeTimer = null;

export function escapeText(value) {
  return String(value ?? '');
}

export function isReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

export function createCell(text, className = '') {
  const td = document.createElement('td');
  td.textContent = escapeText(text);
  if (className) td.className = className;
  return td;
}

export function formatDate(dateString) {
  if (!dateString) return '—';
  const date = new Date(dateString);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('es-ES');
}

export function formatPlayTime(ms) {
  const totalMinutes = Math.floor((ms || 0) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (totalMinutes > 0) return `${minutes} min`;
  return `${Math.floor((ms || 0) / 1000)} s`;
}

export function showNotice(message, type = '', timeout = 5000) {
  const notice = $('#notice');
  if (!notice) return;
  notice.textContent = message;
  notice.className = `notice${type ? ` ${type}` : ''}`;
  notice.classList.remove('hidden');
  clearTimeout(noticeTimer);
  if (timeout > 0) noticeTimer = setTimeout(() => notice.classList.add('hidden'), timeout);
}

export function hideNotice() {
  const notice = $('#notice');
  if (notice) notice.classList.add('hidden');
}

export function showApiError(error) {
  const isApiError = error?.name === 'ApiError' || error instanceof ApiError;
  const message = isApiError
    ? error.message
    : 'No se ha podido completar la operación. Revisa la conexión e inténtalo de nuevo.';
  if (!isApiError) console.error('Error nativo interceptado:', error);
  showNotice(message, 'error', 8000);
}
