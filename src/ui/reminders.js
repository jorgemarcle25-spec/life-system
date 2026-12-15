// Recordatorios locales, número en el icono y exportación al calendario.
import { h, icon, openSheet, field, toast, haptic, download } from './dom.js';
import * as E from '../core/engine.js';
import { minutesOf, addDays, dow } from '../core/dates.js';
import { reviewTarget } from '../core/review.js';
import { missionsICS } from '../core/ics.js';

const SENT_KEY = 'lifesystem.notified.v1';
const supported = () => 'Notification' in window;
const sent = () => { try { return JSON.parse(localStorage.getItem(SENT_KEY) || '{}'); } catch { return {}; } };
const markSent = (k, day) => { const s = sent(); s[k] = day; for (const [x, d] of Object.entries(s)) if (d < addDays(day, -3)) delete s[x]; localStorage.setItem(SENT_KEY, JSON.stringify(s)); };

async function show(title, body, tag) {
  if (supported() && Notification.permission === 'granted') {
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) { await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }); return; }
      new Notification(title, { body, tag, icon: 'icons/icon-192.png' });
      return;
    } catch {}
  }
  if (!document.hidden) toast(`🔔 ${title} · ${body}`, { timeout: 6000 });
}

export function checkReminders(ctx) {
  const state = ctx.store.get();
  const r = state.settings.reminders;
  if (!r || !r.enabled) return;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = ctx.today;
  const s = sent();
  const items = E.itemsOn(state, today);
  for (const it of items) {
    if (it.done || !it.task.time) continue;
    const at = minutesOf(it.task.time) - (r.before || 0);
    const key = `m:${it.key}@${today}`;
    if (nowMin >= at && nowMin < at + 15 && !s[key]) {
      markSent(key, today);
      show(r.before ? `⚔️ En ${r.before} min: ${it.task.title}` : `⚔️ Ahora: ${it.task.title}`, `${it.task.time} · +${it.task.xp} XP`, key);
    }
  }
  if (r.dailyTime && nowMin >= minutesOf(r.dailyTime) && !s[`daily@${today}`]) {
    markSent(`daily@${today}`, today);
    const done = items.filter((i) => i.done).length;
    const parts = [items.length ? `${done} de ${items.length} misiones completadas.` : 'Hoy no tenías misiones.'];
    if (r.journal && !state.journal[today]) parts.push(`Escribe tu diario (+${state.settings.progression.journalXp} XP).`);
    show(done === items.length && items.length ? '🔥 Día perfecto' : '🌙 Cierre del día', parts.join(' '), 'daily');
  }
  if (r.review && dow(today) === 0 && now.getHours() >= 18) {
    const t = reviewTarget(state, today);
    if (t && !s[`review@${t}`]) { markSent(`review@${t}`, today); show('🧾 Informe semanal disponible', `Descubre tu nota de la semana · +${state.settings.progression.reviewXp} XP`, 'review'); }
  }
}

