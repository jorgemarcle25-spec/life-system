// Esquema de datos, valores por defecto, migración y validación de importaciones.
import { DEFAULT_PROGRESSION, DIFFICULTIES } from './progression.js';
import { isValidISO, isValidTime, toISO } from './dates.js';

export const SCHEMA_VERSION = 1;

export const uid = () =>
  (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

export const MISSION_TYPES = [
  { id: 'daily', label: 'Diaria', plural: 'Misiones diarias' },
  { id: 'weekly', label: 'Semanal', plural: 'Misiones semanales' },
  { id: 'main', label: 'Principal', plural: 'Misiones principales' },
  { id: 'side', label: 'Secundaria', plural: 'Misiones secundarias' },
  { id: 'recurring', label: 'Recurrente', plural: 'Misiones recurrentes' },
  { id: 'boss', label: 'Boss Battle', plural: 'Boss Battles' },
];

export const PRIORITIES = [
  { id: 'low', label: 'Baja', weight: 1 },
  { id: 'medium', label: 'Media', weight: 2 },
  { id: 'high', label: 'Alta', weight: 3 },
  { id: 'critical', label: 'Crítica', weight: 4 },
];

export const RECURRENCE_TYPES = [
  { id: 'none', label: 'No se repite' },
  { id: 'daily', label: 'Diaria' },
  { id: 'weekdays', label: 'Lunes a viernes' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'monthly', label: 'Mensual' },
];

export const DEFAULT_CATEGORIES = [
  { id: 'cat-knowledge', name: 'Conocimiento', icon: '📚', color: '#338ced' },
  { id: 'cat-health', name: 'Salud', icon: '💪', color: '#0aac23' },
  { id: 'cat-finance', name: 'Finanzas', icon: '💰', color: '#d28e05' },
  { id: 'cat-discipline', name: 'Disciplina', icon: '🎯', color: '#e76624' },
  { id: 'cat-social', name: 'Habilidades sociales', icon: '🤝', color: '#e24d8b' },
  { id: 'cat-projects', name: 'Proyectos', icon: '🚀', color: '#9887ef' },
  { id: 'cat-creativity', name: 'Creatividad', icon: '🎨', color: '#00a888' },
];

export const DEFAULT_SETTINGS = {
  weekStart: 1, // lunes
  rollover: 'manual', // 'manual' | 'auto'
  haptics: true,
  animations: true,
  sounds: true,
  challenges: true, // retos diarios del Sistema
  autoBosses: true, // Boss semanal generado automáticamente
  // Recordatorios locales (sólo con la app abierta o en segundo plano reciente)
  reminders: { enabled: false, before: 10, dailyTime: '21:30', journal: true, review: true, badge: true },
  progression: DEFAULT_PROGRESSION,
};

const clone = (o) => JSON.parse(JSON.stringify(o));

export function emptyState(now = new Date()) {
  return {
    version: SCHEMA_VERSION,
    createdAt: now.toISOString(),
    player: { name: 'Jugador' },
    settings: clone(DEFAULT_SETTINGS),
    categories: clone(DEFAULT_CATEGORIES),
    tasks: [],
    // Registro de completados: clave de ocurrencia → entrada. Fuente única de la XP.
    completions: {},
    // Subtareas marcadas por ocurrencia: clave de ocurrencia → [ids]
    subDone: {},
    templates: [],
    goals: [],
    habits: [],
    quickMissions: [],
    bosses: [],
    rewards: [],
    purchases: [],
    // Logros desbloqueados: id → { at, day, gold }
    achievements: {},
    // Diario: fecha → entrada
    journal: {},
    // Revisiones semanales: inicio de semana → revisión
    reviews: {},
    goldSpent: 0,
    // Desde cuándo cuentan las rachas de días perfectos
    streakSince: toISO(now),
  };
}

/** Completa campos ausentes y migra versiones antiguas. */
// ── Guardado compacto ──
// Al guardar se omiten los valores vacíos o por defecto de misiones y registros
// (casi la mitad del tamaño); al cargar, migrate() los repone. En memoria el
// estado es siempre completo.
const isEmpty = (v) => v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0);
function compactTask(t) {
  const o = {};
  for (const k in t) {
    const v = t[k];
    if (isEmpty(v)) continue;
    if (k === 'recurrence' && v && v.type === 'none') continue;
    if (k === 'categoryIds' && v.length === 1 && v[0] === t.categoryId) continue;
    o[k] = v;
  }
  return o;
}
function compactCompletion(c) {
  const o = {};
  for (const k in c) {
    const v = c[k];
    if (k === 'key' || isEmpty(v)) continue;
    if (k === 'minutes' && v === 0) continue;
    if (k === 'day' && v === c.date) continue;
    if (k === 'categoryIds' && v.length === 1 && v[0] === c.categoryId) continue;
    o[k] = v;
  }
  return o;
}
function hydrateCompletion(c, key) {
  if (!c || typeof c !== 'object') return;
  c.key = key;
  if (c.day === undefined && c.date) c.day = c.date;
  if (c.categoryId === undefined) c.categoryId = null;
  if (c.minutes === undefined) c.minutes = 0;
  if (c.taskId) {
    if (c.goalId === undefined) c.goalId = null;
    if (c.bossId === undefined) c.bossId = null;
    if (!Array.isArray(c.categoryIds)) c.categoryIds = c.categoryId ? [c.categoryId] : [];
  }
}
/** Copia del estado lista para guardar (sin campos vacíos). */
export function compactState(s) {
  const completions = {};
  for (const k in s.completions) completions[k] = compactCompletion(s.completions[k]);
  return { ...s, tasks: s.tasks.map(compactTask), completions };
}

