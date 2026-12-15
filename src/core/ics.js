// Exportación a calendario (.ics) con avisos: en iPhone, el Calendario sí avisa
// aunque la app esté cerrada, sin necesidad de servidores.
import { rangeDays, minutesOf } from './dates.js';
import { itemsOn } from './engine.js';

const pad = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const local = (iso, min) => `${iso.replace(/-/g, '')}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;

/** Misiones con hora entre `from` y `to` (pendientes) como eventos con alarma. */
export function missionsICS(state, from, to, { before = 10, now = new Date() } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LIFE SYSTEM//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:LIFE SYSTEM'];
  let n = 0;
  for (const d of rangeDays(from, to)) {
    for (const it of itemsOn(state, d)) {
      if (it.done || !it.task.time) continue;
      const start = minutesOf(it.task.time);
      const end = Math.min(24 * 60 - 1, start + (it.task.duration || 30));
      lines.push('BEGIN:VEVENT',
        `UID:${it.key.replace(/[^a-zA-Z0-9@-]/g, '')}@life-system`,
        `DTSTAMP:${stamp(now)}`,
        `DTSTART:${local(d, start)}`,
        `DTEND:${local(d, end)}`,
        `SUMMARY:${esc('⚔️ ' + it.task.title)}`,
        `DESCRIPTION:${esc(`${it.task.xp} XP${it.task.notes ? '\n' + it.task.notes : ''}`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(it.task.title)}`, `TRIGGER:-PT${Math.max(0, before)}M`, 'END:VALARM',
        'END:VEVENT');
      n++;
    }
  }
  lines.push('END:VCALENDAR');
  return { text: lines.join('\r\n'), count: n };
}
