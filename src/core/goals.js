// Objetivos personales: cinco métodos de seguimiento, hitos, historial y recompensa.
import { uid, PRIORITIES } from './model.js';
import { isValidISO, toISO, fmtDuration } from './dates.js';
import { isRecurring } from './recurrence.js';
import { ledgerChange, ValidationError } from './engine.js';

export const GOAL_TRACKING = [
  { id: 'tasks', label: 'Misiones', hint: 'El progreso avanza al completar las misiones vinculadas.' },
  { id: 'quantity', label: 'Cuantificable', hint: 'Una cifra que actualizas: libros leídos, kilómetros, euros ahorrados…' },
  { id: 'time', label: 'Tiempo', hint: 'Horas dedicadas: registro manual más la duración de las misiones vinculadas.' },
  { id: 'manual', label: 'Manual', hint: 'Tú indicas el porcentaje de avance.' },
  { id: 'stages', label: 'Etapas', hint: 'El progreso es la proporción de hitos completados.' },
];

export const GOAL_HORIZONS = [
  { id: 'short', label: 'Corto plazo' },
  { id: 'medium', label: 'Medio plazo' },
  { id: 'long', label: 'Largo plazo' },
];

export const GOAL_STATUS = [
  { id: 'active', label: 'En curso' },
  { id: 'paused', label: 'En pausa' },
  { id: 'completed', label: 'Conseguido' },
  { id: 'abandoned', label: 'Abandonado' },
];

export const goalKey = (id) => `goal:${id}`;
export const findGoal = (state, id) => (state.goals || []).find((g) => g.id === id);

export function normalizeGoal(g) {
  const num = (v, d = 0) => (v === '' || v == null || !Number.isFinite(Number(v)) ? d : Number(v));
  return {
    id: g.id || uid(),
    name: String(g.name || '').trim(),
    description: g.description || '',
    motivation: g.motivation || '',
    horizon: g.horizon || 'medium',
    startDate: g.startDate,
    targetDate: g.targetDate || null,
    categoryId: g.categoryId || null,
    priority: g.priority || 'medium',
    xp: Number.isFinite(g.xp) ? g.xp : 500,
    tracking: g.tracking || 'manual',
    target: g.target === '' || g.target == null ? null : Number(g.target),
    unit: String(g.unit || '').trim(),
    current: num(g.current),
    targetMinutes: g.targetMinutes == null || g.targetMinutes === '' ? null : Number(g.targetMinutes),
    loggedMinutes: num(g.loggedMinutes),
    manualProgress: Math.max(0, Math.min(100, num(g.manualProgress))),
    milestones: Array.isArray(g.milestones) ? g.milestones.filter((m) => m && String(m.title || '').trim()).map((m) => ({ id: m.id || uid(), title: String(m.title).trim(), done: !!m.done, doneAt: m.doneAt || null })) : [],
    status: g.status || 'active',
    history: Array.isArray(g.history) ? g.history : [],
    createdAt: g.createdAt || new Date().toISOString(),
    completedAt: g.completedAt || null,
  };
}

export function validateGoal(g, state) {
  const e = [];
  if (!g.name) e.push('El nombre es obligatorio.');
  if (g.name.length > 120) e.push('El nombre no puede superar 120 caracteres.');
  if (!isValidISO(g.startDate)) e.push('La fecha de inicio no es válida.');
  if (g.targetDate && !isValidISO(g.targetDate)) e.push('La fecha objetivo no es válida.');
  if (g.targetDate && isValidISO(g.startDate) && g.targetDate < g.startDate) e.push('La fecha objetivo no puede ser anterior al inicio.');
  if (!GOAL_TRACKING.some((t) => t.id === g.tracking)) e.push('Método de seguimiento no válido.');
  if (!GOAL_HORIZONS.some((t) => t.id === g.horizon)) e.push('Plazo no válido.');
  if (!PRIORITIES.some((t) => t.id === g.priority)) e.push('Prioridad no válida.');
  if (!(Number.isInteger(g.xp) && g.xp >= 0 && g.xp <= 100000)) e.push('La recompensa debe ser un entero entre 0 y 100.000 XP.');
  if (g.tracking === 'quantity') {
    if (!(g.target > 0)) e.push('Indica una cantidad objetivo mayor que 0.');
    if (g.current < 0) e.push('La cantidad actual no puede ser negativa.');
  }
  if (g.tracking === 'time' && !(Number.isInteger(g.targetMinutes) && g.targetMinutes > 0)) e.push('Indica las horas objetivo.');
  if (g.tracking === 'stages' && !g.milestones.length) e.push('Añade al menos un hito para seguir el objetivo por etapas.');
  if (g.categoryId && state && !state.categories.some((c) => c.id === g.categoryId)) e.push('La categoría no existe.');
  return e;
}

