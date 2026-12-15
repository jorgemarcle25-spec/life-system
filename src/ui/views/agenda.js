import { quickStrip } from '../quickSheets.js';
import { h, icon, openSheet, chipGroup, field, choose, confirmDialog, haptic, fmtNum } from '../dom.js';
import { taskRow, emptyState } from '../components.js';
import { fmtLong, fmtMonth, fmtShort, fmtWeekdayShort, addDays, addMonths, startOfWeek, monthGrid, minutesOf, WEEKDAY_LETTERS, fromISO } from '../../core/dates.js';
import { MISSION_TYPES, PRIORITIES } from '../../core/model.js';
import * as E from '../../core/engine.js';

const HOUR_PX = 56;

export function agendaView(ctx) {
  const ui = ctx.ui.agenda;
  const { state, today } = ctx;
  const filters = ui.filters;
  const activeFilters = Object.values(filters).filter(Boolean).length;

  const step = (dir) => {
    const date = ui.mode === 'day' ? addDays(ui.date, dir) : ui.mode === 'week' ? addDays(ui.date, 7 * dir) : addMonths(ui.date, dir);
    ctx.setAgenda({ date });
    haptic();
  };

  const label = ui.mode === 'day' ? fmtLong(ui.date)
    : ui.mode === 'week' ? (() => { const s = startOfWeek(ui.date, state.settings.weekStart); return `${fmtShort(s)} – ${fmtShort(addDays(s, 6))}`; })()
    : fmtMonth(ui.date);

  const header = h('header', { class: 'view-header' },
    h('h1', { class: 'view-title' }, 'Agenda'),
    h('div', { class: 'header-actions' },
      h('button', { class: `icon-btn ${activeFilters ? 'has-badge' : ''}`, 'aria-label': 'Filtros', onClick: () => openFilters(ctx) }, icon('filter', 20), activeFilters ? h('span', { class: 'badge' }, String(activeFilters)) : null),
      h('button', { class: 'icon-btn', 'aria-label': 'Más opciones', onClick: () => openAgendaMenu(ctx) }, icon('more', 20))));

  const modeSeg = segmented([{ id: 'day', label: 'Día' }, { id: 'week', label: 'Semana' }, { id: 'month', label: 'Mes' }], ui.mode, (mode) => ctx.setAgenda({ mode }));

  const nav = h('div', { class: 'date-nav' },
    h('button', { class: 'icon-btn', 'aria-label': 'Anterior', onClick: () => step(-1) }, icon('chevronL', 20)),
    h('div', { class: 'date-nav-label' }, label),
    h('button', { class: 'icon-btn', 'aria-label': 'Siguiente', onClick: () => step(1) }, icon('chevronR', 20)),
    h('button', { class: 'btn btn-ghost btn-xs', onClick: () => ctx.setAgenda({ date: today }) }, 'Hoy'));

  let content;
  if (ui.mode === 'day') content = dayView(ctx);
  else if (ui.mode === 'week') content = weekView(ctx);
  else content = monthView(ctx);

  return h('div', { class: 'view view-agenda' }, header, modeSeg, nav,
    activeFilters ? h('div', { class: 'filter-bar' }, h('span', null, `${activeFilters} filtro${activeFilters > 1 ? 's' : ''} activo${activeFilters > 1 ? 's' : ''}`), h('button', { class: 'link-btn', onClick: () => ctx.setAgenda({ filters: {} }) }, 'Quitar')) : null,
    content);
}

export function segmented(options, value, onChange, className = '') {
  return h('div', { class: `segmented ${className}`, role: 'tablist' }, options.map((o) =>
    h('button', { role: 'tab', 'aria-selected': String(o.id === value), class: o.id === value ? 'on' : '', onClick: () => { if (o.id !== value) { haptic(); onChange(o.id); } } }, o.icon ? icon(o.icon, 16) : null, o.label)));
}

