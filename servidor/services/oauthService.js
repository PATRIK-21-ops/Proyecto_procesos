import { AppError } from '../utils/AppError.js';

/**
 * Servicio de autenticación externa mediante Google OAuth 2.0.
 * Encapsula la construcción de URLs de autorización y el intercambio código -> perfil
 * fuera de la capa de rutas HTTP.
 */
export class OAuthService {
  constructor({
    getConfig = () => ({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: process.env.GOOGLE_CALLBACK_URL || ''
    }),
    fetchImpl = fetch
  } = {}) {
    this.getConfig = getConfig;
    this.fetch = fetchImpl;
  }

  /** Construye la URL de autorización de Google si las credenciales OAuth están configuradas. */
  buildGoogleAuthorizationUrl({ state } = {}) {
    const { clientId, redirectUri } = this.getConfig();
    if (!clientId || !redirectUri) {
      return { configured: false, url: null };
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account'
    });
    if (typeof state === 'string' && state.length > 0) {
      params.set('state', state);
    }
    return {
      configured: true,
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
    };
  }

  /** Intercambia el código de Google por perfil y resuelve o crea la cuenta mediante `userService`. */
  async authenticateWithGoogleCode(code, userService) {
    const { clientId, clientSecret, redirectUri } = this.getConfig();
    const tokenResponse = await this.fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      })
    });

    if (!tokenResponse.ok) {
      throw new AppError(502, 'OAUTH_TOKEN_FAILED', `Error al obtener token de Google (${tokenResponse.status}).`);
    }
    const tokenData = await tokenResponse.json();

    const profileResponse = await this.fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    if (!profileResponse.ok) {
      throw new AppError(502, 'OAUTH_PROFILE_FAILED', `Error al obtener perfil de Google (${profileResponse.status}).`);
    }
    const profile = await profileResponse.json();
    if (profile.email_verified === false) {
      throw new AppError(403, 'OAUTH_EMAIL_UNVERIFIED', 'La cuenta de Google no tiene el correo verificado.');
    }
    return userService.loginWithGoogle({ email: profile.email });
  }
}
