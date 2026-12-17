import { catsOf } from './model.js';
// Asistente del Sistema: análisis local (sin internet) que PROPONE cambios.
// Nada se aplica sin que el jugador toque «Aplicar».
import * as E from './engine.js';
import { addDays, dow, minutesOf, toISO, fromISO, isValidISO, isValidTime, diffDays, WEEKDAY_NAMES } from './dates.js';
import { goalProgress } from './goals.js';
import { isRecurring } from './recurrence.js';
import { DIFFICULTIES } from './progression.js';

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

// ─────────── Lenguaje natural → misión ───────────

const DIFF_WORDS = [
  ['muy facil', 'very_easy'], ['muy dificil', 'very_hard'], ['facil', 'easy'], ['normal', 'normal'],
  ['dificil', 'hard'], ['desafio', 'special'], ['epica', 'special'], ['epico', 'special'],
];
const PRIO_WORDS = [['urgente', 'critical'], ['critica', 'critical'], ['critico', 'critical'], ['importante', 'high'], ['prioridad alta', 'high'], ['prioridad baja', 'low']];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const CAT_HINTS = {
  'cat-health': ['gym', 'gimnasio', 'correr', 'entrenar', 'entreno', 'yoga', 'andar', 'caminar', 'nadar', 'dormir', 'medico', 'dieta', 'abdominales', 'flexiones', 'salud', 'deporte', 'bici'],
  'cat-knowledge': ['leer', 'estudiar', 'estudio', 'libro', 'curso', 'clase', 'examen', 'aprender', 'repasar', 'apuntes', 'idioma', 'ingles'],
  'cat-finance': ['pagar', 'factura', 'banco', 'ahorrar', 'presupuesto', 'gastos', 'impuestos', 'invertir', 'dinero'],
  'cat-discipline': ['meditar', 'madrugar', 'ordenar', 'limpiar', 'rutina', 'habito', 'ducha fria'],
  'cat-social': ['llamar', 'quedar', 'cena', 'amigos', 'familia', 'mama', 'papa', 'cumpleanos', 'escribir a'],
  'cat-projects': ['proyecto', 'programar', 'codigo', 'web', 'app', 'informe', 'presentacion', 'trabajo', 'reunion', 'email', 'correo'],
  'cat-creativity': ['dibujar', 'pintar', 'escribir', 'musica', 'guitarra', 'piano', 'foto', 'diseno', 'video'],
};

/**
 * Convierte «Correr 30 min mañana a las 7:30 difícil #salud» en una misión.
 * Devuelve { input, chips: [texto de lo entendido] } o null si no hay título.
 */
