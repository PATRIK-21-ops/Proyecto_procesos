import { api } from '../api/apiClient.js';
import { $, hideNotice, showApiError, showNotice } from './dom.js';

/** Vistas y formularios de autenticación local, confirmación por correo y Google OAuth. */
function showRegisterBox(message, type = 'success') {
  const alertBox = $('#register-alert');
  if (!alertBox) return;
  alertBox.textContent = message;
  alertBox.className = `notice ${type}`;
  alertBox.classList.remove('hidden');
}

function hideRegisterBox() {
  const alertBox = $('#register-alert');
  if (alertBox) alertBox.classList.add('hidden');
}

export function handleAuthUrlFeedback() {
  const params = new URLSearchParams(window.location.search);
  const confirmed = params.get('confirmed');
  const oauth = params.get('oauth');
  const error = params.get('error');
  const terminalLine = $('#login-terminal-line');
  const errorMessages = {
    oauth_not_configured: 'El inicio de sesión con Google no está configurado en el servidor.',
    oauth_cancelled: 'Has cancelado el inicio de sesión con Google.',
    oauth_invalid_state: 'La verificación de seguridad de Google OAuth ha caducado. Inténtalo de nuevo.',
    oauth_email_unverified: 'Tu cuenta de Google debe tener el correo verificado para iniciar sesión.',
    oauth_token_failed: 'No se pudo verificar la credencial con Google. Inténtalo de nuevo.',
    oauth_profile_failed: 'No se pudo obtener tu perfil desde Google.',
    oauth_account_inactive: 'Tu cuenta está desactivada o ha sido eliminada.',
    oauth_server_error: 'Error interno al autenticar con Google.',
    invalid_confirmation_token: 'El enlace de activación no es válido o ha caducado.'
  };

  if (confirmed === 'success') {
    showNotice('¡Cuenta confirmada y activada con éxito! Ya puedes iniciar sesión.', 'success', 12000);
  } else if (oauth === 'success') {
    showNotice('Sesión iniciada correctamente con Google.', 'success', 8000);
  } else if (error) {
    showNotice(errorMessages[error] || 'No se pudo completar la autenticación.', 'error', 10000);
    if (terminalLine) terminalLine.textContent = `> ERROR: ${error.toUpperCase()}`;
  }

  if (confirmed || oauth || error) {
    window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.hash}`);
  }
}

export function bindAuthControls({ onAuthenticated, navigateTo }) {
  for (const oauthTrigger of document.querySelectorAll('[data-oauth="google"]')) {
    oauthTrigger.addEventListener('click', (event) => {
      event.preventDefault();
      api.startGoogleOAuth();
    });
  }

  $('#register-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideNotice();
    hideRegisterBox();

    const formElement = event.target;
    const form = new FormData(formElement);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    const passwordConfirm = String(form.get('passwordConfirm') || '');

    if (password !== passwordConfirm) {
      showRegisterBox('Las contraseñas no coinciden.', 'error');
      showNotice('Las contraseñas no coinciden.', 'error');
      return;
    }

    try {
      showNotice(`Enviando correo de verificación a ${email}...`, '', 10000);
      const result = await api.register({ email, password });

      if (result?.pendingConfirmation) {
        formElement.reset();
        const msg = `Se ha enviado un correo de verificación a ${email}. Revisa tu bandeja de entrada (y Spam) y pulsa en "ACTIVAR CUENTA".`;
        showRegisterBox(msg, 'success');
        showNotice(msg, 'success', 20000);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      formElement.reset();
      navigateTo('login');
      showNotice('Cuenta creada correctamente. Ya puedes iniciar sesión.', 'success');
    } catch (error) {
      showRegisterBox(error.message || 'Error al registrar la cuenta.', 'error');
      showApiError(error);
    }
  });

  $('#login-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideNotice();
    const formElement = event.target;
    const form = new FormData(formElement);

    try {
      await api.login({
        email: String(form.get('email') || ''),
        password: String(form.get('password') || '')
      });
      const { user } = await api.me();
      onAuthenticated(user);
      formElement.reset();
      showNotice('Logueado correctamente.', 'success');
      navigateTo('home');
    } catch (error) {
      if (error.code === 'INVALID_CREDENTIALS') {
        showNotice('Correo o contraseña incorrectos (o la cuenta ha sido eliminada).', 'error');
      } else {
        showApiError(error);
      }
    }
  });
}
