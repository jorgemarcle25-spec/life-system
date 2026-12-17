// Motor de juego: operaciones sobre el estado. Las funciones que cambian datos
// mutan el `state` recibido (el store se encarga de guardar y de deshacer).
import { occursOn, isRecurring } from './recurrence.js';
import { levelInfo, rankFor, goldEarned, xpForDifficulty } from './progression.js';
import { toISO, addDays, rangeDays, weekDays, diffDays } from './dates.js';
import { uid, normalizeTask, validateTask, PRIORITIES, catsOf } from './model.js';

/** Clave única de una ocurrencia: una misión puntual sólo puede completarse una vez. */
export const occKey = (task, date) => (isRecurring(task) ? `${task.id}@${date}` : task.id);

export const findTask = (state, id) => state.tasks.find((t) => t.id === id);

export const isDone = (state, task, date) => !!state.completions[occKey(task, date)];

// ───────────── Progresión derivada ─────────────

export function totalXp(state) {
  let xp = 0;
  for (const c of Object.values(state.completions)) xp += c.xp || 0;
  return xp;
}

export function categoryXp(state) {
  const map = {};
  for (const c of state.categories) map[c.id] = 0;
  for (const c of Object.values(state.completions)) for (const id of catsOf(c)) if (id in map) map[id] += c.xp || 0;
  return map;
}

/** Gold extra de los logros desbloqueados. */
export const bonusGold = (state) => Object.values(state.achievements || {}).reduce((a, x) => a + (x.gold || 0), 0);
/** Gold gastado en la tienda (más el gasto heredado de versiones anteriores). */
export const spentGold = (state) => (state.goldSpent || 0) + (state.purchases || []).reduce((a, x) => a + (x.cost || 0), 0);

export function playerSummary(state) {
  const p = state.settings.progression;
  const xp = totalXp(state);
  const info = levelInfo(xp, p.xpBase, p.xpExponent);
  return {
    ...info,
    rank: rankFor(info.level, p.ranks),
    gold: goldEarned(xp, p.xpPerGold) + bonusGold(state) - spentGold(state),
    goldTotal: goldEarned(xp, p.xpPerGold),
    goldBonus: bonusGold(state),
    goldSpent: spentGold(state),
  };
}

export function categorySummaries(state) {
  const p = state.settings.progression;
  const xp = categoryXp(state);
  return state.categories.map((c) => ({ ...c, xp: xp[c.id] || 0, ...levelInfo(xp[c.id] || 0, p.categoryXpBase, p.categoryXpExponent) }));
}

// ───────────── Completar / revertir ─────────────

/**
 * Cambio atómico en el registro de experiencia (misiones, hábitos y objetivos).
 * `entry` = null elimina la entrada. Devuelve el resultado para las celebraciones.
 */
export function ledgerChange(state, key, entry, categoryId) {
  const wasDone = !!state.completions[key];
  const before = playerSummary(state);
  if (!!entry === wasDone) return { changed: false, done: wasDone, xpDelta: 0, before, after: before };
  const ids = (Array.isArray(categoryId) ? categoryId : [categoryId]).filter(Boolean);
  const catBefore = ids.length ? categorySummaries(state).filter((c) => ids.includes(c.id)) : [];
  let xpDelta;
  if (entry) {
    state.completions[key] = { ...entry, key };
    xpDelta = entry.xp || 0;
  } else {
    xpDelta = -(state.completions[key].xp || 0);
    delete state.completions[key];
  }
  const after = playerSummary(state);
  const catAfter = ids.length ? categorySummaries(state).filter((c) => ids.includes(c.id)) : [];
  // El atributo que sube de nivel (si alguno lo hace); si no, el principal.
  const upCat = catAfter.find((a) => { const b = catBefore.find((x) => x.id === a.id); return b && a.level > b.level; });
  return {
    changed: true,
    done: !!entry,
    xpDelta,
    goldDelta: after.goldTotal - before.goldTotal,
    before,
    after,
    leveledUp: after.level > before.level,
    rankUp: after.rank.id !== before.rank.id && after.level > before.level,
    category: upCat || catAfter[0] || null,
    categoryLeveledUp: !!upCat,
  };
}

