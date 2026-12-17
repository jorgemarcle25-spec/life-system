import { catsOf } from './model.js';
// Logros por rarezas. Se calculan a partir de los datos reales y, una vez
// desbloqueados, son permanentes. Cada logro da Gold extra según su rareza.
import { playerSummary, categorySummaries } from './engine.js';
import { streakInfo } from './streaks.js';
import { habitStats } from './habits.js';
import { toISO } from './dates.js';

export const RARITIES = [
  { id: 'common', label: 'Común', gold: 10, color: '#a4aabb' },
  { id: 'rare', label: 'Raro', gold: 25, color: '#4f8cff' },
  { id: 'epic', label: 'Épico', gold: 60, color: '#9b6bff' },
  { id: 'legendary', label: 'Legendario', gold: 150, color: '#f5c451' },
  { id: 'mythic', label: 'Mítico', gold: 400, color: '#ff5d8f' },
];
export const rarityOf = (id) => RARITIES.find((r) => r.id === id) || RARITIES[0];

const A = (id, rarity, icon, name, desc, stat, target, secret = false) => ({ id, rarity, icon, name, desc, stat, target, secret });

export const ACHIEVEMENTS = [
  // Común
  A('first_mission', 'common', '⚔️', 'Primer paso', 'Completa tu primera misión.', 'missions', 1),
  A('missions_10', 'common', '🗡️', 'Aprendiz', 'Completa 10 misiones.', 'missions', 10),
  A('first_habit', 'common', '🌱', 'Semilla', 'Registra un hábito por primera vez.', 'habitLogs', 1),
  A('first_goal', 'common', '🧭', 'Con rumbo', 'Define tu primer objetivo.', 'goalsCreated', 1),
  A('level_5', 'common', '✨', 'Despertar', 'Alcanza el nivel 5.', 'level', 5),
  A('streak_3', 'common', '🔥', 'Chispa', 'Consigue una racha perfecta de 3 días.', 'bestStreak', 3),
  A('quick_5', 'common', '⚡', 'Rutina en marcha', 'Usa misiones rápidas 5 veces.', 'quickUses', 5),
  A('first_weekly', 'common', '👾', 'Cazador semanal', 'Derrota a un Boss semanal.', 'weeklyBosses', 1),
  A('first_review', 'common', '🧾', 'Balance', 'Haz tu primera revisión semanal.', 'reviews', 1),
  A('first_reward', 'common', '🎁', 'Te lo has ganado', 'Compra tu primera recompensa en la tienda.', 'purchases', 1),
  // Raro
  A('missions_50', 'rare', '🛡️', 'Cazador', 'Completa 50 misiones.', 'missions', 50),
  A('level_10', 'rare', '🎖️', 'Rango D', 'Alcanza el nivel 10.', 'level', 10),
  A('streak_7', 'rare', '🔥', 'Semana perfecta', 'Racha perfecta de 7 días.', 'bestStreak', 7),
  A('habit_7', 'rare', '🌿', 'Constancia', 'Racha de 7 en un hábito.', 'bestHabit', 7),
  A('goal_1', 'rare', '🎯', 'Objetivo cumplido', 'Consigue tu primer objetivo.', 'goalsDone', 1),
  A('boss_mission', 'rare', '💢', 'Desafío aceptado', 'Completa una misión de dificultad Boss.', 'bossMissions', 1),
  A('hours_10', 'rare', '⏳', 'Diez horas', 'Dedica 10 horas registradas a tus misiones.', 'minutes', 600),
  A('all_round', 'rare', '🧩', 'Polivalente', 'Gana experiencia en 5 atributos distintos.', 'categoriesUsed', 5),
  A('day_500', 'rare', '📈', 'Gran día', 'Gana 500 XP en un solo día.', 'bestDayXp', 500),
  A('weekly_4', 'rare', '🗡️', 'Azote de Bosses', 'Derrota 4 Bosses semanales.', 'weeklyBosses', 4),
  A('early_bird', 'rare', '🌅', 'Madrugador', 'Completa una misión antes de las 7:00.', 'earlyBird', 1, true),
  A('night_owl', 'rare', '🦉', 'Búho nocturno', 'Completa una misión después de las 23:00.', 'nightOwl', 1, true),
  // Épico
  A('missions_250', 'epic', '⚜️', 'Veterano', 'Completa 250 misiones.', 'missions', 250),
  A('level_20', 'epic', '🏅', 'Rango C', 'Alcanza el nivel 20.', 'level', 20),
  A('streak_30', 'epic', '☄️', 'Imparable', 'Racha perfecta de 30 días.', 'bestStreak', 30),
  A('habit_30', 'epic', '🌳', 'Hábito forjado', 'Racha de 30 en un hábito.', 'bestHabit', 30),
  A('goals_5', 'epic', '🏹', 'Estratega', 'Consigue 5 objetivos.', 'goalsDone', 5),
  A('boss_1', 'epic', '🐉', 'Matadragones', 'Derrota a tu primer Boss.', 'bossesDefeated', 1),
  A('attr_10', 'epic', '💠', 'Especialista', 'Lleva un atributo al nivel 10.', 'maxCatLevel', 10),
  A('hours_100', 'epic', '⌛', 'Cien horas', 'Dedica 100 horas registradas.', 'minutes', 6000),
  A('xp_10k', 'epic', '💎', '10.000 XP', 'Acumula 10.000 XP.', 'xp', 10000),
  A('reviews_12', 'epic', '🗓️', 'Trimestre consciente', 'Haz 12 revisiones semanales.', 'reviews', 12),
  A('grade_s', 'epic', '🏵️', 'Semana S', 'Consigue una nota S en una revisión semanal.', 'gradeS', 1),
  A('day_2000', 'epic', '🌋', 'Día legendario', 'Gana 2.000 XP en un solo día.', 'bestDayXp', 2000, true),
  // Legendario
  A('missions_1000', 'legendary', '👑', 'Mil batallas', 'Completa 1.000 misiones.', 'missions', 1000),
  A('level_50', 'legendary', '🌟', 'Rango A', 'Alcanza el nivel 50.', 'level', 50),
  A('streak_100', 'legendary', '🌞', 'Centenario', 'Racha perfecta de 100 días.', 'bestStreak', 100),
  A('bosses_5', 'legendary', '⚔️', 'Azote de Bosses', 'Derrota a 5 Bosses.', 'bossesDefeated', 5),
  A('goals_20', 'legendary', '🗺️', 'Conquistador', 'Consigue 20 objetivos.', 'goalsDone', 20),
  A('xp_100k', 'legendary', '🔮', '100.000 XP', 'Acumula 100.000 XP.', 'xp', 100000),
  // Mítico
  A('level_100', 'mythic', '🌌', 'Rango SS', 'Alcanza el nivel 100.', 'level', 100),
  A('streak_365', 'mythic', '♾️', 'Un año perfecto', 'Racha perfecta de 365 días.', 'bestStreak', 365),
  A('monarch', 'mythic', '🌑', 'Regicida', 'Derrota a un Boss de categoría Monarca.', 'monarchsDefeated', 1),
  A('legend', 'mythic', '🏆', 'Leyenda viviente', 'Alcanza el nivel 200.', 'level', 200),
];