/** Progreso de un objetivo: { value, target, pct (0..1), label } */
export function goalProgress(state, goal) {
  switch (goal.tracking) {
    case 'tasks': {
      const linked = state.tasks.filter((t) => t.goalId === goal.id && !isRecurring(t));
      const done = linked.filter((t) => state.completions[t.id]).length;
      return { value: done, target: linked.length, pct: linked.length ? done / linked.length : 0, label: linked.length ? `${done} de ${linked.length} misiones` : 'Sin misiones vinculadas' };
    }
    case 'quantity': {
      const pct = goal.target ? Math.min(1, goal.current / goal.target) : 0;
      return { value: goal.current, target: goal.target, pct, label: `${fmtQty(goal.current)} / ${fmtQty(goal.target)} ${goal.unit}`.trim() };
    }
    case 'time': {
      const fromTasks = Object.values(state.completions).filter((c) => c.goalId === goal.id).reduce((a, c) => a + (c.minutes || 0), 0);
      const minutes = goal.loggedMinutes + fromTasks;
      const pct = goal.targetMinutes ? Math.min(1, minutes / goal.targetMinutes) : 0;
      return { value: minutes, target: goal.targetMinutes, pct, label: `${fmtDuration(minutes) || '0 min'} de ${fmtDuration(goal.targetMinutes)}` };
    }
    case 'stages': {
      const done = goal.milestones.filter((m) => m.done).length;
      return { value: done, target: goal.milestones.length, pct: goal.milestones.length ? done / goal.milestones.length : 0, label: `${done} de ${goal.milestones.length} etapas` };
    }
    default:
      return { value: goal.manualProgress, target: 100, pct: goal.manualProgress / 100, label: `${Math.round(goal.manualProgress)}%` };
  }
}

const fmtQty = (n) => (n == null ? '—' : Number.isInteger(n) ? n.toLocaleString('es-ES') : n.toLocaleString('es-ES', { maximumFractionDigits: 2 }));

function pushHistory(goal, item, now) {
  goal.history.push({ id: uid(), at: now.toISOString(), day: toISO(now), ...item });
  if (goal.history.length > 500) goal.history.shift();
}

export function addGoal(state, input, now = new Date()) {
  const g = normalizeGoal({ ...input, id: uid(), status: 'active', history: [], completedAt: null, createdAt: now.toISOString() });
  const errors = validateGoal(g, state);
  if (errors.length) throw new ValidationError(errors);
  pushHistory(g, { kind: 'created', text: 'Objetivo creado' }, now);
  state.goals.push(g);
  return g;
}

export function updateGoal(state, id, patch) {
  const idx = state.goals.findIndex((g) => g.id === id);
  if (idx < 0) throw new Error('El objetivo no existe.');
  const old = state.goals[idx];
  const g = normalizeGoal({ ...old, ...patch, id, history: old.history, status: old.status, completedAt: old.completedAt, createdAt: old.createdAt });
  const errors = validateGoal(g, state);
  if (errors.length) throw new ValidationError(errors);
  const c = state.completions[goalKey(id)];
  if (c) Object.assign(c, { xp: g.xp, categoryId: g.categoryId, title: g.name });
  state.goals[idx] = g;
  return g;
}

/** Elimina el objetivo; sus misiones quedan sin vincular y la XP conseguida se conserva. */
/** Elimina el objetivo. `keepXp: false` retira también la recompensa ya ganada. */
export function deleteGoal(state, id, { keepXp = true } = {}) {
  if (!keepXp && state.completions[goalKey(id)]) ledgerChange(state, goalKey(id), null);
  state.goals = state.goals.filter((g) => g.id !== id);
  for (const b of state.bosses || []) if (b.goalId === id) b.goalId = null;
  for (const t of state.tasks) if (t.goalId === id) t.goalId = null;
}

