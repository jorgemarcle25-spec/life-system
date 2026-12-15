// Revisión semanal: un ritual guiado para cerrar la semana y fijar el enfoque de la siguiente.
import { ledgerChange } from './engine.js';
import { startOfWeek, addDays, dow } from './dates.js';
import { periodSummary } from './stats.js';

export const reviewKey = (weekStart) => `review@${weekStart}`;

/** Semana que toca revisar: la actual a partir del viernes; si no, la anterior. Null si ya está hecha. */
export function reviewTarget(state, today) {
  const ws = state.settings.weekStart;
  const thisWeek = startOfWeek(today, ws);
  const d = dow(today);
  const lateInWeek = [5, 6, 0].includes(d);
  const target = lateInWeek ? thisWeek : addDays(thisWeek, -7);
  if (state.reviews[target]) return null;
  return target;
}

/** Nota de la semana (S, A, B, C, D) a partir del cumplimiento y la constancia. */
export function weekGrade(sum) {
  const rate = sum.rate.rate;
  const active = Math.min(1, sum.activeDays / 7);
  const score = rate == null ? active * 100 : rate * 70 + active * 30;
  const grade = score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D';
  const text = { S: 'Semana excepcional', A: 'Gran semana', B: 'Buena semana', C: 'Semana irregular', D: 'Semana para recuperar' }[grade];
  return { grade, score: Math.round(score), text };
}

export function weekReport(state, weekStart, today) {
  const sum = periodSummary(state, 'week', weekStart, today);
  return { sum, ...weekGrade(sum) };
}

export function saveReview(state, weekStart, input, today, now = new Date()) {
  const focus = (Array.isArray(input.focus) ? input.focus : []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 3);
  const rating = Number(input.rating);
  if (!(Number.isInteger(rating) && rating >= 1 && rating <= 10)) throw new Error('Puntúa la semana del 1 al 10.');
  const rep = weekReport(state, weekStart, today);
  const prev = state.reviews[weekStart];
  state.reviews[weekStart] = {
    weekStart,
    focusWeek: addDays(weekStart, 7),
    wins: String(input.wins || '').trim(),
    improve: String(input.improve || '').trim(),
    focus,
    focusDone: prev ? prev.focusDone.filter((i) => i < focus.length) : [],
    rating,
    grade: rep.grade,
    xp: rep.sum.xp,
    createdAt: prev ? prev.createdAt : now.toISOString(),
    updatedAt: now.toISOString(),
  };
  const xp = state.settings.progression.reviewXp ?? 100;
  if (!state.completions[reviewKey(weekStart)] && xp > 0) {
    return ledgerChange(state, reviewKey(weekStart), { title: 'Revisión semanal', date: weekStart, day: today, at: now.toISOString(), xp, categoryId: null, minutes: 0, type: 'review' });
  }
  return { changed: false, xpDelta: 0 };
}

export function deleteReview(state, weekStart) {
  delete state.reviews[weekStart];
  if (state.completions[reviewKey(weekStart)]) ledgerChange(state, reviewKey(weekStart), null);
}

/** Enfoque de la semana actual (fijado en la revisión anterior). */
export function currentFocus(state, today) {
  const ws = startOfWeek(today, state.settings.weekStart);
  return Object.values(state.reviews).find((r) => r.focusWeek === ws && r.focus.length) || null;
}

export function toggleFocus(state, weekStart, index) {
  const r = state.reviews[weekStart];
  if (!r) throw new Error('La revisión no existe.');
  r.focusDone = r.focusDone.includes(index) ? r.focusDone.filter((i) => i !== index) : [...r.focusDone, index];
}
