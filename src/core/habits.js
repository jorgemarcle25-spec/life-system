// Hábitos: registro de una pulsación, constancia tolerante y días de descanso.
// Regla de racha: un fallo aislado no rompe la racha (no suma, pero se perdona);
// sólo dos fallos programados seguidos la rompen. Los descansos no cuentan como fallo.
import { uid } from './model.js';
import { DIFFICULTIES, xpForDifficulty } from './progression.js';
import { isValidISO, toISO, dow, addDays, startOfWeek, rangeDays, diffDays } from './dates.js';
import { ledgerChange, ValidationError } from './engine.js';

export const HABIT_FREQUENCIES = [
  { id: 'daily', label: 'Todos los días' },
  { id: 'days', label: 'Días concretos' },
  { id: 'weekly', label: 'Veces por semana' },
];

export const habitKey = (id, date) => `habit:${id}@${date}`;
export const findHabit = (state, id) => (state.habits || []).find((h) => h.id === id);

export function normalizeHabit(h) {
  const f = h.frequency || {};
  return {
    id: h.id || uid(),
    name: String(h.name || '').trim(),
    icon: h.icon || '✨',
    categoryId: h.categoryId || null,
    difficulty: h.difficulty || 'easy',
    xp: Number.isFinite(h.xp) ? h.xp : 25,
    xpManual: !!h.xpManual,
    frequency: { type: f.type || 'daily', days: Array.isArray(f.days) ? f.days : [], times: Number(f.times) || 3 },
    startDate: h.startDate,
    restDays: Array.isArray(h.restDays) ? h.restDays : [],
    notes: h.notes || '',
    archived: !!h.archived,
    createdAt: h.createdAt || new Date().toISOString(),
  };
}

export function validateHabit(h, state) {
  const e = [];
  if (!h.name) e.push('El nombre es obligatorio.');
  if (h.name.length > 80) e.push('El nombre no puede superar 80 caracteres.');
  if (!isValidISO(h.startDate)) e.push('La fecha de inicio no es válida.');
  if (!HABIT_FREQUENCIES.some((f) => f.id === h.frequency.type)) e.push('Frecuencia no válida.');
  if (h.frequency.type === 'days' && !h.frequency.days.length) e.push('Elige al menos un día de la semana.');
  if (h.frequency.type === 'weekly' && !(Number.isInteger(h.frequency.times) && h.frequency.times >= 1 && h.frequency.times <= 7)) e.push('Las veces por semana deben estar entre 1 y 7.');
  if (!DIFFICULTIES.some((d) => d.id === h.difficulty)) e.push('Dificultad no válida.');
  if (!(Number.isInteger(h.xp) && h.xp >= 0 && h.xp <= 100000)) e.push('La experiencia debe ser un entero entre 0 y 100.000.');
  if (h.categoryId && state && !state.categories.some((c) => c.id === h.categoryId)) e.push('La categoría no existe.');
  return e;
}

function build(state, input) {
  const h = normalizeHabit(input);
  if (!h.xpManual) h.xp = xpForDifficulty(h.difficulty, state.settings.progression.difficultyXp);
  return h;
}

export function addHabit(state, input) {
  const h = build(state, { ...input, id: uid(), createdAt: new Date().toISOString(), restDays: [], archived: false });
  const errors = validateHabit(h, state);
  if (errors.length) throw new ValidationError(errors);
  state.habits.push(h);
  return h;
}

/** Edita un hábito. Los días ya registrados conservan la XP que ganaron. */
export function updateHabit(state, id, patch) {
  const idx = state.habits.findIndex((h) => h.id === id);
  if (idx < 0) throw new Error('El hábito no existe.');
  const old = state.habits[idx];
  const h = build(state, { ...old, ...patch, id, restDays: old.restDays, createdAt: old.createdAt });
  const errors = validateHabit(h, state);
  if (errors.length) throw new ValidationError(errors);
  state.habits[idx] = h;
  return h;
}

/** Elimina el hábito. Su historial de XP se conserva en el registro. */
export const deleteHabit = (state, id) => { state.habits = state.habits.filter((h) => h.id !== id); };

/** ¿Toca el hábito ese día? (los semanales pueden hacerse cualquier día) */
export function isScheduled(h, iso) {
  if (iso < h.startDate) return false;
  if (h.frequency.type === 'days') return h.frequency.days.includes(dow(iso));
  return true;
}

export const isRest = (h, iso) => h.restDays.includes(iso);
export const isHabitDone = (state, h, iso) => !!state.completions[habitKey(h.id, iso)];

export function toggleHabit(state, id, date, now = new Date()) {
  const h = findHabit(state, id);
  if (!h) throw new Error('El hábito no existe.');
  const today = toISO(now);
  if (date > today) throw new ValidationError(['No puedes registrar días futuros.']);
  if (date < h.startDate) throw new ValidationError(['Ese día es anterior al inicio del hábito.']);
  const key = habitKey(id, date);
  const done = !!state.completions[key];
  if (!done && isRest(h, date)) h.restDays = h.restDays.filter((d) => d !== date);
  return ledgerChange(state, key, done ? null : {
    habitId: h.id, title: h.name, date, day: date, at: now.toISOString(), xp: h.xp, categoryId: h.categoryId, minutes: 0, type: 'habit',
  }, h.categoryId);
}

