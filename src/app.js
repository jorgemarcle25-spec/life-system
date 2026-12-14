import { createStore } from './core/store.js';
import { today as todayISO } from './core/dates.js';
import * as E from './core/engine.js';
import { h, icon, toast, haptic, setHaptics, closeTopSheet, hasOpenSheet, fmtNum } from './ui/dom.js';
import { setAnimations, xpFloat, celebrate } from './ui/fx.js';
import { enableDrag } from './ui/components.js';
import { openTaskEditor } from './ui/taskEditor.js';
import { homeView } from './ui/views/home.js';
import { agendaView } from './ui/views/agenda.js';
import { goalsView } from './ui/views/goals.js';
import { progressView } from './ui/views/progress.js';
import { profileView } from './ui/views/profile.js';

const TABS = [
  { id: 'home', label: 'Inicio', icon: 'home', view: homeView },
  { id: 'agenda', label: 'Agenda', icon: 'calendar', view: agendaView },
  { id: 'goals', label: 'Objetivos', icon: 'target', view: goalsView },
  { id: 'progress', label: 'Progreso', icon: 'chart', view: progressView },
  { id: 'profile', label: 'Perfil', icon: 'user', view: profileView },
];

const UI_KEY = 'lifesystem.ui.v1';
const store = createStore();
const app = document.getElementById('app');

// Estado de interfaz (no forma parte de los datos del jugador)
const savedUI = (() => { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}'); } catch { return {}; } })();
const ui = {
  tab: TABS.some((t) => t.id === savedUI.tab) ? savedUI.tab : 'home',
  agenda: { mode: 'day', layout: 'list', filters: {}, ...(savedUI.agenda || {}), date: todayISO() },
  board: { status: 'pending', ...(savedUI.board || {}) },
  progress: { period: 'week', ...(savedUI.progress || {}) },
};
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ tab: ui.tab, agenda: { mode: ui.agenda.mode, layout: ui.agenda.layout, filters: ui.agenda.filters }, board: ui.board, progress: ui.progress })); } catch {} };

let currentDay = todayISO();
const scrollPos = {};
let toggleLock = new Set();

const main = h('main', { class: 'main', id: 'main' });
const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navegación principal' });
const fab = h('button', { class: 'fab', 'aria-label': 'Nueva misión', onClick: () => actions.openEditor(null, { date: ui.tab === 'agenda' ? ui.agenda.date : currentDay }) }, icon('plus', 26));
app.append(main, fab, tabbar);

const ctx = {
  store,
  ui,
  get state() { return store.get(); },
  get today() { return currentDay; },
  go(tab, agendaPatch) {
    scrollPos[ui.tab] = main.scrollTop;
    if (agendaPatch) Object.assign(ui.agenda, agendaPatch);
    ui.tab = tab;
    haptic();
    saveUI();
    render(true);
  },
  setAgenda(patch) { Object.assign(ui.agenda, patch); saveUI(); render(); },
  setUI(key, patch) { Object.assign(ui[key], patch); saveUI(); render(); },
  /** Aviso con opción de deshacer la última acción. */
  notify(message, undoable = false) {
    toast(message, undoable && store.canUndo() ? { action: { label: 'Deshacer', fn: () => actions.undo() } } : {});
  },
};

