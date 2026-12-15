import { h, icon, fmtNum } from '../dom.js';
import { rankBadge, xpBar, taskRow, card, emptyState } from '../components.js';
import { fmtLong, fmtWeekdayShort, fmtShort, addDays, diffDays } from '../../core/dates.js';
import { isRecurring } from '../../core/recurrence.js';
import * as E from '../../core/engine.js';
import { streakInfo } from '../../core/streaks.js';
import { habitsForDay } from '../../core/habits.js';
import { goalProgress } from '../../core/goals.js';
import { streakCard } from '../streakCard.js';
import { quickStrip } from '../quickSheets.js';
import { habitRow, openHabitEditor } from '../habitSheets.js';
import { openGoalDetail } from '../goalSheets.js';
import { openShop } from '../shopSheets.js';
import { bossCard } from '../bossSheets.js';
import { bossStatus } from '../../core/bosses.js';
import { ACHIEVEMENTS } from '../../core/achievements.js';
import { journalCard } from '../journalSheets.js';
import { reviewCard, focusCard } from '../reviewFlow.js';
import { openGlance } from '../glance.js';

const SYSTEM_MESSAGES = [
  'Misiones diarias disponibles. La recompensa espera a quien actúa.',
  'Cada pequeño paso cuenta como experiencia.',
  'El nivel no se regala: se entrena.',
  'Un día perfecto empieza por la primera misión.',
  'Constancia detectada. El Sistema toma nota.',
  'Tus atributos crecen con cada decisión.',
  'Hoy es un buen día para subir de nivel.',
  'Los grandes Bosses caen golpe a golpe.',
  'No compites con nadie. Sólo con quien eras ayer.',
  'Descansar también es parte del entrenamiento.',
  'La disciplina es la habilidad que desbloquea las demás.',
  'Termina lo que empiezas. La XP te está esperando.',
  'Un fallo no rompe tu camino. Rendirse, sí.',
  'Elige una misión difícil y hazla primero.',
  'Tu yo del futuro te agradecerá esta misión.',
  'Rango actual registrado. Siguiente rango: en progreso.',
  'Pequeñas victorias, todos los días.',
  'El Sistema no exige perfección, exige volver.',
];
const greeting = () => { const hr = new Date().getHours(); return hr < 6 ? 'Buenas noches' : hr < 13 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches'; };
let typedFor = null;
function typewriter(el, text) {
  if (typedFor === text || document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = text; return; }
  typedFor = text;
  let i = 0;
  el.textContent = '';
  el.classList.add('typing');
  const tick = () => { el.textContent = text.slice(0, ++i); if (i < text.length) setTimeout(tick, 22); else el.classList.remove('typing'); };
  setTimeout(tick, 450);
}

const RANK_TITLES = { E: 'Cazador novato', D: 'Cazador en ascenso', C: 'Cazador experimentado', B: 'Cazador de élite', A: 'Cazador veterano', S: 'Cazador de rango S', SS: 'Monarca en ciernes', SSS: 'Monarca', LEGEND: 'Leyenda viviente' };

export function homeView(ctx) {
  const { state, today } = ctx;
  const p = E.playerSummary(state);
  const st = streakInfo(state, today);
  const items = E.itemsOn(state, today);
  const overdue = E.overdueItems(state, today);
  const doneToday = items.filter((i) => i.done).length;
  const week = E.weekProgress(state, today);
  const weekXp = E.xpByDay(state, week[0].date, week[6].date).reduce((a, d) => a + d.xp, 0);
  const weekScheduled = week.reduce((a, d) => a + d.scheduled, 0);
  const weekDone = week.reduce((a, d) => a + d.done, 0);
  const cats = E.categorySummaries(state);

  // ── Saludo y mensaje del Sistema ──
  const msg = SYSTEM_MESSAGES[[...today].reduce((a, c) => a + c.charCodeAt(0), 0) % SYSTEM_MESSAGES.length];
  const msgText = h('span', { class: 'sys-msg-text' });
  typewriter(msgText, msg);
  const top = h('header', { class: 'home-top' },
    h('div', null, h('div', { class: 'home-greet' }, greeting()), h('div', { class: 'home-date' }, fmtLong(today))),
    h('button', { class: 'icon-btn glance-btn', 'aria-label': 'Vista rápida', onClick: () => openGlance(ctx) }, icon('widget', 22)));
  const sysMsg = h('div', { class: 'sys-msg' }, h('span', { class: 'sys-msg-tag' }, 'SISTEMA'), msgText);

  // ── Cabecera del jugador ──
  const hero = h('section', { class: `hero rank-tone-${p.rank.id}` },
    h('div', { class: 'hero-inner-bg' }),
    h('div', { class: 'hero-top' },
      h('div', null,
        h('div', { class: 'kicker' }, h('span', { class: 'sys-dot' }), 'JUGADOR'),
        h('h1', { class: 'hero-name' }, state.player.name),
        h('div', { class: 'hero-title' }, RANK_TITLES[p.rank.id] || `Rango ${p.rank.id}`)),
      h('button', { class: 'hero-rank', onClick: () => ctx.go('profile'), 'aria-label': `Rango ${p.rank.id}, ver perfil` }, rankBadge(p.rank.id, 'lg'))),
    h('div', { class: 'hero-level' },
      h('div', { class: 'hero-level-num' }, h('small', null, 'NIVEL'), h('span', { class: 'num' }, String(p.level))),
      h('div', { class: 'hero-level-xp' },
        h('span', { class: 'num' }, fmtNum(p.into)), h('span', { class: 'muted' }, ` / ${fmtNum(p.needed)} XP`))),
    xpBar(p.progress, { height: 10, label: 'Experiencia del nivel' }),
    h('div', { class: 'hero-foot' },
      h('span', { class: 'muted' }, `${fmtNum(p.needed - p.into)} XP para el nivel ${p.level + 1}`),
      h('span', { class: 'muted' }, `Total ${fmtNum(p.total)} XP`)),
    h('div', { class: 'stat-pills' },
      h('div', { class: 'stat-pill' }, icon('flame', 16, 'c-flame'), h('b', null, String(st.current)), h('span', null, st.current === 1 ? 'día perfecto' : 'días perfectos')),
      h('button', { class: 'stat-pill', 'aria-label': 'Abrir la tienda', onClick: () => openShop(ctx) }, icon('coin', 16, 'c-gold'), h('b', null, fmtNum(p.gold)), h('span', null, 'Gold')),
      h('button', { class: 'stat-pill', 'aria-label': 'Ver logros', onClick: () => { ctx.ui.progress.view = 'achievements'; ctx.go('progress'); } }, icon('trophy', 16, 'c-violet'), h('b', null, `${Object.keys(state.achievements || {}).length}/${ACHIEVEMENTS.length}`), h('span', null, 'logros')),
      h('div', { class: 'stat-pill' }, icon('check', 16, 'c-accent'), h('b', null, `${doneToday}/${items.length}`), h('span', null, 'hoy'))));

  // ── Misiones de hoy ──
  const todayCard = card('Misiones de hoy',
    h('button', { class: 'link-btn', onClick: () => ctx.go('agenda', { mode: 'day', date: today }) }, 'Agenda', icon('chevronR', 14)),
    overdue.length ? h('div', { class: 'overdue-banner' },
      h('div', null, h('b', null, `${overdue.length} ${overdue.length === 1 ? 'misión atrasada' : 'misiones atrasadas'}`), h('div', { class: 'muted small' }, 'No pierdes experiencia: decide cuándo hacerlas.')),
      h('button', { class: 'btn btn-ghost btn-sm', onClick: () => ctx.actions.rolloverAll() }, 'Mover a hoy')) : null,
    items.length
      ? h('div', { class: 'task-list' }, items.map((it) => taskRow(ctx, it)))
      : emptyState({ iconName: 'sword', title: 'Sin misiones para hoy', text: 'Define tu primera misión o añade una rápida.', action: { label: 'Nueva misión', fn: () => ctx.actions.openEditor(null, { date: today }) } }),
    quickStrip(ctx, today));

  // ── Boss activo más cercano a caer ──
  const bosses = (state.bosses || []).filter((b) => b.status === 'active').map((b) => ({ b, st: bossStatus(state, b) })).sort((a, b) => b.st.pct - a.st.pct);
  const bossBlock = bosses.length ? h('section', { class: 'home-boss' },
    h('div', { class: 'section-label' }, h('span', null, '⚔️ Boss Battle'), h('button', { class: 'link-btn', onClick: () => { ctx.ui.board.section = 'bosses'; ctx.go('goals'); } }, bosses.length > 1 ? `Ver los ${bosses.length}` : 'Ver', icon('chevronR', 14))),
    bossCard(ctx, bosses[0].b)) : null;

  // ── Hábitos de hoy ──
  const habits = habitsForDay(state, today, today);
  const habitsCard = habits.length ? card('Hábitos de hoy',
    h('span', { class: 'card-sub' }, `${habits.filter((x) => x.done).length}/${habits.length}`),
    h('div', { class: 'task-list' }, habits.map((it) => habitRow(ctx, it, { showStats: true })))) : null;

  // ── Objetivos en curso ──
  const goals = (state.goals || []).filter((g) => g.status === 'active')
    .sort((a, b) => (a.targetDate || '9999').localeCompare(b.targetDate || '9999')).slice(0, 3);
  const goalsCard = goals.length ? card('Objetivos en curso', h('button', { class: 'link-btn', onClick: () => { ctx.ui.board.section = 'goals'; ctx.go('goals'); } }, 'Ver todos', icon('chevronR', 14)),
    h('div', { class: 'goal-mini-list' }, goals.map((g) => {
      const pr = goalProgress(state, g);
      const left = g.targetDate ? diffDays(g.targetDate, today) : null;
      return h('button', { class: 'goal-mini', onClick: () => openGoalDetail(ctx, g.id) },
        h('div', { class: 'goal-mini-top' }, h('span', { class: 'goal-mini-name' }, g.name), h('b', null, `${Math.round(pr.pct * 100)}%`)),
        xpBar(pr.pct, { height: 5, tone: 'attr', label: g.name }),
        h('div', { class: 'muted small' }, pr.label, left != null ? ` · ${left < 0 ? 'fecha superada' : left === 0 ? 'vence hoy' : `quedan ${left} d`}` : ''));
    }))) : null;

  // ── Progreso semanal ──
  const maxDay = Math.max(1, ...week.map((d) => d.scheduled));
  const weekCard = card('Progreso semanal', h('span', { class: 'card-sub' }, `${fmtNum(weekXp)} XP`),
    h('div', { class: 'week-bars' }, week.map((d) => h('button', {
      class: `week-col ${d.date === today ? 'is-today' : ''}`,
      'aria-label': `${fmtLong(d.date)}: ${d.done} de ${d.scheduled}`,
      onClick: () => ctx.go('agenda', { mode: 'day', date: d.date }),
    },
    h('div', { class: 'week-track' },
      h('div', { class: 'week-sched', style: { height: `${(d.scheduled / maxDay) * 100}%` } },
        h('div', { class: 'week-done', style: { height: d.scheduled ? `${(d.done / d.scheduled) * 100}%` : '0' } }))),
    h('span', { class: 'week-label' }, fmtWeekdayShort(d.date).slice(0, 1)),
    h('span', { class: 'week-count' }, d.scheduled ? `${d.done}/${d.scheduled}` : '–')))),
    h('div', { class: 'week-summary' },
      h('span', null, weekScheduled ? `${Math.round((weekDone / weekScheduled) * 100)}% completado` : 'Semana sin planificar'),
      h('span', { class: 'muted' }, `${weekDone} de ${weekScheduled} misiones`)));

  // ── Atributos ──
  const attrCard = card('Atributos', h('button', { class: 'link-btn', onClick: () => ctx.go('progress') }, 'Ver todo', icon('chevronR', 14)),
    cats.length
      ? h('div', { class: 'attr-list' }, cats.map((c) => h('div', { class: 'attr-row', style: { '--c': c.color } },
          h('div', { class: 'attr-icon', style: { '--c': c.color } }, c.icon),
          h('div', { class: 'attr-main' },
            h('div', { class: 'attr-top' }, h('span', { class: 'attr-name' }, c.name), h('span', { class: 'attr-lv' }, `Nv. ${c.level}`)),
            xpBar(c.progress, { height: 5, tone: 'attr', label: c.name })))))
      : emptyState({ iconName: 'tag', title: 'Sin categorías', text: 'Crea categorías en tu perfil.' }));

  // ── Próximas misiones importantes (fecha límite o principales/boss) ──
  const horizon = addDays(today, 30);
  const upcoming = state.tasks
    .filter((t) => !isRecurring(t) && !state.completions[t.id] && ((t.due && t.due >= today && t.due <= horizon) || ((t.type === 'main' || t.type === 'boss') && t.date > today && t.date <= horizon)))
    .sort((a, b) => (a.due || a.date).localeCompare(b.due || b.date))
    .slice(0, 5);
  const upcomingCard = upcoming.length ? card('Próximos objetivos', null,
    h('div', { class: 'upcoming' }, upcoming.map((t) => {
      const d = t.due || t.date;
      const left = diffDays(d, today);
      return h('button', { class: 'upcoming-row', onClick: () => ctx.actions.openEditor(t, { date: t.date }) },
        h('div', { class: `upcoming-days ${left <= 2 ? 'warn' : ''}` }, h('b', null, String(left)), h('small', null, left === 1 ? 'día' : 'días')),
        h('div', { class: 'upcoming-main' }, h('div', { class: 'upcoming-title' }, t.title), h('div', { class: 'muted small' }, `${t.due ? 'Límite' : 'Programada'} · ${fmtShort(d)}`)),
        h('div', { class: 'task-xp' }, fmtNum(t.xp), h('small', null, 'XP')));
    }))) : null;

  // ── Actividad reciente (datos reales del registro) ──
  const recent = Object.values(state.completions).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  const recentCard = recent.length ? card('Actividad reciente', null,
    h('div', { class: 'recent' }, recent.map((c) => {
      const cat = state.categories.find((x) => x.id === c.categoryId);
      const ago = diffDays(today, c.day);
      return h('div', { class: 'recent-row' },
        h('span', { class: 'recent-icon' }, cat ? cat.icon : '✦'),
        h('span', { class: 'recent-title' }, c.title),
        h('span', { class: 'muted small' }, ago === 0 ? 'hoy' : ago === 1 ? 'ayer' : `hace ${ago} d`),
        h('span', { class: 'recent-xp' }, `+${fmtNum(c.xp)}`));
    }))) : null;

  return h('div', { class: 'view view-home' }, top, sysMsg, hero, reviewCard(ctx), todayCard, focusCard(ctx), streakCard(ctx), bossBlock, habitsCard, journalCard(ctx), goalsCard, weekCard, upcomingCard, attrCard, recentCard);
}