/** Programa o quita un día de descanso (pasado o futuro). */
export function setRestDay(state, id, date, on) {
  const h = findHabit(state, id);
  if (!h) throw new Error('El hábito no existe.');
  if (on && isHabitDone(state, h, date)) throw new ValidationError(['Ese día ya está completado.']);
  h.restDays = h.restDays.filter((d) => d !== date);
  if (on) h.restDays.push(date);
}

/** Estado de un día: 'done' | 'rest' | 'missed' | 'pending' | 'off' | 'future' | 'before' */
export function dayStatus(state, h, iso, today) {
  if (iso < h.startDate) return 'before';
  if (isHabitDone(state, h, iso)) return 'done';
  if (isRest(h, iso)) return 'rest';
  if (iso > today) return 'future';
  if (h.frequency.type === 'weekly') return iso === today ? 'pending' : 'off';
  if (!isScheduled(h, iso)) return 'off';
  return iso === today ? 'pending' : 'missed';
}

/** Recorre una secuencia de resultados ('hit' | 'miss' | 'skip') y calcula rachas tolerantes. */
export function tolerantStreaks(seq) {
  // Mejor racha (hacia delante)
  let best = 0, run = 0, misses = 0;
  for (const r of seq) {
    if (r === 'hit') { run++; misses = 0; best = Math.max(best, run); }
    else if (r === 'miss') { misses++; if (misses >= 2) run = 0; }
  }
  // Racha actual (hacia atrás)
  let current = 0; misses = 0;
  for (let i = seq.length - 1; i >= 0; i--) {
    const r = seq[i];
    if (r === 'hit') { current++; misses = 0; }
    else if (r === 'miss') { misses++; if (misses >= 2) break; }
  }
  return { current, best: Math.max(best, current) };
}

export function habitStats(state, h, today) {
  const end = today;
  const total = Object.values(state.completions).filter((c) => c.habitId === h.id).length;
  if (h.startDate > end) return { current: 0, best: 0, unit: h.frequency.type === 'weekly' ? 'semanas' : 'días', consistency: null, total, thisWeek: 0 };

  if (h.frequency.type === 'weekly') {
    const weeks = [];
    const curWeek = startOfWeek(today, 1);
    for (let w = startOfWeek(h.startDate, 1); w <= curWeek; w = addDays(w, 7)) {
      const days = rangeDays(w, addDays(w, 6));
      const count = days.filter((d) => isHabitDone(state, h, d)).length;
      const rests = days.filter((d) => isRest(h, d)).length;
      const target = Math.max(0, h.frequency.times - rests);
      const isCurrent = w === curWeek;
      weeks.push(count >= target && target > 0 ? 'hit' : target === 0 ? 'skip' : isCurrent ? 'skip' : 'miss');
    }
    const thisWeek = rangeDays(curWeek, addDays(curWeek, 6)).filter((d) => isHabitDone(state, h, d)).length;
    const recent = weeks.slice(-9, -1).filter((r) => r !== 'skip');
    const s = tolerantStreaks(weeks);
    return { ...s, unit: 'semanas', consistency: recent.length ? recent.filter((r) => r === 'hit').length / recent.length : null, total, thisWeek, target: h.frequency.times };
  }

  const seq = [];
  for (const d of rangeDays(h.startDate, end)) {
    const st = dayStatus(state, h, d, today);
    seq.push(st === 'done' ? 'hit' : st === 'missed' ? 'miss' : 'skip');
  }
  const s = tolerantStreaks(seq);
  // Constancia de los últimos 30 días (hoy sólo cuenta si ya está hecho)
  const from = addDays(today, -29);
  let sched = 0, done = 0;
  for (const d of rangeDays(from > h.startDate ? from : h.startDate, end)) {
    const st = dayStatus(state, h, d, today);
    if (st === 'done') { sched++; done++; } else if (st === 'missed') sched++;
  }
  return { ...s, unit: 'días', consistency: sched ? done / sched : null, total };
}

/** Hábitos activos de un día con su estado. */
export function habitsForDay(state, date, today) {
  return (state.habits || [])
    .filter((h) => !h.archived && date >= h.startDate && (h.frequency.type === 'weekly' || isScheduled(h, date)))
    .map((h) => ({ habit: h, date, done: isHabitDone(state, h, date), rest: isRest(h, date), status: dayStatus(state, h, date, today) }));
}

/** Porcentaje de hábitos cumplidos en un rango (hábitos diarios / días concretos). */
export function habitConsistency(state, from, to, today) {
  let sched = 0, done = 0;
  for (const h of state.habits || []) {
    if (h.frequency.type === 'weekly') continue;
    for (const d of rangeDays(from, to < today ? to : today)) {
      const st = dayStatus(state, h, d, today);
      if (st === 'done') { sched++; done++; } else if (st === 'missed') sched++;
    }
  }
  return { sched, done, rate: sched ? done / sched : null };
}

export const daysSince = (from, to) => diffDays(to, from);