export function migrate(raw) {
  const base = emptyState();
  const s = { ...base, ...raw };
  s.player = { ...base.player, ...(raw.player || {}) };
  s.settings = { ...base.settings, ...(raw.settings || {}) };
  const p = raw.settings && raw.settings.progression ? raw.settings.progression : {};
  s.settings.progression = {
    ...base.settings.progression,
    ...p,
    difficultyXp: { ...base.settings.progression.difficultyXp, ...(p.difficultyXp || {}) },
    ranks: Array.isArray(p.ranks) && p.ranks.length ? p.ranks : base.settings.progression.ranks,
  };
  s.categories = Array.isArray(raw.categories) ? raw.categories : base.categories;
  s.tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).map(normalizeTask);
  s.completions = raw.completions && typeof raw.completions === 'object' ? raw.completions : {};
  for (const k in s.completions) hydrateCompletion(s.completions[k], k);
  s.subDone = raw.subDone && typeof raw.subDone === 'object' ? raw.subDone : {};
  s.templates = Array.isArray(raw.templates) ? raw.templates : [];
  s.goals = Array.isArray(raw.goals) ? raw.goals : [];
  s.habits = Array.isArray(raw.habits) ? raw.habits : [];
  s.goldSpent = Number(raw.goldSpent) || 0;
  s.quickMissions = Array.isArray(raw.quickMissions) ? raw.quickMissions : [];
  s.bosses = Array.isArray(raw.bosses) ? raw.bosses : [];
  s.rewards = Array.isArray(raw.rewards) ? raw.rewards : [];
  s.purchases = Array.isArray(raw.purchases) ? raw.purchases : [];
  s.journal = raw.journal && typeof raw.journal === 'object' && !Array.isArray(raw.journal) ? raw.journal : {};
  s.reviews = raw.reviews && typeof raw.reviews === 'object' && !Array.isArray(raw.reviews) ? raw.reviews : {};
  s.settings.reminders = { ...base.settings.reminders, ...((raw.settings && raw.settings.reminders) || {}) };
  s.achievements = raw.achievements && typeof raw.achievements === 'object' && !Array.isArray(raw.achievements) ? raw.achievements : {};
  s.streakSince = typeof raw.streakSince === 'string' ? raw.streakSince : base.streakSince;
  s.version = SCHEMA_VERSION;
  return s;
}

/** Atributos de una misión o registro (varios posibles; el primero es el principal). */
export function catsOf(x) {
  if (!x) return [];
  if (Array.isArray(x.categoryIds) && x.categoryIds.length) return x.categoryIds;
  return x.categoryId ? [x.categoryId] : [];
}
const uniqCats = (t) => [...new Set([...(Array.isArray(t.categoryIds) ? t.categoryIds : []), ...(t.categoryId && !(Array.isArray(t.categoryIds) && t.categoryIds.length) ? [t.categoryId] : [])].filter(Boolean))];

