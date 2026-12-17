import { catsOf } from './model.js';
// Resúmenes automáticos y estadísticas por categoría.
import { addDays, rangeDays, startOfWeek, startOfMonth, endOfMonth, addMonths, fmtShort, fmtDuration } from './dates.js';
import { completionsInRange, completionRate, categorySummaries } from './engine.js';
import { habitConsistency } from './habits.js';

export const PERIOD_KINDS = [
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mes' },
  { id: 'year', label: 'Año' },
];

/** Rango del periodo que contiene `iso`, y del anterior. */
export function periodRange(kind, iso, weekStart = 1) {
  if (kind === 'week') {
    const from = startOfWeek(iso, weekStart);
    return { from, to: addDays(from, 6), prevFrom: addDays(from, -7), prevTo: addDays(from, -1) };
  }
  if (kind === 'month') {
    const from = startOfMonth(iso);
    const prevFrom = addMonths(from, -1);
    return { from, to: endOfMonth(iso), prevFrom, prevTo: endOfMonth(prevFrom) };
  }
  const y = Number(iso.slice(0, 4));
  return { from: `${y}-01-01`, to: `${y}-12-31`, prevFrom: `${y - 1}-01-01`, prevTo: `${y - 1}-12-31` };
}

/** Resumen de un periodo con comparación respecto al anterior. */
export function periodSummary(state, kind, iso, today) {
  const r = periodRange(kind, iso, state.settings.weekStart);
  const list = completionsInRange(state, r.from, r.to);
  const prev = completionsInRange(state, r.prevFrom, r.prevTo);
  const xp = list.reduce((a, c) => a + c.xp, 0);
  const xpPrev = prev.reduce((a, c) => a + c.xp, 0);
  const missions = list.filter((c) => c.taskId).length;
  const habits = list.filter((c) => c.type === 'habit').length;
  const goals = list.filter((c) => c.type === 'goal');
  const minutes = list.reduce((a, c) => a + (c.minutes || 0), 0);
  const streakXp = list.filter((c) => c.type === 'streak').reduce((a, c) => a + c.xp, 0);
  const perfectDays = list.filter((c) => c.type === 'streak').length;

  const byDay = {};
  for (const c of list) byDay[c.day] = (byDay[c.day] || 0) + c.xp;
  const bestDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0] || null;
  const activeDays = Object.keys(byDay).length;

  const catXp = {};
  for (const c of list) for (const id of catsOf(c)) catXp[id] = (catXp[id] || 0) + c.xp;
  const cats = state.categories.map((c) => ({ ...c, xp: catXp[c.id] || 0 })).sort((a, b) => b.xp - a.xp);
  const top = cats[0] && cats[0].xp > 0 ? cats[0] : null;
  const neglected = cats.filter((c) => c.xp === 0);

  const rate = completionRate(state, r.from, r.to, today);
  const hab = habitConsistency(state, r.from, r.to, today);
  const daysElapsed = rangeDays(r.from, r.to < today ? r.to : today).length;

  return {
    kind, ...r, xp, xpPrev, delta: xpPrev ? (xp - xpPrev) / xpPrev : null,
    missions, habits, goals: goals.map((g) => g.title), minutes, streakXp, perfectDays, activeDays, daysElapsed,
    bestDay: bestDay ? { date: bestDay[0], xp: bestDay[1] } : null,
    top, neglected, rate, habitRate: hab.rate, isEmpty: list.length === 0,
  };
}

/** Frases del resumen, en tono informativo y sin presión. */
export function summaryLines(s, state) {
  if (s.isEmpty) return ['Aún no hay actividad registrada en este periodo.'];
  const lines = [];
  const unit = s.kind === 'week' ? 'la semana' : s.kind === 'month' ? 'el mes' : 'el año';
  lines.push(`Has ganado ${s.xp.toLocaleString('es-ES')} XP en ${s.activeDays} ${s.activeDays === 1 ? 'día activo' : 'días activos'}${s.daysElapsed ? ` de ${s.daysElapsed}` : ''}.`);
  if (s.delta != null) {
    const pct = Math.round(Math.abs(s.delta) * 100);
    lines.push(pct < 5 ? 'Un ritmo similar al del periodo anterior.' : s.delta > 0 ? `Un ${pct}% más que en el periodo anterior.` : `Un ${pct}% menos que en el periodo anterior: cada periodo es distinto, lo importante es la tendencia.`);
  }
  const parts = [];
  if (s.missions) parts.push(`${s.missions} ${s.missions === 1 ? 'misión' : 'misiones'}`);
  if (s.habits) parts.push(`${s.habits} ${s.habits === 1 ? 'registro de hábito' : 'registros de hábitos'}`);
  if (parts.length) lines.push(`Completado: ${parts.join(' y ')}.`);
  if (s.streakXp) lines.push(`Racha perfecta: ${s.perfectDays} ${s.perfectDays === 1 ? 'día premiado' : 'días premiados'} (+${s.streakXp.toLocaleString('es-ES')} XP extra).`);
  if (s.rate.rate != null) lines.push(`Cumplimiento de la agenda: ${Math.round(s.rate.rate * 100)}% (${s.rate.done} de ${s.rate.scheduled}).`);
  if (s.habitRate != null) lines.push(`Constancia en hábitos: ${Math.round(s.habitRate * 100)}%.`);
  if (s.minutes) lines.push(`Tiempo dedicado: ${fmtDuration(s.minutes)}.`);
  if (s.top) lines.push(`Área más trabajada: ${s.top.icon} ${s.top.name}.`);
  if (s.bestDay) lines.push(`Mejor día: ${fmtShort(s.bestDay.date)} (${s.bestDay.xp.toLocaleString('es-ES')} XP).`);
  if (s.goals.length) lines.push(`Objetivos conseguidos: ${s.goals.join(', ')}.`);
  if (s.neglected.length && s.neglected.length < state.categories.length) lines.push(`Sin actividad en ${unit}: ${s.neglected.slice(0, 3).map((c) => c.name).join(', ')}${s.neglected.length > 3 ? '…' : ''}.`);
  return lines;
}

/** Historial de una categoría: XP acumulada por semana y últimas entradas. */
export function categoryHistory(state, categoryId, today, weeks = 12) {
  const entries = Object.values(state.completions).filter((c) => catsOf(c).includes(categoryId));
  const summary = categorySummaries(state).find((c) => c.id === categoryId);
  const start = startOfWeek(addDays(today, -7 * (weeks - 1)), 1);
  let acc = entries.filter((c) => c.day < start).reduce((a, c) => a + c.xp, 0);
  const series = [];
  for (let w = start; w <= today; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    const wk = entries.filter((c) => c.day >= w && c.day <= end);
    const xp = wk.reduce((a, c) => a + c.xp, 0);
    acc += xp;
    series.push({ week: w, xp, cumulative: acc, count: wk.length, minutes: wk.reduce((a, c) => a + (c.minutes || 0), 0) });
  }
  return {
    summary,
    series,
    total: entries.length,
    minutes: entries.reduce((a, c) => a + (c.minutes || 0), 0),
    recent: entries.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15),
  };
}
