// Actividad reciente: filas tocables, detalle con ocultar / retirar e historial completo.
import { h, icon, fmtNum, openSheet, haptic, toast } from './dom.js';
import { card } from './components.js';
import { fmtLong, diffDays } from '../core/dates.js';
import * as A from '../core/activity.js';

const TYPE_NAMES = { goal: 'Objetivo', habit: 'Hábito', streak: 'Racha perfecta', bossWin: 'Boss Battle', journal: 'Diario', review: 'Revisión semanal' };
const typeName = (c) => TYPE_NAMES[c.type] || 'Misión';
const typeIcon = (state, c) => {
  if (c.type === 'streak') return '🔥';
  if (c.type === 'journal') return '📓';
  if (c.type === 'review') return '🧾';
  if (c.type === 'bossWin') return '⚔️';
  const cat = state.categories.find((x) => x.id === c.categoryId);
  return cat ? cat.icon : '✦';
};
const when = (today, day) => { const ago = diffDays(today, day); return ago === 0 ? 'hoy' : ago === 1 ? 'ayer' : `hace ${ago} d`; };

export function activityRow(ctx, c) {
  return h('button', { class: `recent-row ${c.hidden ? 'is-hidden' : ''}`, 'aria-label': `${c.title}, ${fmtNum(c.xp)} XP. Ver opciones`, onClick: () => openActivity(ctx, c.key) },
    h('span', { class: 'recent-icon' }, typeIcon(ctx.state, c)),
    h('span', { class: 'recent-title' }, c.title || typeName(c)),
    h('span', { class: 'muted small' }, when(ctx.today, c.day)),
    h('span', { class: 'recent-xp' }, `+${fmtNum(c.xp)}`));
}

export function activityCard(ctx) {
  const all = A.activityList(ctx.state, { includeHidden: true });
  if (!all.length) return null;
  const recent = A.activityList(ctx.state).slice(0, 5);
  return card('Actividad reciente', h('button', { class: 'link-btn', onClick: () => openActivityLog(ctx) }, 'Ver todo', icon('chevronR', 14)),
    recent.length ? h('div', { class: 'recent' }, recent.map((c) => activityRow(ctx, c)))
      : h('p', { class: 'muted small', style: { margin: 0 } }, 'Has ocultado toda la actividad reciente.'),
    h('p', { class: 'hint' }, 'Toca un registro para ocultarlo o retirar su XP.'));
}

export function openActivity(ctx, key) {
  openSheet({
    title: 'Registro de actividad',
    className: 'sheet-compact',
    render(body, sheet) {
      const state = ctx.store.get();
      const c = state.completions[key];
      if (!c) { sheet.close(); return; }
      const removable = A.canRemove(state, c);
      const cat = state.categories.find((x) => x.id === c.categoryId);
      body.append(h('div', { class: 'form' },
        h('div', { class: 'act-head' },
          h('span', { class: 'act-icon' }, typeIcon(state, c)),
          h('div', { class: 'act-main' }, h('b', null, c.title || typeName(c)), h('span', { class: 'muted small' }, [typeName(c), cat ? cat.name : null, fmtLong(c.day)].filter(Boolean).join(' · '))),
          h('span', { class: 'act-xp' }, `+${fmtNum(c.xp)} XP`)),
        h('button', { class: 'btn btn-ghost btn-block', onClick: () => {
          ctx.store.commit(c.hidden ? 'Mostrar registro' : 'Ocultar registro', (s) => A.setHidden(s, key, !c.hidden));
          haptic(); sheet.close();
          ctx.notify(c.hidden ? 'Registro visible de nuevo' : 'Registro oculto · conservas la XP', true);
        } }, icon(c.hidden ? 'eye' : 'eyeOff', 18), c.hidden ? 'Mostrar en la actividad' : 'Ocultar de la actividad (conservar XP)'),
        removable ? h('button', { class: 'btn btn-danger btn-block', onClick: () => {
          let r;
          try { r = ctx.store.commit('Retirar registro', (s) => A.removeActivity(s, key)); }
          catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return; }
          haptic('success'); sheet.close();
          ctx.notify(`Registro eliminado · ${fmtNum(r && r.xpDelta ? r.xpDelta : -c.xp)} XP`, true);
        } }, icon('trash', 16), A.removeLabel(c)) : h('p', { class: 'hint' }, A.removeReason(state, c)),
        h('p', { class: 'hint' }, 'Ambas acciones se pueden deshacer.')));
    },
  });
}

export function openActivityLog(ctx) {
  let showHidden = false;
  let unsub;
  openSheet({
    title: 'Historial de actividad',
    className: 'sheet-tall',
    onClose: () => unsub && unsub(),
    render(body) {
      const paint = () => {
        const state = ctx.store.get();
        const list = A.activityList(state, { includeHidden: showHidden }).slice(0, 300);
        const hiddenCount = Object.values(state.completions).filter((c) => c.hidden).length;
        const groups = [];
        for (const c of list) { const g = groups[groups.length - 1]; if (g && g.day === c.day) g.items.push(c); else groups.push({ day: c.day, items: [c] }); }
        body.replaceChildren(h('div', { class: 'form' },
          hiddenCount ? h('label', { class: 'switch-label switch-row' }, `Mostrar ocultos (${hiddenCount})`,
            h('input', { type: 'checkbox', class: 'switch', checked: showHidden || null, onChange: (e) => { showHidden = e.target.checked; paint(); } })) : null,
          groups.length ? groups.map((g) => h('div', { class: 'act-group' },
            h('div', { class: 'section-label' }, h('span', null, fmtLong(g.day)), h('span', { class: 'muted small' }, `+${fmtNum(g.items.reduce((a, c) => a + (c.xp || 0), 0))} XP`)),
            h('div', { class: 'recent' }, g.items.map((c) => activityRow(ctx, c)))))
            : h('p', { class: 'muted center' }, 'No hay actividad.')));
      };
      paint();
      unsub = ctx.store.subscribe(paint);
    },
  });
}
