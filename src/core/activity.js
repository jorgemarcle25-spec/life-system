// Historial de actividad: ocultar registros o retirarlos (devolviendo su XP).
import { catsOf } from './model.js';
import { ledgerChange } from './engine.js';
import { deleteEntry } from './journal.js';
import { deleteReview } from './review.js';

export const activityList = (state, { includeHidden = false } = {}) =>
  Object.values(state.completions).filter((c) => includeHidden || !c.hidden).sort((a, b) => (b.at || '').localeCompare(a.at || ''));

/** Los `n` registros más recientes sin ordenar todo el historial (una sola pasada). */
export function recentActivity(state, n = 5) {
  const top = [];
  let total = 0;
  for (const c of Object.values(state.completions)) {
    total++;
    if (c.hidden) continue;
    const at = c.at || '';
    if (top.length === n && at <= (top[n - 1].at || '')) continue;
    let i = top.length;
    while (i > 0 && (top[i - 1].at || '') < at) i--;
    top.splice(i, 0, c);
    if (top.length > n) top.pop();
  }
  return { recent: top, total };
}

/** ¿Se puede retirar la XP de este registro sin dejar datos incoherentes? */
export function canRemove(state, c) {
  if (!c) return false;
  if (c.type === 'streak' || c.type === 'challenge') return false; // se recalculan solas
  if (c.type === 'goal') return !state.goals.some((g) => g.id === c.goalId && g.status === 'completed');
  if (c.type === 'bossWin') return !(state.bosses || []).some((b) => b.id === c.defeatedBossId && b.status === 'defeated');
  return true; // misiones y hábitos: equivale a desmarcarlos
}

export function removeReason(state, c) {
  if (c.type === 'streak') return 'La bonificación de racha se calcula sola a partir de tus días perfectos.';
  if (c.type === 'challenge') return 'La recompensa de los retos se calcula sola: si dejas de cumplir el reto de hoy, se retira.';
  if (c.type === 'goal') return 'El objetivo sigue marcado como conseguido: reábrelo o elimínalo desde Objetivos.';
  if (c.type === 'bossWin') return 'El Boss sigue derrotado: revívelo o elimínalo desde Bosses.';
  return '';
}

export function setHidden(state, key, hidden) {
  const c = state.completions[key];
  if (!c) throw new Error('Registro no encontrado');
  if (hidden) c.hidden = true; else delete c.hidden;
}

export function removeActivity(state, key) {
  const c = state.completions[key];
  if (!canRemove(state, c)) throw new Error('Este registro no se puede retirar desde aquí');
  if (c.type === 'journal') return deleteEntry(state, c.date);
  if (c.type === 'review') { const before = c.xp || 0; deleteReview(state, c.date); return { changed: true, xpDelta: -before }; }
  return ledgerChange(state, key, null, catsOf(c));
}

export function removeLabel(c) {
  if (c.type === 'journal') return `Eliminar la entrada del diario y retirar ${c.xp} XP`;
  if (c.type === 'review') return `Eliminar la revisión y retirar ${c.xp} XP`;
  if (c.type === 'habit') return `Desmarcar el hábito y retirar ${c.xp} XP`;
  if (c.type === 'goal' || c.type === 'bossWin') return `Eliminar el registro y retirar ${c.xp} XP`;
  return `Desmarcar y retirar ${c.xp} XP`;
}
