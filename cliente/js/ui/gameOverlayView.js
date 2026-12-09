import { DoomFireEffect } from '../game/fireMenu.js';
import { CHARACTERS, drawCharacterFace } from '../game/portrait.js';
import { $ } from './dom.js';

let fireEffect = null;
let portraitFrameId = null;

/** Renderizado de retratos animados, fuego del menú de despliegue e informe post-combate. */
export function renderCombatReport(result) {
  const container = $('#combat-report');
  if (!container) return;
  container.replaceChildren();

  const bonus = result.bonusPoints || 0;
  const points = result.points ?? (result.kills * 100 + bonus);
  const stats = result.runStats || {};
  const medals = Array.isArray(result.medals) ? result.medals : [];

  const statsGrid = document.createElement('div');
  statsGrid.className = 'combat-stats-row';
  const statItems = [
    { label: 'SLAYER', value: (result.characterName || CHARACTERS.slayer?.name || 'SLAYER').toUpperCase() },
    { label: 'PUNTOS', value: String(points) },
    { label: 'BAJAS', value: String(result.kills ?? 0) },
    { label: 'SECTOR / JEFES', value: `${result.level || 1}/10 (${stats.bossKills || 0}J)` },
    { label: 'SECRETOS', value: `${stats.secretsFound || 0}/${stats.secretsTotal || 1}` }
  ];
  statItems.forEach((st) => {
    const cell = document.createElement('div');
    cell.className = 'combat-stat-chip';
    const small = document.createElement('span');
    small.textContent = st.label;
    const strong = document.createElement('strong');
    strong.textContent = st.value;
    cell.append(small, strong);
    statsGrid.append(cell);
  });
  container.append(statsGrid);

  if (medals.length > 0) {
    const title = document.createElement('p');
    title.className = 'medal-heading';
    title.textContent = 'MEDALLAS Y TÍTULOS DE COMBATE';
    container.append(title);

    const grid = document.createElement('div');
    grid.className = 'medal-grid';
    medals.forEach((m) => {
      const badge = document.createElement('div');
      badge.className = 'medal-badge';
      if (m.color) badge.style.borderColor = m.color;
      const name = document.createElement('strong');
      name.textContent = `${m.icon || '★'} ${m.name}`;
      if (m.color) name.style.color = m.color;
      const desc = document.createElement('small');
      desc.textContent = m.desc || '';
      badge.append(name, desc);
      grid.append(badge);
    });
    container.append(grid);
  }

  container.classList.remove('hidden');
}

export function stopMetalMenuEffects() {
  if (fireEffect) fireEffect.stop();
  if (portraitFrameId) {
    cancelAnimationFrame(portraitFrameId);
    portraitFrameId = null;
  }
}

export function drawSlayerPortraits(now = performance.now()) {
  document.querySelectorAll('[data-portrait="slayer"], .char-portrait-canvas').forEach((cv) => {
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const scaleX = cv.width / 32;
    const scaleY = cv.height / 30;
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.scale(scaleX, scaleY);
    drawCharacterFace(ctx, 0, 0, {
      hp: 100,
      isHit: false,
      isGrin: Math.floor(now / 1600) % 4 === 0,
      isFiring: false,
      lookDir: ((Math.floor(now / 1200) % 3) - 1),
      now
    });
    ctx.restore();
  });
}

export function startMetalMenuEffects() {
  stopMetalMenuEffects();
  const fireCanvas = $('#metal-fire-canvas');
  if (fireCanvas) {
    if (!fireEffect || fireEffect.canvas !== fireCanvas) {
      fireEffect = new DoomFireEffect(fireCanvas);
    }
    fireEffect.start();
  }

  const renderPortraits = (now) => {
    const metalMenu = $('#metal-menu');
    if (!metalMenu || metalMenu.classList.contains('hidden')) {
      portraitFrameId = null;
      return;
    }
    drawSlayerPortraits(now);
    portraitFrameId = requestAnimationFrame(renderPortraits);
  };
  portraitFrameId = requestAnimationFrame(renderPortraits);
}