/**
 * Marca o desmarca una ocurrencia. Idempotente por clave: es imposible
 * sumar dos veces la XP de la misma ocurrencia.
 * `force`: true = completar, false = desmarcar, undefined = alternar.
 */
export function setComplete(state, taskId, date, force, now = new Date()) {
  const task = findTask(state, taskId);
  if (!task) throw new Error('La misión no existe.');
  if (isRecurring(task) && !occursOn(task, date)) throw new Error('La misión no tiene ocurrencia en esa fecha.');
  const key = occKey(task, date);
  const wasDone = !!state.completions[key];
  const target = force === undefined ? !wasDone : !!force;
  const entry = target ? {
    taskId: task.id,
    goalId: task.goalId || null,
    bossId: task.bossId || null,
    title: task.title,
    date: isRecurring(task) ? date : task.date,
    day: toISO(now),
    at: now.toISOString(),
    xp: task.xp,
    categoryId: task.categoryId,
    categoryIds: catsOf(task),
    minutes: task.duration || 0,
    type: task.type,
  } : null;
  return ledgerChange(state, key, entry, catsOf(task));
}

export function toggleSubtask(state, taskId, date, subId) {
  const task = findTask(state, taskId);
  if (!task) return;
  const key = occKey(task, date);
  const list = new Set(state.subDone[key] || []);
  list.has(subId) ? list.delete(subId) : list.add(subId);
  if (list.size) state.subDone[key] = [...list];
  else delete state.subDone[key];
}

// ───────────── CRUD de misiones ─────────────

export function buildTask(state, input) {
  const t = normalizeTask(input);
  if (!t.xpManual) t.xp = xpForDifficulty(t.difficulty, state.settings.progression.difficultyXp);
  return t;
}

export function addTask(state, input) {
  const t = buildTask(state, { ...input, id: uid(), createdAt: new Date().toISOString() });
  const errors = validateTask(t, state);
  if (errors.length) throw new ValidationError(errors);
  state.tasks.push(t);
  return t;
}

/**
 * Actualiza una misión. Las ocurrencias ya completadas se sincronizan con la
 * nueva XP / categoría, de forma que la experiencia nunca queda duplicada ni huérfana.
 */
export function updateTask(state, id, patch) {
  const idx = state.tasks.findIndex((t) => t.id === id);
  if (idx < 0) throw new Error('La misión no existe.');
  const old = state.tasks[idx];
  const t = buildTask(state, { ...old, ...patch, id: old.id, createdAt: old.createdAt });
  const errors = validateTask(t, state);
  if (errors.length) throw new ValidationError(errors);

  const wasRec = isRecurring(old), isRec = isRecurring(t);
  if (!wasRec) {
    const c = state.completions[id];
    if (c && !isRec) {
      // Misión puntual completada y editada: su recompensa sigue a la definición.
      Object.assign(c, { xp: t.xp, categoryId: t.categoryId, categoryIds: catsOf(t), goalId: t.goalId || null, bossId: t.bossId || null, title: t.title, minutes: t.duration || 0, type: t.type, date: t.date });
    } else if (c && isRec) {
      // Pasa a recurrente: el completado se asigna a la ocurrencia de su fecha.
      const nk = `${id}@${c.date}`;
      delete state.completions[id];
      state.completions[nk] = { ...c, key: nk };
      if (state.subDone[id]) { state.subDone[nk] = state.subDone[id]; delete state.subDone[id]; }
    }
  }
  // En recurrentes, las ocurrencias pasadas conservan la XP que ganaron (historial inmutable).
  // Si una recurrente pasa a puntual, sus completados antiguos se conservan en el registro.
  // Limpia subtareas marcadas que ya no existen.
  const subIds = new Set(t.subtasks.map((s) => s.id));
  for (const [k, list] of Object.entries(state.subDone)) {
    if (k === id || k.startsWith(id + '@')) {
      const f = list.filter((x) => subIds.has(x));
      if (f.length) state.subDone[k] = f; else delete state.subDone[k];
    }
  }
  state.tasks[idx] = t;
  return t;
}

