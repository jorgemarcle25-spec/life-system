import { createStore } from './core/store.js';
import { today as todayISO, addDays } from './core/dates.js';
import * as E from './core/engine.js';
import { h, icon, toast, haptic, setHaptics, closeTopSheet, hasOpenSheet, fmtNum, choose } from './ui/dom.js';
import { isRecurring } from './core/recurrence.js';
import { setAnimations, xpFloat, celebrate, systemWindow, burst, achievementBanner, bossHit } from './ui/fx.js';
import { toggleHabit } from './core/habits.js';
import { syncStreaks } from './core/streaks.js';
import { syncAchievements } from './core/achievements.js';
import { syncChallenges } from './core/challenges.js';
import { setSounds, sfx, unlockAudio } from './ui/sound.js';
import { maybeOnboard } from './ui/onboarding.js';

import { findBoss, bossStatus, defeatBoss, reviveBoss, syncBosses, bossesNeedSync } from './core/bosses.js';
import { buyReward } from './core/shop.js';
import { useQuick, quickUsedOn } from './core/quick.js';
import { startReminders, updateBadge } from './ui/reminders.js';
import { guard, watchRelock } from './ui/lock.js';
import { openGlance } from './ui/glance.js';
import { openAssistant } from './ui/assistantView.js';
import { openBossDetail } from './ui/bossSheets.js';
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
const store = createStore(undefined, { persistDelay: 400, onError: (msg) => toast(msg, { tone: 'error', timeout: 8000 }), afterMutate: (s) => ({ streak: syncStreaks(s, todayISO()), challenges: syncChallenges(s, todayISO()), achievements: syncAchievements(s, todayISO()) }) });
const app = document.getElementById('app');

// Estado de interfaz (no forma parte de los datos del jugador)
const savedUI = (() => { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}'); } catch { return {}; } })();
const ui = {
  tab: TABS.some((t) => t.id === savedUI.tab) ? savedUI.tab : 'home',
  agenda: { mode: 'day', layout: 'list', filters: {}, ...(savedUI.agenda || {}), date: todayISO() },
  board: { status: 'pending', section: 'goals', goalFilter: 'active', ...(savedUI.board || {}) },
  progress: { period: 'week', ...(savedUI.progress || {}) },
};
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ tab: ui.tab, agenda: { mode: ui.agenda.mode, layout: ui.agenda.layout, filters: ui.agenda.filters }, board: ui.board, progress: ui.progress })); } catch {} };

let currentDay = todayISO();
const scrollPos = {};
let toggleLock = new Set();

const main = h('main', { class: 'main', id: 'main' });
const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navegación principal' });
const fab = h('button', { class: 'fab', 'aria-label': 'Nueva misión', onClick: () => actions.openEditor(null, { date: ui.tab === 'agenda' ? ui.agenda.date : currentDay }) }, icon('plus', 26));
// Fondo vivo: auroras, rejilla del Sistema y partículas flotantes (decorativo)
const bgFx = h('div', { class: 'bg-fx', 'aria-hidden': 'true' },
  h('i', { class: 'aurora a1' }), h('i', { class: 'aurora a2' }), h('i', { class: 'aurora a3' }),
  h('div', { class: 'bg-grid' }),
  Array.from({ length: 18 }, () => h('i', { class: 'mote', style: { left: `${Math.random() * 100}%`, '--s': `${1.5 + Math.random() * 2.5}px`, '--t': `${10 + Math.random() * 14}s`, '--dl': `${-Math.random() * 20}s`, '--dx': `${(Math.random() - 0.5) * 80}px` } })));
app.append(bgFx, main, fab, tabbar);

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

/** Vida de los Bosses activos antes de un cambio, para animar el golpe después. */
function activeBossHp() {
  const s = store.get();
  return (s.bosses || []).filter((b) => b.status === 'active').map((b) => ({ id: b.id, st: bossStatus(s, b) }));
}
function showBossHits(before) {
  const s = store.get();
  const hit = before.map(({ id, st }) => { const b = findBoss(s, id); return b && b.status === 'active' ? { b, before: st, after: bossStatus(s, b) } : null; })
    .filter((x) => x && x.after.hp < x.before.hp)
    .sort((a, b) => (a.b.auto ? 1 : 0) - (b.b.auto ? 1 : 0)); // primero el Boss vinculado, luego el semanal
  hit.slice(0, 2).forEach((x, i) => setTimeout(() => bossHit(x.b, x.before, x.after), 250 + i * 1600));
}