export function parseMission(text, today, state) {
  let s = ` ${String(text || '').trim()} `;
  const chips = [];
  const input = { date: today, type: 'daily', difficulty: 'normal', priority: 'medium' };
  const take = (re, fn) => { s = s.replace(re, (...m) => { fn(...m); return ' '; }); };
  const lower = () => norm(s);

  // Categoría explícita #etiqueta
  if (state) take(/\s#([\p{L}\d_-]+)/u, (_, tag) => {
    const t = norm(tag);
    const cat = state.categories.find((c) => norm(c.name).startsWith(t) || norm(c.name).includes(t));
    if (cat) { input.categoryId = cat.id; chips.push(`${cat.icon} ${cat.name}`); }
  });
  // Duración: 30 min, 1h, 1 h 30, 2 horas
  take(/\s(\d{1,3})\s?(?:h|horas?)(?:\s?(\d{1,2})\s?(?:min|m)?)?(?=\s)/i, (_, h, m) => { input.duration = Number(h) * 60 + Number(m || 0); });
  take(/\s(\d{1,3})\s?(?:min|minutos?|m)(?=\s)/i, (_, m) => { input.duration = Number(m); });
  if (input.duration) chips.push(`⏱ ${input.duration} min`);
  // Hora: a las 7, a las 18:30, 7:30, 9am, 9 de la noche
  take(/\s(?:a\s+las?\s+|sobre\s+las?\s+)?(\d{1,2})(?::|\.)(\d{2})\s?(am|pm)?(?=\s)/i, (_, h, m, ap) => { input.time = fixTime(Number(h), Number(m), ap); });
  if (!input.time) take(/\s(?:a\s+las?\s+|sobre\s+las?\s+)(\d{1,2})\s?(am|pm|de la manana|de la tarde|de la noche)?(?=\s)/i, (_, h, ap) => { input.time = fixTime(Number(h), 0, ap); });
  if (!input.time) take(/\s(\d{1,2})\s?(am|pm)(?=\s)/i, (_, h, ap) => { input.time = fixTime(Number(h), 0, ap); });
  if (input.time && !isValidTime(input.time)) delete input.time;
  if (input.time) chips.push(`🕒 ${input.time}`);
  // Fecha
  const dateRules = [
    [/\spasado\s+manana(?=\s)/i, () => addDays(today, 2)],
    [/\smanana(?=\s)/i, () => addDays(today, 1)],
    [/\shoy(?=\s)/i, () => today],
    [/\s(?:el\s+)?(proximo|siguiente)\s+(lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?=\s)/i, (_, __, d) => nextDow(today, WEEKDAYS.indexOf(d), true)],
    [/\s(?:el\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?=\s)/i, (_, d) => nextDow(today, WEEKDAYS.indexOf(d), false)],
    [/\sel\s+(\d{1,2})\/(\d{1,2})(?=\s)/i, (_, d, m) => dayMonth(today, Number(d), Number(m))],
    [/\sel\s+dia\s+(\d{1,2})(?=\s)/i, (_, d) => dayMonth(today, Number(d))],
    [/\sen\s+(\d{1,2})\s+dias(?=\s)/i, (_, n) => addDays(today, Number(n))],
  ];
  // Las reglas de fecha se aplican sobre el texto sin acentos para entender «mañana», «miércoles»…
  for (const [re, fn] of dateRules) {
    const n = lower();
    const m = n.match(re);
    if (m) {
      const iso = fn(...m);
      if (iso && isValidISO(iso)) { input.date = iso; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); }
      break;
    }
  }
  if (input.date !== today) chips.push(`📅 ${input.date === addDays(today, 1) ? 'mañana' : relDay(input.date, today)}`);
  // Repetición
  const rep = lower().match(/\s(cada dia|todos los dias|a diario|cada semana|semanalmente|entre semana|de lunes a viernes)(?=\s)/);
  if (rep) {
    const r = rep[1];
    if (/semana(lmente)?$/.test(r) && !/entre/.test(r)) input.recurrence = { type: 'weekly', interval: 1, days: [dow(input.date)] };
    else if (/entre semana|lunes a viernes/.test(r)) input.recurrence = { type: 'weekly', interval: 1, days: [1, 2, 3, 4, 5] };
    else input.recurrence = { type: 'daily', interval: 1 };
    input.type = 'recurring';
    s = s.slice(0, rep.index) + ' ' + s.slice(rep.index + rep[0].length);
    chips.push(`🔁 ${input.recurrence.type === 'daily' ? 'cada día' : input.recurrence.days.length === 5 ? 'entre semana' : 'cada semana'}`);
  }
  // Dificultad y prioridad
  for (const [w, id] of DIFF_WORDS) {
    const m = lower().match(new RegExp(`\\s${w}(?=\\s)`));
    if (m) { input.difficulty = id; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); chips.push(`⚔️ ${(DIFFICULTIES.find((d) => d.id === id) || {}).label}`); break; }
  }
  for (const [w, id] of PRIO_WORDS) {
    const m = lower().match(new RegExp(`\\s${w}(?=\\s)`));
    if (m) { input.priority = id; s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); chips.push(id === 'critical' ? '🔴 Crítica' : id === 'high' ? '🟠 Alta' : '🔵 Baja'); break; }
  }
  // Título limpio
  const title = s.replace(/\s+/g, ' ').replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '').replace(/\s(a las?|el|para)$/i, '').trim();
  if (!title) return null;
  input.title = title.charAt(0).toUpperCase() + title.slice(1);
  // Categoría por palabras clave
  if (!input.categoryId && state) {
    const t = norm(input.title);
    for (const [cid, words] of Object.entries(CAT_HINTS)) {
      if (state.categories.some((c) => c.id === cid) && words.some((w) => new RegExp(`(^|\\s)${w}`).test(t))) {
        const cat = state.categories.find((c) => c.id === cid);
        input.categoryId = cid; chips.push(`${cat.icon} ${cat.name}`); break;
      }
    }
  }
  return { input, chips };
}

