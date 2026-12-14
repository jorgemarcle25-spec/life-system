// Tarjeta de racha de días perfectos.
import { h, icon, fmtNum, openSheet } from './dom.js';
import { card } from './components.js';
import { streakInfo, streakBonus, STREAK_MILESTONES } from '../core/streaks.js';
import { fmtWeekdayShort, fmtLong } from '../core/dates.js';

export function streakCard(ctx) {
  const info = streakInfo(ctx.state, ctx.today);
  const { current, todayPerfect, todayTotal, todayDone } = info;
  let message;
  if (todayPerfect) message = h('span', null, 'Día perfecto conseguido', info.todayBonus ? h('b', { class: 'c-gold' }, ` · +${fmtNum(info.todayBonus)} XP`) : null);
  else if (!todayTotal) message = h('span', { class: 'muted' }, 'Hoy no tienes misiones: tu racha está a salvo.');
  else message = h('span', null, `Completa ${todayTotal - todayDone === 1 ? 'la misión que queda' : `las ${todayTotal - todayDone} misiones que quedan`}`,
    info.nextBonus ? h('b', { class: 'c-gold' }, ` → +${fmtNum(info.nextBonus)} XP`) : h('span', { class: 'muted' }, ' para empezar la racha'));

  return card('Racha perfecta', h('button', { class: 'link-btn', onClick: () => openStreakInfo(ctx) }, 'Cómo funciona', icon('chevronR', 14)),
    h('div', { class: `streak ${current ? 'is-on' : ''}` },
      h('div', { class: 'streak-num' }, icon('flame', 26, 'c-flame'), h('b', null, String(current)), h('small', null, current === 1 ? 'día' : 'días')),
      h('div', { class: 'streak-main' },
        h('div', { class: 'streak-msg' }, message),
        todayTotal ? h('div', { class: 'streak-bar', role: 'progressbar', 'aria-valuenow': String(todayDone), 'aria-valuemax': String(todayTotal) },
          h('i', { style: { width: `${(todayDone / todayTotal) * 100}%` } })) : null,
        h('div', { class: 'muted small' }, `Mejor racha: ${info.best} · ${info.nextMilestone ? `próximo hito: ${info.nextMilestone} días (+${fmtNum(STREAK_MILESTONES[info.nextMilestone])} XP)` : 'todos los hitos superados'}`))),
    h('div', { class: 'streak-dots', 'aria-label': 'Últimos 14 días' }, info.recent.map((d) => h('span', {
      class: `sd sd-${d.date === ctx.today && d.status !== 'perfect' ? 'today' : d.status}`,
      title: `${fmtLong(d.date)}: ${d.status === 'perfect' ? 'perfecto' : d.status === 'empty' ? 'sin misiones' : d.date === ctx.today ? 'en curso' : `${d.done}/${d.total}`}`,
    }, fmtWeekdayShort(d.date).slice(0, 1)))));
}

export function openStreakInfo(ctx) {
  const p = ctx.state.settings.progression;
  const rows = [2, 3, 5, 7, 10, 14, 30, 60, 100].map((n) => h('div', { class: 'kv' }, h('span', null, `Día ${n}`), h('b', null, `+${fmtNum(streakBonus(n, p))} XP${STREAK_MILESTONES[n] ? ' ★' : ''}`)));
  openSheet({
    title: 'Racha perfecta',
    render(body) {
      body.append(h('div', { class: 'form' },
        h('p', null, 'Un día es ', h('b', null, 'perfecto'), ' cuando completas todas las misiones que tenía programadas. Cada día perfecto seguido, a partir del segundo, te da XP extra que crece con la racha.'),
        h('ul', { class: 'plain-list' },
          h('li', null, `+${p.streakPerDay} XP por cada día de racha, hasta ${p.streakMax} XP al día.`),
          h('li', null, 'Hitos ★ a los 7, 14, 30, 60, 100 y 365 días con una gran bonificación.'),
          h('li', null, 'Los días sin misiones no rompen la racha. Un día con misiones sin terminar, sí.'),
          h('li', null, 'Hoy no rompe la racha hasta que termina. Si desmarcas una misión, la bonificación se retira.'),
          h('li', null, 'Los hábitos no cuentan: la racha es sólo de misiones.')),
        h('div', { class: 'kv-list' }, rows),
        h('div', { class: 'field-hint' }, 'Puedes cambiar los importes en Perfil → Progresión.')));
    },
  });
}
