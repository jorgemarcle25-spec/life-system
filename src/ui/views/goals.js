// Tablero de misiones por tipo. En la fase 2 se añadirán aquí los objetivos
// con hitos y en la fase 3 las Boss Battles con barra de resistencia.
import { h, icon, fmtNum } from '../dom.js';
import { taskRow, emptyState, card } from '../components.js';
import { segmented } from './agenda.js';
import { MISSION_TYPES } from '../../core/model.js';
import { isRecurring, describeRecurrence } from '../../core/recurrence.js';
import { occursOn } from '../../core/recurrence.js';
import { addDays } from '../../core/dates.js';

export function goalsView(ctx) {
  const { state, today } = ctx;
  const status = ctx.ui.board.status;

  const header = h('header', { class: 'view-header' },
    h('h1', { class: 'view-title' }, 'Objetivos'),
    h('div', { class: 'header-actions' }, h('button', { class: 'icon-btn', 'aria-label': 'Nueva misión', onClick: () => ctx.actions.openEditor(null, { date: today, type: 'main' }) }, icon('plus', 22))));

  const seg = segmented([{ id: 'pending', label: 'Activas' }, { id: 'done', label: 'Completadas' }], status, (v) => ctx.setUI('board', { status: v }));

  const groups = MISSION_TYPES.map((type) => {
    const tasks = state.tasks.filter((t) => t.type === type.id);
    let items;
    if (status === 'pending') {
      items = tasks
        .filter((t) => (isRecurring(t) ? !t.recurrence.until || t.recurrence.until >= today : !state.completions[t.id]))
        .map((task) => {
          if (!isRecurring(task)) return { task, date: task.date, done: false, subDone: state.subDone[task.id] || [] };
          // Próxima ocurrencia (máx. 400 días)
          let d = task.date > today ? task.date : today;
          for (let i = 0; i < 400 && !occursOn(task, d); i++) d = addDays(d, 1);
          const key = `${task.id}@${d}`;
          return { task, date: d, done: !!state.completions[key], subDone: state.subDone[key] || [] };
        })
        .sort((a, b) => a.date.localeCompare(b.date));
    } else {
      items = Object.values(state.completions)
        .filter((c) => c.type === type.id)
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 30);
    }
    return { type, items };
  });

  const total = groups.reduce((a, g) => a + g.items.length, 0);
  const body = total
    ? groups.filter((g) => g.items.length).map((g) => card(g.type.plural, h('span', { class: 'card-sub' }, String(g.items.length)),
        status === 'pending'
          ? h('div', { class: 'task-list' }, g.items.map((it) => {
              const row = taskRow(ctx, it, { showDate: true });
              if (isRecurring(it.task)) row.querySelector('.task-meta')?.append(h('span', { class: 'meta' }, describeRecurrence(it.task.recurrence)));
              return row;
            }))
          : h('div', { class: 'recent' }, g.items.map((c) => h('div', { class: 'recent-row' },
              h('span', { class: 'recent-icon' }, icon('check', 14)),
              h('span', { class: 'recent-title' }, c.title),
              h('span', { class: 'muted small' }, c.day.split('-').reverse().slice(0, 2).join('/')),
              h('span', { class: 'recent-xp' }, `+${fmtNum(c.xp)}`))))))
    : emptyState(status === 'pending'
        ? { iconName: 'target', title: 'Ninguna misión activa', text: 'Crea misiones principales para tus grandes metas y Boss Battles para tus mayores desafíos.', action: { label: 'Nueva misión', fn: () => ctx.actions.openEditor(null, { date: today, type: 'main' }) } }
        : { iconName: 'check', title: 'Aún no has completado misiones', text: 'Cada misión completada aparecerá aquí.' });

  return h('div', { class: 'view view-goals' }, header, seg, body);
}