function fixTime(h, m, ap) {
  const a = ap ? norm(ap) : '';
  if ((a === 'pm' || /tarde|noche/.test(a)) && h < 12) h += 12;
  if ((a === 'am' || /manana/.test(a)) && h === 12) h = 0;
  return `${pad(h)}:${pad(m)}`;
}
function nextDow(today, d) {
  if (d < 0) return null;
  const n = (d - dow(today) + 7) % 7;
  return addDays(today, n === 0 ? 7 : n);
}
function dayMonth(today, d, m) {
  const t = fromISO(today);
  let y = t.getFullYear();
  let mo = m ? m - 1 : t.getMonth();
  let c = new Date(y, mo, d);
  if (c.getDate() !== d) return null;
  if (toISO(c) < today) c = m ? new Date(y + 1, mo, d) : new Date(y, mo + 1, d);
  return toISO(c);
}
function relDay(date, today) {
  const n = diffDays(date, today);
  if (n > 1 && n < 7) return WEEKDAY_NAMES[dow(date)].toLowerCase();
  const d = fromISO(date);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

// ─────────── Planificar el día ───────────

/**
 * Reparte las misiones pendientes sin hora en huecos libres del día.
 * Prioridad primero; respeta las misiones con hora. Devuelve ops setTime.
 */
export function planDay(state, date, { now = new Date(), dayStart = '08:00', dayEnd = '22:00', gap = 10 } = {}) {
  const items = E.itemsOn(state, date).filter((i) => !i.done);
  const busy = items.filter((i) => i.task.time).map((i) => [minutesOf(i.task.time), minutesOf(i.task.time) + (i.task.duration || 30)]).sort((a, b) => a[0] - b[0]);
  const isToday = date === toISO(now);
  let cursor = Math.max(minutesOf(dayStart), isToday ? Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 15) * 15 : 0);
  const end = minutesOf(dayEnd);
  const prio = { critical: 0, high: 1, medium: 2, low: 3 };
  const todo = items.filter((i) => !i.task.time && !isRecurring(i.task)).sort((a, b) => (prio[a.task.priority] - prio[b.task.priority]) || ((b.task.xp || 0) - (a.task.xp || 0)));
  const ops = [];
  const unplaced = [];
  for (const it of todo) {
    const len = it.task.duration || 30;
    let placed = false;
    while (cursor + len <= end) {
      const clash = busy.find(([s, e]) => cursor < e + gap && cursor + len + gap > s);
      if (!clash) {
        ops.push({ type: 'setTime', taskId: it.task.id, date, time: hhmm(cursor), title: it.task.title });
        busy.push([cursor, cursor + len]);
        busy.sort((a, b) => a[0] - b[0]);
        cursor += len + gap;
        placed = true;
        break;
      }
      cursor = clash[1] + gap;
    }
    if (!placed) unplaced.push(it.task.title);
  }
  return { ops, unplaced };
}

// ─────────── Sugerencias ───────────