/** Estadísticas que alimentan los logros (una pasada por el registro). */
export function achievementStats(state, today) {
  const list = Object.values(state.completions);
  const byDay = {};
  const cats = new Set();
  let missions = 0, habitLogs = 0, goalsDone = 0, bossMissions = 0, minutes = 0, earlyBird = 0, nightOwl = 0;
  for (const c of list) {
    if (c.taskId) {
      missions++;
      if (c.type === 'boss') bossMissions++;
      const hr = new Date(c.at).getHours();
      if (hr < 7 && hr >= 3) earlyBird++;
      if (hr >= 23) nightOwl++;
    }
    if (c.type === 'habit') habitLogs++;
    if (c.type === 'goal') goalsDone++;
    minutes += c.minutes || 0;
    if (c.xp > 0) for (const id of catsOf(c)) cats.add(id);
    byDay[c.day] = (byDay[c.day] || 0) + (c.xp || 0);
  }
  const p = playerSummary(state);
  const defeated = (state.bosses || []).filter((b) => b.status === 'defeated');
  return {
    missions, habitLogs, goalsDone, bossMissions, minutes, earlyBird, nightOwl,
    categoriesUsed: cats.size,
    bestDayXp: Math.max(0, ...Object.values(byDay)),
    level: p.level,
    xp: p.total,
    bestStreak: streakInfo(state, today).best,
    bestHabit: Math.max(0, ...(state.habits || []).map((h) => habitStats(state, h, today).best)),
    goalsCreated: (state.goals || []).length,
    weeklyBosses: defeated.filter((b) => b.auto).length,
    reviews: Object.keys(state.reviews || {}).length,
    gradeS: Object.values(state.reviews || {}).filter((r) => r.grade === 'S').length,
    quickUses: (state.quickMissions || []).reduce((a, q) => a + (q.uses || 0), 0),
    purchases: (state.purchases || []).length,
    bossesDefeated: defeated.length,
    monarchsDefeated: defeated.filter((b) => b.tier === 'monarch').length,
    maxCatLevel: Math.max(1, ...categorySummaries(state).map((c) => c.level)),
  };
}

/** Lista para la interfaz con progreso de cada logro. */
export function achievementList(state, today, stats = achievementStats(state, today)) {
  return ACHIEVEMENTS.map((a) => {
    const unlocked = state.achievements[a.id] || null;
    const value = Math.min(stats[a.stat] || 0, a.target);
    return { ...a, rarityInfo: rarityOf(a.rarity), unlocked, value, pct: unlocked ? 1 : value / a.target };
  });
}

/** Desbloquea los logros cumplidos. Devuelve los nuevos. */
export function syncAchievements(state, today, now = new Date()) {
  if (!state.achievements) state.achievements = {};
  const pending = ACHIEVEMENTS.filter((a) => !state.achievements[a.id]);
  if (!pending.length) return [];
  const stats = achievementStats(state, today);
  const fresh = [];
  for (const a of pending) {
    if ((stats[a.stat] || 0) >= a.target) {
      state.achievements[a.id] = { at: now.toISOString(), day: toISO(now), gold: rarityOf(a.rarity).gold };
      fresh.push({ ...a, rarityInfo: rarityOf(a.rarity) });
    }
  }
  return fresh;
}
