import { BOSS_TIERS, bossFromGoal } from '../core/bosses.js';
import { h, icon, openSheet, field, chipGroup, choose, confirmDialog, haptic, fmtNum } from './dom.js';
import { xpBar, emptyState, taskRow } from './components.js';
import { celebrate } from './fx.js';
import { PRIORITIES, uid } from '../core/model.js';
import { fmtShort, fmtLong, diffDays } from '../core/dates.js';
import { isRecurring } from '../core/recurrence.js';
import * as G from '../core/goals.js';

const label = (list, id) => (list.find((x) => x.id === id) || {}).label || '';

export function goalCard(ctx, g) {
  const p = G.goalProgress(ctx.state, g);
  const cat = ctx.state.categories.find((c) => c.id === g.categoryId);
  const left = g.targetDate ? diffDays(g.targetDate, ctx.today) : null;
  const done = g.status === 'completed';
  return h('button', { class: `goal-card status-${g.status}`, style: { '--c': cat ? cat.color : 'var(--accent)' }, onClick: () => openGoalDetail(ctx, g.id) },
    h('div', { class: 'goal-card-top' },
      h('span', { class: 'goal-icon' }, cat ? cat.icon : '🎯'),
      h('div', { class: 'goal-card-main' },
        h('div', { class: 'goal-name' }, g.name),
        h('div', { class: 'goal-meta' },
          h('span', null, label(G.GOAL_HORIZONS, g.horizon)),
          g.status !== 'active' ? h('span', { class: `goal-status s-${g.status}` }, label(G.GOAL_STATUS, g.status)) : null,
          !done && left != null ? h('span', { class: left < 0 ? 'meta-late' : left <= 7 ? 'meta-warn' : '' }, left < 0 ? `Vencido hace ${-left} d` : left === 0 ? 'Vence hoy' : `${left} d restantes`) : null,
          done && g.completedAt ? h('span', null, `Conseguido el ${fmtShort(g.completedAt.slice(0, 10))}`) : null)),
      h('div', { class: 'goal-pct' }, `${Math.round(p.pct * 100)}%`)),
    xpBar(done ? 1 : p.pct, { height: 6, tone: 'attr', label: g.name }),
    h('div', { class: 'goal-foot' }, h('span', { class: 'muted small' }, p.label), h('span', { class: 'task-xp' }, fmtNum(g.xp), h('small', null, 'XP'))));
}