const dayLoad = (state, d) => {
  const items = E.itemsOn(state, d);
  return { n: items.length, pending: items.filter((i) => !i.done).length, minutes: items.reduce((a, i) => a + (i.task.duration || 30), 0), items };
};

/** Analiza la agenda y devuelve propuestas con operaciones aplicables. */
export function analyze(state, today, now = new Date()) {
  const out = [];
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const loads = Object.fromEntries(week.map((d) => [d, dayLoad(state, d)]));
  const lightest = (exclude = []) => week.filter((d) => d !== today && !exclude.includes(d)).sort((a, b) => loads[a].minutes - loads[b].minutes)[0];

  // 1. Atrasadas → repartir en los días más ligeros
  const overdue = E.overdueItems(state, today);
  if (overdue.length) {
    const assign = {};
    const ops = overdue.map((it) => {
      const sorted = [today, ...week.slice(1)].sort((a, b) => (loads[a].minutes + (assign[a] || 0)) - (loads[b].minutes + (assign[b] || 0)));
      const to = it.task.priority === 'critical' || it.task.priority === 'high' ? today : sorted[0];
      assign[to] = (assign[to] || 0) + (it.task.duration || 30);
      return { type: 'move', taskId: it.task.id, from: it.date, to, title: it.task.title };
    });
    out.push({ id: 'overdue', icon: '⏳', tone: 'warn', title: `${overdue.length} ${overdue.length === 1 ? 'misión atrasada' : 'misiones atrasadas'}`,
      text: 'Las importantes van a hoy; el resto, a los días con menos carga de la semana.', ops, preview: ops.map((o) => `${o.title} → ${o.to === today ? 'hoy' : relDay(o.to, today)}`) });
  }

  // 2. Día sobrecargado (más de 7 h o más de 9 misiones)
  for (const d of week.slice(0, 3)) {
    const L = loads[d];
    if (L.minutes > 7 * 60 || L.pending > 9) {
      const movable = L.items.filter((i) => !i.done && !isRecurring(i.task) && (i.task.priority === 'low' || (i.task.priority === 'medium' && !i.task.time))).slice(0, 3);
      if (!movable.length) continue;
      const to = lightest([d]);
      out.push({ id: `overload-${d}`, icon: '🧯', tone: 'warn', title: `${d === today ? 'Hoy' : relDay(d, today)} está muy cargado`,
        text: `${L.pending} misiones · unas ${Math.round(L.minutes / 60)} h. Mover ${movable.length} de prioridad baja o media aligera el día.`,
        ops: movable.map((i) => ({ type: 'move', taskId: i.task.id, from: d, to, title: i.task.title })), preview: movable.map((i) => `${i.task.title} → ${relDay(to, today)}`) });
      break;
    }
  }

  // 3. Planificar el día: misiones sin hora
  const pendingNoTime = loads[today].items.filter((i) => !i.done && !i.task.time && !isRecurring(i.task));
  if (pendingNoTime.length >= 2) {
    const plan = planDay(state, today, { now });
    if (plan.ops.length) out.push({ id: 'plan', icon: '🗓️', tone: 'accent', title: 'Organizar el día con horas',
      text: `${plan.ops.length} misiones sin hora encajan en tus huecos libres, por prioridad.`, ops: plan.ops, preview: plan.ops.map((o) => `${o.time} · ${o.title}`) });
  }

  // 4. Día perfecto al alcance
  const L = loads[today];
  if (L.n && L.pending > 0 && L.pending <= 2 && now.getHours() >= 12) {
    out.push({ id: 'perfect', icon: '🔥', tone: 'flame', title: `Te ${L.pending === 1 ? 'queda 1 misión' : `quedan ${L.pending} misiones`} para un día perfecto`,
      text: L.items.filter((i) => !i.done).map((i) => i.task.title).join(' · '), ops: [] });
  }

  // 5. Atributo descuidado
  const since = addDays(today, -14);
  const recent = Object.values(state.completions).filter((c) => c.day >= since);
  const neglected = state.categories.filter((c) => !recent.some((x) => catsOf(x).includes(c.id)));
  const planned = new Set(week.flatMap((d) => loads[d].items.flatMap((i) => catsOf(i.task))));
  const cat = neglected.find((c) => !planned.has(c.id));
  if (cat && Object.keys(state.completions).length >= 5) {
    out.push({ id: `cat-${cat.id}`, icon: cat.icon, tone: 'violet', title: `${cat.name} lleva 2 semanas sin avanzar`,
      text: 'Una misión pequeña basta para no dejar el atributo atrás.', ops: [{ type: 'create', input: { title: `Misión de ${cat.name.toLowerCase()}`, categoryId: cat.id, date: lightest() || today, difficulty: 'easy' }, edit: true }], cta: 'Crear misión' });
  }

  // 6. Objetivos con fecha cerca y poco avance
  for (const g of (state.goals || []).filter((x) => x.status === 'active' && x.targetDate)) {
    const left = diffDays(g.targetDate, today);
    const pr = goalProgress(state, g);
    if (left >= 0 && left <= 14 && pr.pct < 0.5) {
      out.push({ id: `goal-${g.id}`, icon: '🎯', tone: 'goal', title: `«${g.name}» vence en ${left} ${left === 1 ? 'día' : 'días'}`,
        text: `Vas al ${Math.round(pr.pct * 100)} %. Programa un bloque de trabajo esta semana.`, ops: [{ type: 'create', input: { title: `Avanzar en ${g.name}`, goalId: g.id, categoryId: g.categoryId, date: today, priority: 'high', duration: 60 }, edit: true }], cta: 'Programar bloque' });
      break;
    }
  }
  return out;
}

