// Boss Battles: enemigos con barra de vida. Se les hace daño completando misiones
// (cada misión quita tanta vida como XP da) o, si nacen de un objetivo, avanzando en
// ese objetivo. Al dejarlos a 0 se asesta el golpe final.
// - Bosses con vida propia (`hpMax`): el daño es la XP de las misiones vinculadas
//   (también cada día de una misión que se repite) o, en el Boss semanal (`scope: 'all'`),
//   la de todas las misiones y hábitos de su semana.
// - Bosses antiguos (sin `hpMax`): la vida es el % de misiones vinculadas completadas.
import { uid, PRIORITIES } from './model.js';
import { ledgerChange, isDone, ValidationError } from './engine.js';
import { goalProgress } from './goals.js';
import { isRecurring } from './recurrence.js';
import { isValidISO, toISO, addDays } from './dates.js';

export const BOSS_TIERS = [
  { id: 'elite', label: 'Élite', hp: 1000, xp: 500, aura: '#4f8cff' },
  { id: 'boss', label: 'Jefe', hp: 2500, xp: 1000, aura: '#9b6bff' },
  { id: 'calamity', label: 'Calamidad', hp: 5000, xp: 2500, aura: '#ff5d6c' },
  { id: 'monarch', label: 'Monarca', hp: 10000, xp: 5000, aura: '#f5c451' },
];
export const BOSS_ICONS = ['🐉', '👹', '💀', '🦂', '🐺', '🧟', '👁️', '🕷️', '🦇', '🔥', '⚡', '🌑', '🗿', '🤖', '👾', '🧛'];
export const bossKey = (id) => `boss:${id}`;
export const findBoss = (state, id) => (state.bosses || []).find((b) => b.id === id);
export const tierOf = (id) => BOSS_TIERS.find((t) => t.id === id) || BOSS_TIERS[1];

export function normalizeBoss(b) {
  const tier = tierOf(b.tier);
  return {
    id: b.id || uid(),
    name: String(b.name || '').trim(),
    epithet: String(b.epithet || '').trim(),
    icon: b.icon || '🐉',
    description: b.description || '',
    tier: tier.id,
    xp: Number.isFinite(b.xp) ? b.xp : tier.xp,
    categoryId: b.categoryId || null,
    goalId: b.goalId || null,
    deadline: b.deadline || null,
    status: b.status || 'active',
    hpMax: Number.isInteger(b.hpMax) && b.hpMax > 0 ? b.hpMax : null,
    seed: Number.isInteger(b.seed) ? b.seed : seedOf(b.id || b.name || 'boss'),
    auto: !!b.auto,
    scope: b.scope === 'all' ? 'all' : 'linked',
    startDate: b.startDate || null,
    endDate: b.endDate || null,
    createdAt: b.createdAt || new Date().toISOString(),
    defeatedAt: b.defeatedAt || null,
  };
}

export function seedOf(str) { let x = 2166136261; for (const ch of String(str)) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; }

export function validateBoss(b, state) {
  const e = [];
  if (!b.name) e.push('El Boss necesita un nombre.');
  if (b.name.length > 80) e.push('El nombre no puede superar 80 caracteres.');
  if (!(Number.isInteger(b.xp) && b.xp >= 0 && b.xp <= 100000)) e.push('La recompensa debe ser un número entero entre 0 y 100.000.');
  if (b.deadline && !isValidISO(b.deadline)) e.push('La fecha límite no es válida.');
  if (b.goalId && !(state.goals || []).some((g) => g.id === b.goalId)) e.push('El objetivo asociado no existe.');
  if (b.hpMax != null && !(b.hpMax >= 50 && b.hpMax <= 1000000)) e.push('La vida del Boss debe estar entre 50 y 1.000.000 HP.');
  return e;
}

export function addBoss(state, input) {
  const id = uid();
  // Los Bosses nuevos tienen vida de verdad: cada misión vinculada les quita su XP.
  const hpMax = input.goalId ? null : (Number.isInteger(input.hpMax) ? input.hpMax : tierOf(input.tier).hp);
  const b = normalizeBoss({ ...input, id, hpMax, seed: Number.isInteger(input.seed) ? input.seed : seedOf(id), createdAt: new Date().toISOString(), status: 'active' });
  const errors = validateBoss(b, state);
  if (errors.length) throw new ValidationError(errors);
  state.bosses.push(b);
  return b;
}

export function updateBoss(state, id, patch) {
  const i = state.bosses.findIndex((b) => b.id === id);
  if (i < 0) throw new Error('El Boss no existe.');
  const b = normalizeBoss({ ...state.bosses[i], ...patch, id });
  const errors = validateBoss(b, state);
  if (errors.length) throw new ValidationError(errors);
  state.bosses[i] = b;
  const c = state.completions[bossKey(id)];
  if (c) Object.assign(c, { xp: b.xp, title: `Boss derrotado: ${b.name}`, categoryId: b.categoryId });
  return b;
}