// ───────────── Día ─────────────
function dayView(ctx) {
  const ui = ctx.ui.agenda;
  const items = E.itemsOn(ctx.state, ui.date, ui.filters);
  const isToday = ui.date === ctx.today;
  const overdue = isToday ? E.overdueItems(ctx.state, ctx.today).filter((i) => E.matchesFilters(i.task, false, ui.filters)) : [];
  const done = items.filter((i) => i.done);
  const xpDay = done.reduce((a, i) => a + i.task.xp, 0);
  const xpAvail = items.reduce((a, i) => a + i.task.xp, 0);

  const layoutSeg = segmented([{ id: 'list', label: 'Lista', icon: 'list' }, { id: 'hours', label: 'Horas', icon: 'clock' }], ui.layout, (layout) => ctx.setAgenda({ layout }), 'segmented-sm');

  const summary = h('div', { class: 'day-summary' },
    h('div', null, h('b', null, `${done.length}/${items.length}`), h('span', { class: 'muted' }, ' misiones')),
    h('div', null, h('b', { class: 'c-accent' }, fmtNum(xpDay)), h('span', { class: 'muted' }, ` / ${fmtNum(xpAvail)} XP`)),
    layoutSeg);

  const overdueBlock = overdue.length ? h('div', { class: 'overdue-block' },
    h('div', { class: 'section-label' }, h('span', null, `Atrasadas · ${overdue.length}`), h('button', { class: 'link-btn', onClick: () => ctx.actions.rolloverAll() }, 'Mover todas a hoy')),
    h('div', { class: 'task-list' }, overdue.slice(0, ui.showAllOverdue ? overdue.length : 30).map((it) => taskRow(ctx, it, { showDate: true, onMoveToday: () => ctx.actions.move(it.task.id, it.date, ctx.today) }))),
    overdue.length > 30 && !ui.showAllOverdue ? h('button', { class: 'btn btn-ghost btn-block btn-sm', onClick: () => ctx.setAgenda({ showAllOverdue: true }) }, `Ver las ${overdue.length} atrasadas`) : null) : null;

  const quick = quickStrip(ctx, ui.date);
  if (ui.layout === 'hours') return h('div', { class: 'day-view' }, summary, quick, overdueBlock, hoursView(ctx, items));

  return h('div', { class: 'day-view' }, summary, quick, overdueBlock,
    items.length
      ? h('div', { class: 'task-list', dataset: { dropDate: ui.date } }, items.map((it) => taskRow(ctx, it)))
      : emptyState({ iconName: 'calendar', title: Object.values(ui.filters).some(Boolean) ? 'Ninguna misión coincide con los filtros' : 'Día libre', text: 'Añade misiones a este día o arrastra alguna desde la vista semanal.', action: { label: 'Nueva misión', fn: () => ctx.actions.openEditor(null, { date: ui.date }) } }));
}

