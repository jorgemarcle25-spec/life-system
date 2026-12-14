// Misiones rápidas: plantillas de misiones de uso frecuente que se añaden a un día con un toque.
import { uid } from './model.js';
import { addTask, buildTask, ValidationError } from './engine.js';
import { validateTask } from './model.js';

const FIELDS = ['title', 'notes', 'type', 'categoryId', 'difficulty', 'priority', 'xp', 'xpManual', 'time', 'duration'];

export function normalizeQuick(q) {
  const out = { id: q.id || uid() };
  for (const f of FIELDS) out[f] = q[f] ?? null;
  out.title = String(q.title || '').trim();
  out.type = q.type || 'daily';
  out.difficulty = q.difficulty || 'normal';
  out.priority = q.priority || 'medium';
  out.xpManual = !!q.xpManual;
  out.subtasks = Array.isArray(q.subtasks) ? q.subtasks.map((s) => String(typeof s === 'string' ? s : s && s.title || '').trim()).filter(Boolean) : [];
  out.uses = Number(q.uses) || 0;
  out.lastUsed = q.lastUsed || null;
  return out;
}

/** Crea los datos de una misión a partir de una misión rápida (sin id ni fecha). */
function taskInput(q, date) {
  const input = { ...q, date, quickId: q.id, recurrence: { type: 'none' }, subtasks: q.subtasks.map((title) => ({ title })) };
  delete input.id; delete input.uses; delete input.lastUsed;
  if (!q.xpManual) delete input.xp;
  return input;
}

export function validateQuick(state, q) {
  const errors = validateTask(buildTask(state, taskInput(q, '2000-01-01')), state);
  return errors;
}

export function addQuick(state, input) {
  const q = normalizeQuick({ ...input, id: uid() });
  const errors = validateQuick(state, q);
  if (errors.length) throw new ValidationError(errors);
  state.quickMissions.push(q);
  return q;
}

export function updateQuick(state, id, patch) {
  const i = state.quickMissions.findIndex((q) => q.id === id);
  if (i < 0) throw new Error('La misión rápida no existe.');
  const q = normalizeQuick({ ...state.quickMissions[i], ...patch, id });
  const errors = validateQuick(state, q);
  if (errors.length) throw new ValidationError(errors);
  state.quickMissions[i] = q;
  return q;
}

export function deleteQuick(state, id) {
  state.quickMissions = state.quickMissions.filter((q) => q.id !== id);
}

export function moveQuick(state, id, dir) {
  const list = state.quickMissions;
  const i = list.findIndex((q) => q.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
}

/** Datos de misión rápida a partir de una misión existente. */
export function quickFromTask(task) {
  return { ...task, subtasks: (task.subtasks || []).map((s) => s.title) };
}

/** Añade la misión rápida al día indicado. */
export function useQuick(state, id, date) {
  const q = state.quickMissions.find((x) => x.id === id);
  if (!q) throw new Error('La misión rápida no existe.');
  const t = addTask(state, taskInput(q, date));
  q.uses = (q.uses || 0) + 1;
  q.lastUsed = date;
  return t;
}

/** Cuántas misiones creadas desde cada misión rápida hay en un día. */
export function quickUsedOn(state, date) {
  const out = {};
  for (const t of state.tasks) if (t.quickId && t.date === date && t.recurrence.type === 'none') out[t.quickId] = (out[t.quickId] || 0) + 1;
  return out;
}
