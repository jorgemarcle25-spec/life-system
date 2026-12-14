import { h, icon, fmtNum, haptic } from './dom.js';
import { fmtShort, fmtDuration, diffDays } from '../core/dates.js';
import { isRecurring } from '../core/recurrence.js';
import { MISSION_TYPES, PRIORITIES } from '../core/model.js';

export const typeLabel = (id) => (MISSION_TYPES.find((t) => t.id === id) || {}).label || '';
export const prioLabel = (id) => (PRIORITIES.find((t) => t.id === id) || {}).label || '';

export function rankBadge(rankId, size = 'md') {
  return h('div', { class: `rank-badge rank-${rankId} size-${size}`, title: `Rango ${rankId}` },
    h('span', { class: 'rank-badge-letter' }, rankId === 'LEGEND' ? 'L' : rankId));
}

export function xpBar(progress, { tone = 'main', height = 8, label } = {}) {
  const pct = Math.max(0, Math.min(1, progress)) * 100;
  return h('div', { class: `xpbar tone-${tone}`, style: { height: `${height}px` }, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)), 'aria-label': label || 'Progreso' },
    h('div', { class: 'xpbar-fill', style: { width: `${pct}%` } }),
    h('div', { class: 'xpbar-shine' }));
}

export function emptyState({ iconName = 'sparkle', title, text, action }) {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty-icon' }, icon(iconName, 26)),
    h('div', { class: 'empty-title' }, title),
    text && h('div', { class: 'empty-text' }, text),
    action && h('button', { class: 'btn btn-primary btn-sm', onClick: action.fn }, icon('plus', 16), action.label));
}

export function card(title, right, ...children) {
  return h('section', { class: 'card' },
    title != null && h('div', { class: 'card-head' }, h('h3', { class: 'card-title' }, title), right || null),
    ...children);
}

/**
 * Fila de misión. `item` = { task, date, done, subDone }.
 * opts: { showDate, today, compact, onMoveToday }
 */
export function taskRow(ctx, item, opts = {}) {
  const { task, date, done } = item;
  const cat = ctx.state.categories.find((c) => c.id === task.categoryId);
  const subTotal = task.subtasks.length;
  const subDoneCount = item.subDone.filter((id) => task.subtasks.some((s) => s.id === id)).length;
  const meta = [];
  if (opts.showDate) meta.push(h('span', { class: 'meta' }, fmtShort(date)));
  if (task.time) meta.push(h('span', { class: 'meta' }, icon('clock', 12), task.time));
  if (task.duration) meta.push(h('span', { class: 'meta' }, fmtDuration(task.duration)));
  if (cat) meta.push(h('span', { class: 'meta meta-cat' }, h('i', { class: 'dot', style: { background: cat.color } }), `${cat.icon} ${cat.name}`));
  if (isRecurring(task)) meta.push(h('span', { class: 'meta', title: 'Recurrente' }, icon('repeat', 12)));
  if (subTotal) meta.push(h('span', { class: 'meta' }, icon('list', 12), `${subDoneCount}/${subTotal}`));
  if (task.due && !done) {
    const left = diffDays(task.due, ctx.today);
    meta.push(h('span', { class: `meta ${left < 0 ? 'meta-late' : left <= 2 ? 'meta-warn' : ''}` }, icon('flag', 12), left < 0 ? 'Vencida' : left === 0 ? 'Vence hoy' : `Límite ${fmtShort(task.due)}`));
  }
  if (task.rolledFrom && !done) meta.push(h('span', { class: 'meta meta-warn' }, `Desde ${fmtShort(task.rolledFrom)}`));

  const check = h('button', {
    class: 'check',
    'aria-label': done ? 'Desmarcar misión' : 'Completar misión',
    'aria-pressed': String(done),
    onClick: (e) => { e.stopPropagation(); ctx.actions.toggle(task.id, date, check); },
  }, icon('check', 16));

  const row = h('div', {
    class: `task-row prio-${task.priority} type-${task.type} ${done ? 'is-done' : ''} ${opts.compact ? 'compact' : ''}`,
    dataset: { task: task.id, date },
  },
  check,
  h('button', { class: 'task-main', onClick: () => ctx.actions.openEditor(task, { date }) },
    h('div', { class: 'task-title' },
      (task.type === 'boss' || task.type === 'main') ? h('span', { class: `type-pill type-pill-${task.type}` }, task.type === 'boss' ? 'BOSS' : 'PRINCIPAL') : null,
      task.title),
    meta.length ? h('div', { class: 'task-meta' }, meta) : null),
  opts.onMoveToday ? h('button', { class: 'btn btn-ghost btn-xs', onClick: (e) => { e.stopPropagation(); opts.onMoveToday(); } }, 'A hoy') : null,
  h('div', { class: `task-xp ${done ? 'earned' : ''}` }, `${fmtNum(task.xp)}`, h('small', null, 'XP')));
  return row;
}