/** Vista de calendario por horas con bloques posicionados y columnas para solapes. */
function hoursView(ctx, items) {
  const ui = ctx.ui.agenda;
  const untimed = items.filter((i) => !i.task.time);
  const timed = items.filter((i) => i.task.time).map((i) => {
    const start = minutesOf(i.task.time);
    return { ...i, start, end: Math.min(24 * 60, start + Math.max(30, i.task.duration || 30)) };
  }).sort((a, b) => a.start - b.start);

  // Asignación de columnas para eventos solapados
  const groups = [];
  let cur = null;
  for (const ev of timed) {
    if (!cur || ev.start >= cur.end) { cur = { end: ev.end, cols: [] }; groups.push(cur); }
    let col = cur.cols.findIndex((end) => end <= ev.start);
    if (col < 0) { col = cur.cols.length; cur.cols.push(ev.end); } else cur.cols[col] = ev.end;
    ev.col = col; ev.group = cur;
    cur.end = Math.max(cur.end, ev.end);
  }

  const grid = h('div', { class: 'hours-grid', style: { height: `${24 * HOUR_PX}px` }, dataset: { dropDate: ui.date } });
  for (let hr = 0; hr < 24; hr++) {
    grid.append(h('button', { class: 'hour-slot', style: { top: `${hr * HOUR_PX}px`, height: `${HOUR_PX}px` }, 'aria-label': `Nueva misión a las ${hr}:00`,
      onClick: () => ctx.actions.openEditor(null, { date: ui.date, time: `${String(hr).padStart(2, '0')}:00` }) },
    h('span', { class: 'hour-label' }, `${String(hr).padStart(2, '0')}:00`)));
  }
  for (const ev of timed) {
    const cols = ev.group.cols.length;
    const cat = ctx.state.categories.find((c) => c.id === ev.task.categoryId);
    grid.append(h('div', {
      class: `hour-event ${ev.done ? 'is-done' : ''}`,
      style: { top: `${(ev.start / 60) * HOUR_PX}px`, height: `${((ev.end - ev.start) / 60) * HOUR_PX - 2}px`, left: `calc(56px + (100% - 60px) * ${ev.col / cols})`, width: `calc((100% - 60px) / ${cols} - 3px)`, '--c': cat ? cat.color : 'var(--accent)' },
      dataset: { task: ev.task.id, date: ev.date },
    },
    h('button', { class: 'check check-sm', 'aria-label': 'Completar', onClick: (e) => { e.stopPropagation(); ctx.actions.toggle(ev.task.id, ev.date, e.currentTarget); } }, icon('check', 12)),
    h('button', { class: 'hour-event-main', onClick: () => ctx.actions.openEditor(ev.task, { date: ev.date }) },
      h('div', { class: 'hour-event-title' }, ev.task.title),
      h('div', { class: 'hour-event-meta' }, `${ev.task.time} · ${ev.task.xp} XP`))));
  }
  if (ui.date === ctx.today) {
    const n = new Date();
    grid.append(h('div', { class: 'now-line', style: { top: `${((n.getHours() * 60 + n.getMinutes()) / 60) * HOUR_PX}px` } }));
  }
  const scroller = h('div', { class: 'hours-scroll' }, grid);
  // Posiciona la vista en la primera misión o en la hora actual
  requestAnimationFrame(() => {
    const first = timed[0] ? timed[0].start / 60 - 1 : ui.date === ctx.today ? new Date().getHours() - 1 : 7;
    scroller.scrollTop = Math.max(0, first) * HOUR_PX;
  });
  return h('div', null,
    untimed.length ? h('div', { class: 'untimed' }, h('div', { class: 'section-label' }, 'Sin hora'), h('div', { class: 'task-list' }, untimed.map((it) => taskRow(ctx, it, { compact: true })))) : null,
    scroller);
}

