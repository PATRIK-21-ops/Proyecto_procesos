import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { badRequest, unauthorized } from '../utils/AppError.js';

export const MATCH_DURATION_MAX_MS = 24 * 60 * 60 * 1000;
const MATCH_TOKEN_TTL_MS = MATCH_DURATION_MAX_MS + 60 * 1000;
const DURATION_SKEW_TOLERANCE_MS = 5000;
const MAX_USED_TOKEN_CACHE = 5000;

/**
 * Emite y valida tokens firmados (HMAC-SHA256) de sesión de partida de un solo uso.
 * Vincula cada envío de puntuación con el usuario, modo de juego y tiempo real en servidor.
 */
export class MatchSessionManager {
  constructor({ sessionSecret = null, now = () => Date.now() } = {}) {
    this.sessionSecret = sessionSecret;
    this.now = now;
    this.usedTokens = new Map();
  }

  _pruneExpired(nowMs) {
    for (const [jti, expiresAt] of this.usedTokens.entries()) {
      if (expiresAt <= nowMs) this.usedTokens.delete(jti);
    }
    while (this.usedTokens.size > MAX_USED_TOKEN_CACHE) {
      const oldestKey = this.usedTokens.keys().next().value;
      if (!oldestKey) break;
      this.usedTokens.delete(oldestKey);
    }
  }

  _sign(encodedPayload, secret) {
    return createHmac('sha256', secret).update(encodedPayload).digest();
  }

  issue(actor, { isDaily = false } = {}, overrideSecret = null) {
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
    const signature = this._sign(encoded, secret).toString('base64url');
    return {
      matchToken: `${encoded}.${signature}`,
      startedAt,
      expiresAt: startedAt + MATCH_TOKEN_TTL_MS
    };
  }

  verifyAndConsume(actor, matchToken, { durationMs, isDaily, overrideSecret = null }) {
    const secret = this.sessionSecret || overrideSecret;
    if (!secret || typeof matchToken !== 'string') {
      throw badRequest('El token de sesión de partida no es válido.', 'INVALID_MATCH_TOKEN');
    }
    const parts = matchToken.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw badRequest('El token de sesión de partida no tiene un formato válido.', 'INVALID_MATCH_TOKEN');
    }
    const [encoded, providedSig] = parts;
    const expectedDigest = this._sign(encoded, secret);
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

    this._pruneExpired(nowMs);
    if (this.usedTokens.has(payload.jti)) {
      throw badRequest('Esta sesión de partida ya fue utilizada para guardar una puntuación.', 'MATCH_TOKEN_REPLAYED');
    }
    if (Boolean(payload.isDaily) !== Boolean(isDaily)) {
      throw badRequest('El modo de partida no coincide con la sesión iniciada.', 'MATCH_MODE_MISMATCH');
    }

    const serverElapsedMs = Math.max(0, nowMs - payload.startedAt);
    if (durationMs > serverElapsedMs + DURATION_SKEW_TOLERANCE_MS) {
      throw badRequest('La duración declarada supera el tiempo real transcurrido desde el inicio de la partida.', 'IMPLAUSIBLE_SCORE');
    }

    this.usedTokens.set(payload.jti, payload.startedAt + MATCH_TOKEN_TTL_MS);
  }
}
