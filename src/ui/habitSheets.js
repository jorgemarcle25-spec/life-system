import { h, icon, openSheet, field, chipGroup, choose, confirmDialog, haptic, fmtNum } from './dom.js';
import { emptyState } from './components.js';
import { DIFFICULTIES, xpForDifficulty } from '../core/progression.js';
import { fmtShort, fmtLong, fmtMonth, monthGrid, addMonths, fromISO, WEEKDAY_LETTERS } from '../core/dates.js';
import * as H from '../core/habits.js';

const ICONS = ['✨', '🧘', '📖', '🏃', '💧', '🛏️', '🥗', '💪', '🧠', '✍️', '🎸', '🌅', '🚭', '📵', '🧹', '💊', '🙏', '🗣️', '💻', '🚶'];

export function freqLabel(h) {
  const f = h.frequency;
  if (f.type === 'daily') return 'Todos los días';
  if (f.type === 'weekly') return `${f.times} ${f.times === 1 ? 'vez' : 'veces'} por semana`;
  const order = [1, 2, 3, 4, 5, 6, 0];
  return order.filter((d) => f.days.includes(d)).map((d) => ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][d]).join(' · ');
}

/** Fila de hábito con registro de una pulsación. */
export function habitRow(ctx, item, { showStats = true } = {}) {
  const { habit: hb, date, done, rest } = item;
  const st = showStats ? H.habitStats(ctx.state, hb, ctx.today) : null;
  const weekly = hb.frequency.type === 'weekly';
  const sub = [];
  if (rest) sub.push('Descanso');
  if (weekly && st) sub.push(`${st.thisWeek}/${hb.frequency.times} esta semana`);
  else sub.push(freqLabel(hb));
  if (st && st.current) sub.push(`🔥 ${st.current} ${st.unit === 'semanas' ? 'sem.' : 'd'}`);
  const btn = h('button', { class: `habit-check ${done ? 'on' : ''} ${rest ? 'rest' : ''}`, 'aria-pressed': String(done), 'aria-label': done ? `Desmarcar ${hb.name}` : `Registrar ${hb.name}`,
    onClick: (e) => { e.stopPropagation(); ctx.actions.toggleHabit(hb.id, date, btn); } }, done ? icon('check', 18) : h('span', { class: 'habit-emoji' }, hb.icon));
  return h('div', { class: `habit-row ${done ? 'is-done' : ''}` }, btn,
    h('button', { class: 'task-main', onClick: () => openHabitDetail(ctx, hb.id) },
      h('div', { class: 'task-title' }, hb.name),
      h('div', { class: 'task-meta' }, sub.map((x) => h('span', { class: 'meta' }, x)))),
    h('div', { class: `task-xp ${done ? 'earned' : ''}` }, fmtNum(hb.xp), h('small', null, 'XP')));
}