// ───────────── Semana ─────────────
function weekView(ctx) {
  const ui = ctx.ui.agenda;
  const start = startOfWeek(ui.date, ctx.state.settings.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return h('div', { class: 'week-view' },
    h('p', { class: 'hint' }, 'Mantén pulsada una misión y arrástrala a otro día.'),
    days.map((d) => {
      const items = E.itemsOn(ctx.state, d, ui.filters);
      const done = items.filter((i) => i.done).length;
      return h('section', { class: `day-card ${d === ctx.today ? 'is-today' : ''} ${d < ctx.today ? 'is-past' : ''}`, dataset: { dropDate: d } },
        h('div', { class: 'day-card-head' },
          h('button', { class: 'day-card-date', onClick: () => ctx.setAgenda({ mode: 'day', date: d }) },
            h('span', { class: 'day-card-wd' }, fmtWeekdayShort(d)), h('span', { class: 'day-card-num' }, String(fromISO(d).getDate()))),
          h('span', { class: 'muted small' }, items.length ? `${done}/${items.length}` : ''),
          h('button', { class: 'icon-btn icon-btn-sm', 'aria-label': `Añadir misión el ${fmtLong(d)}`, onClick: () => ctx.actions.openEditor(null, { date: d }) }, icon('plus', 18))),
        items.length ? h('div', { class: 'task-list' }, items.map((it) => taskRow(ctx, it, { compact: true }))) : h('div', { class: 'day-card-empty' }, 'Sin misiones'));
    }));
}

// ───────────── Mes ─────────────
function monthView(ctx) {
  const ui = ctx.ui.agenda;
  const weeks = monthGrid(ui.date, ctx.state.settings.weekStart);
  const month = ui.date.slice(0, 7);
  const ws = ctx.state.settings.weekStart;
  const headers = Array.from({ length: 7 }, (_, i) => WEEKDAY_LETTERS[(ws + i) % 7]);
  const selItems = E.itemsOn(ctx.state, ui.date, ui.filters);

  const grid = h('div', { class: 'month-grid' },
    headers.map((l) => h('div', { class: 'month-head' }, l)),
    weeks.flat().map((d) => {
      const items = E.itemsOn(ctx.state, d, ui.filters);
      const done = items.filter((i) => i.done).length;
      return h('button', {
        class: `month-cell ${d.slice(0, 7) !== month ? 'out' : ''} ${d === ctx.today ? 'is-today' : ''} ${d === ui.date ? 'is-sel' : ''}`,
        dataset: { dropDate: d },
        'aria-label': `${fmtLong(d)}: ${items.length} misiones`,
        onClick: () => { if (d === ui.date) ctx.setAgenda({ mode: 'day' }); else ctx.setAgenda({ date: d }); },
      },
      h('span', { class: 'month-num' }, String(fromISO(d).getDate())),
      items.length ? h('span', { class: 'month-dots' }, items.slice(0, 4).map((i) => {
        const cat = ctx.state.categories.find((c) => c.id === i.task.categoryId);
        return h('i', { class: i.done ? 'done' : '', style: { background: cat ? cat.color : 'var(--accent)' } });
      })) : null,
      items.length ? h('span', { class: 'month-count' }, `${done}/${items.length}`) : null);
    }));

  return h('div', { class: 'month-view' }, grid,
    h('div', { class: 'section-label' }, h('span', null, fmtLong(ui.date)), h('button', { class: 'link-btn', onClick: () => ctx.actions.openEditor(null, { date: ui.date }) }, icon('plus', 14), 'Añadir')),
    selItems.length ? h('div', { class: 'task-list' }, selItems.map((it) => taskRow(ctx, it, { compact: true }))) : h('div', { class: 'day-card-empty' }, 'Sin misiones este día. Toca otro día o arrastra misiones sobre el calendario.'));
}

// ───────────── Filtros ─────────────
function openFilters(ctx) {
  const f = { ...ctx.ui.agenda.filters };
  openSheet({
    title: 'Filtros',
    render(body, sheet) {
      body.append(h('div', { class: 'form' },
        field('Categoría', chipGroup(ctx.state.categories.map((c) => ({ id: c.id, label: c.name, icon: c.icon, color: c.color })), f.categoryId, (v) => (f.categoryId = v), { allowNone: true })),
        field('Prioridad', chipGroup(PRIORITIES.map((p) => ({ id: p.id, label: p.label })), f.priority, (v) => (f.priority = v), { allowNone: true })),
        field('Tipo', chipGroup(MISSION_TYPES.map((p) => ({ id: p.id, label: p.label })), f.type, (v) => (f.type = v), { allowNone: true })),
        field('Estado', chipGroup([{ id: 'pending', label: 'Pendientes' }, { id: 'done', label: 'Completadas' }], f.status, (v) => (f.status = v), { allowNone: true })),
        h('div', { class: 'form-actions-row' },
          h('button', { class: 'btn btn-ghost', onClick: () => { ctx.setAgenda({ filters: {} }); sheet.close(); } }, 'Limpiar'),
          h('button', { class: 'btn btn-primary', onClick: () => { ctx.setAgenda({ filters: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }); sheet.close(); } }, 'Aplicar'))));
    },
  });
}

// ───────────── Semanas y plantillas ─────────────
async function openAgendaMenu(ctx) {
  const ws = startOfWeek(ctx.ui.agenda.date, ctx.state.settings.weekStart);
  const choice = await choose({
    title: `Semana del ${fmtShort(ws)}`,
    options: [
      { id: 'dup', label: 'Duplicar semana a la siguiente' },
      { id: 'save', label: 'Guardar semana como plantilla' },
      { id: 'apply', label: 'Aplicar una plantilla a esta semana' },
      { id: 'manage', label: 'Gestionar plantillas' },
    ],
  });
  if (choice === 'dup') {
    try {
      const n = ctx.store.commit('Duplicar semana', (s) => E.duplicateWeek(s, ws));
      ctx.notify(n ? `${n} misiones copiadas a la semana siguiente` : 'Esta semana no tiene misiones puntuales que copiar', n > 0);
    } catch (e) { ctx.notify(e.message); }
  } else if (choice === 'save') saveTemplate(ctx, ws);
  else if (choice === 'apply') applyTemplateSheet(ctx, ws);
  else if (choice === 'manage') manageTemplates(ctx);
}

function saveTemplate(ctx, ws) {
  openSheet({
    title: 'Guardar plantilla',
    className: 'sheet-compact',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      const input = h('input', { class: 'input', placeholder: 'Ej.: Semana de exámenes', maxlength: '60' });
      body.append(h('div', { class: 'form' }, err, field('Nombre', input, 'Se guardan las misiones puntuales de la semana. Las recurrentes ya se repiten solas.'),
        h('button', { class: 'btn btn-primary btn-block', onClick: () => {
          try {
            const tpl = ctx.store.commit('Guardar plantilla', (s) => E.saveWeekTemplate(s, ws, input.value));
            sheet.close();
            ctx.notify(`Plantilla «${tpl.name}» guardada (${tpl.items.length} misiones)`, true);
          } catch (e) { err.textContent = e.message; err.classList.add('show'); haptic('error'); }
        } }, 'Guardar')));
      setTimeout(() => input.focus(), 300);
    },
  });
}