/** Elimina el Boss: las misiones quedan desvinculadas y la XP ya ganada se conserva. */
export function deleteBoss(state, id) {
  state.bosses = state.bosses.filter((b) => b.id !== id);
  for (const t of state.tasks) if (t.bossId === id) t.bossId = null;
}

/** Convierte un objetivo en Boss: el avance del objetivo es el daño. */
export function bossFromGoal(state, goalId, tier = 'boss') {
  const g = (state.goals || []).find((x) => x.id === goalId);
  if (!g) throw new Error('El objetivo no existe.');
  if (state.bosses.some((b) => b.goalId === goalId && b.status === 'active')) throw new Error('Este objetivo ya tiene un Boss activo.');
  return addBoss(state, { name: g.name, epithet: 'Guardián del objetivo', goalId, categoryId: g.categoryId, tier, deadline: g.targetDate });
}

const dayOf = (c) => c.day || c.date || (c.at || '').slice(0, 10);

/** ¿Este registro daña al Boss? */
export function hitsBoss(boss, c, taskBoss) {
  if (!c || !(c.xp > 0)) return false;
  if (boss.scope === 'all') {
    if (!(c.taskId || c.type === 'habit')) return false;
    const d = dayOf(c);
    return (!boss.startDate || d >= boss.startDate) && (!boss.endDate || d <= boss.endDate);
  }
  return c.bossId === boss.id || (!!c.taskId && taskBoss && taskBoss.get(c.taskId) === boss.id);
}

/** Vida, daño y misiones vinculadas. */
export function bossStatus(state, boss) {
  const tier = tierOf(boss.tier);
  const linked = state.tasks.filter((t) => t.bossId === boss.id);
  let pct;
  let source;
  let hits;
  let damage = 0;
  const goal = boss.goalId ? (state.goals || []).find((g) => g.id === boss.goalId) : null;
  const hpMax = goal ? tier.hp : boss.hpMax || tier.hp;
  if (goal) {
    hits = Object.values(state.completions).filter((c) => c.bossId === boss.id);
    pct = goal.status === 'completed' ? 1 : goalProgress(state, goal).pct;
    source = 'goal';
  } else if (boss.hpMax) {
    const taskBoss = new Map(linked.map((t) => [t.id, boss.id]));
    hits = Object.values(state.completions).filter((c) => hitsBoss(boss, c, taskBoss));
    damage = hits.reduce((a, c) => a + c.xp, 0);
    pct = damage / boss.hpMax;
    source = 'hp';
  } else {
    // Modelo antiguo: % de misiones puntuales vinculadas completadas.
    hits = Object.values(state.completions).filter((c) => c.bossId === boss.id);
    const oneOff = linked.filter((t) => !isRecurring(t));
    const total = oneOff.reduce((a, t) => a + Math.max(1, t.xp), 0);
    const done = oneOff.filter((t) => isDone(state, t, t.date)).reduce((a, t) => a + Math.max(1, t.xp), 0);
    pct = total ? done / total : 0;
    source = 'tasks';
  }
  hits.sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  pct = Math.max(0, Math.min(1, pct));
  const hp = Math.round(hpMax * (1 - pct));
  return {
    tier, pct, hpMax, hp, damage, source, goal, linked, hits,
    pending: linked.filter((t) => !isRecurring(t) && !isDone(state, t, t.date)),
    ready: boss.status === 'active' && pct >= 1 && (source !== 'tasks' || linked.length > 0),
    defeated: boss.status === 'defeated',
  };
}

/** Golpe final: sólo cuando la vida está a 0. Da la recompensa del Boss. */
export function defeatBoss(state, id, now = new Date()) {
  const b = findBoss(state, id);
  if (!b) throw new Error('El Boss no existe.');
  if (b.status === 'defeated') throw new Error('Este Boss ya ha sido derrotado.');
  const st = bossStatus(state, b);
  if (!st.ready) throw new Error(`Al Boss aún le quedan ${st.hp.toLocaleString('es-ES')} HP.`);
  b.status = 'defeated';
  b.defeatedAt = now.toISOString();
  const day = toISO(now);
  return ledgerChange(state, bossKey(id), { title: `Boss derrotado: ${b.name}`, date: day, day, at: now.toISOString(), xp: b.xp, categoryId: b.categoryId, minutes: 0, type: 'bossWin', defeatedBossId: b.id }, b.categoryId);
}

export function reviveBoss(state, id) {
  const b = findBoss(state, id);
  if (!b) throw new Error('El Boss no existe.');
  b.status = 'active';
  b.defeatedAt = null;
  return ledgerChange(state, bossKey(id), null, b.categoryId);
}

