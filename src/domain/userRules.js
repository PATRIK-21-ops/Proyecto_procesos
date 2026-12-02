import { badRequest, forbidden, unauthorized } from '../utils/AppError.js';
import { isValidNickname, normalizeNickname } from '../utils/nickname.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normaliza direcciones de correo recortando espacios y pasando a minúsculas. */
export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/** Limpia URLs procedentes de variables de entorno evitando barras finales o formato markdown. */
export function cleanBaseUrl(rawUrl) {
  const str = String(rawUrl || 'https://hellfall-game.onrender.com').trim();
  const withoutMarkdown = str.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const match = withoutMarkdown.match(/https?:\/\/[^\s)\]]+/);
  return (match ? match[0] : 'https://hellfall-game.onrender.com').replace(/\/$/, '');
}

/** Comprueba si el dominio de un correo está permitido según `ALLOWED_DOMAINS`. */
export function verificarDominioEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) {
    const error = new Error('El campo email es obligatorio y debe contener @');
    error.statusCode = 400;
    throw error;
  }

  const partes = email.trim().split('@');
  if (partes.length !== 2 || !partes[0] || !partes[1]) {
    const error = new Error('Formato de email inválido');
    error.statusCode = 400;
    throw error;
  }

  const dominioEmail = partes[1].trim().toLowerCase();
  const rawAllowed = process.env.ALLOWED_DOMAINS || '';
  const dominiosPermitidos = rawAllowed
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  if (dominiosPermitidos.length === 0) return { permitido: true };
  return { permitido: dominiosPermitidos.includes(dominioEmail) };
}

/** Valida email, política de contraseña, nickname opcional y dominio al registrarse. */
export function validateRegistrationInput({ email, password, nickname: rawNickname }) {
  const normalizedEmail = normalizeEmail(email);
  const requestedNickname = rawNickname ? normalizeNickname(rawNickname) : '';
  if (requestedNickname && !isValidNickname(requestedNickname)) {
    throw badRequest('El nickname debe tener entre 2 y 24 caracteres válidos.', 'INVALID_NICKNAME');
  }
  if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
    throw badRequest('Introduce una dirección de correo válida.', 'INVALID_EMAIL');
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw badRequest('La contraseña debe tener al menos 8 caracteres.', 'WEAK_PASSWORD');
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw badRequest('La contraseña no puede superar 72 bytes.', 'PASSWORD_TOO_LONG');
  }
  if (!verificarDominioEmail(normalizedEmail).permitido) {
    throw forbidden('El dominio de correo no está permitido.', 'DOMAIN_NOT_ALLOWED');
  }
  return { normalizedEmail, requestedNickname };
}

/** Valida que el actor posea el rol administrador. */
export function assertAdminRole(actor) {
  if (!actor || actor.role !== 'admin') {
    throw forbidden('Esta operación requiere el rol de administrador.', 'ADMIN_REQUIRED');
  }
}

/** Valida permisos para eliminar cuentas: admin elimina cualquiera, usuario solo la suya. */
export function assertCanDeleteTarget(actor, target) {
  if (!actor) throw unauthorized();
  if (actor.role !== 'admin' && actor.id !== target.id) {
    throw forbidden('Un usuario normal solo puede eliminar su propia cuenta.', 'CANNOT_DELETE_OTHER_USER');
  }
}