export function openHabitEditor(ctx, habit) {
  const isNew = !habit;
  const state = ctx.store.get();
  const d = habit ? JSON.parse(JSON.stringify(habit)) : { name: '', icon: '✨', categoryId: null, difficulty: 'easy', xp: 25, xpManual: false, frequency: { type: 'daily', days: [], times: 3 }, startDate: ctx.today, notes: '' };
  const table = state.settings.progression.difficultyXp;
  openSheet({
    title: isNew ? 'Nuevo hábito' : 'Editar hábito',
    className: 'sheet-tall',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      const freqBox = h('div');
      const paintFreq = () => {
        const f = d.frequency;
        if (f.type === 'days') {
          freqBox.replaceChildren(h('div', { class: 'weekday-picker' }, [1, 2, 3, 4, 5, 6, 0].map((i) => h('button', { type: 'button', class: `wd ${f.days.includes(i) ? 'on' : ''}`, onClick: () => {
            f.days = f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i]; haptic(); paintFreq();
          } }, WEEKDAY_LETTERS[i]))));
        } else if (f.type === 'weekly') {
          freqBox.replaceChildren(h('div', { class: 'inline-field' }, h('input', { class: 'input input-num', type: 'number', min: '1', max: '7', inputmode: 'numeric', value: String(f.times), onInput: (e) => (f.times = Number(e.target.value)) }), h('span', null, 'veces por semana, el día que quieras')));
        } else freqBox.replaceChildren();
      };
      paintFreq();
      const xpInfo = h('span', { class: 'xp-auto' });
      const paintXp = () => (xpInfo.textContent = `${xpForDifficulty(d.difficulty, table)} XP por registro`);
      paintXp();
      const iconGrid = h('div', { class: 'emoji-grid' }, ICONS.map((e) => h('button', { type: 'button', class: `emoji ${e === d.icon ? 'on' : ''}`, onClick: (ev) => {
        d.icon = e; iconGrid.querySelectorAll('.emoji').forEach((x) => x.classList.remove('on')); ev.currentTarget.classList.add('on'); haptic();
      } }, e)));

      body.append(h('div', { class: 'form' }, err,
        h('input', { class: 'input input-lg', value: d.name, maxlength: '80', placeholder: 'Ej.: Leer 20 minutos', onInput: (e) => (d.name = e.target.value) }),
        field('Icono', iconGrid),
        field('Frecuencia', h('div', { class: 'form' }, chipGroup(H.HABIT_FREQUENCIES, d.frequency.type, (v) => { d.frequency.type = v; if (v === 'days' && !d.frequency.days.length) d.frequency.days = [1, 3, 5]; paintFreq(); }), freqBox)),
        field('Categoría', chipGroup(state.categories.map((c) => ({ id: c.id, label: c.name, icon: c.icon, color: c.color })), d.categoryId, (v) => (d.categoryId = v), { allowNone: true, className: 'chips-scroll' })),
        h('div', { class: 'grid-2' },
          field('Dificultad', h('select', { class: 'input', onChange: (e) => { d.difficulty = e.target.value; paintXp(); } }, DIFFICULTIES.filter((x) => !['special', 'boss'].includes(x.id)).map((x) => h('option', { value: x.id, selected: x.id === d.difficulty ? true : null }, x.label)))),
          field('Empieza el', h('input', { class: 'input', type: 'date', value: d.startDate, onInput: (e) => (d.startDate = e.target.value) }))),
        h('div', { class: 'xp-row' }, h('div', { class: 'xp-row-main' }, h('span', { class: 'xp-row-label' }, 'Recompensa'), xpInfo)),
        field('Notas', h('textarea', { class: 'input', rows: '2', maxlength: '1000', placeholder: 'Cuándo, dónde, cómo…', onInput: (e) => (d.notes = e.target.value) }, d.notes)),
        h('p', { class: 'hint' }, 'Un fallo aislado no rompe tu racha: sólo dos fallos seguidos la reinician. Los días de descanso nunca cuentan como fallo.'),
        h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: () => {
          try {
            if (isNew) ctx.store.commit('Crear hábito', (s) => H.addHabit(s, d));
            else ctx.store.commit('Editar hábito', (s) => H.updateHabit(s, habit.id, d));
          } catch (e) {
            err.replaceChildren(...(e.errors || [e.message]).map((x) => h('div', null, x))); err.classList.add('show'); sheet.body.scrollTo({ top: 0, behavior: 'smooth' }); haptic('error'); return;
          }
          haptic('success'); sheet.close(); ctx.notify(isNew ? 'Hábito creado' : 'Hábito actualizado', true);
        } }, isNew ? 'Crear hábito' : 'Guardar cambios'))));
    },
  });
}

const STATUS_LABEL = { done: 'Completado', rest: 'Descanso', missed: 'No completado', pending: 'Pendiente', off: 'No programado', future: 'Futuro', before: 'Antes del inicio' };