// ───────────── Editor ─────────────
export function openGoalEditor(ctx, goal, onSaved) {
  const isNew = !goal;
  const state = ctx.store.get();
  const d = goal ? JSON.parse(JSON.stringify(goal)) : {
    name: '', description: '', motivation: '', horizon: 'medium', startDate: ctx.today, targetDate: null, categoryId: null,
    priority: 'medium', xp: 500, tracking: 'manual', target: null, unit: '', current: 0, targetMinutes: null, loggedMinutes: 0, manualProgress: 0, milestones: [],
  };

  openSheet({
    title: isNew ? 'Nuevo objetivo' : 'Editar objetivo',
    className: 'sheet-tall',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      const trackBox = h('div', { class: 'form' });
      const trackHint = h('div', { class: 'field-hint' });
      const msList = h('div', { class: 'sub-list' });
      const msInput = h('input', { class: 'input', placeholder: 'Añadir hito', maxlength: '120', enterkeyhint: 'done', onKeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addMs(); } } });
      const addMs = () => { const t = msInput.value.trim(); if (!t) return; d.milestones.push({ id: uid(), title: t, done: false }); msInput.value = ''; paintMs(); msInput.focus(); };
      const paintMs = () => msList.replaceChildren(...d.milestones.map((m, i) => h('div', { class: 'sub-item' },
        h('span', { class: `sub-bullet ${m.done ? 'on' : ''}` }),
        h('input', { class: 'input input-bare', value: m.title, maxlength: '120', onInput: (e) => (m.title = e.target.value) }),
        h('button', { class: 'icon-btn', 'aria-label': 'Quitar hito', onClick: () => { d.milestones.splice(i, 1); paintMs(); } }, icon('close', 16)))));
      paintMs();

      const num = (key, attrs = {}) => h('input', { class: 'input', type: 'number', inputmode: 'decimal', value: d[key] == null ? '' : String(d[key]), ...attrs, onInput: (e) => (d[key] = e.target.value === '' ? null : Number(e.target.value)) });
      function paintTracking() {
        trackHint.textContent = (G.GOAL_TRACKING.find((t) => t.id === d.tracking) || {}).hint || '';
        const parts = [];
        if (d.tracking === 'quantity') {
          parts.push(h('div', { class: 'grid-2' }, field('Cantidad objetivo', num('target', { min: '0', step: 'any', placeholder: '12' })), field('Unidad', h('input', { class: 'input', value: d.unit, maxlength: '20', placeholder: 'libros', onInput: (e) => (d.unit = e.target.value) }))));
          if (isNew) parts.push(field('Cantidad actual', num('current', { min: '0', step: 'any' })));
        } else if (d.tracking === 'time') {
          const hours = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: '0', step: '0.5', placeholder: '50', value: d.targetMinutes ? String(+(d.targetMinutes / 60).toFixed(2)) : '',
            onInput: (e) => (d.targetMinutes = e.target.value === '' ? null : Math.round(Number(e.target.value) * 60)) });
          parts.push(field('Horas objetivo', hours));
        } else if (d.tracking === 'tasks') {
          parts.push(h('p', { class: 'hint' }, 'Vincula misiones desde el editor de misiones o desde el detalle del objetivo.'));
        }
        trackBox.replaceChildren(...parts);
      }
      paintTracking();

      const catOptions = state.categories.map((c) => ({ id: c.id, label: c.name, icon: c.icon, color: c.color }));
      body.append(h('div', { class: 'form' }, err,
        h('input', { class: 'input input-lg', value: d.name, maxlength: '120', placeholder: '¿Qué quieres conseguir?', onInput: (e) => (d.name = e.target.value) }),
        field('Motivación personal', h('textarea', { class: 'input', rows: '2', maxlength: '1000', placeholder: '¿Por qué es importante para ti?', onInput: (e) => (d.motivation = e.target.value) }, d.motivation)),
        field('Plazo', chipGroup(G.GOAL_HORIZONS, d.horizon, (v) => (d.horizon = v))),
        field('Categoría', chipGroup(catOptions, d.categoryId, (v) => (d.categoryId = v), { allowNone: true, className: 'chips-scroll' })),
        h('div', { class: 'grid-2' },
          field('Inicio', h('input', { class: 'input', type: 'date', value: d.startDate, onInput: (e) => (d.startDate = e.target.value) })),
          field('Fecha objetivo', h('input', { class: 'input', type: 'date', value: d.targetDate || '', onInput: (e) => (d.targetDate = e.target.value || null) }))),
        h('div', { class: 'grid-2' },
          field('Prioridad', h('select', { class: 'input', onChange: (e) => (d.priority = e.target.value) }, PRIORITIES.map((p) => h('option', { value: p.id, selected: p.id === d.priority ? true : null }, p.label)))),
          field('Recompensa (XP)', h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: '0', max: '100000', step: '1', value: String(d.xp), onInput: (e) => (d.xp = e.target.value === '' ? NaN : Number(e.target.value)) }))),
        field('Seguimiento', h('div', { class: 'form' }, chipGroup(G.GOAL_TRACKING.map((t) => ({ id: t.id, label: t.label })), d.tracking, (v) => { d.tracking = v; paintTracking(); }, { className: 'chips-scroll' }), trackHint, trackBox)),
        field('Hitos intermedios', h('div', null, msList, h('div', { class: 'sub-add' }, msInput, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: addMs }, 'Añadir'))), 'En el seguimiento por etapas, el progreso depende de los hitos.'),
        field('Descripción', h('textarea', { class: 'input', rows: '2', maxlength: '2000', onInput: (e) => (d.description = e.target.value) }, d.description)),
        h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: save }, isNew ? 'Crear objetivo' : 'Guardar cambios'))));

      function save() {
        const input = { ...d, milestones: d.milestones.filter((m) => m.title.trim()) };
        let saved;
        try {
          saved = isNew ? ctx.store.commit('Crear objetivo', (s) => G.addGoal(s, input)) : ctx.store.commit('Editar objetivo', (s) => G.updateGoal(s, goal.id, input));
        } catch (e) {
          err.replaceChildren(...(e.errors || [e.message]).map((x) => h('div', null, x)));
          err.classList.add('show'); sheet.body.scrollTo({ top: 0, behavior: 'smooth' }); haptic('error');
          return;
        }
        haptic('success');
        sheet.close();
        ctx.notify(isNew ? 'Objetivo creado' : 'Objetivo actualizado', true);
        onSaved && onSaved(saved);
      }
    },
  });
}

