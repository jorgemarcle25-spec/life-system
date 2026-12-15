// Tarjeta de retos diarios en Inicio.
import { h, icon, fmtNum } from './dom.js';
import { challengeStatus } from '../core/challenges.js';
import { xpBar } from './components.js';

export function challengeCard(ctx) {
  if (ctx.state.settings.challenges === false) return null;
  const st = challengeStatus(ctx.state, ctx.today);
  if (!st.list.length) return null;
  const now = new Date();
  const left = 24 * 60 - (now.getHours() * 60 + now.getMinutes());
  return h('section', { class: `card challenge-card ${st.allDone ? 'all-done' : ''}` },
    h('div', { class: 'card-head' },
      h('h3', { class: 'card-title' }, '🎯 Retos del día'),
      h('span', { class: 'card-sub' }, st.allDone ? 'Completados' : `${st.doneCount}/3 · se renuevan en ${left >= 60 ? `${Math.floor(left / 60)} h` : `${left} min`}`)),
    h('div', { class: 'chal-list' }, st.list.map((c) => h('div', { class: `chal-row ${c.done ? 'done' : ''}` },
      h('div', { class: 'chal-ico' }, c.done ? icon('check', 16) : c.icon),
      h('div', { class: 'chal-main' },
        h('div', { class: 'chal-title' }, c.title),
        c.target > 1 ? h('div', { class: 'chal-prog' }, xpBar(c.value / c.target, { height: 4, label: c.title }), h('span', { class: 'muted small' }, `${fmtNum(c.value)}/${fmtNum(c.target)}${c.unit ? ' ' + c.unit : ''}`)) : null),
      h('div', { class: 'chal-xp' }, `+${c.xp}`, h('small', null, 'XP'))))),
    h('div', { class: `chal-bonus ${st.allDone ? 'done' : ''}` }, icon('trophy', 14), st.allDone ? `Bonificación conseguida · +${st.bonus} XP` : `Completa los 3 para +${st.bonus} XP extra`));
}