function applyTemplateSheet(ctx, ws) {
  openSheet({
    title: 'Aplicar plantilla',
    render(body, sheet) {
      const tpls = ctx.store.get().templates;
      if (!tpls.length) { body.append(emptyState({ iconName: 'copy', title: 'Sin plantillas', text: 'Planifica una semana y guárdala como plantilla desde este menú.' })); return; }
      body.append(h('div', { class: 'list' }, tpls.map((t) => h('button', { class: 'list-row', onClick: () => {
        const n = ctx.store.commit('Aplicar plantilla', (s) => E.applyTemplate(s, t.id, ws));
        sheet.close();
        ctx.notify(`${n} misiones añadidas a la semana del ${fmtShort(ws)}`, true);
      } }, h('div', { class: 'list-row-main' }, h('div', null, t.name), h('div', { class: 'muted small' }, `${t.items.length} misiones`)), icon('chevronR', 16)))));
    },
  });
}

function manageTemplates(ctx) {
  openSheet({
    title: 'Plantillas semanales',
    render(body) {
      const paint = () => {
        const tpls = ctx.store.get().templates;
        body.replaceChildren(tpls.length
          ? h('div', { class: 'list' }, tpls.map((t) => h('div', { class: 'list-row' },
              h('div', { class: 'list-row-main' }, h('div', null, t.name), h('div', { class: 'muted small' }, `${t.items.length} misiones · ${t.items.map((i) => i.title).slice(0, 3).join(', ')}${t.items.length > 3 ? '…' : ''}`)),
              h('button', { class: 'icon-btn', 'aria-label': 'Eliminar plantilla', onClick: async () => {
                if (!(await confirmDialog({ title: 'Eliminar plantilla', message: `«${t.name}» se eliminará.`, confirmLabel: 'Eliminar', danger: true }))) return;
                ctx.store.commit('Eliminar plantilla', (s) => { s.templates = s.templates.filter((x) => x.id !== t.id); });
                ctx.notify('Plantilla eliminada', true);
                paint();
              } }, icon('trash', 18)))))
          : emptyState({ iconName: 'copy', title: 'Sin plantillas', text: 'Guarda una semana como plantilla para reutilizarla.' }));
      };
      paint();
    },
  });
}