/** Número de misiones pendientes de hoy en el icono (iOS 16.4+ con la app en la pantalla de inicio). */
export function updateBadge(ctx) {
  const state = ctx.store.get();
  if (!('setAppBadge' in navigator)) return;
  const n = state.settings.reminders.badge ? E.itemsOn(state, ctx.today).filter((i) => !i.done).length : 0;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

export function startReminders(ctx) {
  const tick = () => { try { checkReminders(ctx); updateBadge(ctx); } catch (e) { console.error(e); } };
  setInterval(tick, 30 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  setTimeout(tick, 1500);
}

export function openReminderSettings(ctx) {
  let unsub;
  openSheet({
    title: 'Recordatorios',
    className: 'sheet-tall',
    onClose: () => unsub && unsub(),
    render(body, sheet) {
      const paint = () => {
        const state = ctx.store.get();
        const r = state.settings.reminders;
        const set = (patch) => ctx.store.commit('Recordatorios', (s) => { s.settings.reminders = { ...s.settings.reminders, ...patch }; });
        const perm = supported() ? Notification.permission : 'unsupported';
        const sw = (label, key, hint) => h('label', { class: 'switch-label switch-row' }, h('span', null, label, hint ? h('small', { class: 'muted block' }, hint) : null),
          h('input', { type: 'checkbox', class: 'switch', checked: !!r[key], onChange: (e) => set({ [key]: e.target.checked }) }));
        const scroll = sheet.body.scrollTop;
        body.replaceChildren(h('div', { class: 'form' },
          h('label', { class: 'switch-label switch-row switch-hero' }, h('span', null, icon('clock', 18), ' Activar recordatorios'),
            h('input', { type: 'checkbox', class: 'switch', checked: r.enabled, onChange: async (e) => {
              const on = e.target.checked;
              if (on && supported() && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
              set({ enabled: on });
            } })),
          perm === 'denied' ? h('div', { class: 'notice warn' }, 'Las notificaciones están bloqueadas para esta web. Actívalas en Ajustes del iPhone → Notificaciones. Mientras tanto, los avisos aparecerán dentro de la app.') : null,
          perm === 'unsupported' ? h('div', { class: 'notice' }, 'Este navegador no admite notificaciones. En iPhone, añade LIFE SYSTEM a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) para poder activarlas.') : null,
          h('div', { class: `form ${r.enabled ? '' : 'is-disabled'}` },
            field('Aviso antes de cada misión con hora', h('select', { class: 'input', onChange: (e) => set({ before: Number(e.target.value) }) },
              [0, 5, 10, 15, 30, 60].map((m) => h('option', { value: String(m), selected: m === r.before ? true : null }, m ? `${m} minutos antes` : 'A la hora exacta')))),
            field('Cierre del día', h('input', { class: 'input', type: 'time', value: r.dailyTime || '', onChange: (e) => set({ dailyTime: e.target.value || null }) }), 'Resumen de tus misiones y recordatorio del diario.'),
            sw('Recordar el diario en el cierre del día', 'journal'),
            sw('Avisar del informe semanal (domingo por la tarde)', 'review'),
            h('button', { class: 'btn btn-ghost btn-block', onClick: () => { show('🔔 Prueba del Sistema', 'Así se verán tus recordatorios.', 'test'); haptic(); } }, 'Enviar una notificación de prueba')),
          sw('Número de misiones pendientes en el icono', 'badge', 'Funciona con la app añadida a la pantalla de inicio.'),
          h('div', { class: 'section-label' }, 'Avisos garantizados'),
          h('div', { class: 'notice' }, 'LIFE SYSTEM no usa servidores para proteger tu privacidad, así que en iPhone sus notificaciones sólo llegan con la app abierta o usada hace poco. Para avisos que lleguen siempre, exporta tus misiones con hora al Calendario: iOS te avisará aunque la app esté cerrada.'),
          h('div', { class: 'grid-2' },
            h('button', { class: 'btn btn-ghost', onClick: () => exportICS(ctx, 0) }, icon('calendar', 16), 'Hoy'),
            h('button', { class: 'btn btn-ghost', onClick: () => exportICS(ctx, 6) }, icon('calendar', 16), 'Próximos 7 días'))));
        sheet.body.scrollTop = scroll;
      };
      paint();
      unsub = ctx.store.subscribe(paint);
    },
  });
}

function exportICS(ctx, days) {
  const state = ctx.store.get();
  const { text, count } = missionsICS(state, ctx.today, addDays(ctx.today, days), { before: state.settings.reminders.before || 10 });
  if (!count) { toast('No hay misiones pendientes con hora en ese periodo.'); return; }
  download(`life-system-${ctx.today}.ics`, text, 'text/calendar');
  toast(`${count} ${count === 1 ? 'misión exportada' : 'misiones exportadas'} · ábrelo y pulsa «Añadir todo»`, { timeout: 6000 });
}
