// Racha de días perfectos: un día es perfecto cuando tenía misiones y se completaron todas.
// Cada día perfecto a partir del segundo seguido da XP extra, que crece con la racha.
// Los días sin misiones son neutros: ni suman ni rompen la racha.
// La bonificación vive en el registro (clave `streak@fecha`), así que deshacer o
// desmarcar una misión la recalcula y la XP nunca se duplica.
import { addDays, rangeDays } from './dates.js';
import { isRecurring, occursOn } from './recurrence.js';
import { occKey, ledgerChange, playerSummary } from './engine.js';

export const STREAK_MILESTONES = { 7: 100, 14: 200, 30: 500, 60: 750, 100: 1500, 365: 5000 };
export const DEFAULT_STREAK = { streakPerDay: 10, streakMax: 150 };
const PREFIX = 'streak@';
export const streakKey = (date) => PREFIX + date;

/** XP extra del día número `n` de la racha. */
export function streakBonus(n, prog = {}) {
  if (n < 2) return 0;
  const per = Number.isFinite(prog.streakPerDay) ? prog.streakPerDay : DEFAULT_STREAK.streakPerDay;
  const max = Number.isFinite(prog.streakMax) ? prog.streakMax : DEFAULT_STREAK.streakMax;
  return Math.max(0, Math.min(per * (n - 1), max)) + (STREAK_MILESTONES[n] || 0);
}

/** Estado de cada día desde que existe la racha: perfect / broken / empty, con la racha acumulada. */
export function streakDays(state, today) {
  const since = state.streakSince || today;
  if (since > today) return [];
  const byDate = new Map();
  const rec = [];
  for (const t of state.tasks) {
    if (isRecurring(t)) rec.push(t);
    else if (t.date >= since && t.date <= today) {
      if (!byDate.has(t.date)) byDate.set(t.date, []);
      byDate.get(t.date).push(t);
    }
  }
  let run = 0;
  const out = [];
  for (const d of rangeDays(since, today)) {
    const tasks = (byDate.get(d) || []).concat(rec.filter((t) => occursOn(t, d)));
    const done = tasks.filter((t) => state.completions[occKey(t, d)]).length;
    const status = !tasks.length ? 'empty' : done === tasks.length ? 'perfect' : 'broken';
    if (status === 'perfect') run++;
    else if (status === 'broken' && d !== today) run = 0;
    out.push({ date: d, status, total: tasks.length, done, run: status === 'perfect' ? run : 0 });
  }
  return out;
}

/** Resumen para la interfaz. */
export function streakInfo(state, today) {
  const days = streakDays(state, today);
  const prog = state.settings.progression;
  const last = days[days.length - 1];
  const prev = days.length > 1 ? days.slice(0, -1) : [];
  // Racha que llega hasta ayer (los días vacíos no la rompen)
  let carried = 0;
  for (let i = prev.length - 1; i >= 0; i--) {
    if (prev[i].status === 'perfect') { carried = prev[i].run; break; }
    if (prev[i].status === 'broken') break;
  }
  const todayPerfect = last && last.status === 'perfect';
  const current = todayPerfect ? last.run : carried;
  const best = days.reduce((m, d) => Math.max(m, d.run), 0);
  const nextDay = current + 1;
  const nextMilestone = Object.keys(STREAK_MILESTONES).map(Number).find((m) => m > current) || null;
  return {
    current,
    best,
    todayPerfect: !!todayPerfect,
    todayStatus: last ? last.status : 'empty',
    todayTotal: last ? last.total : 0,
    todayDone: last ? last.done : 0,
    todayBonus: todayPerfect ? streakBonus(last.run, prog) : 0,
    nextBonus: streakBonus(nextDay, prog),
    nextMilestone,
    recent: days.slice(-14),
  };
}

/**
 * Ajusta las bonificaciones del registro a la situación real de las misiones.
 * Devuelve los días premiados o retirados en este cambio.
 */
export function syncStreaks(state, today) {
  if (!state.streakSince) state.streakSince = today;
  const prog = state.settings.progression;
  const expected = new Map();
  for (const d of streakDays(state, today)) {
    const xp = d.status === 'perfect' ? streakBonus(d.run, prog) : 0;
    if (xp > 0) expected.set(streakKey(d.date), { date: d.date, run: d.run, xp });
  }
  const before = playerSummary(state);
  const awarded = [], revoked = [];
  for (const key of Object.keys(state.completions)) {
    if (!key.startsWith(PREFIX)) continue;
    const exp = expected.get(key);
    if (exp && state.completions[key].xp === exp.xp) { expected.delete(key); continue; }
    revoked.push({ date: state.completions[key].date, run: state.completions[key].run, xp: state.completions[key].xp });
    ledgerChange(state, key, null);
  }
  for (const [key, e] of expected) {
    ledgerChange(state, key, { date: e.date, day: e.date, at: new Date().toISOString(), xp: e.xp, run: e.run, type: 'streak', title: `Racha perfecta · día ${e.run}`, categoryId: null, minutes: 0 });
    awarded.push(e);
  }
  // Un recálculo (p. ej. al cambiar el importe) no es un premio nuevo
  const net = (list) => list.reduce((a, x) => a + x.xp, 0);
  const after = playerSummary(state);
  return {
    awarded: awarded.filter((a) => !revoked.some((r) => r.date === a.date)),
    revoked: revoked.filter((r) => !awarded.some((a) => a.date === r.date)),
    xpDelta: net(awarded) - net(revoked),
    before, after,
    leveledUp: after.level > before.level,
    rankUp: after.rank.id !== before.rank.id && after.level > before.level,
  };
}

export { addDays };
