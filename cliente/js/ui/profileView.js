import { api } from '../api/apiClient.js';
import { $, formatDate, formatPlayTime, showApiError, showNotice } from './dom.js';
import { uiState, syncNicknameUI } from './state.js';
import { loadTopScores, renderLeaderboard } from './rankingView.js';

/** Vista Mi Cuenta: identidad, historial personal, gráfica MI PROGRESIÓN y bajas. */
export function resetProfileStats() {
  const grid = $('#profile-stats-grid');
  const trend = $('#profile-trend');
  const streakTag = $('#profile-streak-tag');
  if (grid) grid.replaceChildren();
  if (trend) {
    trend.replaceChildren();
    trend.classList.add('leaderboard-empty');
    trend.textContent = 'Cargando progresión…';
  }
  if (streakTag) streakTag.textContent = 'RACHA — DÍAS';
}

export function renderProfileStats(stats = {}) {
  const grid = $('#profile-stats-grid');
  const trend = $('#profile-trend');
  const streakTag = $('#profile-streak-tag');
  if (!grid || !trend) return;
  const current = stats.currentStreak || 0;
  if (streakTag) streakTag.textContent = `RACHA ${current} ${current === 1 ? 'DÍA' : 'DÍAS'}`;

  const items = [
    ['PARTIDAS', stats.matchesPlayed || 0],
    ['BAJAS TOTALES', stats.totalKills || 0],
    ['MEJOR PUNTUACIÓN', `${stats.bestPoints || 0} PTS`],
    ['MEDIA / PARTIDA', `${stats.averagePoints || 0} PTS`],
    ['SECTOR MÁXIMO', stats.maxSector ? `S${String(stats.maxSector).padStart(2, '0')}` : '—'],
    ['TIEMPO EN COMBATE', formatPlayTime(stats.totalDurationMs)],
    ['DESAFÍOS DIARIOS', stats.dailyMatches || 0],
    ['MEJOR RACHA', `${stats.bestStreak || 0} ${(stats.bestStreak || 0) === 1 ? 'DÍA' : 'DÍAS'}`]
  ];
  grid.replaceChildren(
    ...items.map(([label, value]) => {
      const chip = document.createElement('div');
      chip.className = 'profile-stat-chip';
      const span = document.createElement('span');
      span.textContent = label;
      const strong = document.createElement('strong');
      strong.textContent = String(value);
      chip.append(span, strong);
      return chip;
    })
  );

  const recent = Array.isArray(stats.recent) ? stats.recent : [];
  trend.replaceChildren();
  if (!recent.length) {
    trend.classList.add('leaderboard-empty');
    trend.textContent = 'Juega una partida para ver tu progresión.';
    return;
  }
  trend.classList.remove('leaderboard-empty');
  const maxPoints = Math.max(1, ...recent.map((r) => r.points || 0));
  recent.forEach((match) => {
    const col = document.createElement('div');
    col.className = `profile-trend-col${match.isDaily ? ' is-daily' : ''}`;
    col.title = `${match.points || 0} pts · ${match.kills || 0} bajas · S${String(match.sector || 1).padStart(2, '0')} · ${formatDate(match.createdAt)}${match.isDaily ? ' · Desafío diario' : ''}`;
    const value = document.createElement('small');
    value.textContent = String(match.points || 0);
    const bar = document.createElement('div');
    bar.className = 'profile-trend-bar';
    bar.style.height = `${Math.max(4, Math.round(((match.points || 0) / maxPoints) * 100))}%`;
    col.append(value, bar);
    trend.append(col);
  });
}

export async function renderProfile({ navigateTo } = {}) {
  if (!uiState.currentUser) return navigateTo?.('login');
  const loadId = ++uiState.profileLoadId;
  const userId = uiState.currentUser.id;
  const isCurrentLoad = () => loadId === uiState.profileLoadId && uiState.currentUser?.id === userId;

  resetProfileStats();
  syncNicknameUI(uiState.currentUser.nickname || '');
  $('#profile-email').textContent = uiState.currentUser.email;
  $('#profile-role').textContent = uiState.currentUser.role.toUpperCase();
  $('#profile-role-text').textContent = uiState.currentUser.role.toUpperCase();
  $('#profile-status').textContent = uiState.currentUser.status.toUpperCase();
  $('#profile-created').textContent = formatDate(uiState.currentUser.createdAt);

  try {
    const { scores } = await api.myScores();
    if (!isCurrentLoad()) return;
    renderLeaderboard($('#profile-leaderboard'), scores, { personal: true });
    const best = scores.reduce((max, score) => Math.max(max, score.points || 0), 0);
    $('#personal-best').textContent = `${best} PTS`;
  } catch (error) {
    if (isCurrentLoad()) showApiError(error);
  }

  try {
    const { stats } = await api.myStats();
    if (!isCurrentLoad()) return;
    renderProfileStats(stats);
  } catch (error) {
    if (isCurrentLoad()) showApiError(error);
  }
}

export async function handleNicknameUpdate(rawValue) {
  const clean = String(rawValue || '').trim();
  try {
    const res = await api.updateNickname(clean);
    syncNicknameUI(res.user?.nickname || clean);
    showNotice(`Nickname actualizado: ${res.user?.nickname || clean}`, 'success');
    await loadTopScores();
  } catch (error) {
    showApiError(error);
  }
}

export function bindProfileControls({ onSessionCleared, navigateTo }) {
  $('#nav-profile')?.addEventListener('click', () => navigateTo('profile'));
  $('#nav-admin')?.addEventListener('click', () => navigateTo('admin'));

  $('#profile-nickname-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    await handleNicknameUpdate($('#profile-nickname-input')?.value);
    if (uiState.activeView === 'profile') await renderProfile({ navigateTo });
  });

  $('#logout-button')?.addEventListener('click', async () => {
    try {
      await api.logout();
      onSessionCleared();
      navigateTo('home');
      showNotice('Has cerrado sesión.', 'success');
    } catch (error) {
      showApiError(error);
    }
  });

  $('#delete-account-button')?.addEventListener('click', async () => {
    if (!uiState.currentUser || !window.confirm('¿Seguro que quieres eliminar tu cuenta? No podrás volver a iniciar sesión con ella.')) return;
    try {
      const result = await api.deleteUser(uiState.currentUser.id);
      if (result.deletedCurrentUser) {
        onSessionCleared();
        navigateTo('home');
        showNotice('Tu cuenta ha sido eliminada.', 'success');
      }
    } catch (error) {
      showApiError(error);
    }
  });
}