/** Aplica una operación propuesta. Lanza error si ya no es válida. */
export function applyOp(state, op) {
  if (op.type === 'move') return E.moveTask(state, op.taskId, op.from, op.to);
  if (op.type === 'setTime') {
    const task = state.tasks.find((t) => t.id === op.taskId);
    if (!task) throw new Error('La misión ya no existe.');
    if (isRecurring(task)) throw new Error('Las misiones recurrentes conservan su horario.');
    task.time = op.time;
    return task;
  }
  if (op.type === 'create') return E.addTask(state, op.input);
  throw new Error('Operación desconocida');
}

export function applyOps(state, ops) {
  let n = 0;
  for (const op of ops) { try { applyOp(state, op); n++; } catch {} }
  return n;
}

/** Resumen compacto y sin datos sensibles para la IA opcional. */
export function contextForAI(state, today, { includeJournal = false } = {}) {
  const p = E.playerSummary(state);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => ({
    date: d, weekday: WEEKDAY_NAMES[dow(d)],
    missions: E.itemsOn(state, d).map((i) => ({ id: i.task.id, title: i.task.title, time: i.task.time, minutes: i.task.duration, priority: i.task.priority, done: i.done, recurring: isRecurring(i.task), category: (state.categories.find((c) => c.id === i.task.categoryId) || {}).name })),
  }));
  const ctx = {
    today, level: p.level, rank: p.rank.id, totalXp: p.total,
    overdue: E.overdueItems(state, today).map((i) => ({ id: i.task.id, title: i.task.title, date: i.date, priority: i.task.priority })),
    next7days: days,
    goals: (state.goals || []).filter((g) => g.status === 'active').map((g) => ({ name: g.name, targetDate: g.targetDate, progress: Math.round(goalProgress(state, g).pct * 100) })),
    habits: (state.habits || []).filter((h) => !h.archived).map((h) => h.name),
    categories: state.categories.map((c) => c.name),
  };
  if (includeJournal) ctx.journalLast7 = Object.values(state.journal).filter((e) => e.date >= addDays(today, -7)).map((e) => ({ date: e.date, mood: e.mood, energy: e.energy, text: (e.text || '').slice(0, 400) }));
  return ctx;
}
