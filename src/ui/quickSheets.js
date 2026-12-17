// Misiones rápidas: tira de acceso directo y gestor.
import { h, icon, fmtNum, openSheet, haptic } from './dom.js';
import { quickUsedOn, moveQuick, searchQuick, quickDailyIds, useQuickDaily } from '../core/quick.js';
import { fmtShort } from '../core/dates.js';

const catOf = (state, id) => state.categories.find((c) => c.id === id);

/** Tira horizontal: un toque añade la misión rápida al día `date`. */
export function quickStrip(ctx, date) {
  const { state } = ctx;
  const list = [...state.quickMissions];
  const used = quickUsedOn(state, date);
  const label = date === ctx.today ? 'hoy' : fmtShort(date);
  return h('section', { class: 'quick' },
    h('div', { class: 'section-label' },
      h('span', null, icon('bolt', 14), ` Misiones rápidas`),
      h('button', { class: 'link-btn', onClick: () => openQuickManager(ctx) }, list.length ? 'Gestionar' : 'Crear')),
    list.length
      ? h('div', { class: 'quick-strip', role: 'list' },
          h('button', { class: 'quick-chip quick-chip-search', 'aria-label': 'Buscar misión rápida', onClick: () => openQuickPicker(ctx, date) }, icon('search', 15), h('span', { class: 'quick-chip-title' }, 'Buscar')),
          searchQuick(state, '').map((q) => {
            const cat = catOf(state, q.categoryId);
            const n = used[q.id] || 0;
            return h('button', {
              class: `quick-chip ${n ? 'is-used' : ''}`, role: 'listitem',
              'aria-label': `Añadir ${q.title} a ${label}${n ? ', ya añadida' : ''}`,
              style: cat ? { '--c': cat.color } : null,
              onClick: () => ctx.actions.quickAdd(q.id, date),
            },
            h('span', { class: 'quick-chip-icon' }, n ? icon('check', 14) : (cat ? cat.icon : icon('plus', 14))),
            h('span', { class: 'quick-chip-title' }, q.title),
            h('span', { class: 'quick-chip-xp' }, `${fmtNum(xpOf(ctx, q))}`));
          }),
          h('button', { class: 'quick-chip quick-chip-new', 'aria-label': 'Nueva misión rápida', onClick: () => ctx.actions.openEditor(null, { quick: {} }) }, icon('plus', 16)))
      : h('button', { class: 'quick-empty', onClick: () => ctx.actions.openEditor(null, { quick: {} }) },
          icon('bolt', 18), h('span', null, h('b', null, 'Crea tus misiones de cada día'), h('br'), h('span', { class: 'muted small' }, 'Guárdalas una vez y añádelas a cualquier día con un toque.'))));
}

/** Buscador de misiones rápidas: escribe unas letras y tócala para añadirla. */
export function openQuickPicker(ctx, date) {
  let unsub;
  let query = '';
  const label = date === ctx.today ? 'hoy' : fmtShort(date);
  openSheet({
    title: 'Añadir misión rápida',
    className: 'sheet-tall sheet-quickpick',
    onClose: () => unsub && unsub(),
    render(body) {
      const list = h('div', { class: 'qp-list', role: 'list' });
      const input = h('input', { class: 'input input-lg qp-search', type: 'search', placeholder: 'Buscar… (p. ej. «gim», «leer»)', enterkeyhint: 'done', autocomplete: 'off', value: query,
        onInput: (e) => { query = e.target.value; paint(); },
        onKeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); const first = searchQuick(ctx.store.get(), query)[0]; if (first) { ctx.actions.quickAdd(first.id, date); input.select(); } } } });
      function paint() {
        const state = ctx.store.get();
        const used = quickUsedOn(state, date);
        const daily = quickDailyIds(state);
        const found = searchQuick(state, query);
        list.replaceChildren(...(found.length ? found.map((q) => {
          const cat = catOf(state, q.categoryId);
          const n = used[q.id] || 0;
          const isDaily = daily.has(q.id);
          return h('div', { class: `qp-row ${n ? 'is-used' : ''}`, role: 'listitem', style: cat ? { '--c': cat.color } : null },
            h('button', { class: 'qp-main', 'aria-label': `Añadir ${q.title} a ${label}`, onClick: () => ctx.actions.quickAdd(q.id, date) },
              h('span', { class: 'qp-icon' }, n ? icon('check', 16) : cat ? cat.icon : '⚡'),
              h('span', { class: 'qp-text' }, h('b', null, highlight(q.title, query)),
                h('span', { class: 'muted small' }, [`${fmtNum(xpOf(ctx, q))} XP`, q.time, q.duration ? `${q.duration} min` : null, isDaily ? '🔁 diaria' : null, n ? `en ${label}` : null].filter(Boolean).join(' · '))),
              h('span', { class: 'qp-add' }, icon('plus', 18))),
            h('button', { class: `qp-daily ${isDaily ? 'on' : ''}`, 'aria-label': isDaily ? `${q.title} ya se repite cada día` : `Repetir ${q.title} todos los días`, disabled: isDaily ? true : null,
              onClick: () => {
                try { ctx.store.commit('Misión diaria', (s) => useQuickDaily(s, q.id, date)); haptic('success'); ctx.notify(`🔁 «${q.title}» se repetirá todos los días`, true); }
                catch (e) { ctx.notify(e.message); haptic('error'); }
              } }, '🔁', h('small', null, isDaily ? 'Diaria' : 'Cada día')));
        }) : [h('div', { class: 'qp-empty' },
          h('p', { class: 'muted' }, query ? `No hay ninguna misión rápida con «${query}».` : 'Aún no tienes misiones rápidas.'),
          h('button', { class: 'btn btn-primary', onClick: () => ctx.actions.openEditor(null, { quick: {}, preset: { title: query } }) }, icon('plus', 16), query ? `Crear «${query}»` : 'Crear misión rápida'))]));
      }
      body.append(h('div', { class: 'form' }, input,
        h('div', { class: 'muted small' }, `Toca una para añadirla a ${label}. 🔁 la pone todos los días. Las más usadas salen primero.`),
        list));
      paint();
      unsub = ctx.store.subscribe(paint);
      setTimeout(() => input.focus(), 320);
    },
  });
}