export function normalizeTask(t) {
  const cats = uniqCats(t);
  return {
    id: t.id || uid(),
    title: String(t.title || '').trim(),
    description: t.description || '',
    notes: t.notes || '',
    type: t.type || 'daily',
    categoryId: cats[0] || null,
    categoryIds: cats,
    difficulty: t.difficulty || 'normal',
    priority: t.priority || 'medium',
    xp: Number.isFinite(t.xp) ? t.xp : 50,
    xpManual: !!t.xpManual,
    date: t.date,
    time: t.time || null,
    duration: t.duration || null,
    due: t.due || null,
    recurrence: t.recurrence && t.recurrence.type ? { interval: 1, days: [], until: null, ...t.recurrence } : { type: 'none' },
    exceptions: Array.isArray(t.exceptions) ? t.exceptions : [],
    subtasks: Array.isArray(t.subtasks) ? t.subtasks.filter((x) => x && x.title).map((x) => ({ id: x.id || uid(), title: String(x.title) })) : [],
    createdAt: t.createdAt || new Date().toISOString(),
    rolledFrom: t.rolledFrom || null,
    goalId: t.goalId || null,
    bossId: t.bossId || null,
    quickId: t.quickId || null,
  };
}

/** Devuelve una lista de errores (vacía si la tarea es válida). */
export function validateTask(t, state) {
  const e = [];
  if (!t.title || !t.title.trim()) e.push('El nombre es obligatorio.');
  if (t.title && t.title.length > 140) e.push('El nombre no puede superar 140 caracteres.');
  if (!isValidISO(t.date)) e.push('La fecha no es válida.');
  if (t.time && !isValidTime(t.time)) e.push('La hora no es válida.');
  if (t.duration != null && !(Number.isInteger(t.duration) && t.duration > 0 && t.duration <= 24 * 60)) e.push('La duración debe estar entre 1 y 1440 minutos.');
  if (t.due && !isValidISO(t.due)) e.push('La fecha límite no es válida.');
  if (t.due && isValidISO(t.date) && t.due < t.date) e.push('La fecha límite no puede ser anterior a la fecha de la misión.');
  if (!(Number.isInteger(t.xp) && t.xp >= 0 && t.xp <= 100000)) e.push('La experiencia debe ser un número entero entre 0 y 100.000.');
  if (!DIFFICULTIES.some((d) => d.id === t.difficulty)) e.push('Dificultad no válida.');
  if (!MISSION_TYPES.some((d) => d.id === t.type)) e.push('Tipo de misión no válido.');
  if (!PRIORITIES.some((d) => d.id === t.priority)) e.push('Prioridad no válida.');
  if (state && catsOf(t).some((id) => !state.categories.some((c) => c.id === id))) e.push('La categoría no existe.');
  if (t.goalId && state && !(state.goals || []).some((g) => g.id === t.goalId)) e.push('El objetivo asociado no existe.');
  if (t.bossId && state && !(state.bosses || []).some((b) => b.id === t.bossId)) e.push('El Boss asociado no existe.');
  const r = t.recurrence;
  if (r && r.type !== 'none') {
    if (!RECURRENCE_TYPES.some((x) => x.id === r.type)) e.push('Repetición no válida.');
    if (!(Number.isInteger(r.interval) && r.interval >= 1 && r.interval <= 365)) e.push('El intervalo de repetición debe estar entre 1 y 365.');
    if (r.type === 'weekly' && (!r.days || !r.days.length)) e.push('Elige al menos un día de la semana.');
    if (r.until && !isValidISO(r.until)) e.push('La fecha final de repetición no es válida.');
    if (r.until && isValidISO(t.date) && r.until < t.date) e.push('La repetición no puede terminar antes de empezar.');
  }
  return e;
}

/** Valida y normaliza un JSON importado. Lanza un Error con un mensaje legible. */
export function parseImport(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  if (obj && obj.app === 'life-system' && obj.data) obj = obj.data;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.tasks) || typeof obj.completions !== 'object') {
    throw new Error('El archivo no parece una copia de seguridad de LIFE SYSTEM.');
  }
  if (obj.version > SCHEMA_VERSION) throw new Error('La copia procede de una versión más reciente de la app.');
  const s = migrate(obj);
  const bad = s.tasks.filter((t) => !isValidISO(t.date) || !t.title);
  if (bad.length) throw new Error(`La copia contiene ${bad.length} misión(es) dañadas.`);
  return s;
}
