// Retos diarios del Sistema: tres retos que cambian cada día, elegidos de forma
// determinista a partir de la fecha. La recompensa vive en el registro
// (`challenge@fecha@id`) y se sincroniza sola, como la racha: si dejas de cumplir
// un reto de hoy (p. ej. desmarcas una misión), su XP se retira. Los días
// pasados quedan congelados.
import { ledgerChange, findTask, playerSummary } from './engine.js';
import { journalKey, isRewarded } from './journal.js';

export const CHALLENGE_PREFIX = 'challenge@';
export const challengeKey = (date, id) => `${CHALLENGE_PREFIX}${date}@${id}`;
export const ALL_BONUS = 50;

const isMission = (c) => !!c.taskId;
const todayMissions = (state, date) => Object.values(state.completions).filter((c) => isMission(c) && c.day === date);
const todayHabits = (state, date) => Object.values(state.completions).filter((c) => c.type === 'habit' && c.date === date);
const localHour = (iso) => { const d = new Date(iso); return d.getHours(); };

/** Catálogo de retos. `measure` devuelve el progreso actual (número). */
export const CHALLENGES = [
  { id: 'missions3', icon: '⚔️', title: 'Completa 3 misiones', target: 3, xp: 25, measure: (s, d) => todayMissions(s, d).length },
  { id: 'missions5', icon: '🗡️', title: 'Completa 5 misiones', target: 5, xp: 40, measure: (s, d) => todayMissions(s, d).length },
  { id: 'hard', icon: '🔥', title: 'Completa una misión difícil o superior', target: 1, xp: 35, measure: (s, d) => todayMissions(s, d).filter((c) => (c.xp || 0) >= ((s.settings.progression.difficultyXp || {}).hard ?? 100)).length },
  { id: 'morning', icon: '🌅', title: 'Completa 2 misiones antes de las 12:00', target: 2, xp: 30, measure: (s, d) => todayMissions(s, d).filter((c) => c.at && localHour(c.at) < 12).length },
  { id: 'variety', icon: '🎲', title: 'Completa misiones de 2 atributos distintos', target: 2, xp: 30, measure: (s, d) => new Set(todayMissions(s, d).map((c) => c.categoryId).filter(Boolean)).size },
  { id: 'focus', icon: '⏱️', title: 'Suma 60 minutos de misiones', target: 60, unit: 'min', xp: 35, measure: (s, d) => todayMissions(s, d).reduce((a, c) => a + (c.minutes || 0), 0) },
  { id: 'priority', icon: '🎯', title: 'Completa una misión de prioridad alta', target: 1, xp: 30, measure: (s, d) => todayMissions(s, d).filter((c) => { const t = findTask(s, c.taskId); return t && (t.priority === 'high' || t.priority === 'critical'); }).length },
  { id: 'xp150', icon: '⚡', title: 'Gana 150 XP con misiones y hábitos', target: 150, unit: 'XP', xp: 40, measure: (s, d) => todayMissions(s, d).concat(todayHabits(s, d)).reduce((a, c) => a + (c.xp || 0), 0) },
  { id: 'habit', icon: '🔁', title: 'Registra un hábito', target: 1, xp: 20, needs: 'habits', measure: (s, d) => todayHabits(s, d).length },
  { id: 'habits3', icon: '♻️', title: 'Registra 3 hábitos', target: 3, xp: 35, needs: 'habits3', measure: (s, d) => todayHabits(s, d).length },
  { id: 'journal', icon: '📓', title: 'Escribe en tu diario', target: 1, xp: 20, measure: (s, d) => (s.completions[journalKey(d)] || isRewarded(s.journal && s.journal[d]) ? 1 : 0) },
];

const hash = (str) => { let x = 2166136261; for (const ch of str) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };

/** Los tres retos del día (siempre los mismos para una fecha y un conjunto de datos). */
export function dailyChallenges(state, date) {
  const activeHabits = (state.habits || []).filter((x) => !x.archived).length;
  const pool = CHALLENGES.filter((c) => !c.needs || (c.needs === 'habits' && activeHabits >= 1) || (c.needs === 'habits3' && activeHabits >= 3));
  // Nunca dos retos de «cantidad de misiones» el mismo día
  const picked = [];
  let seed = hash(date);
  const left = pool.slice();
  while (picked.length < 3 && left.length) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519) >>> 0;
    const c = left.splice(seed % left.length, 1)[0];
    if (picked.some((p) => p.id.startsWith('missions')) && c.id.startsWith('missions')) continue;
    if (picked.some((p) => p.id.startsWith('habit')) && c.id.startsWith('habit')) continue;
    picked.push(c);
  }
  return picked;
}

/** Progreso de los retos de un día. */
export function challengeStatus(state, date) {
  const list = dailyChallenges(state, date).map((c) => {
    const value = c.measure(state, date);
    const done = value >= c.target;
    return { id: c.id, icon: c.icon, title: c.title, target: c.target, unit: c.unit || '', xp: c.xp, value: Math.min(value, c.target), done, claimed: !!state.completions[challengeKey(date, c.id)] };
  });
  const allDone = list.length > 0 && list.every((c) => c.done);
  return { list, allDone, bonus: ALL_BONUS, bonusClaimed: !!state.completions[challengeKey(date, 'all')], doneCount: list.filter((c) => c.done).length };
}

/** Concede o retira la XP de los retos de hoy según el progreso real. */
export function syncChallenges(state, today) {
  if (state.settings && state.settings.challenges === false) return null;
  const st = challengeStatus(state, today);
  const before = playerSummary(state);
  const awarded = [], revoked = [];
  const want = new Map();
  for (const c of st.list) if (c.done) want.set(challengeKey(today, c.id), { xp: c.xp, title: `Reto: ${c.title}`, id: c.id });
  if (st.allDone) want.set(challengeKey(today, 'all'), { xp: ALL_BONUS, title: 'Retos del día completados', id: 'all' });
  const prefix = `${CHALLENGE_PREFIX}${today}@`;
  for (const key of Object.keys(state.completions)) {
    if (!key.startsWith(prefix)) continue;
    if (want.has(key)) { want.delete(key); continue; }
    revoked.push({ ...state.completions[key] });
    ledgerChange(state, key, null);
  }
  for (const [key, e] of want) {
    ledgerChange(state, key, { date: today, day: today, at: new Date().toISOString(), xp: e.xp, type: 'challenge', challengeId: e.id, title: e.title, categoryId: null, minutes: 0 });
    awarded.push(e);
  }
  if (!awarded.length && !revoked.length) return null;
  const after = playerSummary(state);
  return { awarded, revoked, xpDelta: awarded.reduce((a, x) => a + x.xp, 0) - revoked.reduce((a, x) => a + (x.xp || 0), 0), before, after, leveledUp: after.level > before.level, rankUp: after.rank.id !== before.rank.id && after.level > before.level, done: true };
}
