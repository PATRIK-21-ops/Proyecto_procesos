import { Router } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { csrfProtection, issueCsrfToken } from '../middleware/csrf.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { publicUser } from '../utils/publicUser.js';
import { AppError } from '../utils/AppError.js';
import { OAuthService } from '../services/oauthService.js';

function regenerateSession(req) {
  return new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session || typeof req.session.save !== 'function') return resolve();
    req.session.save((error) => error ? reject(error) : resolve());
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session) return resolve();
    req.session.destroy((error) => error ? reject(error) : resolve());
  });
}

async function startAuthenticatedSession(req, userId) {
  await regenerateSession(req);
  req.session.userId = userId;
  req.session.csrfToken = randomBytes(32).toString('hex');
  await saveSession(req);
  return req.session.csrfToken;
}

function sameState(expected, received) {
  if (typeof expected !== 'string' || typeof received !== 'string' || !expected || !received) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

const OAUTH_ERROR_REDIRECTS = {
  OAUTH_TOKEN_FAILED: 'oauth_token_failed',
  OAUTH_PROFILE_FAILED: 'oauth_profile_failed',
  OAUTH_EMAIL_UNVERIFIED: 'oauth_email_unverified',
  ACCOUNT_NOT_ACTIVE: 'oauth_account_inactive'
};

/**
 * Rutas HTTP de autenticación, sesión, confirmación por correo y OAuth 2.0.
 * Solo lee parámetros HTTP, delega en la capa de servicios y devuelve la respuesta.
 */
export function authRoutes({ userService, oauthService = null, logger, cookieName = 'hellfall.sid' }) {
  const router = Router();
  const authenticated = requireAuth(userService);
  const oauth = oauthService || new OAuthService();

  router.get('/csrf', (req, res) => {
    res.json({ csrfToken: issueCsrfToken(req.session) });
  });

  router.post('/register', csrfProtection, asyncHandler(async (req, res) => {
    const result = await userService.register(req.body || {});
    if (result?.pendingConfirmation) {
      logger.info({ event: 'auth.register.pending', email: result.email }, 'Registro pendiente de confirmación por correo');
      return res.status(202).json({
        pendingConfirmation: true,
        email: result.email,
        message: result.message
      });
    }
    logger.info({ event: 'user.registered', userId: result.id }, 'Nuevo usuario registrado');
    res.status(201).json({ user: publicUser(result), message: 'Cuenta creada. Ya puedes iniciar sesión.' });
  }));

  router.get('/confirm', asyncHandler(async (req, res) => {
    try {
      const user = await userService.confirmEmailToken(String(req.query.token || ''));
      await startAuthenticatedSession(req, user.id);
      logger.info({ event: 'auth.confirm.success', userId: user.id }, 'Cuenta activada correctamente');
      return res.redirect('/?confirmed=success');
    } catch (err) {
      logger.warn({ event: 'auth.confirm.failed', reason: err.message }, 'Fallo al procesar token de confirmación');
      return res.redirect('/?error=invalid_confirmation_token');
    }
  }));

  router.post('/login', csrfProtection, asyncHandler(async (req, res) => {
    let user;
    try {
      user = await userService.authenticate(req.body || {});
    } catch (error) {
      logger.warn(
        {
          event: 'auth.login.failure',
          email: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined,
          code: error.code || 'LOGIN_FAILED'
        },
        'Intento de inicio de sesión fallido'
      );
      throw error;
    }
    const csrfToken = await startAuthenticatedSession(req, user.id);
    logger.info({ event: 'auth.login.success', userId: user.id }, 'Inicio de sesión correcto');
    res.json({ user: publicUser(user), csrfToken });
  }));

  router.get('/google', asyncHandler(async (req, res) => {
    const state = randomBytes(24).toString('hex');
    const auth = oauth.buildGoogleAuthorizationUrl({ state });
    if (!auth.configured) {
      logger.warn({ event: 'auth.oauth.misconfigured' }, 'OAuth de Google no configurado');
      return res.redirect('/?error=oauth_not_configured');
    }
    if (req.session) {
      req.session.oauthState = state;
      await saveSession(req);
    }
    return res.redirect(auth.url);
  }));

  router.get('/google/callback', asyncHandler(async (req, res) => {
    const { code, error, state } = req.query;
    const expectedState = req.session?.oauthState;
    if (req.session) delete req.session.oauthState;

    if (error || !code) {
      logger.warn({ event: 'auth.oauth.cancelled', error }, 'Inicio de sesión con Google cancelado');
      return res.redirect('/?error=oauth_cancelled');
    }
    if (!sameState(expectedState, typeof state === 'string' ? state : '')) {
      logger.warn({ event: 'auth.oauth.invalid_state' }, 'Parámetro state OAuth inválido o ausente');
      return res.redirect('/?error=oauth_invalid_state');
    }
    try {
      const user = await oauth.authenticateWithGoogleCode(code, userService);
      await startAuthenticatedSession(req, user.id);
      logger.info({ event: 'auth.oauth.success', userId: user.id }, 'Inicio de sesión con Google correcto');
      return res.redirect('/?oauth=success');
    } catch (err) {
      logger.error({ event: 'auth.oauth.error', err }, 'Error en autenticación con Google');
      return res.redirect(`/?error=${OAUTH_ERROR_REDIRECTS[err?.code] || 'oauth_server_error'}`);
    }
  }));

  router.get('/me', authenticated, (req, res) => {
    const token = req.session.csrfToken || issueCsrfToken(req.session);
    res.json({ user: publicUser(req.currentUser), csrfToken: token });
  });

  router.post('/logout', csrfProtection, asyncHandler(async (req, res) => {
    const userId = req.session?.userId;
    await destroySession(req);
    res.clearCookie(cookieName, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });
    if (userId) logger.info({ event: 'auth.logout', userId }, 'Sesión cerrada');
    res.status(200).json({ loggedOut: true });
  }));

  router.use((error, req, res, next) => {
    if (error instanceof AppError) return next(error);
    logger.error({ event: 'auth.failure', err: error }, 'Error en autenticación');
    return next(error);
  });

  return router;
}