const actions = {
  /** Completa/desmarca con protección frente a dobles pulsaciones. */
  toggle(taskId, date, anchorEl) {
    const key = `${taskId}@${date}`;
    if (toggleLock.has(key)) return;
    toggleLock.add(key);
    setTimeout(() => toggleLock.delete(key), 450);
    let result;
    try {
      result = store.commit('Completar misión', (s) => E.setComplete(s, taskId, date));
    } catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return; }
    if (!result.changed) return;
    if (result.done) {
      haptic('success');
      xpFloat(anchorEl || document.querySelector(`[data-task="${taskId}"][data-date="${date}"] .check`), result.xpDelta, result.goldDelta);
      toast(`+${fmtNum(result.xpDelta)} XP${result.goldDelta > 0 ? ` · +${result.goldDelta} Gold` : ''}`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 3000, tone: 'xp' });
      celebrate(result);
    } else {
      haptic();
      toast(`Misión desmarcada · ${fmtNum(result.xpDelta)} XP`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 3000 });
    }
  },
  openEditor(task, defaults) { openTaskEditor(ctx, task, defaults); },
  move(taskId, from, to) {
    try {
      store.commit('Mover misión', (s) => E.moveTask(s, taskId, from, to));
      haptic('success');
      ctx.notify('Misión movida', true);
    } catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); }
  },
  rolloverAll() {
    const n = store.commit('Mover atrasadas', (s) => E.rolloverOverdue(s, currentDay));
    ctx.notify(`${n} ${n === 1 ? 'misión movida' : 'misiones movidas'} a hoy`, true);
  },
  undo() {
    const label = store.undo();
    if (label) { haptic(); toast(`Deshecho: ${label}`); }
  },
};
ctx.actions = actions;

function renderTabbar() {
  tabbar.replaceChildren(...TABS.map((t) => h('button', {
    class: `tab ${t.id === ui.tab ? 'on' : ''}`,
    'aria-current': t.id === ui.tab ? 'page' : null,
    onClick: () => { if (t.id === ui.tab) { main.scrollTo({ top: 0, behavior: 'smooth' }); return; } ctx.go(t.id); },
  }, icon(t.icon, 23), h('span', null, t.label))));
}

let rafPending = false;
function render(tabChanged = false) {
  if (rafPending && !tabChanged) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    const keep = tabChanged ? scrollPos[ui.tab] || 0 : main.scrollTop;
    const tab = TABS.find((t) => t.id === ui.tab);
    let view;
    try { view = tab.view(ctx); }
    catch (e) { console.error(e); view = h('div', { class: 'view' }, h('div', { class: 'empty' }, h('div', { class: 'empty-title' }, 'Algo ha fallado al mostrar esta pantalla'), h('div', { class: 'empty-text' }, e.message))); }
    if (tabChanged) view.classList.add('view-enter');
    main.replaceChildren(view);
    main.scrollTop = keep;
    fab.hidden = !(ui.tab === 'home' || ui.tab === 'agenda');
    renderTabbar();
    document.documentElement.dataset.rank = E.playerSummary(store.get()).rank.id;
  });
}

function applySettings() {
  const s = store.get().settings;
  setHaptics(s.haptics);
  setAnimations(s.animations);
}

store.subscribe(() => { applySettings(); render(); });

/** Cambio de día con la app abierta o al volver a ella. */
function checkDayChange() {
  const t = todayISO();
  if (t === currentDay) return;
  if (ui.agenda.date === currentDay) ui.agenda.date = t;
  currentDay = t;
  startOfDay();
  render();
}

function startOfDay() {
  if (store.get().settings.rollover === 'auto') {
    const overdue = E.overdueItems(store.get(), currentDay).length;
    if (overdue) {
      store.commit('Traslado automático', (s) => E.rolloverOverdue(s, currentDay));
      ctx.notify(`${overdue} ${overdue === 1 ? 'misión atrasada trasladada' : 'misiones atrasadas trasladadas'} a hoy`, true);
    }
  }
  store.autoBackup();
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDayChange(); });
setInterval(checkDayChange, 60 * 1000);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && closeTopSheet()) return;
  const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !inField) { e.preventDefault(); actions.undo(); }
  if (e.key === 'n' && !inField && !hasOpenSheet() && !e.metaKey && !e.ctrlKey) { e.preventDefault(); fab.click(); }
});

// Arrastrar misiones entre días (vista semanal y mensual)
enableDrag(main, (taskId, from, to) => actions.move(taskId, from, to));

// ── Arranque ──
applySettings();
startOfDay();
render(true);
const err = store.takeError();
if (err) toast(err, { tone: 'error', timeout: 8000 });

// Pide al navegador que no borre los datos locales.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Acceso para pruebas en consola
window.__LS__ = { store, E };
