import { api } from '../api/apiClient.js';
import { HellfallGame, globalDoomMusic } from '../game/game.js';
import { CHARACTERS } from '../game/portrait.js';
import { $, showApiError, showNotice } from './dom.js';
import { uiState, syncNicknameUI } from './state.js';
import { loadTopScores } from './rankingView.js';
import { loadDailyChallengeHome, loadHomeStats } from './homeView.js';
import { handleNicknameUpdate } from './profileView.js';
import { renderCombatReport, startMetalMenuEffects, stopMetalMenuEffects } from './gameOverlayView.js';

let game = null;

/** Coordina el ciclo de vida del motor Canvas, sesión de partida y envío de puntuaciones. */
export function pauseGameOnLeave() {
  stopMetalMenuEffects();
  if (game?.running && !game.paused && !game.finished) game.pause();
  if (game?.isFullscreenActive?.()) game.exitFullscreenClean();
  globalDoomMusic.setPaused(true);
}

export function showMetalMenu() {
  globalDoomMusic.stopMatch();
  if (game?.isFullscreenActive?.()) game.exitFullscreenClean();
  uiState.pendingMatchResult = null;
  uiState.activeMatchToken = null;
  uiState.activeDailyChallenge = null;
  syncNicknameUI(uiState.currentUser?.nickname || '');

  $('#game-status').textContent = 'SLAYER READY';
  $('#game-status-text').textContent = `Slayer listo: ${uiState.currentUser?.nickname || 'SLAYER'}`;
  $('#game-message').textContent = 'Pulsa INICIAR PARTIDA cuando quieras desplegarte.';
  if ($('#metal-menu')) $('#metal-menu').classList.remove('hidden');
  if ($('#briefing-box')) $('#briefing-box').classList.add('hidden');
  if ($('#combat-report')) $('#combat-report').classList.add('hidden');
  $('#game-overlay').classList.remove('hidden');
  startMetalMenuEffects();
}

export function prepareGameView() {
  showMetalMenu();
}

function renderFinishOverlay(result, charMeta) {
  $('#game-overlay').classList.remove('hidden');
  if ($('#metal-menu')) $('#metal-menu').classList.add('hidden');
  if ($('#briefing-box')) $('#briefing-box').classList.remove('hidden');
  if ($('#back-to-metal-menu')) $('#back-to-metal-menu').classList.remove('hidden');
  $('#start-game').textContent = 'VOLVER A JUGAR';
  $('#game-status-text').textContent = result.won ? 'Sector despejado' : 'MUERTO — Agente caído';

  const bonus = result.bonusPoints || 0;
  const points = result.points ?? (result.kills * 100 + bonus);
  const medalNames = (result.medals || []).map((m) => m.name).join(' · ');
  const slayerName = uiState.currentUser?.nickname || result.characterName || charMeta.callsign;

  if ($('#overlay-eyebrow')) {
    $('#overlay-eyebrow').textContent = result.won
      ? `${slayerName} // 10 SECTORES CONQUISTADOS`
      : `${slayerName} // CAÍDO EN COMBATE`;
  }
  if ($('#overlay-title')) {
    $('#overlay-title').innerHTML = result.won ? '¡VICTORIA <span>INFERNAL!</span>' : '<span>MUERTO</span>';
  }
  if ($('#overlay-desc')) {
    $('#overlay-desc').textContent = result.won
      ? `${slayerName} ha sobrevivido al infierno con ${points} puntos y ${result.kills} bajas.`
      : `${slayerName} cayó en el Sector ${result.level || 1}. Bajas: ${result.kills} · Puntos: ${points}.`;
  }
  renderCombatReport(result);
  $('#game-message').textContent = `Bajas: ${result.kills} · Puntos: ${points}${bonus > 0 ? ` (bonus combo: +${bonus})` : ''}${medalNames ? ` · Títulos: ${medalNames}` : ''}.`;
  $('#game-status').textContent = result.won ? 'CLEAR' : 'MUERTO';

  uiState.pendingMatchResult = {
    kills: result.kills,
    bonusPoints: bonus,
    durationMs: result.durationMs,
    sector: result.level || 1,
    dailyChallenge: uiState.activeDailyChallenge,
    matchToken: uiState.activeMatchToken,
    saved: false
  };
  uiState.activeMatchToken = null;

  const nickInput = $('#score-nickname-input');
  const saveBtn = $('#save-score-btn');
  const feedback = $('#score-save-feedback');
  if (nickInput) {
    nickInput.disabled = false;
    nickInput.value = uiState.currentUser?.nickname || '';
    nickInput.focus();
    nickInput.select();
  }
  if (saveBtn) {
    saveBtn.disabled = false;
    saveBtn.textContent = '💾 GUARDAR PUNTUACIÓN';
  }
  if (feedback) {
    feedback.className = 'score-save-feedback';
    feedback.textContent = 'Introduce o modifica tu nickname para registrar esta partida en la base de datos.';
  }
}

