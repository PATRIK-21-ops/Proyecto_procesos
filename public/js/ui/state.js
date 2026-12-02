import { $, isReducedMotion } from './dom.js';

/** Estado compartido entre las vistas del portal SPA sin lógica de negocio. */
export const uiState = {
  activeView: 'home',
  activeLoreTab: 'origin',
  activeRankingPeriod: 'all',
  activeMatchToken: null,
  activeDailyChallenge: null,
  cachedDailyChallenge: null,
  pendingMatchResult: null,
  profileLoadId: 0,
  heroArtMode: isReducedMotion() ? 'svg' : 'demo',
  routeStack: [{ view: 'home', sub: '' }],
  currentUser: null,
  selectedGender: 'slayer'
};

/** Sincroniza el nickname visible en cabecera, perfil y pantallas de despliegue/puntuación. */
export function syncNicknameUI(nickname = '') {
  const clean = typeof nickname === 'string' ? nickname.trim() : '';
  if (uiState.currentUser && clean) uiState.currentUser.nickname = clean;

  if ($('#session-badge')) {
    $('#session-badge').textContent = uiState.currentUser
      ? (clean || uiState.currentUser.nickname || 'SLAYER')
      : 'INVITADO';
  }
  if ($('#profile-nickname-display')) {
    $('#profile-nickname-display').textContent = clean || uiState.currentUser?.nickname || 'SLAYER';
  }
  if ($('#profile-nickname-input') && clean) {
    $('#profile-nickname-input').value = clean;
  }
  if ($('#metal-nickname-input') && clean) {
    $('#metal-nickname-input').value = clean;
  }
  if ($('#score-nickname-input') && !uiState.pendingMatchResult?.saved && clean) {
    $('#score-nickname-input').value = clean;
  }
}