/**
 * Elimina una misión. scope: 'all' | 'occurrence' (sólo esa fecha de una recurrente)
 * La experiencia ya conseguida se conserva en el registro.
 */
export function deleteTask(state, id, scope = 'all', date = null) {
  const task = findTask(state, id);
  if (!task) return;
  if (scope === 'occurrence' && isRecurring(task) && date) {
    if (!task.exceptions.includes(date)) task.exceptions.push(date);
    // Como al borrar la serie entera, la XP ya ganada ese día se conserva en el registro.
    delete state.subDone[occKey(task, date)];
    return;
  }
  state.tasks = state.tasks.filter((t) => t.id !== id);
  for (const k of Object.keys(state.subDone)) if (k === id || k.startsWith(id + '@')) delete state.subDone[k];
}

/** Duplica una misión (sin su estado de completado). */
export function duplicateTask(state, id, date = null) {
  const task = findTask(state, id);
  if (!task) throw new Error('La misión no existe.');
  const copy = normalizeTask({
    ...JSON.parse(JSON.stringify(task)),
    id: uid(),
    createdAt: new Date().toISOString(),
    date: date || task.date,
    exceptions: [],
    rolledFrom: null,
    subtasks: task.subtasks.map((s) => ({ id: uid(), title: s.title })),
  });
  state.tasks.push(copy);
  return copy;
}

/**
 * Mueve una ocurrencia a otro día. Las puntuales cambian de fecha;
 * en una recurrente se excluye ese día y se crea una copia puntual.
 */
export function moveTask(state, id, fromDate, toDate) {
  const task = findTask(state, id);
  if (!task) throw new Error('La misión no existe.');
  if (fromDate === toDate) return task;
  if (isDone(state, task, fromDate)) throw new Error('Desmarca la misión antes de moverla.');
  if (!isRecurring(task)) {
    task.date = toDate;
    if (task.due && task.due < toDate) task.due = toDate;
    return task;
  }
  if (!task.exceptions.includes(fromDate)) task.exceptions.push(fromDate);
  const copy = normalizeTask({
    ...JSON.parse(JSON.stringify(task)),
    id: uid(),
    date: toDate,
    recurrence: { type: 'none' },
    exceptions: [],
    createdAt: new Date().toISOString(),
  });
  const sub = state.subDone[occKey(task, fromDate)];
  if (sub) { state.subDone[copy.id] = sub; delete state.subDone[occKey(task, fromDate)]; }
  state.tasks.push(copy);
  return copy;
}

// ───────────── Consultas de agenda ─────────────

const prioWeight = Object.fromEntries(PRIORITIES.map((p) => [p.id, p.weight]));

export function sortItems(items) {
  return items.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const ta = a.task.time || '99:99', tb = b.task.time || '99:99';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return (prioWeight[b.task.priority] || 0) - (prioWeight[a.task.priority] || 0);
  });
}

export function matchesFilters(task, done, f = {}) {
  if (f.categoryId && !catsOf(task).includes(f.categoryId)) return false;
  if (f.priority && task.priority !== f.priority) return false;
  if (f.type && task.type !== f.type) return false;
  if (f.status === 'pending' && done) return false;
  if (f.status === 'done' && !done) return false;
  return true;
}

/** Ocurrencias de un día: [{ task, date, done, subDone }] */
export function itemsOn(state, date, filters) {
  const out = [];
  for (const task of state.tasks) {
    if (!occursOn(task, date)) continue;
    const key = occKey(task, date);
    const done = !!state.completions[key];
    if (filters && !matchesFilters(task, done, filters)) continue;
    out.push({ task, date, key, done, subDone: state.subDone[key] || [] });
  }
  return sortItems(out);
}

/** Misiones puntuales pendientes con fecha anterior a hoy. */
export function overdueItems(state, todayISO) {
  return sortItems(
    state.tasks
      .filter((t) => !isRecurring(t) && t.date < todayISO && !state.completions[t.id])
      .map((task) => ({ task, date: task.date, key: task.id, done: false, subDone: state.subDone[task.id] || [] })),
  );
}