// ───────────── Detalle ─────────────
export function openGoalDetail(ctx, goalId) {
  let unsub = null;
  openSheet({
    title: 'Objetivo',
    className: 'sheet-tall',
    onClose: () => unsub && unsub(),
    render(body, sheet) {
      unsub = ctx.store.subscribe(() => paint());

      function paint() {
        const state = ctx.store.get();
        const g = G.findGoal(state, goalId);
        if (!g) { sheet.close(); return; }
        const p = G.goalProgress(state, g);
        const cat = state.categories.find((c) => c.id === g.categoryId);
        const done = g.status === 'completed';
        const linked = state.tasks.filter((t) => t.goalId === g.id);
        const left = g.targetDate ? diffDays(g.targetDate, ctx.today) : null;

        const head = h('div', { class: 'goal-hero', style: { '--c': cat ? cat.color : 'var(--accent)' } },
          h('div', { class: 'goal-hero-top' },
            h('span', { class: 'goal-icon lg' }, cat ? cat.icon : '🎯'),
            h('div', { class: 'goal-card-main' },
              h('h3', { class: 'goal-hero-name' }, g.name),
              h('div', { class: 'goal-meta' }, h('span', null, label(G.GOAL_HORIZONS, g.horizon)), h('span', null, label(G.GOAL_STATUS, g.status)), cat ? h('span', null, cat.name) : null))),
          h('div', { class: 'goal-hero-pct' }, h('b', null, `${Math.round((done ? 1 : p.pct) * 100)}%`), h('span', { class: 'muted' }, p.label)),
          xpBar(done ? 1 : p.pct, { height: 10, label: 'Progreso del objetivo' }),
          h('div', { class: 'goal-dates' },
            h('span', null, `Inicio ${fmtShort(g.startDate)}`),
            g.targetDate ? h('span', { class: !done && left < 0 ? 'meta-late' : '' }, `Objetivo ${fmtShort(g.targetDate)}${!done ? ` · ${left < 0 ? `vencido hace ${-left} d` : `${left} d`}` : ''}`) : h('span', null, 'Sin fecha límite'),
            h('span', { class: 'c-accent' }, `${fmtNum(g.xp)} XP`)),
          g.motivation ? h('blockquote', { class: 'motivation' }, g.motivation) : null);

        // Registrar avance
        let update = null;
        if (!done && ['quantity', 'time', 'manual'].includes(g.tracking)) {
          const note = h('input', { class: 'input', placeholder: 'Nota (opcional)', maxlength: '300' });
          const err = h('div', { class: 'form-errors' });
          const run = (input) => {
            try { ctx.store.commit('Registrar avance', (s) => G.logGoalProgress(s, g.id, { ...input, note: note.value })); haptic('success'); ctx.notify('Avance registrado', true); }
            catch (e) { err.textContent = e.message; err.classList.add('show'); haptic('error'); }
          };
          let controls;
          if (g.tracking === 'quantity') {
            const val = h('input', { class: 'input input-num', type: 'number', inputmode: 'decimal', step: 'any', value: '1' });
            controls = h('div', { class: 'progress-controls' },
              h('button', { class: 'btn btn-primary', onClick: () => run({ add: Number(val.value) }) }, icon('plus', 16), 'Sumar'), val,
              h('button', { class: 'btn btn-ghost', onClick: () => run({ set: Number(val.value) }) }, 'Fijar total'));
          } else if (g.tracking === 'time') {
            const val = h('input', { class: 'input input-num', type: 'number', inputmode: 'numeric', step: '5', value: '30' });
            controls = h('div', { class: 'progress-controls' }, val, h('span', { class: 'muted' }, 'min'),
              h('button', { class: 'btn btn-primary', onClick: () => run({ minutes: Number(val.value) }) }, icon('plus', 16), 'Registrar'));
          } else {
            const out = h('b', { class: 'range-out' }, `${Math.round(g.manualProgress)}%`);
            const range = h('input', { type: 'range', class: 'range', min: '0', max: '100', step: '5', value: String(g.manualProgress), onInput: (e) => (out.textContent = `${e.target.value}%`) });
            controls = h('div', { class: 'progress-controls' }, range, out, h('button', { class: 'btn btn-primary', onClick: () => run({ percent: Number(range.value) }) }, 'Guardar'));
          }
          update = h('section', { class: 'card' }, h('h3', { class: 'card-title' }, 'Registrar avance'), err, controls, note);
        }

        // Hitos
        const ms = g.milestones.length ? h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h3', { class: 'card-title' }, 'Hitos'), h('span', { class: 'card-sub' }, `${g.milestones.filter((m) => m.done).length}/${g.milestones.length}`)),
          h('div', { class: 'milestones' }, g.milestones.map((m) => h('button', { class: `milestone ${m.done ? 'is-done' : ''}`, disabled: done ? true : null, onClick: () => { ctx.store.commit('Hito', (s) => G.toggleMilestone(s, g.id, m.id)); haptic(m.done ? 'light' : 'success'); } },
            h('span', { class: 'check check-sm' }, icon('check', 12)), h('span', { class: 'milestone-title' }, m.title), m.doneAt ? h('span', { class: 'muted small' }, fmtShort(m.doneAt.slice(0, 10))) : null)))) : null;

        // Misiones vinculadas
        const items = linked.map((t) => {
          const date = isRecurring(t) ? ctx.today : t.date;
          const key = isRecurring(t) ? `${t.id}@${date}` : t.id;
          return { task: t, date, done: !!state.completions[key], subDone: state.subDone[key] || [] };
        });
        const missions = h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h3', { class: 'card-title' }, 'Misiones vinculadas'),
            h('button', { class: 'link-btn', onClick: () => ctx.actions.openEditor(null, { date: ctx.today, type: 'main', goalId: g.id, categoryId: g.categoryId }) }, icon('plus', 14), 'Nueva')),
          items.length ? h('div', { class: 'task-list' }, items.map((it) => taskRow(ctx, it, { showDate: true, compact: true }))) : h('p', { class: 'hint' }, g.tracking === 'tasks' ? 'Este objetivo avanza al completar sus misiones. Crea la primera.' : 'Divide el objetivo en misiones concretas para avanzar paso a paso.'));

        // Historial
        const hist = g.history.slice().reverse().slice(0, 30);
        const history = h('section', { class: 'card' }, h('h3', { class: 'card-title' }, 'Historial'),
          h('div', { class: 'history' }, hist.map((x) => h('div', { class: 'history-row' },
            h('span', { class: 'history-dot' }),
            h('div', { class: 'history-main' }, h('div', null, x.text), x.note ? h('div', { class: 'muted small' }, x.note) : null),
            h('span', { class: 'muted small' }, fmtShort(x.day))))));

        // Acciones
        const actions = h('div', { class: 'form-actions' },
          done
            ? h('button', { class: 'btn btn-ghost btn-block', onClick: async () => {
                if (!(await confirmDialog({ title: 'Reabrir objetivo', message: `Se retirarán los ${fmtNum(g.xp)} XP de la recompensa. Puedes deshacerlo.`, confirmLabel: 'Reabrir' }))) return;
                ctx.store.commit('Reabrir objetivo', (s) => G.reopenGoal(s, g.id));
              } }, 'Reabrir objetivo')
            : h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: async () => {
                if (p.pct < 1 && !(await confirmDialog({ title: '¿Objetivo conseguido?', message: `El progreso registrado es del ${Math.round(p.pct * 100)}%. Puedes darlo por conseguido igualmente.`, confirmLabel: 'Sí, conseguido' }))) return;
                const r = ctx.store.commit('Conseguir objetivo', (s) => G.completeGoal(s, g.id));
                ctx.actions.celebrateGoal(g, r);
              } }, icon('sparkle', 18), p.pct >= 1 ? 'Reclamar recompensa' : 'Marcar como conseguido'),
          h('div', { class: 'form-actions-row' },
            h('button', { class: 'btn btn-ghost', onClick: () => openGoalEditor(ctx, g) }, 'Editar'),
            h('button', { class: 'btn btn-ghost', onClick: async () => {
              const opts = [];
              if (g.status !== 'active') opts.push({ id: 'active', label: 'Reanudar (en curso)' });
              if (g.status !== 'paused' && !done) opts.push({ id: 'paused', label: 'Poner en pausa' });
              if (g.status !== 'abandoned') opts.push({ id: 'abandoned', label: 'Abandonar' });
              if (!done && !(ctx.state.bosses || []).some((b) => b.goalId === g.id && b.status === 'active')) opts.push({ id: 'boss', label: '🐉 Convertir en Boss Battle' });
              const c = await choose({ title: g.name, options: opts });
              if (!c) return;
              if (c === 'boss') {
                const tier = await choose({ title: 'Nivel del Boss', message: 'Tu avance en el objetivo será el daño que le hagas. Al derrotarlo ganarás su recompensa además de la del objetivo.', options: BOSS_TIERS.map((t) => ({ id: t.id, label: `${t.label} · ${fmtNum(t.hp)} HP · +${fmtNum(t.xp)} XP` })) });
                if (!tier) return;
                try { ctx.store.commit('Crear Boss', (s) => bossFromGoal(s, g.id, tier)); } catch (e) { ctx.notify(e.message); return; }
                ctx.notify('¡Ha aparecido un Boss! Búscalo en Objetivos → Bosses', true);
                return;
              }
              ctx.store.commit('Estado del objetivo', (s) => G.setGoalStatus(s, g.id, c));
            } }, 'Estado…'),
            h('button', { class: 'btn btn-ghost btn-danger-text', onClick: () => removeGoal(ctx, g) }, icon('trash', 16), 'Eliminar')));

        const scroll = sheet.body.scrollTop;
        body.replaceChildren(h('div', { class: 'form' }, head, update, ms, missions, history, g.description ? h('section', { class: 'card' }, h('h3', { class: 'card-title' }, 'Descripción'), h('p', { class: 'pre' }, g.description)) : null, actions));
        sheet.body.scrollTop = scroll;
      }
      paint();
    },
  });
}

