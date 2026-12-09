import { api, ApiError } from '../api/apiClient.js';
import { $, showApiError } from './dom.js';
import { uiState, syncNicknameUI } from './state.js';
import { bindRouterControls, showView, startInitialRoute } from './router.js';
import { bindRankingControls, loadTopScores } from './rankingView.js';
import { bindHomeControls, enterHomeView, leaveHomeView, loadDailyChallengeHome, loadHomeStats } from './homeView.js';
import { bindProfileControls, renderProfile } from './profileView.js';
import { bindAdminControls, loadAdminUsers } from './adminView.js';
import { bindAuthControls, handleAuthUrlFeedback } from './authView.js';
import { bindGameControls, pauseGameOnLeave, prepareGameView, startDailyChallenge } from './gameView.js';
import { drawSlayerPortraits } from './gameOverlayView.js';

/**
 * Punto de entrada de la capa de presentación (`cliente/js/ui/main.js`).
 * Coordina la sesión actual y enlaza las vistas modulares sin ejecutar `fetch` directo.
 */
function setCurrentUser(user) {
  uiState.currentUser = user || null;
  uiState.profileLoadId += 1;
  uiState.activeMatchToken = null;
  uiState.activeDailyChallenge = null;

  syncNicknameUI(uiState.currentUser?.nickname || '');
  $('#nav-profile')?.classList.toggle('hidden', !uiState.currentUser);
  $('#nav-admin')?.classList.toggle('hidden', uiState.currentUser?.role !== 'admin');
  if ($('#home-play')) $('#home-play').textContent = '▶ DESPLEGAR SLAYER';

  document.querySelectorAll('[data-view="login"]').forEach((el) => {
    el.classList.toggle('hidden', uiState.currentUser !== null);
  });
  document.querySelectorAll('[data-view="register"]').forEach((el) => {
    el.classList.toggle('hidden', uiState.currentUser !== null);
  });
}

bindRouterControls({
  onLeaveGame: pauseGameOnLeave,
  onLeaveHome: leaveHomeView,
  onEnterView: (view) => {
    if (view === 'home') enterHomeView();
    if (view === 'lore') drawSlayerPortraits(performance.now());
    if (view === 'profile') renderProfile({ navigateTo: showView });
    if (view === 'admin') loadAdminUsers();
    if (view === 'home' || view === 'ranking') loadTopScores(uiState.activeRankingPeriod);
    if (view === 'game') prepareGameView();
  }
});

bindRankingControls();
bindHomeControls({ navigateTo: showView, onPlayDaily: () => startDailyChallenge({ navigateTo: showView }) });
bindProfileControls({ onSessionCleared: () => setCurrentUser(null), navigateTo: showView });
bindAdminControls();
bindAuthControls({ onAuthenticated: (user) => setCurrentUser(user), navigateTo: showView });
bindGameControls({ navigateTo: showView });

async function boot() {
  try {
    const { user } = await api.me();
    setCurrentUser(user);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) showApiError(error);
    setCurrentUser(null);
  }
  handleAuthUrlFeedback();
  startInitialRoute();
  await Promise.all([loadTopScores(uiState.activeRankingPeriod), loadHomeStats(), loadDailyChallengeHome()]);
}

boot();
