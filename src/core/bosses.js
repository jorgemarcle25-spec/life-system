// Boss Battles: enemigos con barra de vida. Se les hace daño completando las
// misiones vinculadas (cada misión quita tanta vida como XP da) o, si nacen de un
// objetivo, avanzando en ese objetivo. Al dejarlos a 0 se asesta el golpe final.
import { uid, PRIORITIES } from './model.js';
import { ledgerChange, isDone, ValidationError } from './engine.js';
import { goalProgress } from './goals.js';
import { isRecurring } from './recurrence.js';
import { isValidISO, toISO } from './dates.js';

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
    createdAt: b.createdAt || new Date().toISOString(),
    defeatedAt: b.defeatedAt || null,
  };
}

export function validateBoss(b, state) {
  const e = [];
  if (!b.name) e.push('El Boss necesita un nombre.');
  if (b.name.length > 80) e.push('El nombre no puede superar 80 caracteres.');
  if (!(Number.isInteger(b.xp) && b.xp >= 0 && b.xp <= 100000)) e.push('La recompensa debe ser un número entero entre 0 y 100.000.');
  if (b.deadline && !isValidISO(b.deadline)) e.push('La fecha límite no es válida.');
  if (b.goalId && !(state.goals || []).some((g) => g.id === b.goalId)) e.push('El objetivo asociado no existe.');
  return e;
}

export function addBoss(state, input) {
  const b = normalizeBoss({ ...input, id: uid(), createdAt: new Date().toISOString(), status: 'active' });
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

/** Vida, daño y misiones vinculadas. */
export function bossStatus(state, boss) {
  const tier = tierOf(boss.tier);
  const linked = state.tasks.filter((t) => t.bossId === boss.id);
  let pct;
  let source;
  const goal = boss.goalId ? (state.goals || []).find((g) => g.id === boss.goalId) : null;
  // Cada misión puntual inflige tanto daño como XP da.
  const hits = Object.values(state.completions).filter((c) => c.bossId === boss.id).sort((a, b) => a.at.localeCompare(b.at));
  if (goal) {
    pct = goal.status === 'completed' ? 1 : goalProgress(state, goal).pct;
    source = 'goal';
  } else {
    const oneOff = linked.filter((t) => !isRecurring(t));
    const total = oneOff.reduce((a, t) => a + Math.max(1, t.xp), 0);
    const done = oneOff.filter((t) => isDone(state, t, t.date)).reduce((a, t) => a + Math.max(1, t.xp), 0);
    pct = total ? done / total : 0;
    source = 'tasks';
  }
  pct = Math.max(0, Math.min(1, pct));
  const hp = Math.round(tier.hp * (1 - pct));
  return {
    tier, pct, hpMax: tier.hp, hp, source, goal, linked, hits,
    pending: linked.filter((t) => !isRecurring(t) && !isDone(state, t, t.date)),
    ready: boss.status === 'active' && pct >= 1 && (source === 'goal' || linked.length > 0),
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
export function setBossStatus(state, id, status) {
  const b = findBoss(state, id);
  if (!b) throw new Error('El Boss no existe.');
  if (b.status === 'defeated') reviveBoss(state, id);
  b.status = status;
}

export { PRIORITIES };
