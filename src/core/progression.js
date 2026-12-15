// Sistema de progresión: experiencia, niveles, rangos y Gold.
// Todo se deriva del registro de completados, así que la XP no puede duplicarse.

export const DIFFICULTIES = [
  { id: 'very_easy', label: 'Muy fácil' },
  { id: 'easy', label: 'Fácil' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Difícil' },
  { id: 'very_hard', label: 'Muy difícil' },
  { id: 'special', label: 'Desafío especial' },
  { id: 'boss', label: 'Boss Battle' },
];

export const DEFAULT_DIFFICULTY_XP = {
  very_easy: 10, easy: 25, normal: 50, hard: 100, very_hard: 200, special: 500, boss: 1000,
};

export const DEFAULT_RANKS = [
  { id: 'E', min: 1 },
  { id: 'D', min: 10 },
  { id: 'C', min: 20 },
  { id: 'B', min: 35 },
  { id: 'A', min: 50 },
  { id: 'S', min: 75 },
  { id: 'SS', min: 100 },
  { id: 'SSS', min: 150 },
  { id: 'LEGEND', min: 200 },
];

export const DEFAULT_PROGRESSION = {
  xpBase: 200,
  xpExponent: 0.65,
  categoryXpBase: 100,
  categoryXpExponent: 0.65,
  xpPerGold: 10,
  // Racha de días perfectos: XP extra por día seguido y tope diario
  streakPerDay: 10,
  streakMax: 150,
  // Diario y revisión semanal
  journalXp: 15,
  reviewXp: 100,
  difficultyXp: { ...DEFAULT_DIFFICULTY_XP },
  ranks: DEFAULT_RANKS.map((r) => ({ ...r })),
};

/** XP necesaria para pasar de `level` a `level + 1`. */
export function xpForNext(level, base = 200, exponent = 0.65) {
  return Math.max(1, Math.round(base * Math.pow(level, exponent)));
}

/** Nivel a partir de la XP total. La XP sobrante se conserva dentro del nivel. */
export function levelInfo(totalXp, base = 200, exponent = 0.65) {
  let rem = Math.max(0, Math.floor(totalXp || 0));
  let level = 1;
  for (;;) {
    const needed = xpForNext(level, base, exponent);
    if (rem < needed) return { level, into: rem, needed, progress: rem / needed, total: Math.max(0, Math.floor(totalXp || 0)) };
    rem -= needed;
    level++;
  }
}

/** XP total acumulada necesaria para alcanzar `level`. */
export function totalXpForLevel(level, base = 200, exponent = 0.65) {
  let sum = 0;
  for (let l = 1; l < level; l++) sum += xpForNext(l, base, exponent);
  return sum;
}

export function rankFor(level, ranks = DEFAULT_RANKS) {
  const sorted = [...ranks].sort((a, b) => a.min - b.min);
  let cur = sorted[0];
  for (const r of sorted) if (level >= r.min) cur = r;
  const idx = sorted.indexOf(cur);
  return { ...cur, next: sorted[idx + 1] || null, index: idx };
}

export const xpForDifficulty = (difficulty, table = DEFAULT_DIFFICULTY_XP) => table[difficulty] ?? table.normal ?? 50;

/** Gold ganado: 1 por cada `xpPerGold` XP sobre el total; los restos se acumulan. */
export const goldEarned = (totalXp, xpPerGold = 10) => Math.floor(Math.max(0, totalXp) / Math.max(1, xpPerGold));

export function validateProgression(p) {
  const errors = [];
  if (!(p.xpBase >= 1)) errors.push('La base de XP debe ser al menos 1.');
  if (!(p.xpExponent > 0 && p.xpExponent <= 3)) errors.push('El exponente debe estar entre 0 y 3.');
  if (!(p.categoryXpBase >= 1)) errors.push('La base de XP de atributos debe ser al menos 1.');
  if (!(p.categoryXpExponent > 0 && p.categoryXpExponent <= 3)) errors.push('El exponente de atributos debe estar entre 0 y 3.');
  if (!(Number.isInteger(p.xpPerGold) && p.xpPerGold >= 1)) errors.push('La conversión a Gold debe ser un entero ≥ 1.');
  if (!(Number.isInteger(p.streakPerDay) && p.streakPerDay >= 0 && p.streakPerDay <= 10000)) errors.push('La XP por día de racha debe ser un entero entre 0 y 10.000.');
  if (!(Number.isInteger(p.streakMax) && p.streakMax >= 0 && p.streakMax <= 100000)) errors.push('El tope diario de racha debe ser un entero entre 0 y 100.000.');
  if (!(Number.isInteger(p.journalXp) && p.journalXp >= 0 && p.journalXp <= 10000)) errors.push('La XP del diario debe ser un entero entre 0 y 10.000.');
  if (!(Number.isInteger(p.reviewXp) && p.reviewXp >= 0 && p.reviewXp <= 10000)) errors.push('La XP de la revisión semanal debe ser un entero entre 0 y 10.000.');
  for (const d of DIFFICULTIES) {
    const v = p.difficultyXp[d.id];
    if (!(Number.isInteger(v) && v >= 0 && v <= 100000)) errors.push(`XP inválida para «${d.label}».`);
  }
  const mins = p.ranks.map((r) => r.min);
  if (mins[0] !== 1) errors.push('El primer rango debe empezar en el nivel 1.');
  for (let i = 1; i < mins.length; i++) {
    if (!(Number.isInteger(mins[i]) && mins[i] > mins[i - 1])) { errors.push('Los niveles de los rangos deben ser crecientes.'); break; }
  }
  return errors;
}