function highlight(text, query) {
  const q = query.trim();
  if (!q) return text;
  const norm = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const i = norm(text).indexOf(norm(q).split(/\s+/)[0]);
  if (i < 0) return text;
  const len = norm(q).split(/\s+/)[0].length;
  return [text.slice(0, i), h('mark', null, text.slice(i, i + len)), text.slice(i + len)];
}

function xpOf(ctx, q) {
  return q.xpManual ? q.xp : ctx.state.settings.progression.difficultyXp[q.difficulty] || 0;
}

export function openQuickManager(ctx) {
  let unsub;
  openSheet({
    title: 'Misiones rápidas',
    onClose: () => unsub && unsub(),
    render(body) {
      const paint = () => {
        const { state } = ctx;
        const list = state.quickMissions;
        body.replaceChildren(h('div', { class: 'form' },
          h('div', { class: 'field-hint' }, 'Plantillas de las misiones que haces a menudo. Tócalas en la Agenda para añadirlas al día que estés viendo.'),
          list.length ? h('div', { class: 'quick-manage' }, list.map((q, i) => {
            const cat = catOf(state, q.categoryId);
            return h('div', { class: 'quick-row' },
              h('button', { class: 'quick-row-main', onClick: () => ctx.actions.openEditor(null, { quick: q }) },
                h('span', { class: 'quick-row-icon', style: cat ? { '--c': cat.color } : null }, cat ? cat.icon : '⚡'),
                h('span', { class: 'quick-row-text' },
                  h('b', null, q.title),
                  h('span', { class: 'muted small' }, [`${fmtNum(xpOf(ctx, q))} XP`, q.time, q.duration ? `${q.duration} min` : null, q.uses ? `usada ${q.uses} ${q.uses === 1 ? 'vez' : 'veces'}` : null].filter(Boolean).join(' · ')))),
              h('div', { class: 'quick-row-order' },
                h('button', { class: 'icon-btn', 'aria-label': 'Subir', disabled: i === 0 ? true : null, onClick: () => { ctx.store.commit('Ordenar', (s) => moveQuick(s, q.id, -1)); haptic(); } }, icon('chevronL', 16, 'rot90')),
                h('button', { class: 'icon-btn', 'aria-label': 'Bajar', disabled: i === list.length - 1 ? true : null, onClick: () => { ctx.store.commit('Ordenar', (s) => moveQuick(s, q.id, 1)); haptic(); } }, icon('chevronR', 16, 'rot90'))));
          })) : null,
          h('button', { class: 'btn btn-primary btn-block', onClick: () => ctx.actions.openEditor(null, { quick: {} }) }, icon('plus', 18), 'Nueva misión rápida'),
          h('div', { class: 'field-hint' }, 'También puedes convertir cualquier misión existente con «Hacer rápida» en su editor.')));
      };
      paint();
      unsub = ctx.store.subscribe(paint);
    },
  });
}
