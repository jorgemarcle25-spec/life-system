// Pestaña «Objetivos»: objetivos personales, hábitos y tablero de misiones por tipo.
import { h, icon, fmtNum } from '../dom.js';
import { taskRow, emptyState, card } from '../components.js';
import { segmented } from './agenda.js';
import { MISSION_TYPES } from '../../core/model.js';
import { isRecurring, describeRecurrence } from '../../core/recurrence.js';
import { occursOn } from '../../core/recurrence.js';
import { addDays } from '../../core/dates.js';
import { goalProgress } from '../../core/goals.js';
import { habitsForDay } from '../../core/habits.js';
import { goalCard, openGoalEditor, goalsEmpty } from '../goalSheets.js';
import { habitRow, openHabitEditor, habitsEmpty } from '../habitSheets.js';
import { bossesSection, openBossEditor } from '../bossSheets.js';

const SECTIONS = [{ id: 'goals', label: 'Objetivos' }, { id: 'bosses', label: 'Bosses' }, { id: 'habits', label: 'Hábitos' }, { id: 'missions', label: 'Misiones' }];

export function goalsView(ctx) {
  const section = ctx.ui.board.section || 'goals';
  const add = {
    goals: () => openGoalEditor(ctx, null),
    habits: () => openHabitEditor(ctx, null),
    bosses: () => openBossEditor(ctx, null),
    missions: () => ctx.actions.openEditor(null, { date: ctx.today, type: 'main' }),
  }[section];
  const header = h('header', { class: 'view-header' },
    h('h1', { class: 'view-title' }, 'Objetivos'),
    h('div', { class: 'header-actions' }, h('button', { class: 'icon-btn', 'aria-label': section === 'goals' ? 'Nuevo objetivo' : section === 'habits' ? 'Nuevo hábito' : section === 'bosses' ? 'Invocar Boss' : 'Nueva misión', onClick: add }, icon('plus', 22))));
  const nav = segmented(SECTIONS, section, (v) => ctx.setUI('board', { section: v }));
  const content = section === 'goals' ? goalsSection(ctx) : section === 'bosses' ? bossesSection(ctx) : section === 'habits' ? habitsSection(ctx) : missionsBoard(ctx);
  return h('div', { class: 'view view-goals' }, header, nav, ...content);
}

function goalsSection(ctx) {
  const goals = ctx.state.goals || [];
  if (!goals.length) return [goalsEmpty(ctx)];
  const filter = ctx.ui.board.goalFilter || 'active';
  const seg = segmented([{ id: 'active', label: 'En curso' }, { id: 'completed', label: 'Conseguidos' }, { id: 'other', label: 'Pausados' }], filter, (v) => ctx.setUI('board', { goalFilter: v }), 'segmented-sm');
  const list = goals.filter((g) => (filter === 'active' ? g.status === 'active' : filter === 'completed' ? g.status === 'completed' : g.status === 'paused' || g.status === 'abandoned'));
  const order = { critical: 0, high: 1, medium: 2, low: 3 };
  list.sort((a, b) => filter === 'completed' ? (b.completedAt || '').localeCompare(a.completedAt || '') : (order[a.priority] - order[b.priority]) || (a.targetDate || '9999').localeCompare(b.targetDate || '9999'));
  const active = goals.filter((g) => g.status === 'active');
  const avg = active.length ? active.reduce((a, g) => a + goalProgress(ctx.state, g).pct, 0) / active.length : 0;
  const summary = h('div', { class: 'goal-summary' },
    h('div', null, h('b', null, String(active.length)), h('span', null, 'en curso')),
    h('div', null, h('b', null, String(goals.filter((g) => g.status === 'completed').length)), h('span', null, 'conseguidos')),
    h('div', null, h('b', null, `${Math.round(avg * 100)}%`), h('span', null, 'progreso medio')));
  return [summary, seg, list.length ? h('div', { class: 'goal-list' }, list.map((g) => goalCard(ctx, g))) : h('div', { class: 'day-card-empty center' }, 'No hay objetivos en esta lista.')];
}

function habitsSection(ctx) {
  const habits = (ctx.state.habits || []);
  if (!habits.length) return [habitsEmpty(ctx)];
  const today = habitsForDay(ctx.state, ctx.today, ctx.today);
  const todayIds = new Set(today.map((x) => x.habit.id));
  const others = habits.filter((x) => !x.archived && !todayIds.has(x.id));
  const archived = habits.filter((x) => x.archived);
  const done = today.filter((x) => x.done).length;
  return [
    card('Hoy', h('span', { class: 'card-sub' }, `${done}/${today.length}`),
      today.length ? h('div', { class: 'task-list' }, today.map((it) => habitRow(ctx, it))) : h('p', { class: 'hint' }, 'Hoy no toca ningún hábito.')),
    others.length ? card('Otros días', null, h('div', { class: 'task-list' }, others.map((hb) => habitRow(ctx, { habit: hb, date: ctx.today, done: false, rest: false }, { showStats: true })))) : null,
    archived.length ? card('Archivados', null, h('div', { class: 'task-list' }, archived.map((hb) => habitRow(ctx, { habit: hb, date: ctx.today, done: false, rest: false }, { showStats: false })))) : null,
  ];
}

function missionsBoard(ctx) {
  const { state, today } = ctx;
  const status = ctx.ui.board.status;
  const seg = segmented([{ id: 'pending', label: 'Activas' }, { id: 'done', label: 'Completadas' }], status, (v) => ctx.setUI('board', { status: v }), 'segmented-sm');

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

  return [seg, ...[body].flat()];
}
