import { api } from '../api/apiClient.js';
import { $, createCell, formatDate } from './dom.js';
import { uiState } from './state.js';

/** Renderizado de tablas de clasificación y filtro por periodo (Hoy / Semana / Histórico). */
export function renderLeaderboard(container, scores, { personal = false } = {}) {
  if (!container) return;
  container.replaceChildren();
  const visible = personal ? (scores || []) : (scores || []).filter((s) => (s.points ?? 0) > 0);
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'leaderboard-empty';
    empty.textContent = personal
      ? 'Aún no has registrado partidas. Entra en el sector y establece tu primera marca.'
      : 'Aún no hay puntuaciones (> 0 pts) en este periodo. ¡Sé el primero en marcar récord!';
    container.append(empty);
    return;
  }

  const table = document.createElement('table');
  table.className = 'leaderboard-table';
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  ['#', 'NICKNAME', 'SECTOR', 'PUNTOS', 'BAJAS', 'FECHA'].forEach((label) => {
    const th = document.createElement('th');
    th.textContent = label;
    headerRow.append(th);
  });
  thead.append(headerRow);

  const tbody = document.createElement('tbody');
  visible.forEach((score, index) => {
    const row = document.createElement('tr');
    if (score.isCurrentUser) row.classList.add('is-current-user');
    row.append(createCell(String(index + 1)));
    const fallbackName = personal ? (uiState.currentUser?.nickname || 'Slayer') : 'Slayer';
    const playerLabel = score.nickname || score.alias || fallbackName;
    row.append(createCell(score.isCurrentUser ? `${playerLabel} (TÚ)` : playerLabel));
    row.append(createCell(`S${String(score.sector || 1).padStart(2, '0')}`));
    row.append(createCell(String(score.points ?? 0), 'score'));
    row.append(createCell(String(score.kills ?? 0)));
    row.append(createCell(formatDate(score.createdAt)));
    tbody.append(row);
  });

  table.append(thead, tbody);
  container.append(table);
}

export function renderViewerRankBanner(el, viewerRank) {
  if (!el) return;
  if (!uiState.currentUser) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  if (!viewerRank) {
    el.textContent = `Aún no tienes marca positiva en este periodo como ${uiState.currentUser.nickname || 'Slayer'}.`;
    return;
  }
  if (viewerRank.rank === 1) {
    el.textContent = `🏆 Lideras el ranking en el puesto #1 con ${viewerRank.points} pts.`;
  } else {
    el.textContent = `Tu puesto actual: #${viewerRank.rank} (${viewerRank.points} pts) · Te faltan ${viewerRank.pointsToNextRank} pts para el puesto #${viewerRank.nextRank}.`;
  }
}

export async function loadTopScores(period = uiState.activeRankingPeriod) {
  uiState.activeRankingPeriod = ['day', 'week', 'all'].includes(period) ? period : 'all';
  document.querySelectorAll('[data-ranking-period]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.rankingPeriod === uiState.activeRankingPeriod);
  });
  try {
    const { scores, viewerRank } = await api.topScores(10, { period: uiState.activeRankingPeriod });
    renderLeaderboard($('#home-leaderboard'), scores);
    renderLeaderboard($('#ranking-leaderboard'), scores);
    renderViewerRankBanner($('#home-rank-status'), viewerRank);
    renderViewerRankBanner($('#ranking-viewer-status'), viewerRank);
  } catch { /* Portada visible aunque no haya API */ }
}

export function bindRankingControls() {
  for (const button of document.querySelectorAll('[data-ranking-period]')) {
    button.addEventListener('click', () => loadTopScores(button.dataset.rankingPeriod));
  }
}