/** Retirada: el Boss queda archivado sin recompensa. */
// ───────────── Boss semanal generado automáticamente ─────────────
const NAMES = ['Vorgath', 'Morvax', "Kael'zur", 'Nyxara', 'Gorrak', 'Zhulmar', 'Thrann', 'Velkor', 'Azharoth', 'Skarn', 'Mordrel', 'Xyleth', 'Brakkus', 'Ilvhara', 'Drathis', 'Ombrex', 'Kragmor', 'Sylvex', 'Ruuthar', 'Vexalia'];
const EPITHETS = [
  ['Señor de la Pereza', 'Se alimenta de cada «luego lo hago».'],
  ['Devorador de Mañanas', 'Engulle las horas antes de que empiecen.'],
  ['Rey de las Excusas', 'Cada excusa que aceptas le hace más fuerte.'],
  ['Heraldo del Caos', 'Siembra desorden en tu agenda.'],
  ['Tejedor de Distracciones', 'Teje redes de notificaciones y vídeos infinitos.'],
  ['Guardián del Sofá', 'Su peso te ancla al descanso eterno.'],
  ['Coloso de la Procrastinación', 'Crece cada vez que aplazas una misión.'],
  ['Sombra de la Duda', 'Susurra que no eres capaz. Demuéstrale que se equivoca.'],
  ['Titán del Cansancio', 'Drena tu energía golpe a golpe.'],
  ['Reina del Desorden', 'Convierte tu espacio en su guarida.'],
  ['Bestia del Scroll Infinito', 'Hipnotiza con pantallas sin fin.'],
  ['Espectro de la Rutina Rota', 'Aparece cuando la constancia flaquea.'],
];
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** XP media semanal de misiones y hábitos de las últimas 4 semanas. */
export function weeklyPace(state, today) {
  const from = addDays(today, -28);
  let xp = 0;
  for (const c of Object.values(state.completions)) {
    if (!(c.taskId || c.type === 'habit')) continue;
    const d = dayOf(c);
    if (d >= from && d < today) xp += c.xp || 0;
  }
  return xp / 4;
}

const tierForHp = (hp) => (hp <= 1000 ? 'elite' : hp <= 3000 ? 'boss' : hp <= 7000 ? 'calamity' : 'monarch');

/** Crea el Boss de la semana: su vida se ajusta a tu ritmo reciente. */
export function generateWeeklyBoss(state, today) {
  const seed = seedOf('weekly@' + today + '@' + (state.bosses || []).length);
  const r = rng(seed);
  const pace = weeklyPace(state, today);
  const hpMax = Math.max(400, Math.min(25000, Math.round((pace ? pace * 0.85 : 600) / 50) * 50));
  const [epithet, description] = EPITHETS[Math.floor(r() * EPITHETS.length)];
  const name = NAMES[Math.floor(r() * NAMES.length)];
  const tier = tierForHp(hpMax);
  const xp = Math.max(100, Math.round((hpMax * 0.3) / 10) * 10);
  return addBoss(state, { name, epithet, description: `${description} Todas tus misiones y hábitos de esta semana le hacen daño.`, tier, hpMax, xp, seed, auto: true, scope: 'all', startDate: today, endDate: addDays(today, 6), deadline: addDays(today, 6), icon: '👾' });
}

/**
 * Mantiene el ciclo del Boss semanal: el que termina su semana con la vida a 0 cae
 * solo (con recompensa); si no, escapa. Después aparece uno nuevo.
 */
/** ¿Hay algo que hacer en el ciclo semanal? (para no crear cambios vacíos) */
export function bossesNeedSync(state, today) {
  if (!state.settings || state.settings.autoBosses === false) return false;
  const list = state.bosses || [];
  if (list.some((b) => b.auto && b.status === 'active' && b.endDate && b.endDate < today)) return true;
  return !list.some((b) => b.auto && (b.status === 'active' || (b.endDate && b.endDate >= today && b.startDate <= today)));
}

export function syncBosses(state, today, now = new Date()) {
  if (!state.settings || state.settings.autoBosses === false) return { spawned: null, ended: [] };
  const ended = [];
  for (const b of state.bosses || []) {
    if (!b.auto || b.status !== 'active' || !b.endDate || b.endDate >= today) continue;
    const st = bossStatus(state, b);
    if (st.ready) { defeatBoss(state, b.id, now); ended.push({ boss: b, result: 'defeated' }); }
    else { b.status = 'escaped'; ended.push({ boss: b, result: 'escaped' }); }
  }
  const covering = (state.bosses || []).some((b) => b.auto && (b.status === 'active' || (b.endDate && b.endDate >= today && b.startDate <= today)));
  const spawned = covering ? null : generateWeeklyBoss(state, today);
  return { spawned, ended };
}

export function setBossStatus(state, id, status) {
  const b = findBoss(state, id);
  if (!b) throw new Error('El Boss no existe.');
  if (b.status === 'defeated') reviveBoss(state, id);
  b.status = status;
}

export { PRIORITIES };
