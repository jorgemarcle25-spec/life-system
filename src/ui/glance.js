// Vista rápida: panel con tarjetas tipo widget para ver el día de un vistazo.
import { h, icon, fmtNum, s, haptic } from './dom.js';
import * as E from '../core/engine.js';
import { streakInfo } from '../core/streaks.js';
import { habitsForDay } from '../core/habits.js';
import { bossStatus } from '../core/bosses.js';
import { currentFocus } from '../core/review.js';
import { minutesOf, fmtLong } from '../core/dates.js';
import { MOODS } from '../core/journal.js';
import { openJournalEditor } from './journalSheets.js';

function ring(pct, color, size = 92, stroke = 9) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const circle = s('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: color, 'stroke-width': stroke, 'stroke-linecap': 'round', 'stroke-dasharray': c, 'stroke-dashoffset': c, transform: `rotate(-90 ${size / 2} ${size / 2})`, class: 'ring-arc' });
  const svg = s('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, class: 'ring' },
    s('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: 'rgba(255,255,255,0.08)', 'stroke-width': stroke }), circle);
  circle.style.stroke = color;
  requestAnimationFrame(() => setTimeout(() => circle.setAttribute('stroke-dashoffset', String(c * (1 - Math.max(0, Math.min(1, pct))))), 120));
  return svg;
}

export function openGlance(ctx) {
  const state = ctx.store.get();
  const today = ctx.today;
  const p = E.playerSummary(state);
  const items = E.itemsOn(state, today);
  const done = items.filter((i) => i.done).length;
  const st = streakInfo(state, today);
  const habits = habitsForDay(state, today, today);
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const pending = items.filter((i) => !i.done);
  const next = pending.filter((i) => i.task.time && minutesOf(i.task.time) >= nowMin - 30).sort((a, b) => a.task.time.localeCompare(b.task.time))[0] || pending[0];
  const boss = (state.bosses || []).filter((b) => b.status === 'active').map((b) => ({ b, st: bossStatus(state, b) })).sort((a, b) => b.st.pct - a.st.pct)[0];
  const focus = currentFocus(state, today);
  const mood = state.journal[today] && MOODS.find((m) => m.v === state.journal[today].mood);

  const go = (tab, patch) => { close(); ctx.go(tab, patch); };
  const tile = (cls, onClick, ...children) => h('button', { class: `w-tile ${cls}`, onClick }, ...children);

  const el = h('div', { class: 'glance', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Vista rápida' },
    h('div', { class: 'glance-head' },
      h('div', null, h('div', { class: 'kicker' }, h('span', { class: 'sys-dot' }), 'VISTA RÁPIDA'), h('div', { class: 'glance-date' }, fmtLong(today))),
      h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onClick: () => close() }, icon('close', 22))),
    h('div', { class: 'w-grid' },
      tile('w-s', () => go('agenda', { mode: 'day', date: today }),
        h('div', { class: 'w-ring' }, ring(items.length ? done / items.length : 0, '#4f8cff', 96), h('div', { class: 'w-ring-label' }, h('b', null, `${done}/${items.length}`), h('small', null, 'hoy'))),
        h('div', { class: 'w-cap' }, items.length && done === items.length ? '¡Día perfecto!' : 'Misiones')),
      tile(`w-s rank-tone-${p.rank.id}`, () => go('profile'),
        h('div', { class: 'w-ring' }, ring(p.progress, 'var(--rc)', 96), h('div', { class: 'w-ring-label' }, h('b', null, String(p.level)), h('small', null, `Rango ${p.rank.id}`))),
        h('div', { class: 'w-cap' }, `${fmtNum(p.needed - p.into)} XP para subir`)),
      tile('w-m w-next', () => go('agenda', { mode: 'day', date: today }),
        h('div', { class: 'w-label' }, icon('bolt', 14), next && next.task.time ? `A LAS ${next.task.time}` : 'SIGUIENTE MISIÓN'),
        next ? h('div', { class: 'w-big-text' }, next.task.title) : h('div', { class: 'w-big-text muted' }, items.length ? 'Todo completado 🎉' : 'Sin misiones hoy'),
        next ? h('div', { class: 'w-sub' }, `+${fmtNum(next.task.xp)} XP · ${pending.length} ${pending.length === 1 ? 'pendiente' : 'pendientes'}`) : null),
      tile('w-s w-flame', () => go('home'),
        h('div', { class: 'w-flame-icon' }, '🔥'), h('div', { class: 'w-num' }, String(st.current)), h('div', { class: 'w-cap' }, st.current === 1 ? 'día perfecto' : 'días perfectos')),
      tile('w-s w-gold', () => go('home'),
        h('div', { class: 'w-coin' }, icon('coin', 26)), h('div', { class: 'w-num' }, fmtNum(p.gold)), h('div', { class: 'w-cap' }, 'Gold')),
      habits.length ? tile('w-m', () => { ctx.ui.board.section = 'habits'; go('goals'); },
        h('div', { class: 'w-label' }, icon('repeat', 14), 'HÁBITOS'),
        h('div', { class: 'w-habits' }, habits.map((x) => h('span', { class: `w-habit ${x.done ? 'on' : ''}` }, x.habit.icon))),
        h('div', { class: 'w-sub' }, `${habits.filter((x) => x.done).length} de ${habits.length} hoy`)) : null,
      boss ? tile('w-m w-boss', () => { ctx.ui.board.section = 'bosses'; go('goals'); },
        h('div', { class: 'w-label' }, '⚔️ BOSS'),
        h('div', { class: 'w-boss-row' }, h('span', { class: 'w-boss-icon' }, boss.b.icon), h('div', { class: 'w-boss-main' }, h('b', null, boss.b.name),
          h('div', { class: 'hpbar' }, h('div', { class: 'hpbar-fill', style: { width: `${(boss.st.hp / boss.st.hpMax) * 100}%` } })),
          h('small', { class: 'muted' }, `${fmtNum(boss.st.hp)} HP`)))) : null,
      focus ? tile('w-m', () => go('home'),
        h('div', { class: 'w-label' }, icon('target', 14), 'ENFOQUE DE LA SEMANA'),
        h('div', { class: 'w-focus' }, focus.focus.map((f, i) => h('div', { class: focus.focusDone.includes(i) ? 'on' : '' }, `${focus.focusDone.includes(i) ? '✓' : i + 1} ${f}`)))) : null,
      tile('w-s w-mood', () => { close(); openJournalEditor(ctx, today); },
        h('div', { class: 'w-flame-icon' }, mood ? mood.emoji : '📓'), h('div', { class: 'w-cap' }, mood ? `Hoy: ${mood.label.toLowerCase()}` : 'Diario pendiente'))),
    h('p', { class: 'hint center' }, 'Toca una tarjeta para ir a esa sección.'));
  document.body.append(el);
  haptic();
  requestAnimationFrame(() => el.classList.add('in'));
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  function close() { document.removeEventListener('keydown', onKey, true); el.classList.remove('in'); setTimeout(() => el.remove(), 300); }
}
