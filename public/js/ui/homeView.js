import { api } from '../api/apiClient.js';
import { $, isReducedMotion, showNotice } from './dom.js';
import { uiState } from './state.js';
import { renderBestiaryPortraits, startHeroGameplayDemo, stopHeroGameplayDemo } from './heroDemo.js';

let dailyCountdownTimer = null;

/** Gestiona la portada interactiva: hero 2.5D, estadísticas en vivo y desafío del día. */
export function renderHomeHeroVisual() {
  const demoCanvas = $('#hero-demo-canvas');
  const svgScene = $('#hero-svg-scene');
  const toggleBtn = $('#hero-demo-toggle');
  if (!demoCanvas || !svgScene) return;

  if (isReducedMotion()) {
    svgScene.querySelectorAll('animate').forEach((anim) => anim.remove());
  }

  if (uiState.activeView === 'home' && uiState.heroArtMode === 'demo') {
    demoCanvas.classList.remove('hidden');
    svgScene.classList.add('hidden');
    if (toggleBtn) toggleBtn.textContent = '🖼️ VER ARTE';
    startHeroGameplayDemo(demoCanvas, { reducedMotion: isReducedMotion() });
  } else {
    stopHeroGameplayDemo();
    demoCanvas.classList.add('hidden');
    svgScene.classList.remove('hidden');
    if (toggleBtn) toggleBtn.textContent = '▶ DEMO EN VIVO';
  }
}

export function enterHomeView() {
  renderHomeHeroVisual();
  renderBestiaryPortraits();
  loadHomeStats();
  loadDailyChallengeHome();
}

export function leaveHomeView() {
  stopHeroGameplayDemo();
}

export async function loadHomeStats() {
  try {
    const { stats } = await api.scoreStats();
    if (!stats) return;
    if ($('#stat-matches')) $('#stat-matches').textContent = String(stats.matchesPlayed ?? 0);
    if ($('#stat-kills')) $('#stat-kills').textContent = Number(stats.totalKills ?? 0).toLocaleString('es-ES');
    if ($('#stat-players')) $('#stat-players').textContent = String(stats.registeredPlayers ?? 0);
    if ($('#stat-sector')) $('#stat-sector').textContent = stats.maxSector > 0 ? `S${String(stats.maxSector).padStart(2, '0')}` : 'S01';
  } catch { /* Valores por defecto si no hay API */ }
}

function startDailyCountdown() {
  const update = () => {
    const el = $('#daily-countdown');
    if (!el) return;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Madrid',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(new Date());
    const val = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
    const elapsed = (val('hour') % 24) * 3600 + val('minute') * 60 + val('second');
    const rem = Math.max(0, 86400 - elapsed);
    const hh = String(Math.floor(rem / 3600)).padStart(2, '0');
    const mm = String(Math.floor((rem % 3600) / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');
    el.textContent = `⏱ Reinicia en ${hh}:${mm}:${ss}`;
  };
  update();
  if (!dailyCountdownTimer) {
    dailyCountdownTimer = setInterval(update, 1000);
  }
}

export async function loadDailyChallengeHome() {
  startDailyCountdown();
  try {
    const challenge = await api.challengeToday();
    if (challenge?.date && Number.isInteger(challenge?.seed)) {
      uiState.cachedDailyChallenge = challenge;
    }
    if ($('#daily-home-date') && challenge?.date) {
      $('#daily-home-date').textContent = `HOY · ${challenge.date}`;
    }
  } catch { /* ignore */ }

  const listEl = $('#home-daily-top3');
  if (!listEl) return;
  try {
    let { scores } = await api.topScores(3, { period: 'day', dailyOnly: true });
    if (!scores?.length) {
      ({ scores } = await api.topScores(3, { period: 'day' }));
    }
    listEl.replaceChildren();
    if (!scores?.length) {
      const li = document.createElement('li');
      li.className = 'daily-top3-item';
      const emptyLeft = document.createElement('span');
      emptyLeft.textContent = 'Aún sin marcas hoy';
      const emptyRight = document.createElement('span');
      emptyRight.textContent = '¡Sé el #1!';
      li.append(emptyLeft, emptyRight);
      listEl.append(li);
      return;
    }
    scores.slice(0, 3).forEach((s, idx) => {
      const li = document.createElement('li');
      li.className = 'daily-top3-item';
      const left = document.createElement('strong');
      left.textContent = `#${idx + 1} ${s.nickname || 'Slayer'} · S${String(s.sector || 1).padStart(2, '0')}`;
      const right = document.createElement('span');
      right.textContent = `${s.points} pts`;
      li.append(left, right);
      listEl.append(li);
    });
  } catch { /* fallback */ }
}

export function bindHomeControls({ navigateTo, onPlayDaily }) {
  $('#hero-demo-toggle')?.addEventListener('click', () => {
    uiState.heroArtMode = uiState.heroArtMode === 'demo' ? 'svg' : 'demo';
    renderHomeHeroVisual();
  });
  $('#home-daily-play')?.addEventListener('click', () => {
    if (!uiState.currentUser) {
      showNotice('Inicia sesión para competir en el Desafío de Hoy.', 'error');
      return navigateTo('login');
    }
    navigateTo('game');
    onPlayDaily();
  });
  $('#home-play')?.addEventListener('click', () => navigateTo(uiState.currentUser ? 'game' : 'login'));
}