/** Registra un avance. input: { set } | { add } (cantidad), { minutes } (tiempo), { percent } (manual); note opcional. */
export function logGoalProgress(state, id, input, now = new Date()) {
  const g = findGoal(state, id);
  if (!g) throw new Error('El objetivo no existe.');
  if (g.status === 'completed') throw new ValidationError(['El objetivo ya está conseguido. Reábrelo para seguir registrando avances.']);
  const note = String(input.note || '').trim().slice(0, 300);
  if (g.tracking === 'quantity') {
    const next = input.set != null ? Number(input.set) : g.current + Number(input.add);
    if (!Number.isFinite(next) || next < 0) throw new ValidationError(['Introduce una cantidad válida (0 o más).']);
    const delta = next - g.current;
    g.current = next;
    pushHistory(g, { kind: 'progress', delta, value: next, text: `${delta >= 0 ? '+' : ''}${fmtQty(delta)} ${g.unit}`.trim(), note }, now);
  } else if (g.tracking === 'time') {
    const m = Number(input.minutes);
    if (!Number.isInteger(m) || m === 0 || Math.abs(m) > 24 * 60) throw new ValidationError(['Introduce entre 1 y 1440 minutos.']);
    if (g.loggedMinutes + m < 0) throw new ValidationError(['No puedes restar más tiempo del registrado.']);
    g.loggedMinutes += m;
    pushHistory(g, { kind: 'progress', delta: m, value: g.loggedMinutes, text: `${m > 0 ? '+' : '−'}${fmtDuration(Math.abs(m))}`, note }, now);
  } else if (g.tracking === 'manual') {
    const p = Number(input.percent);
    if (!Number.isFinite(p) || p < 0 || p > 100) throw new ValidationError(['El porcentaje debe estar entre 0 y 100.']);
    const delta = p - g.manualProgress;
    g.manualProgress = p;
    pushHistory(g, { kind: 'progress', delta, value: p, text: `Progreso al ${Math.round(p)}%`, note }, now);
  } else if (note) {
    pushHistory(g, { kind: 'note', text: 'Nota', note }, now);
  } else {
    throw new ValidationError(['Este objetivo avanza con sus misiones o etapas.']);
  }
  return goalProgress(state, g);
}

export function toggleMilestone(state, goalId, milestoneId, now = new Date()) {
  const g = findGoal(state, goalId);
  const m = g && g.milestones.find((x) => x.id === milestoneId);
  if (!m) throw new Error('El hito no existe.');
  m.done = !m.done;
  m.doneAt = m.done ? now.toISOString() : null;
  pushHistory(g, { kind: 'milestone', text: `${m.done ? 'Hito conseguido' : 'Hito reabierto'}: ${m.title}` }, now);
  return m.done;
}

/** Marca el objetivo como conseguido y otorga su recompensa (una sola vez). */
export function completeGoal(state, id, now = new Date()) {
  const g = findGoal(state, id);
  if (!g) throw new Error('El objetivo no existe.');
  if (g.status === 'completed') return { changed: false };
  g.status = 'completed';
  g.completedAt = now.toISOString();
  pushHistory(g, { kind: 'completed', text: `Objetivo conseguido · +${g.xp} XP` }, now);
  return ledgerChange(state, goalKey(id), {
    goalId: g.id, title: g.name, date: toISO(now), day: toISO(now), at: now.toISOString(), xp: g.xp, categoryId: g.categoryId, minutes: 0, type: 'goal',
  }, g.categoryId);
}

/** Reabre un objetivo conseguido: revierte su recompensa. */
export function reopenGoal(state, id, now = new Date()) {
  const g = findGoal(state, id);
  if (!g || g.status !== 'completed') return { changed: false };
  g.status = 'active';
  g.completedAt = null;
  pushHistory(g, { kind: 'reopened', text: 'Objetivo reabierto' }, now);
  return ledgerChange(state, goalKey(id), null, g.categoryId);
}

export function setGoalStatus(state, id, status, now = new Date()) {
  const g = findGoal(state, id);
  if (!g) throw new Error('El objetivo no existe.');
  if (!['active', 'paused', 'abandoned'].includes(status)) throw new Error('Estado no válido.');
  if (g.status === 'completed') reopenGoal(state, id, now);
  g.status = status;
  pushHistory(g, { kind: 'status', text: `Estado: ${GOAL_STATUS.find((s) => s.id === status).label}` }, now);
}

export const goalsCompletedInRange = (state, from, to) =>
  Object.values(state.completions).filter((c) => c.type === 'goal' && c.day >= from && c.day <= to).length;
