// Tienda de recompensas: el jugador define premios reales y los compra con Gold.
import { uid } from './model.js';
import { playerSummary, ValidationError } from './engine.js';
import { toISO } from './dates.js';

export const REWARD_PRESETS = [
  { name: 'Un capítulo de mi serie', icon: '📺', cost: 15 },
  { name: 'Café o merienda especial', icon: '☕', cost: 20 },
  { name: 'Una hora de videojuegos', icon: '🎮', cost: 30 },
  { name: 'Comida trampa', icon: '🍕', cost: 60 },
  { name: 'Tarde libre sin culpa', icon: '🛋️', cost: 120 },
  { name: 'Comprarme un libro', icon: '📚', cost: 150 },
  { name: 'Salida o experiencia', icon: '🎟️', cost: 300 },
  { name: 'Capricho grande', icon: '🎁', cost: 800 },
];
export const REWARD_ICONS = ['🎁', '📺', '🎮', '☕', '🍕', '🍰', '🛋️', '📚', '🎟️', '🎧', '👟', '✈️', '🛍️', '🍿', '🧖', '🏖️', '🎬', '💆', '🍔', '🍫'];

export function normalizeReward(r) {
  return {
    id: r.id || uid(),
    name: String(r.name || '').trim(),
    icon: r.icon || '🎁',
    cost: Number(r.cost),
    description: r.description || '',
    repeatable: r.repeatable !== false,
    archived: !!r.archived,
    createdAt: r.createdAt || new Date().toISOString(),
  };
}

export function validateReward(r) {
  const e = [];
  if (!r.name) e.push('La recompensa necesita un nombre.');
  if (r.name.length > 80) e.push('El nombre no puede superar 80 caracteres.');
  if (!(Number.isInteger(r.cost) && r.cost >= 1 && r.cost <= 1000000)) e.push('El precio debe ser un número entero de Gold entre 1 y 1.000.000.');
  return e;
}

export function addReward(state, input) {
  const r = normalizeReward({ ...input, id: uid() });
  const errors = validateReward(r);
  if (errors.length) throw new ValidationError(errors);
  state.rewards.push(r);
  return r;
}

export function updateReward(state, id, patch) {
  const i = state.rewards.findIndex((r) => r.id === id);
  if (i < 0) throw new Error('La recompensa no existe.');
  const r = normalizeReward({ ...state.rewards[i], ...patch, id });
  const errors = validateReward(r);
  if (errors.length) throw new ValidationError(errors);
  state.rewards[i] = r;
  return r;
}

/** Elimina la recompensa del catálogo. Las compras ya hechas se conservan. */
export const deleteReward = (state, id) => { state.rewards = state.rewards.filter((r) => r.id !== id); };

export function timesBought(state, rewardId) {
  return state.purchases.filter((p) => p.rewardId === rewardId).length;
}

export function canBuy(state, reward) {
  const gold = playerSummary(state).gold;
  if (!reward.repeatable && timesBought(state, reward.id)) return { ok: false, reason: 'Ya la has conseguido' };
  if (gold < reward.cost) return { ok: false, reason: `Te faltan ${(reward.cost - gold).toLocaleString('es-ES')} Gold`, missing: reward.cost - gold };
  return { ok: true };
}

export function buyReward(state, id, now = new Date()) {
  const r = state.rewards.find((x) => x.id === id);
  if (!r) throw new Error('La recompensa no existe.');
  const check = canBuy(state, r);
  if (!check.ok) throw new Error(check.reason + '.');
  const p = { id: uid(), rewardId: r.id, name: r.name, icon: r.icon, cost: r.cost, at: now.toISOString(), day: toISO(now), used: false, usedAt: null };
  state.purchases.push(p);
  return p;
}

/** Marca una recompensa comprada como disfrutada (o la vuelve a dejar pendiente). */
export function toggleUsed(state, purchaseId, now = new Date()) {
  const p = state.purchases.find((x) => x.id === purchaseId);
  if (!p) throw new Error('La compra no existe.');
  p.used = !p.used;
  p.usedAt = p.used ? now.toISOString() : null;
  return p;
}
