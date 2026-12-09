import { $, isReducedMotion, showNotice } from './dom.js';
import { uiState } from './state.js';

export const VIEWS = ['home', 'lore', 'guide', 'ranking', 'legal', 'login', 'register', 'game', 'profile', 'admin'];
export const LORE_TABS = {
  origin: { crumb: 'HELLFALL / UNIVERSO / EL ORIGEN DE SLAYER', label: 'El Origen de Slayer' },
  sectors: { crumb: 'HELLFALL / UNIVERSO / LOS DIEZ SECTORES', label: 'Los Diez Sectores' },
  threats: { crumb: 'HELLFALL / UNIVERSO / BESTIARIO Y ESCUDOS', label: 'Bestiario y Escudos' }
};
export const LEGAL_TABS = ['aviso', 'privacidad', 'cookies', 'contacto'];

let viewLifecycle = {};

/** Enrutador SPA por hash e historial (`pushState` / `popstate`) entre vistas de la aplicación. */
export function parseHashRoute(rawHash = window.location.hash) {
  const cleaned = String(rawHash || '').replace(/^#\/?/, '').trim().toLowerCase();
  if (!cleaned) return { view: 'home', sub: '' };
  const [rawView, rawSub = ''] = cleaned.split('/');
  const view = VIEWS.includes(rawView) ? rawView : 'home';
  let sub = '';
  if (view === 'lore') sub = LORE_TABS[rawSub] ? rawSub : 'origin';
  else if (view === 'legal' && LEGAL_TABS.includes(rawSub)) sub = rawSub;
  return { view, sub };
}

function updateNavHighlight(name) {
  document.querySelectorAll('.topbar-nav .nav-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.view === name);
  });
}

export function setLoreTab(tab = 'origin') {
  const nextTab = LORE_TABS[tab] ? tab : 'origin';
  uiState.activeLoreTab = nextTab;
  document.querySelectorAll('.lore-tab-btn').forEach((btn) => {
    const isSel = btn.dataset.loreTab === nextTab;
    btn.classList.toggle('active', isSel);
    btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
  });
  Object.keys(LORE_TABS).forEach((key) => {
    const panel = $(`#lore-panel-${key}`);
    if (panel) panel.classList.toggle('hidden', key !== nextTab);
  });
  const crumb = $('#lore-breadcrumb');
  if (crumb) crumb.textContent = LORE_TABS[nextTab].crumb;
}

export function showView(name, { sub = '', push = true, replace = false } = {}) {
  if (!VIEWS.includes(name)) name = 'home';
  if (name !== 'game') viewLifecycle.onLeaveGame?.();
  if (name !== 'home') viewLifecycle.onLeaveHome?.();

  if (name === 'game' && !uiState.currentUser) {
    showNotice('Inicia sesión o crea una cuenta para acceder al juego.', 'error');
    name = 'login';
    sub = '';
  }
  if (name === 'admin' && uiState.currentUser?.role !== 'admin') {
    showNotice('Esta sección está reservada al administrador.', 'error');
    name = 'home';
    sub = '';
  }

  const nextSub = name === 'lore'
    ? (LORE_TABS[sub] ? sub : (uiState.activeLoreTab || 'origin'))
    : (name === 'legal' && LEGAL_TABS.includes(sub) ? sub : '');
  const targetHash = `#${name}${nextSub ? `/${nextSub}` : ''}`;
  const sameRoute = uiState.activeView === name && (name !== 'lore' || uiState.activeLoreTab === nextSub);

  uiState.activeView = name;
  VIEWS.forEach((view) => $(`#view-${view}`)?.classList.toggle('hidden', view !== name));
  updateNavHighlight(name);

  if (name === 'lore') setLoreTab(nextSub);
  if (name === 'legal' && nextSub) {
    const targetCard = $(`#legal-${nextSub}`);
    if (targetCard) setTimeout(() => targetCard.scrollIntoView({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'start' }), 30);
  }
  viewLifecycle.onEnterView?.(name, nextSub);

  if (replace) {
    uiState.routeStack.splice(0, uiState.routeStack.length, { view: name, sub: nextSub });
    window.history.replaceState({ view: name, sub: nextSub }, document.title, targetHash);
  } else if (push && !sameRoute) {
    uiState.routeStack.push({ view: name, sub: nextSub });
    window.history.pushState({ view: name, sub: nextSub }, document.title, targetHash);
  }
  window.scrollTo({ top: 0, behavior: isReducedMotion() ? 'auto' : 'smooth' });
}

export function goBackInApp() {
  if (uiState.routeStack.length > 1) {
    uiState.routeStack.pop();
    const prev = uiState.routeStack[uiState.routeStack.length - 1] || { view: 'home', sub: '' };
    window.history.back();
    setTimeout(() => {
      if (uiState.activeView !== prev.view || (uiState.activeView === 'lore' && uiState.activeLoreTab !== prev.sub)) {
        showView(prev.view, { sub: prev.sub, push: false, replace: true });
      }
    }, 60);
  } else if (uiState.activeView !== 'home') {
    showView('home', { push: true });
  }
}

export function bindRouterControls(lifecycle = {}) {
  viewLifecycle = lifecycle;
  for (const button of document.querySelectorAll('[data-view]')) {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      const targetView = button.dataset.view;
      const sub = button.dataset.legalTab || button.dataset.loreTab || (targetView === 'lore' ? uiState.activeLoreTab : '');
      showView(targetView, { sub });
    });
  }
  for (const button of document.querySelectorAll('[data-lore-tab]')) {
    button.addEventListener('click', () => {
      if (button.hasAttribute('data-view')) return;
      showView('lore', { sub: button.dataset.loreTab || 'origin' });
    });
  }
  for (const button of document.querySelectorAll('.back-nav-btn')) {
    button.addEventListener('click', () => goBackInApp());
  }
  window.addEventListener('popstate', (event) => {
    const fromState = event.state && typeof event.state.view === 'string' ? event.state : parseHashRoute();
    if (uiState.routeStack.length > 1) uiState.routeStack.pop();
    showView(fromState.view, { sub: fromState.sub, push: false });
  });
}

export function startInitialRoute() {
  const initialRoute = parseHashRoute();
  if (initialRoute.view !== 'home') {
    window.history.replaceState({ view: 'home', sub: '' }, document.title, '#home');
    uiState.routeStack.splice(0, uiState.routeStack.length, { view: 'home', sub: '' });
    showView(initialRoute.view, { sub: initialRoute.sub, push: true });
  } else {
    showView('home', { push: false, replace: true });
  }
}