// ───────────── Arrastrar misiones entre días ─────────────
// Pulsación larga en táctil (o arrastre con ratón) sobre un elemento con
// data-task / data-date; se suelta sobre cualquier [data-drop-date].

export function enableDrag(root, onDrop) {
  let pending = null, drag = null;

  const findTarget = (x, y) => {
    const el = document.elementFromPoint(x, y);
    return el && root.contains(el) ? el.closest('[data-drop-date]') : null;
  };

  function start(src, x, y) {
    const r = src.getBoundingClientRect();
    const ghost = src.cloneNode(true);
    ghost.classList.add('drag-ghost');
    Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` });
    document.body.append(ghost);
    src.classList.add('drag-source');
    drag = { src, ghost, dx: x - r.left, dy: y - r.top, target: null, taskId: src.dataset.task, date: src.dataset.date, touch: !!(pending && pending.touch) };
    haptic('heavy');
  }

  // Desplazamiento automático al acercarse a los bordes durante el arrastre.
  let last = { x: 0, y: 0 }, raf = null;
  function autoScroll() {
    raf = null;
    if (!drag) return;
    const top = root.getBoundingClientRect().top + 80;
    const tabbar = document.querySelector('.tabbar');
    const bottom = window.innerHeight - (tabbar ? tabbar.offsetHeight : 0) - 60;
    let dy = 0;
    if (last.y < top) dy = -Math.min(18, (top - last.y) / 4 + 2);
    else if (last.y > bottom) dy = Math.min(18, (last.y - bottom) / 4 + 2);
    if (dy) {
      const before = root.scrollTop;
      root.scrollTop += dy;
      if (root.scrollTop !== before) updateTarget(last.x, last.y);
      raf = requestAnimationFrame(autoScroll);
    }
  }

  function updateTarget(x, y) {
    const t = findTarget(x, y);
    if (t !== drag.target) {
      drag.target && drag.target.classList.remove('drop-over');
      t && t.classList.add('drop-over');
      if (t) haptic();
      drag.target = t;
    }
  }

  function move(x, y) {
    last = { x, y };
    if (!raf) raf = requestAnimationFrame(autoScroll);
    drag.ghost.style.left = `${x - drag.dx}px`;
    drag.ghost.style.top = `${y - drag.dy}px`;
    updateTarget(x, y);
  }

  function finish(cancel) {
    clearTimeout(pending && pending.timer);
    pending = null;
    if (!drag) return;
    const { src, ghost, target, taskId, date } = drag;
    drag = null;
    ghost.remove();
    src.classList.remove('drag-source');
    target && target.classList.remove('drop-over');
    if (!cancel && target && target.dataset.dropDate !== date) onDrop(taskId, date, target.dataset.dropDate);
    // Evita que el clic tras soltar abra el editor.
    const block = (e) => { e.stopPropagation(); e.preventDefault(); };
    window.addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', block, { capture: true }), 50);
  }

  const sourceFrom = (target) => {
    const src = target.closest && target.closest('[data-task][data-date]');
    if (!src || !root.contains(src) || target.closest('.check') || src.classList.contains('is-done')) return null;
    return src;
  };

  // Táctil: pulsación larga; mover antes de tiempo se interpreta como scroll.
  root.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { finish(true); return; }
    const src = sourceFrom(e.target);
    if (!src) return;
    const t = e.touches[0];
    pending = { src, x: t.clientX, y: t.clientY, touch: true };
    pending.timer = setTimeout(() => { if (pending) start(src, pending.x, pending.y); }, 380);
  }, { passive: true });
  root.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (drag) { e.preventDefault(); move(t.clientX, t.clientY); return; }
    if (pending && Math.hypot(t.clientX - pending.x, t.clientY - pending.y) > 10) { clearTimeout(pending.timer); pending = null; }
  }, { passive: false });
  root.addEventListener('touchend', () => { if (drag || pending) finish(false); });
  root.addEventListener('touchcancel', () => finish(true));

  // Ratón: arrastrar directamente.
  root.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const src = sourceFrom(e.target);
    if (src) pending = { src, x: e.clientX, y: e.clientY, touch: false };
  });
  window.addEventListener('mousemove', (e) => {
    if (!pending && !drag) return;
    if (drag) { if (!drag.touch) move(e.clientX, e.clientY); return; }
    if (!pending.touch && Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 6) { start(pending.src, pending.x, pending.y); move(e.clientX, e.clientY); }
  });
  window.addEventListener('mouseup', () => { if (pending && pending.touch) return; finish(false); });
  root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-task]')) e.preventDefault(); });
}