const actions = {
  /** Completa/desmarca con protección frente a dobles pulsaciones. */
  toggle(taskId, date, anchorEl) {
    const key = `${taskId}@${date}`;
    if (toggleLock.has(key)) return;
    toggleLock.add(key);
    setTimeout(() => toggleLock.delete(key), 450);
    let result;
    const bossesBefore = activeBossHp();
    try {
      result = store.commit('Completar misión', (s) => E.setComplete(s, taskId, date));
    } catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return; }
    if (!result.changed) return;
    if (result.done) {
      haptic('success');
      sfx('complete');
      const anchor = anchorEl || document.querySelector(`[data-task="${taskId}"][data-date="${date}"] .check`);
      xpFloat(anchor, result.xpDelta, result.goldDelta);
      burst(anchor);
      showBossHits(bossesBefore);
      toast(`+${fmtNum(result.xpDelta)} XP${result.goldDelta > 0 ? ` · +${result.goldDelta} Gold` : ''}`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 3000, tone: 'xp' });
      celebrate(result);
    } else {
      haptic();
      toast(`Misión desmarcada · ${fmtNum(result.xpDelta)} XP`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 3000 });
    }
  },
  openEditor(task, defaults) { openTaskEditor(ctx, task, defaults); },
  /** Borrado rápido (deslizar o mantener pulsado). Sin confirmación: se puede deshacer. */
  async removeTask(task, date) {
    let scope = 'all';
    if (isRecurring(task)) {
      scope = await choose({ title: `Eliminar «${task.title}»`, message: 'Es una misión que se repite. La XP ya conseguida se conserva.', options: [
        { id: 'occurrence', label: 'Sólo este día', danger: true },
        { id: 'all', label: 'Todos los días', danger: true },
      ] });
      if (!scope) return false;
    }
    try { store.commit('Eliminar misión', (s) => E.deleteTask(s, task.id, scope, date)); }
    catch (e) { toast(e.message, { tone: 'error' }); return false; }
    haptic('success');
    toast(scope === 'occurrence' ? 'Misión quitada de este día' : 'Misión eliminada', { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 5000 });
    return true;
  },
  /** Menú de pulsación larga sobre una misión. */
  async taskMenu(task, date) {
    haptic('heavy');
    const pick = await choose({ title: task.title, options: [
      { id: 'del', label: '🗑 Eliminar', danger: true },
      ...(date !== currentDay ? [{ id: 'today', label: '📅 Mover a hoy' }] : [{ id: 'tomorrow', label: '⏭ Pasar a mañana' }]),
      { id: 'edit', label: '✏️ Editar' },
    ] });
    if (pick === 'del') actions.removeTask(task, date);
    else if (pick === 'today') actions.move(task.id, date, currentDay);
    else if (pick === 'tomorrow') actions.move(task.id, date, addDays(currentDay, 1));
    else if (pick === 'edit') openTaskEditor(ctx, task, { date });
  },
  toggleHabit(habitId, date, anchorEl) {
    const key = `habit:${habitId}@${date}`;
    if (toggleLock.has(key)) return;
    toggleLock.add(key);
    setTimeout(() => toggleLock.delete(key), 450);
    let result;
    const bossesBefore = activeBossHp();
    try { result = store.commit('Registrar hábito', (s) => toggleHabit(s, habitId, date)); }
    catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return; }
    if (!result.changed) return;
    if (result.done) {
      haptic('success');
      sfx('complete');
      xpFloat(anchorEl, result.xpDelta, result.goldDelta);
      burst(anchorEl, 'var(--success)');
      showBossHits(bossesBefore);
      toast(`+${fmtNum(result.xpDelta)} XP · hábito registrado`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 3000, tone: 'xp' });
      celebrate(result);
    } else {
      haptic();
      toast(`Registro eliminado · ${fmtNum(result.xpDelta)} XP`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 3000 });
    }
  },
  celebrateGoal(goal, result) {
    if (!result || !result.changed) return;
    haptic('success');
    systemWindow({ kicker: 'OBJETIVO CONSEGUIDO', title: goal.name, big: `+${fmtNum(result.xpDelta)} XP`, subtitle: goal.motivation ? `«${goal.motivation.slice(0, 120)}»` : 'Has cumplido lo que te propusiste.', tone: 'goal',
      action: { label: 'Deshacer', fn: () => actions.undo() } });
    toast(`Objetivo conseguido · +${fmtNum(result.xpDelta)} XP`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 7000, tone: 'xp' });
    celebrate({ ...result, done: true });
  },
  /** Golpe final a un Boss con la vida a 0. */
  defeatBoss(bossId) {
    const boss = findBoss(store.get(), bossId);
    let r;
    try { r = store.commit('Derrotar Boss', (s) => defeatBoss(s, bossId)); }
    catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return; }
    haptic('success');
    systemWindow({ kicker: 'BOSS DERROTADO', title: boss.name, big: `+${fmtNum(r.xpDelta)} XP`, subtitle: boss.epithet ? `«${boss.epithet}» ha caído. El Sistema reconoce tu victoria.` : 'El Sistema reconoce tu victoria.', tone: 'boss',
      action: { label: 'Deshacer', fn: () => actions.undo() } });
    toast(`${boss.name} derrotado · +${fmtNum(r.xpDelta)} XP`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 7000, tone: 'xp' });
    celebrate({ ...r, done: true });
  },
  reviveBoss(bossId) {
    store.commit('Revivir Boss', (s) => reviveBoss(s, bossId));
    ctx.notify('El Boss vuelve a estar activo', true);
  },
  buyReward(rewardId, anchorEl) {
    let p;
    try { p = store.commit('Comprar recompensa', (s) => buyReward(s, rewardId)); }
    catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return; }
    haptic('success');
    sfx('coin');
    burst(anchorEl, 'var(--gold)');
    toast(`${p.icon} ${p.name} · −${fmtNum(p.cost)} Gold. ¡Disfrútalo!`, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 5000, tone: 'gold' });
  },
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
  /** Añade una misión rápida al día indicado. */
  quickAdd(quickId, date, force = false) {
    const st = store.get();
    const q = st.quickMissions.find((x) => x.id === quickId);
    if (!q) return;
    if (!force && quickUsedOn(st, date)[quickId]) {
      toast(`«${q.title}» ya está en este día`, { action: { label: 'Añadir otra', fn: () => actions.quickAdd(quickId, date, true) } });
      return;
    }
    try {
      store.commit('Añadir misión rápida', (s) => useQuick(s, quickId, date));
      haptic('success');
      ctx.notify(`«${q.title}» añadida${date === currentDay ? ' a hoy' : ''}`, true);
    } catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); }
  },
  /** Recompensa de XP fuera del flujo de misiones (diario, revisión...). */
  reward(message, result, { quiet = false } = {}) {
    haptic('success');
    sfx('complete');
    toast(message, { action: { label: 'Deshacer', fn: () => actions.undo() }, timeout: 5000, tone: 'xp' });
    if (!quiet) celebrate({ ...result, done: true });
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
    updateBadge(ctx);
    // El color del rango sólo se recalcula cuando cambia (getComputedStyle fuerza un recálculo de estilos).
    const rank = E.playerSummary(store.get()).rank.id;
    if (rank !== document.documentElement.dataset.rank || !document.documentElement.style.getPropertyValue('--rank-c')) {
      document.documentElement.dataset.rank = rank;
      const hero = document.querySelector('.hero');
      const rc = hero && getComputedStyle(hero).getPropertyValue('--rc');
      if (rc) document.documentElement.style.setProperty('--rank-c', rc.trim());
    }
  });
}