export const goalsEmpty = (ctx) => emptyState({ iconName: 'target', title: 'Define tu primer objetivo', text: 'Objetivos a corto, medio y largo plazo con hitos, misiones y una recompensa al conseguirlos.', action: { label: 'Nuevo objetivo', fn: () => openGoalEditor(ctx, null) } });

/** Eliminar un objetivo; si ya estaba conseguido, se elige qué hacer con su XP. */
export async function removeGoal(ctx, g) {
  const earned = ctx.state.completions[G.goalKey(g.id)];
  let keepXp = true;
  if (earned) {
    const c = await choose({ title: `Eliminar «${g.name}»`, message: `Este objetivo ya te dio ${fmtNum(earned.xp)} XP. Sus misiones quedarán sin vincular. Puedes deshacerlo.`, options: [
      { id: 'keep', label: 'Eliminar y conservar la XP', danger: true },
      { id: 'drop', label: `Eliminar y retirar ${fmtNum(earned.xp)} XP`, danger: true },
    ] });
    if (!c) return;
    keepXp = c === 'keep';
  } else {
    const ok = await choose({ title: `Eliminar «${g.name}»`, message: 'Sus misiones quedarán sin vincular. Puedes deshacerlo.', options: [{ id: 'ok', label: 'Eliminar objetivo', danger: true }] });
    if (!ok) return;
  }
  ctx.store.commit('Eliminar objetivo', (s) => G.deleteGoal(s, g.id, { keepXp }));
  ctx.notify('Objetivo eliminado', true);
}
