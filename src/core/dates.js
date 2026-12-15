// Utilidades de fechas en hora local. Las fechas se guardan como 'YYYY-MM-DD'.
// Se usa el mediodía para evitar errores por cambios de horario (DST).

const pad = (n) => String(n).padStart(2, '0');

export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function fromISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export const isValidISO = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISO(fromISO(s)) === s;
};

export const isValidTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export const today = (now = new Date()) => toISO(now);

export function addDays(s, n) {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** a - b en días */
export const diffDays = (a, b) => Math.round((fromISO(a) - fromISO(b)) / 864e5);

/** 0 = domingo … 6 = sábado */
export const dow = (s) => fromISO(s).getDay();

export const daysInMonth = (y, m0) => new Date(y, m0 + 1, 0).getDate();

export function startOfWeek(s, weekStart = 1) {
  const diff = (dow(s) - weekStart + 7) % 7;
  return addDays(s, -diff);
}

export const weekDays = (s, weekStart = 1) => {
  const st = startOfWeek(s, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(st, i));
};

export function addMonths(s, n) {
  const d = fromISO(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
  return toISO(d);
}

export const startOfMonth = (s) => s.slice(0, 8) + '01';

export function endOfMonth(s) {
  const d = fromISO(s);
  return toISO(new Date(d.getFullYear(), d.getMonth(), daysInMonth(d.getFullYear(), d.getMonth()), 12));
}

/** Rejilla de semanas completas que cubre el mes. */
export function monthGrid(s, weekStart = 1) {
  const first = startOfWeek(startOfMonth(s), weekStart);
  const last = endOfMonth(s);
  const weeks = [];
  let cur = first;
  while (cur <= last) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(cur, i)));
    cur = addDays(cur, 7);
  }
  return weeks;
}

export function rangeDays(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const minutesOf = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

export function fmtDuration(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const LOCALE = 'es-ES';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Formateadores reutilizados y memorizados: toLocaleDateString crea uno nuevo en cada llamada.
const memoFmt = (opts, post = (x) => x) => {
  const f = new Intl.DateTimeFormat(LOCALE, opts);
  const cache = new Map();
  return (s) => {
    let v = cache.get(s);
    if (v === undefined) { v = post(f.format(fromISO(s))); if (cache.size > 2000) cache.clear(); cache.set(s, v); }
    return v;
  };
};
export const fmtLong = memoFmt({ weekday: 'long', day: 'numeric', month: 'long' }, cap);
export const fmtShort = memoFmt({ day: 'numeric', month: 'short' });
export const fmtMonth = memoFmt({ month: 'long', year: 'numeric' }, cap);
export const fmtWeekdayShort = memoFmt({ weekday: 'short' }, (x) => cap(x.replace('.', '')));
export const WEEKDAY_LETTERS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
export const WEEKDAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