function applySettings() {
  const s = store.get().settings;
  setHaptics(s.haptics);
  setAnimations(s.animations);
  setSounds(s.sounds !== false);
}

store.subscribe((_, meta) => {
  applySettings();
  render();
  if (meta && meta.extra) {
    if (meta.extra.streak) announceStreak(meta.extra.streak);
    if (meta.extra.challenges) announceChallenges(meta.extra.challenges, !!(meta.extra.streak && meta.extra.streak.awarded.length));
    if (meta.extra.achievements && meta.extra.achievements.length) announceAchievements(meta.extra.achievements);
  }
});

/** Logros nuevos: banner por logro (máx. 3) y resumen si son muchos (p. ej. al actualizar). */
function announceAchievements(list) {
  const order = ['mythic', 'legendary', 'epic', 'rare', 'common'];
  const sorted = [...list].sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity));
  sorted.slice(0, 3).forEach((a, i) => setTimeout(() => achievementBanner(a), 900 + i * 2600));
  if (list.length > 3) setTimeout(() => toast(`🏆 ${list.length} logros desbloqueados · míralos en Progreso → Logros`, { timeout: 5000, tone: 'gold' }), 900);
}

/** Aviso cuando un cambio premia (o retira) un día perfecto. */
function announceStreak(r) {
  const won = r.awarded.filter((a) => a.date === currentDay || r.awarded.length === 1);
  if (won.length) {
    const a = won[won.length - 1];
    const milestone = [7, 14, 30, 60, 100, 365].includes(a.run);
    setTimeout(() => {
      if (milestone) systemWindow({ kicker: 'RACHA PERFECTA', title: `${a.run} días seguidos`, big: `+${fmtNum(a.xp)} XP`, subtitle: 'Has completado todas tus misiones cada día. El sistema lo reconoce.', tone: 'rank' });
      toast(`🔥 Día perfecto · racha de ${a.run} días · +${fmtNum(a.xp)} XP extra`, { tone: 'xp', timeout: 3500 });
      celebrate({ ...r, done: true });
    }, 650);
  } else if (r.revoked.some((x) => x.date === currentDay)) {
    const x = r.revoked.find((y) => y.date === currentDay);
    setTimeout(() => toast(`Bonificación de racha retirada · −${fmtNum(x.xp)} XP`), 650);
  }
}

