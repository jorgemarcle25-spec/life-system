import { diffDays, dow, startOfWeek, fromISO, daysInMonth } from './dates.js';

export const isRecurring = (task) => !!task.recurrence && task.recurrence.type !== 'none';

/** ¿La tarea tiene una ocurrencia en la fecha `iso`? */
export function occursOn(task, iso) {
  if (task.exceptions && task.exceptions.includes(iso)) return false;
  const r = task.recurrence;
  if (!isRecurring(task)) return task.date === iso;
  if (iso < task.date) return false;
  if (r.until && iso > r.until) return false;
  const n = Math.max(1, r.interval || 1);
  switch (r.type) {
    case 'daily':
      return diffDays(iso, task.date) % n === 0;
    case 'weekdays': {
      const d = dow(iso);
      return d >= 1 && d <= 5;
    }
    case 'weekly': {
      const days = r.days && r.days.length ? r.days : [dow(task.date)];
      if (!days.includes(dow(iso))) return false;
      const weeks = Math.round(diffDays(startOfWeek(iso, 1), startOfWeek(task.date, 1)) / 7);
      return weeks % n === 0;
    }
    case 'monthly': {
      const a = fromISO(task.date), b = fromISO(iso);
      const months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
      if (months % n !== 0) return false;
      const target = Math.min(a.getDate(), daysInMonth(b.getFullYear(), b.getMonth()));
      return b.getDate() === target;
    }
    default:
      return false;
  }
}

export function describeRecurrence(r) {
  if (!r || r.type === 'none') return 'No se repite';
  const n = Math.max(1, r.interval || 1);
  const L = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  let s;
  switch (r.type) {
    case 'daily': s = n === 1 ? 'Cada día' : `Cada ${n} días`; break;
    case 'weekdays': s = 'De lunes a viernes'; break;
    case 'weekly': {
      const days = (r.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => L[d]).join(', ');
      s = (n === 1 ? 'Cada semana' : `Cada ${n} semanas`) + (days ? ` (${days})` : '');
      break;
    }
    case 'monthly': s = n === 1 ? 'Cada mes' : `Cada ${n} meses`; break;
    default: s = '';
  }
  return r.until ? `${s} · hasta ${r.until.split('-').reverse().join('/')}` : s;
}