export async function startGame({ challenge = null, navigateTo = null } = {}) {
  if (!uiState.currentUser) return navigateTo?.('login');
  const typedNick = $('#metal-nickname-input')?.value?.trim();
  if (typedNick && typedNick !== uiState.currentUser.nickname) {
    try {
      const updated = await api.updateNickname(typedNick);
      syncNicknameUI(updated.user?.nickname || typedNick);
    } catch (error) {
      showApiError(error);
      return;
    }
  }

  let matchSession;
  try {
    matchSession = await api.startMatchSession({ isDaily: Boolean(challenge) });
  } catch (error) {
    showApiError(error);
    return;
  }

  stopMetalMenuEffects();
  uiState.pendingMatchResult = null;
  uiState.activeMatchToken = matchSession?.matchToken || null;
  uiState.activeDailyChallenge = challenge ? { date: challenge.date, seed: challenge.seed } : null;

  $('#game-overlay').classList.add('hidden');
  if ($('#metal-menu')) $('#metal-menu').classList.add('hidden');
  if ($('#briefing-box')) $('#briefing-box').classList.add('hidden');
  if ($('#combat-report')) $('#combat-report').classList.add('hidden');

  const charMeta = CHARACTERS.slayer || CHARACTERS.male;
  const activeNick = uiState.currentUser.nickname || charMeta.callsign;
  $('#game-status').textContent = 'IN PROGRESS';
  $('#game-status-text').textContent = `${activeNick} desplegado`;
  $('#game-message').textContent = 'Elimina a los hostiles. Haz clic en el juego para capturar el ratón.';

  if (!game) {
    game = new HellfallGame($('#game-canvas'), {
      onStatus: (status) => {
        $('#game-status').textContent = status.toUpperCase();
        $('#game-status-text').textContent = status;
      },
      onQuit: () => showMetalMenu(),
      onFinish: (result) => renderFinishOverlay(result, charMeta)
    });
  }
  if (challenge) {
    $('#game-status-text').textContent = `${activeNick} desplegado // DESAFÍO DIARIO ${challenge.date}`;
    $('#game-message').textContent = `Desafío diario del ${challenge.date}: mismos sectores para todos hoy.`;
  }
  game.start({ character: uiState.selectedGender, seed: challenge ? challenge.seed : null });
}

function getMadridDateStr() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const val = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${val('year')}-${val('month')}-${val('day')}`;
}

export async function startDailyChallenge({ navigateTo = null } = {}) {
  if (!uiState.currentUser) return navigateTo?.('login');
  if (uiState.cachedDailyChallenge?.date && uiState.cachedDailyChallenge.date === getMadridDateStr()) {
    startGame({ challenge: uiState.cachedDailyChallenge, navigateTo });
    return;
  }
  try {
    const challenge = await api.challengeToday();
    uiState.cachedDailyChallenge = challenge;
    startGame({ challenge, navigateTo });
  } catch (error) {
    showApiError(error);
  }
}

export function bindGameControls({ navigateTo }) {
  $('#metal-start-btn')?.addEventListener('click', () => startGame({ navigateTo }));
  $('#metal-daily-btn')?.addEventListener('click', () => startDailyChallenge({ navigateTo }));
  $('#back-to-metal-menu')?.addEventListener('click', showMetalMenu);
  $('#start-game')?.addEventListener('click', () => startGame({ navigateTo }));
  $('#start-daily')?.addEventListener('click', () => startDailyChallenge({ navigateTo }));

  $('#metal-nickname-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    await handleNicknameUpdate($('#metal-nickname-input')?.value);
  });

  $('#score-submit-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const pending = uiState.pendingMatchResult;
    if (!pending || pending.saved) return;
    const nickInput = $('#score-nickname-input');
    const saveBtn = $('#save-score-btn');
    const feedback = $('#score-save-feedback');
    const nickname = String(nickInput?.value || '').trim();
    if (nickname.length < 2) {
      if (feedback) {
        feedback.className = 'score-save-feedback error';
        feedback.textContent = 'Introduce un nickname de al menos 2 caracteres.';
      }
      return;
    }
    if (saveBtn) saveBtn.disabled = true;
    try {
      const saved = await api.submitScore({
        kills: pending.kills,
        bonusPoints: pending.bonusPoints,
        durationMs: pending.durationMs,
        sector: pending.sector || 1,
        dailyChallenge: pending.dailyChallenge || null,
        matchToken: pending.matchToken,
        nickname
      });
      pending.saved = true;
      const savedNick = saved.score?.nickname || nickname;
      syncNicknameUI(savedNick);
      if (nickInput) nickInput.disabled = true;
      if (saveBtn) saveBtn.textContent = '✓ GUARDADA';
      if (feedback) {
        feedback.className = 'score-save-feedback saved';
        feedback.textContent = `✓ Puntuación (${saved.score.points} pts) guardada como ${savedNick}.`;
      }
      showNotice(`Puntuación guardada como ${savedNick}: ${saved.score.points} pts.`, 'success');
      await Promise.all([loadTopScores(uiState.activeRankingPeriod), loadHomeStats(), loadDailyChallengeHome()]);
    } catch (error) {
      if (saveBtn) saveBtn.disabled = false;
      if (feedback) {
        feedback.className = 'score-save-feedback error';
        feedback.textContent = error.message || 'No se pudo guardar la puntuación.';
      }
      showApiError(error);
    }
  });
}
