import { h, icon, fmtNum, download, openSheet, haptic } from '../dom.js';
import { card, emptyState, xpBar, rankBadge } from '../components.js';
import { segmented } from './agenda.js';
import { barChart, lineChart, radarChart, heatmap, hBars } from '../charts.js';
import { addDays, rangeDays, fmtShort, startOfWeek, fromISO, fmtDuration, addMonths, toISO } from '../../core/dates.js';
import { levelInfo } from '../../core/progression.js';
import { MISSION_TYPES } from '../../core/model.js';
import * as E from '../../core/engine.js';
import { periodSummary, summaryLines, periodRange, categoryHistory } from '../../core/stats.js';
import { streakInfo } from '../../core/streaks.js';
import { achievementsPanel } from '../achievementsView.js';
import { habitConsistency } from '../../core/habits.js';
import { goalsCompletedInRange } from '../../core/goals.js';
import { fmtLong, fmtMonth } from '../../core/dates.js';

const PERIODS = [
  { id: 'week', label: '7 días', days: 7 },
  { id: 'month', label: '30 días', days: 30 },
  { id: 'year', label: '12 meses', days: 365 },
];

export function progressView(ctx) {
  const { state, today } = ctx;
  const period = PERIODS.find((p) => p.id === ctx.ui.progress.period) || PERIODS[0];
  const to = today;
  const from = addDays(today, -(period.days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(period.days - 1));
  const p = E.playerSummary(state);
  const prog = state.settings.progression;

  const header = h('header', { class: 'view-header' },
    h('h1', { class: 'view-title' }, 'Progreso'),
    h('div', { class: 'header-actions' }, h('button', { class: 'icon-btn', 'aria-label': 'Exportar estadísticas en CSV', onClick: () => {
      download(`life-system-estadisticas-${from}_${to}.csv`, '﻿' + E.statsCSV(state, from, to), 'text/csv');
      ctx.notify('CSV exportado');
    } }, icon('download', 20))));

  const viewSeg = segmented([{ id: 'stats', label: 'Estadísticas', icon: 'chart' }, { id: 'achievements', label: 'Logros', icon: 'trophy' }], ctx.ui.progress.view || 'stats', (v) => ctx.setUI('progress', { view: v }));
  if (ctx.ui.progress.view === 'achievements') return h('div', { class: 'view view-progress' }, header, viewSeg, ...achievementsPanel(ctx));
  const seg = h('div', null, viewSeg, segmented(PERIODS.map((x) => ({ id: x.id, label: x.label })), period.id, (v) => ctx.setUI('progress', { period: v }), 'segmented-sm seg-period'));

  const totalCompletions = Object.keys(state.completions).length;
  if (!totalCompletions) {
    return h('div', { class: 'view view-progress' }, header, seg,
      levelCard(p),
      emptyState({ iconName: 'chart', title: 'Todavía no hay estadísticas', text: 'Completa misiones y aquí verás tu evolución: experiencia, atributos, constancia y tiempo dedicado. Los datos son siempre reales, nunca de ejemplo.' }));
  }

  const inRange = E.completionsInRange(state, from, to);
  const inPrev = E.completionsInRange(state, prevFrom, prevTo);
  const xp = inRange.reduce((a, c) => a + c.xp, 0);
  const xpPrev = inPrev.reduce((a, c) => a + c.xp, 0);
  const minutes = inRange.reduce((a, c) => a + (c.minutes || 0), 0);
  const rate = E.completionRate(state, from, to, today);
  const st = streakInfo(state, today);
  const hab = habitConsistency(state, from, to, today);
  const goalsDone = goalsCompletedInRange(state, from, to);
  const delta = xpPrev ? Math.round(((xp - xpPrev) / xpPrev) * 100) : null;

  const kpis = h('div', { class: 'kpis' },
    kpi('XP ganada', fmtNum(xp), delta == null ? (xp ? 'Sin datos previos' : '') : `${delta >= 0 ? '+' : ''}${delta}% vs periodo anterior`, delta != null && delta < 0 ? 'down' : 'up'),
    kpi('Completadas', fmtNum(inRange.length), `${fmtNum(inPrev.length)} en el periodo anterior`),
    kpi('Cumplimiento', rate.rate == null ? '—' : `${Math.round(rate.rate * 100)}%`, `${rate.done} de ${rate.scheduled} programadas`),
    kpi('Tiempo dedicado', minutes ? fmtDuration(minutes) : '—', `${fmtNum(inRange.filter((c) => c.taskId).length)} misiones`),
    kpi('Racha perfecta', `${st.current} d`, `Mejor: ${st.best} d`),
    kpi('Hábitos', hab.rate == null ? '—' : `${Math.round(hab.rate * 100)}%`, goalsDone ? `${goalsDone} ${goalsDone === 1 ? 'objetivo conseguido' : 'objetivos conseguidos'}` : 'constancia del periodo'));

  // XP por día (o por mes en la vista anual)
  let xpChart;
  if (period.id === 'year') {
    const months = [];
    for (let i = 11; i >= 0; i--) {
      const m = addMonths(today.slice(0, 8) + '01', -i).slice(0, 7);
      months.push({ m, value: inRange.filter((c) => c.day.startsWith(m)).reduce((a, c) => a + c.xp, 0) });
    }
    xpChart = barChart(months.map((x) => ({ label: fromISO(x.m + '-01').toLocaleDateString('es-ES', { month: 'narrow' }), value: x.value, tip: `${fromISO(x.m + '-01').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}: ${fmtNum(x.value)} XP` })), { highlightLast: true });
  } else {
    const days = E.xpByDay(state, from, to);
    xpChart = barChart(days.map((d) => ({ label: period.id === 'week' ? fromISO(d.date).toLocaleDateString('es-ES', { weekday: 'narrow' }) : String(fromISO(d.date).getDate()), value: d.xp, tip: `${fmtShort(d.date)}: ${fmtNum(d.xp)} XP` })), { showEvery: period.id === 'week' ? 1 : 5, highlightLast: true });
  }

  // Evolución del nivel general (nivel al final de cada día/semana)
  const allBefore = Object.values(state.completions).filter((c) => c.day < from).reduce((a, c) => a + c.xp, 0);
  const stepDays = period.id === 'year' ? 7 : 1;
  const levelPoints = [];
  let acc = allBefore;
  const byDay = {};
  for (const c of inRange) byDay[c.day] = (byDay[c.day] || 0) + c.xp;
  rangeDays(from, to).forEach((d, i, arr) => {
    acc += byDay[d] || 0;
    if (i % stepDays === 0 || i === arr.length - 1) {
      const li = levelInfo(acc, prog.xpBase, prog.xpExponent);
      levelPoints.push({ label: fmtShort(d), value: +(li.level + li.progress).toFixed(2), tip: `${fmtShort(d)}: nivel ${li.level} (${Math.round(li.progress * 100)}%) · ${fmtNum(acc)} XP` });
    }
  });

  // Atributos
  const cats = E.categorySummaries(state);
  const breakdown = E.categoryBreakdown(state, from, to);
  const radar = radarChart(cats.map((c) => ({ label: c.name, icon: c.icon, value: c.level, color: c.color, tip: `${c.name}: nivel ${c.level} · ${fmtNum(c.xp)} XP` })));
  const catList = h('div', { class: 'attr-list' }, cats.map((c) => {
    const b = breakdown[c.id] || { xp: 0, count: 0, minutes: 0 };
    return h('button', { class: 'attr-row attr-row-btn', style: { '--c': c.color }, 'aria-label': `Ver historial de ${c.name}`, onClick: () => openCategoryDetail(ctx, c.id) },
      h('div', { class: 'attr-icon', style: { '--c': c.color } }, c.icon),
      h('div', { class: 'attr-main' },
        h('div', { class: 'attr-top' }, h('span', { class: 'attr-name' }, c.name), h('span', { class: 'attr-lv' }, `Nv. ${c.level}`)),
        xpBar(c.progress, { height: 5, tone: 'attr', label: c.name }),
        h('div', { class: 'attr-sub' }, `${fmtNum(c.into)}/${fmtNum(c.needed)} XP · periodo: +${fmtNum(b.xp)} XP, ${b.count} ${b.count === 1 ? 'misión' : 'misiones'}${b.minutes ? ', ' + fmtDuration(b.minutes) : ''}`)));
  }));

  // Tiempo por área
  const timeRows = cats.map((c) => ({ label: `${c.icon} ${c.name}`, value: (breakdown[c.id] || {}).minutes || 0, color: c.color })).filter((r) => r.value > 0);
  if (breakdown._none && breakdown._none.minutes) timeRows.push({ label: 'Sin categoría', value: breakdown._none.minutes, color: 'var(--text-3)' });
  timeRows.sort((a, b) => b.value - a.value);
  timeRows.forEach((r) => (r.display = fmtDuration(r.value)));

  // Distribución por tipo
  const typeRows = MISSION_TYPES.map((t) => ({ label: t.label, value: inRange.filter((c) => c.type === t.id).length })).filter((r) => r.value > 0);

  // Calendario de actividad (26 semanas)
  const heatStart = startOfWeek(addDays(today, -7 * 25), 1);
  const heatDays = rangeDays(heatStart, addDays(startOfWeek(today, 1), 6));

  return h('div', { class: 'view view-progress' }, header, seg, summaryCard(ctx),
    h('div', { class: 'section-label kpi-range' }, h('span', null, `Últimos ${period.label}`), h('span', { class: 'muted' }, `${fmtShort(from)} – ${fmtShort(to)}`)), kpis,
    card('Experiencia', h('span', { class: 'card-sub' }, period.id === 'year' ? 'por mes' : 'por día'), xpChart),
    card('Evolución del nivel', h('span', { class: 'card-sub' }, `Nivel ${p.level}`), lineChart(levelPoints)),
    card('Atributos', h('span', { class: 'card-sub' }, 'toca uno para ver su historial'), radar, catList),
    timeRows.length ? card('Tiempo dedicado por área', null, hBars(timeRows)) : null,
    typeRows.length ? card('Distribución de misiones', null, hBars(typeRows)) : null,
    card('Actividad', h('span', { class: 'card-sub' }, '26 semanas'), heatmap(heatDays, E.activityByDay(state), { fmt: (d) => fmtShort(d) })),
    h('p', { class: 'hint center' }, 'Las estadísticas muestran tendencias. Un día sin actividad no borra tu progreso.'));
}

function kpi(label, value, sub, tone = '') {
  return h('div', { class: 'kpi' }, h('div', { class: 'kpi-label' }, label), h('div', { class: 'kpi-value' }, value), sub ? h('div', { class: `kpi-sub ${tone}` }, sub) : null);
}

function levelCard(p) {
  return card(null, null, h('div', { class: 'level-card' }, rankBadge(p.rank.id, 'md'),
    h('div', { class: 'level-card-main' }, h('div', null, h('b', null, `Nivel ${p.level}`), h('span', { class: 'muted' }, ` · ${fmtNum(p.total)} XP`)), xpBar(p.progress, { height: 6 }))));
}

/** Resumen automático de la semana, el mes o el año naturales, con navegación. */
function summaryCard(ctx) {
  const { state, today } = ctx;
  const ui = ctx.ui.progress;
  const kind = ui.period === 'month' ? 'month' : ui.period === 'year' ? 'year' : 'week';
  const anchor = ui.anchor && ui.anchorKind === kind ? ui.anchor : today;
  const sum = periodSummary(state, kind, anchor, today);
  const lines = summaryLines(sum, state);
  const shift = (dir) => {
    const next = kind === 'week' ? addDays(sum.from, 7 * dir) : kind === 'month' ? addMonths(sum.from, dir) : addMonths(sum.from, 12 * dir);
    if (next > today) return;
    haptic();
    ctx.setUI('progress', { anchor: next, anchorKind: kind });
  };
  const isCurrent = sum.to >= today;
  const title = kind === 'week' ? `Semana del ${fmtShort(sum.from)}` : kind === 'month' ? fmtMonth(sum.from) : `Año ${sum.from.slice(0, 4)}`;
  return card('Resumen', h('div', { class: 'summary-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Periodo anterior', onClick: () => shift(-1) }, icon('chevronL', 18)),
      h('span', { class: 'summary-period' }, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Periodo siguiente', disabled: isCurrent ? true : null, onClick: () => shift(1) }, icon('chevronR', 18))),
    h('ul', { class: 'summary-lines' }, lines.map((l) => h('li', null, l))),
    isCurrent && !sum.isEmpty ? h('div', { class: 'muted small' }, 'Periodo en curso: el resumen se actualiza a medida que avanzas.') : null);
}

function openCategoryDetail(ctx, catId) {
  const hist = categoryHistory(ctx.state, catId, ctx.today);
  const c = hist.summary;
  if (!c) return;
  openSheet({
    title: `${c.icon} ${c.name}`,
    render(body) {
      body.append(h('div', { class: 'form' },
        h('div', { class: 'cat-hero', style: { '--c': c.color } },
          h('div', null, h('small', { class: 'muted' }, 'NIVEL'), h('b', { class: 'num cat-hero-lv' }, String(c.level))),
          h('div', { class: 'cat-hero-main' }, xpBar(c.progress, { height: 8, tone: 'attr', label: c.name }), h('div', { class: 'muted small' }, `${fmtNum(c.into)} / ${fmtNum(c.needed)} XP · total ${fmtNum(c.xp)} XP`))),
        h('div', { class: 'kpis' },
          kpi('Registros', fmtNum(hist.total)),
          kpi('Tiempo', hist.minutes ? fmtDuration(hist.minutes) : '—')),
        h('div', { class: 'section-label' }, 'XP acumulada · 12 semanas'),
        lineChart(hist.series.map((w) => ({ label: fmtShort(w.week), value: w.cumulative, tip: `Semana del ${fmtShort(w.week)}: +${fmtNum(w.xp)} XP (${w.count}) · total ${fmtNum(w.cumulative)}` }))),
        h('div', { class: 'section-label' }, 'Últimos registros'),
        hist.recent.length ? h('div', { class: 'recent' }, hist.recent.map((e) => h('div', { class: 'recent-row' },
          h('span', { class: 'recent-icon' }, c.icon),
          h('span', { class: 'recent-title' }, e.title),
          h('span', { class: 'muted small' }, fmtShort(e.day)),
          h('span', { class: 'recent-xp' }, `+${fmtNum(e.xp)}`)))) : h('p', { class: 'muted' }, 'Aún no hay registros en este atributo.')));
    },
  });
}