export function openHabitDetail(ctx, habitId) {
  let unsub = null;
  let month = ctx.today;
  openSheet({
    title: 'Hábito',
    className: 'sheet-tall',
    onClose: () => unsub && unsub(),
    render(body, sheet) {
      unsub = ctx.store.subscribe(() => paint());
      function paint() {
        const state = ctx.store.get();
        const hb = H.findHabit(state, habitId);
        if (!hb) { sheet.close(); return; }
        const st = H.habitStats(state, hb, ctx.today);
        const cat = state.categories.find((c) => c.id === hb.categoryId);

        const head = h('div', { class: 'habit-hero' },
          h('span', { class: 'habit-hero-icon' }, hb.icon),
          h('div', null, h('h3', { class: 'goal-hero-name' }, hb.name), h('div', { class: 'goal-meta' }, h('span', null, freqLabel(hb)), cat ? h('span', null, `${cat.icon} ${cat.name}`) : null, hb.archived ? h('span', { class: 'goal-status s-paused' }, 'Archivado') : null)));

        const stats = h('div', { class: 'kpis' },
          kpi('Racha actual', `${st.current}`, st.unit),
          kpi('Mejor racha', `${st.best}`, st.unit),
          kpi('Constancia', st.consistency == null ? '—' : `${Math.round(st.consistency * 100)}%`, st.unit === 'semanas' ? 'últimas 8 semanas' : 'últimos 30 días'),
          kpi('Registros', fmtNum(st.total), `${fmtNum(Object.values(state.completions).filter((c) => c.habitId === hb.id).reduce((a, c) => a + c.xp, 0))} XP ganada`));

        // Calendario de cumplimiento
        const weeks = monthGrid(month, 1);
        const m = month.slice(0, 7);
        const cal = h('section', { class: 'card' },
          h('div', { class: 'date-nav' },
            h('button', { class: 'icon-btn', 'aria-label': 'Mes anterior', onClick: () => { month = addMonths(month, -1); paint(); } }, icon('chevronL', 18)),
            h('div', { class: 'date-nav-label' }, fmtMonth(month)),
            h('button', { class: 'icon-btn', 'aria-label': 'Mes siguiente', onClick: () => { month = addMonths(month, 1); paint(); } }, icon('chevronR', 18))),
          h('div', { class: 'habit-cal' },
            [1, 2, 3, 4, 5, 6, 0].map((i) => h('div', { class: 'month-head' }, WEEKDAY_LETTERS[i])),
            weeks.flat().map((d) => {
              const s = H.dayStatus(state, hb, d, ctx.today);
              return h('button', { class: `hc-day hc-${s} ${d.slice(0, 7) !== m ? 'out' : ''} ${d === ctx.today ? 'is-today' : ''}`, 'aria-label': `${fmtLong(d)}: ${STATUS_LABEL[s]}`,
                disabled: s === 'before' ? true : null, onClick: () => dayAction(hb, d, s) }, String(fromISO(d).getDate()));
            })),
          h('div', { class: 'hc-legend' }, ['done', 'rest', 'missed'].map((k) => h('span', null, h('i', { class: `hc-sw hc-${k}` }), STATUS_LABEL[k]))),
          h('p', { class: 'hint' }, 'Toca un día para registrarlo o programar un descanso.'));

        const scroll = sheet.body.scrollTop;
        body.replaceChildren(h('div', { class: 'form' }, head, stats, cal,
          hb.notes ? h('section', { class: 'card' }, h('h3', { class: 'card-title' }, 'Notas'), h('p', { class: 'pre' }, hb.notes)) : null,
          h('div', { class: 'form-actions-row' },
            h('button', { class: 'btn btn-ghost', onClick: () => openHabitEditor(ctx, hb) }, 'Editar'),
            h('button', { class: 'btn btn-ghost', onClick: async () => {
              const c = await choose({ title: hb.name, options: [{ id: 'archive', label: hb.archived ? 'Reactivar hábito' : 'Archivar (ocultar sin borrar)' }, { id: 'delete', label: 'Eliminar hábito', danger: true }] });
              if (c === 'archive') ctx.store.commit('Archivar hábito', (s) => { H.findHabit(s, hb.id).archived = !hb.archived; });
              if (c === 'delete' && (await confirmDialog({ title: 'Eliminar hábito', message: 'Se borrará el hábito. La experiencia ya conseguida se conserva.', confirmLabel: 'Eliminar', danger: true }))) {
                ctx.store.commit('Eliminar hábito', (s) => H.deleteHabit(s, hb.id));
                ctx.notify('Hábito eliminado', true);
              }
            } }, 'Más…'))));
        sheet.body.scrollTop = scroll;
      }

      async function dayAction(hb, d, s) {
        const opts = [];
        if (d <= ctx.today) opts.push({ id: 'done', label: s === 'done' ? 'Quitar registro' : 'Marcar como completado', primary: s !== 'done' });
        if (s !== 'done') opts.push({ id: 'rest', label: s === 'rest' ? 'Quitar descanso' : 'Programar día de descanso' });
        const c = await choose({ title: fmtLong(d), message: STATUS_LABEL[s], options: opts });
        try {
          if (c === 'done') ctx.actions.toggleHabit(hb.id, d, null);
          if (c === 'rest') ctx.store.commit('Día de descanso', (st) => H.setRestDay(st, hb.id, d, s !== 'rest'));
        } catch (e) { ctx.notify(e.message); haptic('error'); }
      }
      paint();
    },
  });
}

const kpi = (label, value, sub) => h('div', { class: 'kpi' }, h('div', { class: 'kpi-label' }, label), h('div', { class: 'kpi-value' }, value), h('div', { class: 'kpi-sub' }, sub));

export const habitsEmpty = (ctx) => emptyState({ iconName: 'repeat', title: 'Crea tu primer hábito', text: 'Hábitos diarios, en días concretos o varias veces por semana. Un fallo aislado no rompe tu racha.', action: { label: 'Nuevo hábito', fn: () => openHabitEditor(ctx, null) } });