/** Traslada las misiones atrasadas a `todayISO`. Devuelve cuántas se movieron. */
export function rolloverOverdue(state, todayISO) {
  let n = 0;
  for (const t of state.tasks) {
    if (!isRecurring(t) && t.date < todayISO && !state.completions[t.id]) {
      t.rolledFrom = t.rolledFrom || t.date;
      t.date = todayISO;
      if (t.due && t.due < todayISO) t.due = todayISO;
      n++;
    }
  }
  return n;
}

// ───────────── Semanas y plantillas ─────────────

/** Copia las misiones puntuales de una semana a la semana siguiente. */
export function duplicateWeek(state, weekStartISO) {
  const days = rangeDays(weekStartISO, addDays(weekStartISO, 6));
  let n = 0;
  for (const t of [...state.tasks]) {
    if (isRecurring(t) || !days.includes(t.date)) continue;
    duplicateTask(state, t.id, addDays(t.date, 7));
    n++;
  }
  return n;
}

const TEMPLATE_FIELDS = ['title', 'description', 'notes', 'type', 'categoryId', 'categoryIds', 'difficulty', 'priority', 'xp', 'xpManual', 'time', 'duration'];

export function saveWeekTemplate(state, weekStartISO, name) {
  if (!name || !name.trim()) throw new ValidationError(['La plantilla necesita un nombre.']);
  const days = rangeDays(weekStartISO, addDays(weekStartISO, 6));
  const items = [];
  for (const t of state.tasks) {
    if (isRecurring(t) || !days.includes(t.date)) continue;
    const it = { offset: diffDays(t.date, weekStartISO), subtasks: t.subtasks.map((s) => s.title) };
    for (const f of TEMPLATE_FIELDS) it[f] = t[f];
    items.push(it);
  }
  if (!items.length) throw new ValidationError(['La semana no tiene misiones puntuales que guardar.']);
  const tpl = { id: uid(), name: name.trim(), items, createdAt: new Date().toISOString() };
  state.templates.push(tpl);
  return tpl;
}

export function applyTemplate(state, templateId, weekStartISO) {
  const tpl = state.templates.find((x) => x.id === templateId);
  if (!tpl) throw new Error('La plantilla no existe.');
  for (const it of tpl.items) {
    const input = {};
    for (const f of TEMPLATE_FIELDS) input[f] = it[f];
    if (input.categoryId && !state.categories.some((c) => c.id === input.categoryId)) input.categoryId = null;
    if (Array.isArray(input.categoryIds)) input.categoryIds = input.categoryIds.filter((id) => state.categories.some((c) => c.id === id));
    addTask(state, { ...input, date: addDays(weekStartISO, it.offset), subtasks: (it.subtasks || []).map((title) => ({ title })) });
  }
  return tpl.items.length;
}

// ───────────── Categorías ─────────────

