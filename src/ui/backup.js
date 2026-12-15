// Copias de seguridad fuera del dispositivo: exportar a Archivos / iCloud Drive
// y recordar hacerlo cada semana (los datos sólo viven en este iPhone).
import { h, icon, download } from './dom.js';
import { diffDays, addDays } from '../core/dates.js';

const KEY = 'lifesystem.backupmeta.v1';
const EVERY = 7; // días
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (m) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch {} };

export const lastExport = () => read().lastExport || null;

export function exportBackup(ctx) {
  const st = ctx.store.get();
  const stamp = new Date().toISOString().slice(0, 10);
  download(`life-system-${stamp}.json`, JSON.stringify({ app: 'life-system', exportedAt: new Date().toISOString(), data: st }, null, 2));
  write({ ...read(), lastExport: ctx.today, snoozeUntil: null });
  ctx.notify('Copia exportada · guárdala en Archivos o iCloud Drive');
}

/** ¿Toca recordar la copia? Sólo cuando ya hay progreso que perder. */
export function backupDue(ctx) {
  const m = read();
  const st = ctx.store.get();
  if (Object.keys(st.completions).length < 10) return false;
  if (m.snoozeUntil && ctx.today < m.snoozeUntil) return false;
  return !m.lastExport || diffDays(ctx.today, m.lastExport) >= EVERY;
}

export function lastExportLabel(today) {
  const l = lastExport();
  if (!l) return 'Nunca has exportado una copia';
  const d = diffDays(today, l);
  return d <= 0 ? 'Última copia exportada: hoy' : d === 1 ? 'Última copia exportada: ayer' : `Última copia exportada: hace ${d} días`;
}

export function backupCard(ctx) {
  if (!backupDue(ctx)) return null;
  const l = lastExport();
  return h('section', { class: 'backup-card' },
    h('div', { class: 'backup-ico' }, icon('database', 20)),
    h('div', { class: 'backup-main' },
      h('b', null, 'Protege tu progreso'),
      h('div', { class: 'muted small' }, l ? `Tu última copia fuera del iPhone es de hace ${diffDays(ctx.today, l)} días.` : 'Tus datos sólo están en este iPhone. Guarda una copia en Archivos o iCloud Drive.'),
      h('div', { class: 'backup-actions' },
        h('button', { class: 'btn btn-primary btn-sm', onClick: () => { exportBackup(ctx); ctx.go('home'); } }, icon('download', 14), 'Guardar copia'),
        h('button', { class: 'btn btn-ghost btn-sm', onClick: () => { write({ ...read(), snoozeUntil: addDays(ctx.today, 3) }); ctx.go('home'); } }, 'Más tarde'))));
}

