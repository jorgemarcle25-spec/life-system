// Misiones rápidas: tira de acceso directo y gestor.
import { h, icon, fmtNum, openSheet, haptic } from './dom.js';
import { quickUsedOn, moveQuick } from '../core/quick.js';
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
          list.map((q) => {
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