/** Retos del día cumplidos (o retirados). */
function announceChallenges(r, afterStreak) {
  const delay = afterStreak ? 1500 : 700;
  const all = r.awarded.find((a) => a.id === 'all');
  const one = r.awarded.filter((a) => a.id !== 'all');
  if (r.awarded.length) {
    setTimeout(() => {
      sfx('challenge');
      if (all) systemWindow({ kicker: 'RETOS DEL DÍA', title: 'Los tres retos superados', big: `+${fmtNum(r.xpDelta)} XP`, subtitle: 'El Sistema reconoce tu esfuerzo extra.', tone: 'level' });
      toast(one.length ? `🎯 Reto cumplido: ${one[one.length - 1].title.replace(/^Reto: /, '')} · +${fmtNum(r.xpDelta)} XP` : `🎯 Retos del día completados · +${fmtNum(r.xpDelta)} XP`, { tone: 'xp', timeout: 3500 });
      celebrate(r);
    }, delay);
  } else if (r.revoked.length) {
    setTimeout(() => toast(`Reto ya no cumplido · ${fmtNum(r.xpDelta)} XP`), delay);
  }
}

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
  // Ciclo del Boss semanal
  if (bossesNeedSync(store.get(), currentDay)) {
    const r = store.commit('Boss semanal', (s) => syncBosses(s, currentDay));
    for (const e of r.ended) {
      if (e.result === 'defeated') setTimeout(() => toast(`⚔️ ${e.boss.name} cayó al terminar su semana · +${fmtNum(e.boss.xp)} XP`, { tone: 'xp', timeout: 5000 }), 600);
      else setTimeout(() => toast(`💨 ${e.boss.name} ha escapado. ¡Habrá revancha!`, { timeout: 5000 }), 600);
    }
    if (r.spawned) {
      const b = r.spawned;
      setTimeout(() => systemWindow({ kicker: 'ALERTA DEL SISTEMA', title: `¡${b.name} ha aparecido!`, big: `${fmtNum(b.hpMax)} HP`, subtitle: `«${b.epithet}». Todas tus misiones de esta semana le hacen daño. Recompensa: ${fmtNum(b.xp)} XP.`, tone: 'boss',
        action: { label: 'Ver el Boss', fn: () => openBossDetail(ctx, b.id) } }), r.ended.length ? 2200 : 900);
    }
  }
}

// Guardar al instante cuando la app pasa a segundo plano o se cierra.
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); else checkDayChange(); });
window.addEventListener('pagehide', () => store.flush());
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
startReminders(ctx);
watchRelock();
unlockAudio();
// Pantalla de bloqueo (si está activada) y accesos directos del icono (?go=...)
guard().then(() => {
  const go = new URLSearchParams(location.search).get('go');
  if (!go) { maybeOnboard(ctx); return; }
  history.replaceState(null, '', location.pathname);
  setTimeout(() => {
    if (go === 'new') actions.openEditor(null, { date: currentDay });
    else if (go === 'glance') openGlance(ctx);
    else if (go === 'assistant') openAssistant(ctx, { focus: true });
    else if (TABS.some((t) => t.id === go)) ctx.go(go);
  }, 250);
});
const err = store.takeError();
if (err) toast(err, { tone: 'error', timeout: 8000 });

// Pide al navegador que no borre los datos locales.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Al volver a la app se busca una versión nueva; cuando se instala, se ofrece recargar.
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    toast('✨ Hay una versión nueva de LIFE SYSTEM', { action: { label: 'Actualizar', fn: () => { store.flush(); location.reload(); } }, timeout: 20000 });
  });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}

// Acceso para pruebas en consola
window.__LS__ = { store, E };