export function saveCategory(state, cat) {
  const name = String(cat.name || '').trim();
  if (!name) throw new ValidationError(['La categoría necesita un nombre.']);
  if (name.length > 40) throw new ValidationError(['El nombre no puede superar 40 caracteres.']);
  if (state.categories.some((c) => c.id !== cat.id && c.name.toLowerCase() === name.toLowerCase())) throw new ValidationError(['Ya existe una categoría con ese nombre.']);
  if (!/^#[0-9a-f]{6}$/i.test(cat.color || '')) throw new ValidationError(['Color no válido.']);
  const existing = state.categories.find((c) => c.id === cat.id);
  if (existing) Object.assign(existing, { name, icon: cat.icon || '⭐', color: cat.color });
  else state.categories.push({ id: uid(), name, icon: cat.icon || '⭐', color: cat.color });
}

/** Elimina una categoría: sus misiones quedan sin categoría; la XP general se conserva. */
export function deleteCategory(state, id) {
  state.categories = state.categories.filter((c) => c.id !== id);
  const strip = (x) => {
    if (Array.isArray(x.categoryIds)) x.categoryIds = x.categoryIds.filter((k) => k !== id);
    if (x.categoryId === id) x.categoryId = (x.categoryIds && x.categoryIds[0]) || null;
  };
  for (const t of state.tasks) strip(t);
  for (const c of Object.values(state.completions)) strip(c);
  for (const q of state.quickMissions || []) strip(q);
  for (const x of [...(state.habits || []), ...(state.goals || []), ...(state.bosses || [])]) if (x.categoryId === id) x.categoryId = null;
}

/**
 * Recalcula la XP automática de las misiones tras cambiar la tabla de dificultad.
 * La experiencia ya ganada no se reescribe: sólo afecta a futuros completados.
 */
export function applyDifficultyTable(state) {
  const table = state.settings.progression.difficultyXp;
  for (const t of state.tasks) if (!t.xpManual) t.xp = xpForDifficulty(t.difficulty, table);
}

// ───────────── Estadísticas ─────────────

export function completionsInRange(state, from, to) {
  return Object.values(state.completions).filter((c) => c.day >= from && c.day <= to);
}

export function xpByDay(state, from, to) {
  const map = Object.fromEntries(rangeDays(from, to).map((d) => [d, 0]));
  for (const c of Object.values(state.completions)) if (c.day in map) map[c.day] += c.xp || 0;
  return Object.entries(map).map(([date, xp]) => ({ date, xp }));
}

export function activityByDay(state) {
  const map = {};
  for (const c of Object.values(state.completions)) map[c.day] = (map[c.day] || 0) + 1;
  return map;
}

/** Racha: días consecutivos con al menos una misión completada. Hoy sin actividad no rompe la racha. */
export function streak(state, todayISO) {
  const days = new Set(Object.values(state.completions).map((c) => c.day));
  let cur = 0;
  let d = days.has(todayISO) ? todayISO : addDays(todayISO, -1);
  while (days.has(d)) { cur++; d = addDays(d, -1); }
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = null;
  for (const x of sorted) {
    run = prev && diffDays(x, prev) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = x;
  }
  return { current: cur, best, activeToday: days.has(todayISO) };
}

/** Programadas vs completadas en un rango (sólo días ≤ hoy). */
export function completionRate(state, from, to, todayISO) {
  let scheduled = 0, done = 0;
  const end = to < todayISO ? to : todayISO;
  for (const d of rangeDays(from, end)) {
    for (const it of itemsOn(state, d)) { scheduled++; if (it.done) done++; }
  }
  return { scheduled, done, rate: scheduled ? done / scheduled : null };
}

export function weekProgress(state, iso) {
  return weekDays(iso, state.settings.weekStart).map((date) => {
    const items = itemsOn(state, date);
    return { date, scheduled: items.length, done: items.filter((i) => i.done).length };
  });
}

export function categoryBreakdown(state, from, to) {
  const out = {};
  for (const c of completionsInRange(state, from, to)) {
    const ks = catsOf(c);
    for (const k of ks.length ? ks : ['_none']) {
      out[k] = out[k] || { xp: 0, count: 0, minutes: 0 };
      out[k].xp += c.xp || 0; out[k].count++; out[k].minutes += c.minutes || 0;
    }
  }
  return out;
}

/** CSV de estadísticas diarias (separador «;» para Excel en español). */
export function statsCSV(state, from, to) {
  const cats = state.categories;
  const esc = (s) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = [['Fecha', 'XP', 'Misiones completadas', 'Minutos', ...cats.map((c) => `XP ${c.name}`)].map(esc).join(';')];
  for (const d of rangeDays(from, to)) {
    const list = Object.values(state.completions).filter((c) => c.day === d);
    const perCat = cats.map((c) => list.filter((x) => catsOf(x).includes(c.id)).reduce((a, x) => a + x.xp, 0));
    rows.push([d, list.reduce((a, x) => a + x.xp, 0), list.length, list.reduce((a, x) => a + (x.minutes || 0), 0), ...perCat].join(';'));
  }
  return rows.join('\n');
}

export class ValidationError extends Error {
  constructor(errors) {
    super(errors.join(' '));
    this.errors = errors;
  }
}
