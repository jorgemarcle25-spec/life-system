import { h, icon, openSheet, field, chipGroup, multiChipGroup, choose, haptic, fmtNum } from './dom.js';
import { MISSION_TYPES, PRIORITIES, RECURRENCE_TYPES, uid, catsOf } from '../core/model.js';
import { DIFFICULTIES, xpForDifficulty } from '../core/progression.js';
import { isRecurring, describeRecurrence } from '../core/recurrence.js';
import { bossStatus } from '../core/bosses.js';
import { bossArt } from './bossArt.js';
import { openBossEditor } from './bossSheets.js';
import { WEEKDAY_LETTERS, dow, fmtLong } from '../core/dates.js';
import * as E from '../core/engine.js';
import { addQuick, updateQuick, deleteQuick, quickFromTask } from '../core/quick.js';

/**
 * Abre el editor. `task` = null para crear.
 * defaults: { date, time, type, categoryId } · occurrence date en defaults.date al editar.
 * defaults.quick: edita una misión rápida ({} para crear una) en lugar de una misión.
 */
export function openTaskEditor(ctx, task, defaults = {}) {
  const quickMode = !!defaults.quick;
  const quick = quickMode && defaults.quick.id ? defaults.quick : null;
  if (quickMode) task = null;
  const isNew = !task;
  let alsoQuick = false;
  const state = ctx.store.get();
  const occDate = defaults.date || ctx.today;
  const d = task
    ? JSON.parse(JSON.stringify(task))
    : {
        title: '', description: '', notes: '', type: defaults.type || 'daily', categoryId: defaults.categoryId || null,
        difficulty: 'normal', priority: 'medium', xp: 0, xpManual: false, date: occDate, time: defaults.time || null,
        duration: null, due: null, recurrence: { type: 'none', interval: 1, days: [], until: null }, subtasks: [], goalId: defaults.goalId || null, bossId: defaults.bossId || null,
      };
  if (quick) Object.assign(d, JSON.parse(JSON.stringify(quick)), { subtasks: quick.subtasks.map((title) => ({ id: uid(), title })) });
  if (!task && defaults.preset) Object.assign(d, JSON.parse(JSON.stringify(defaults.preset)));
  if (quickMode) { d.xp = d.xp || 0; d.description = d.description || ''; d.notes = d.notes || ''; }
  d.recurrence = { type: 'none', interval: 1, days: [], until: null, ...d.recurrence };
  d.categoryIds = catsOf(d).filter((id) => state.categories.some((c) => c.id === id));
  d.categoryId = d.categoryIds[0] || null;
  const table = state.settings.progression.difficultyXp;
  const autoXp = () => xpForDifficulty(d.difficulty, table);

  openSheet({
    title: quickMode ? (quick ? 'Editar misión rápida' : 'Nueva misión rápida') : isNew ? 'Nueva misión' : 'Editar misión',
    className: 'sheet-tall',
    render(body, sheet) {
      const errorsBox = h('div', { class: 'form-errors', role: 'alert' });

      // ── Nombre ──
      const titleInput = h('input', { class: 'input input-lg', type: 'text', maxlength: '140', placeholder: '¿Cuál es tu misión?', value: d.title, enterkeyhint: 'done',
        onInput: (e) => (d.title = e.target.value),
        onKeydown: (e) => { if (e.key === 'Enter') save(); } });

      // ── Estado (al editar) ──
      let statusBlock = null;
      if (!isNew) {
        const done = E.isDone(state, task, occDate);
        statusBlock = h('div', { class: `status-strip ${done ? 'done' : ''}` },
          h('div', null,
            h('div', { class: 'status-strip-title' }, done ? 'Completada' : 'Pendiente'),
            h('div', { class: 'status-strip-sub' }, isRecurring(task) ? `Ocurrencia del ${fmtLong(occDate)}` : fmtLong(task.date))),
          h('button', { class: `btn ${done ? 'btn-ghost' : 'btn-primary'} btn-sm`, onClick: () => { sheet.close(); ctx.actions.toggle(task.id, occDate, null); } },
            done ? 'Desmarcar' : 'Completar'));
      }

      // ── XP ──
      const xpAutoLabel = h('span', { class: 'xp-auto' });
      const xpInput = h('input', { class: 'input input-num', type: 'number', inputmode: 'numeric', min: '0', max: '100000', step: '1', value: String(d.xpManual ? d.xp : autoXp()),
        onInput: (e) => (d.xp = e.target.value === '' ? NaN : Number(e.target.value)) });
      const xpManualToggle = h('input', { type: 'checkbox', class: 'switch', checked: d.xpManual, onChange: (e) => {
        d.xpManual = e.target.checked;
        if (!d.xpManual) d.xp = autoXp();
        else if (!Number.isFinite(d.xp) || d.xp === 0) d.xp = autoXp();
        xpInput.value = String(d.xp);
        paintXp();
      } });
      const xpRow = h('div', { class: 'xp-row' });
      function paintXp() {
        xpAutoLabel.textContent = `${autoXp()} XP`;
        xpRow.replaceChildren(
          h('div', { class: 'xp-row-main' }, h('span', { class: 'xp-row-label' }, 'Recompensa'), d.xpManual ? xpInput : xpAutoLabel),
          h('label', { class: 'switch-label' }, h('span', null, 'Personalizar'), xpManualToggle));
      }
      paintXp();

      // ── Repetición ──
      const recBox = h('div', { class: 'rec-box' });
      let dailySwitch = null;
      function paintRec() {
        const r = d.recurrence;
        const parts = [];
        parts.push(h('select', { class: 'input', onChange: (e) => {
          r.type = e.target.value;
          if (r.type === 'weekly' && !r.days.length) r.days = [dow(d.date || occDate)];
          if (r.type !== 'none' && d.type !== 'recurring' && d.type === 'daily') d.type = 'recurring', typeChips.replaceWith((typeChips = makeTypeChips()));
          paintRec();
        } }, RECURRENCE_TYPES.map((t) => h('option', { value: t.id, selected: t.id === r.type ? true : null }, t.label))));
        if (r.type !== 'none' && r.type !== 'weekdays') {
          const unit = { daily: 'días', weekly: 'semanas', monthly: 'meses' }[r.type];
          parts.push(h('div', { class: 'inline-field' }, h('span', null, 'Cada'),
            h('input', { class: 'input input-num', type: 'number', min: '1', max: '365', inputmode: 'numeric', value: String(r.interval || 1), onInput: (e) => (r.interval = Number(e.target.value)) }),
            h('span', null, unit)));
        }
        if (r.type === 'weekly') {
          const order = [1, 2, 3, 4, 5, 6, 0];
          parts.push(h('div', { class: 'weekday-picker' }, order.map((i) => h('button', { type: 'button', class: `wd ${r.days.includes(i) ? 'on' : ''}`, 'aria-pressed': String(r.days.includes(i)), onClick: () => {
            r.days = r.days.includes(i) ? r.days.filter((x) => x !== i) : [...r.days, i];
            haptic();
            paintRec();
          } }, WEEKDAY_LETTERS[i]))));
        }
        if (r.type !== 'none') {
          parts.push(field('Repetir hasta (opcional)', h('input', { class: 'input', type: 'date', value: r.until || '', onInput: (e) => (r.until = e.target.value || null) })));
          parts.push(h('div', { class: 'field-hint' }, describeRecurrence(r)));
        }
        recBox.replaceChildren(...parts);
        if (dailySwitch) dailySwitch.checked = r.type === 'daily' && (r.interval || 1) === 1;
      }
      paintRec();

      // ── Atajo: repetir todos los días ──
      dailySwitch = h('input', { type: 'checkbox', class: 'switch', checked: d.recurrence.type === 'daily' && (d.recurrence.interval || 1) === 1 ? true : null, onChange: (e) => {
        const r = d.recurrence;
        if (e.target.checked) { r.type = 'daily'; r.interval = 1; if (d.type === 'daily' || d.type === 'side') { d.type = 'recurring'; typeChips.replaceWith((typeChips = makeTypeChips())); } }
        else { r.type = 'none'; }
        haptic();
        paintRec();
      } });
      const dailyRow = quickMode ? null : h('label', { class: 'switch-row daily-row' },
        h('div', null, h('div', null, '🔁 Repetir todos los días'), h('div', { class: 'muted small' }, 'Aparecerá cada día en tu agenda desde la fecha elegida.')),
        dailySwitch);

      // ── Subtareas ──
      const subList = h('div', { class: 'sub-list' });
      const subInput = h('input', { class: 'input', type: 'text', placeholder: 'Añadir subtarea', maxlength: '120', enterkeyhint: 'done',
        onKeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } } });
      function addSub() {
        const t = subInput.value.trim();
        if (!t) return;
        d.subtasks.push({ id: uid(), title: t });
        subInput.value = '';
        paintSubs();
        subInput.focus();
      }
      function paintSubs() {
        const doneIds = isNew ? [] : state.subDone[E.occKey(task, occDate)] || [];
        subList.replaceChildren(...d.subtasks.map((st, i) => h('div', { class: 'sub-item' },
          !isNew && task.subtasks.some((x) => x.id === st.id)
            ? h('button', { class: `check check-sm ${doneIds.includes(st.id) ? 'on' : ''}`, 'aria-label': 'Marcar subtarea', onClick: () => {
                ctx.store.commit('Subtarea', (s) => E.toggleSubtask(s, task.id, occDate, st.id));
                state.subDone = ctx.store.get().subDone;
                haptic();
                paintSubs();
              } }, icon('check', 12))
            : h('span', { class: 'sub-bullet' }),
          h('input', { class: 'input input-bare', value: st.title, maxlength: '120', onInput: (e) => (st.title = e.target.value) }),
          h('button', { class: 'icon-btn', 'aria-label': 'Quitar subtarea', onClick: () => { d.subtasks.splice(i, 1); paintSubs(); } }, icon('close', 16)))));
      }
      paintSubs();

      const catOptions = state.categories.map((c) => ({ id: c.id, label: c.name, icon: c.icon, color: c.color }));
      const makeTypeChips = () => chipGroup(MISSION_TYPES.map((t) => ({ id: t.id, label: t.label })), d.type, (v) => {
        d.type = v;
        if (v === 'boss' && !d.xpManual) { d.difficulty = 'boss'; diffSelect.value = 'boss'; paintXp(); }
      }, { className: 'chips-scroll' });
      let typeChips = makeTypeChips();
      const diffSelect = h('select', { class: 'input', onChange: (e) => { d.difficulty = e.target.value; if (!d.xpManual) d.xp = autoXp(); paintXp(); } },
        DIFFICULTIES.map((x) => h('option', { value: x.id, selected: x.id === d.difficulty ? true : null }, `${x.label} · ${table[x.id]} XP`)));

      body.append(h('div', { class: 'form' },
        errorsBox,
        statusBlock,
        titleInput,
        field('Tipo de misión', typeChips),
        field('Atributos', multiChipGroup(catOptions, d.categoryIds, (v) => { d.categoryIds = v; d.categoryId = v[0] || null; }, { className: 'chips-scroll' }), state.categories.length ? 'Puedes elegir varios: la XP sube en todos ellos.' : 'Crea categorías en Perfil.'),
        h('div', { class: 'grid-2' },
          field('Dificultad', diffSelect),
          field('Prioridad', h('select', { class: 'input', onChange: (e) => (d.priority = e.target.value) }, PRIORITIES.map((p) => h('option', { value: p.id, selected: p.id === d.priority ? true : null }, p.label))))),
        xpRow,
        goalField(),
        bossField(),
        quickMode ? h('div', { class: 'field-hint quick-hint' }, icon('bolt', 14), 'Una misión rápida es una plantilla: añádela a cualquier día con un toque desde la Agenda.') : null,
        quickMode ? field('Hora (opcional)', h('input', { class: 'input', type: 'time', value: d.time || '', onInput: (e) => (d.time = e.target.value || null) })) : null,
        quickMode ? null : h('div', { class: 'grid-2' },
          field('Fecha', h('input', { class: 'input', type: 'date', value: d.date, required: true, onInput: (e) => (d.date = e.target.value) })),
          field('Hora (opcional)', h('input', { class: 'input', type: 'time', value: d.time || '', onInput: (e) => (d.time = e.target.value || null) }))),
        h('div', { class: 'grid-2' },
          field('Duración (min)', h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: '1', max: '1440', placeholder: '—', value: d.duration ? String(d.duration) : '', onInput: (e) => (d.duration = e.target.value === '' ? null : Number(e.target.value)) })),
          quickMode ? h('div') : field('Fecha límite', h('input', { class: 'input', type: 'date', value: d.due || '', onInput: (e) => (d.due = e.target.value || null) }))),
        dailyRow,
        quickMode ? null : field('Repetición', recBox, !isNew && isRecurring(task) ? 'Los cambios se aplican a toda la serie. La XP ya ganada se conserva.' : null),
        field('Subtareas', h('div', null, subList, h('div', { class: 'sub-add' }, subInput, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: addSub }, 'Añadir')))),
        quickMode ? null : field('Descripción', h('textarea', { class: 'input', rows: '2', maxlength: '2000', placeholder: 'Qué hay que conseguir', onInput: (e) => (d.description = e.target.value) }, d.description)),
        field('Notas', h('textarea', { class: 'input', rows: '3', maxlength: '5000', placeholder: 'Notas, enlaces, ideas…', onInput: (e) => (d.notes = e.target.value) }, d.notes)),
        isNew && !quickMode ? h('label', { class: 'switch-label switch-row' }, h('span', null, icon('bolt', 15), ' Guardar también como misión rápida'),
          h('input', { type: 'checkbox', class: 'switch', onChange: (e) => (alsoQuick = e.target.checked) })) : null,
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: save }, quickMode ? (quick ? 'Guardar cambios' : 'Crear misión rápida') : isNew ? 'Crear misión' : 'Guardar cambios'),
          quick && h('div', { class: 'form-actions-row' },
            h('button', { class: 'btn btn-ghost btn-danger-text', onClick: removeQuick }, icon('trash', 16), 'Eliminar misión rápida')),
          !isNew && h('div', { class: 'form-actions-row' },
            h('button', { class: 'btn btn-ghost', onClick: duplicate }, icon('copy', 16), 'Duplicar'),
            h('button', { class: 'btn btn-ghost', onClick: saveAsQuick }, icon('bolt', 16), 'Hacer rápida'),
            h('button', { class: 'btn btn-ghost btn-danger-text', onClick: remove }, icon('trash', 16), 'Eliminar')))));

      if (isNew) setTimeout(() => titleInput.focus(), 320);

      function bossField() {
        if (quickMode) return null;
        const all = state.bosses || [];
        const weekly = all.find((b) => b.auto && b.status === 'active');
        const bosses = all.filter((b) => (b.status === 'active' && !b.goalId && !b.auto) || b.id === d.bossId);
        const box = h('div', { class: 'boss-pick' });
        const paint = () => box.replaceChildren(
          h('button', { type: 'button', class: `boss-pick-opt none ${!d.bossId ? 'on' : ''}`, onClick: () => { d.bossId = null; haptic(); paint(); } }, h('span', { class: 'boss-pick-x' }, '—'), h('span', null, 'Ninguno')),
          ...bosses.map((b) => {
            const st = bossStatus(state, b);
            return h('button', { type: 'button', class: `boss-pick-opt ${d.bossId === b.id ? 'on' : ''}`, style: { '--aura': st.tier.aura }, onClick: () => { d.bossId = d.bossId === b.id ? null : b.id; haptic(); paint(); } },
              bossArt(b, { size: 54, hpPct: st.hp / st.hpMax, animate: d.bossId === b.id }),
              h('span', { class: 'boss-pick-name' }, b.name),
              h('span', { class: 'boss-pick-hp' }, `${fmtNum(st.hp)} HP`));
          }),
          h('button', { type: 'button', class: 'boss-pick-opt new', onClick: () => { sheet.close(); setTimeout(() => openBossEditor(ctx, null), 300); } }, h('span', { class: 'boss-pick-x' }, '+'), h('span', null, 'Nuevo Boss')));
        paint();
        const hint = `${d.recurrence && d.recurrence.type !== 'none' ? 'Le golpea cada día que la completes' : 'Al completarla le quitas'} tanta vida como XP da.${weekly ? ` Además, todas tus misiones dañan al Boss semanal (${weekly.name}).` : ''}`;
        return field('⚔️ Atacar a un Boss', box, hint);
      }

      function goalField() {
        if (quickMode) return null;
        const goals = (state.goals || []).filter((g) => g.status === 'active' || g.status === 'paused' || g.id === d.goalId);
        if (!goals.length) return null;
        return field('Objetivo asociado', h('select', { class: 'input', onChange: (e) => (d.goalId = e.target.value || null) },
          h('option', { value: '' }, 'Ninguno'),
          goals.map((g) => h('option', { value: g.id, selected: g.id === d.goalId ? true : null }, g.name))));
      }

      function collect() {
        const r = d.recurrence;
        return {
          ...d,
          title: d.title.trim(),
          xp: d.xpManual ? d.xp : autoXp(),
          subtasks: d.subtasks.filter((x) => x.title.trim()).map((x) => ({ ...x, title: x.title.trim() })),
          recurrence: r.type === 'none' ? { type: 'none' } : { type: r.type, interval: r.type === 'weekdays' ? 1 : r.interval, days: r.type === 'weekly' ? r.days : [], until: r.until || null },
        };
      }

      function showErrors(errs) {
        errorsBox.replaceChildren(...errs.map((e) => h('div', null, e)));
        errorsBox.classList.add('show');
        sheet.body.scrollTo({ top: 0, behavior: 'smooth' });
        haptic('error');
      }

      function save() {
        const input = collect();
        try {
          if (quickMode) {
            if (quick) ctx.store.commit('Editar misión rápida', (s) => updateQuick(s, quick.id, quickFromTask(input)));
            else ctx.store.commit('Crear misión rápida', (s) => addQuick(s, quickFromTask(input)));
            haptic('success');
            sheet.close();
            ctx.notify(quick ? 'Misión rápida guardada' : 'Misión rápida creada', true);
            return;
          }
          if (isNew) ctx.store.commit('Crear misión', (s) => { const t = E.addTask(s, input); if (alsoQuick) addQuick(s, quickFromTask(t)); return t; });
          else ctx.store.commit('Editar misión', (s) => E.updateTask(s, task.id, input));
        } catch (e) {
          showErrors(e.errors || [e.message]);
          return;
        }
        haptic('success');
        sheet.close();
        ctx.notify(isNew ? 'Misión creada' : 'Cambios guardados', true);
      }

      function saveAsQuick() {
        try { ctx.store.commit('Crear misión rápida', (s) => addQuick(s, quickFromTask(task))); }
        catch (e) { showErrors(e.errors || [e.message]); return; }
        haptic('success');
        ctx.notify(`«${task.title}» guardada como misión rápida`, true);
      }

      async function removeQuick() {
        const ok = await choose({ title: 'Eliminar misión rápida', message: 'Las misiones ya añadidas a tu agenda no se borran.', options: [{ id: 'ok', label: 'Eliminar', danger: true }] });
        if (!ok) return;
        ctx.store.commit('Eliminar misión rápida', (s) => deleteQuick(s, quick.id));
        sheet.close();
        ctx.notify('Misión rápida eliminada', true);
      }

      function duplicate() {
        ctx.store.commit('Duplicar misión', (s) => E.duplicateTask(s, task.id));
        sheet.close();
        ctx.notify('Misión duplicada', true);
      }

      async function remove() {
        let scope = 'all';
        if (isRecurring(task)) {
          scope = await choose({ title: 'Eliminar misión recurrente', message: 'La experiencia ya conseguida se conserva.', options: [
            { id: 'occurrence', label: 'Sólo esta ocurrencia', danger: true },
            { id: 'all', label: 'Toda la serie', danger: true },
          ] });
          if (!scope) return;
        } else {
          const ok = await choose({ title: 'Eliminar misión', message: 'La experiencia ya conseguida se conserva. Puedes deshacerlo.', options: [{ id: 'ok', label: 'Eliminar', danger: true }] });
          if (!ok) return;
        }
        ctx.store.commit('Eliminar misión', (s) => E.deleteTask(s, task.id, scope, occDate));
        sheet.close();
        ctx.notify('Misión eliminada', true);
      }
    },
  });
}
