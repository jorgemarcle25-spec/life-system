// Revisión semanal: ritual guiado a pantalla completa.
import { h, icon, fmtNum, haptic, toast, openSheet } from './dom.js';
import { card } from './components.js';
import { countUp, burst } from './fx.js';
import * as R from '../core/review.js';
import { summaryLines } from '../core/stats.js';
import { streakInfo } from '../core/streaks.js';
import { fmtShort, addDays } from '../core/dates.js';

const GRADE_COLORS = { S: '#f5c451', A: '#9b6bff', B: '#4f8cff', C: '#3ecf8e', D: '#8796b8' };
const RATING_EMOJI = ['😫', '😣', '😞', '😕', '😐', '🙂', '😊', '😄', '🤩', '🔥'];

/** Tarjeta de Inicio que invita a hacer la revisión pendiente. */
export function reviewCard(ctx) {
  const target = R.reviewTarget(ctx.state, ctx.today);
  if (!target) return null;
  const rep = R.weekReport(ctx.state, target, ctx.today);
  return h('button', { class: 'review-cta', style: { '--gc': GRADE_COLORS[rep.grade] }, onClick: () => openWeeklyReview(ctx, target) },
    h('div', { class: 'review-cta-glow' }),
    h('div', { class: 'review-cta-grade' }, '?'),
    h('div', { class: 'review-cta-main' },
      h('div', { class: 'review-cta-kicker' }, h('span', { class: 'sys-dot' }), 'INFORME SEMANAL DISPONIBLE'),
      h('b', null, `Semana del ${fmtShort(target)}`),
      h('span', { class: 'muted small' }, `Descubre tu nota y fija tu enfoque · +${ctx.state.settings.progression.reviewXp} XP`)),
    icon('chevronR', 20));
}

/** Enfoque de la semana fijado en la última revisión. */
export function focusCard(ctx) {
  const f = R.currentFocus(ctx.state, ctx.today);
  if (!f) return null;
  const done = f.focusDone.length;
  return card('Enfoque de la semana', h('span', { class: 'card-sub' }, `${done}/${f.focus.length}`),
    h('div', { class: 'focus-list' }, f.focus.map((txt, i) => {
      const on = f.focusDone.includes(i);
      return h('button', { class: `focus-item ${on ? 'on' : ''}`, onClick: (e) => {
        ctx.store.commit('Enfoque', (s) => R.toggleFocus(s, f.weekStart, i));
        haptic(on ? 'light' : 'success');
        if (!on) burst(e.currentTarget.querySelector('.focus-check'), 'var(--violet)');
      } }, h('span', { class: 'focus-num' }, String(i + 1)), h('span', { class: 'focus-text' }, txt), h('span', { class: 'focus-check' }, icon('check', 14)));
    })));
}

export function openWeeklyReview(ctx, weekStart) {
  const state = ctx.store.get();
  const prev = state.reviews[weekStart];
  const rep = R.weekReport(state, weekStart, ctx.today);
  const s = rep.sum;
  const perfect = streakInfo(state, ctx.today);
  const d = { wins: prev ? prev.wins : '', improve: prev ? prev.improve : '', focus: prev ? [...prev.focus] : ['', '', ''], rating: prev ? prev.rating : 7 };
  while (d.focus.length < 3) d.focus.push('');
  const color = GRADE_COLORS[rep.grade];
  let step = 0;
  const STEPS = 5;

  const stage = h('div', { class: 'review-stage' });
  const dots = h('div', { class: 'review-dots' });
  const back = h('button', { class: 'btn btn-ghost', onClick: () => go(step - 1) }, 'Atrás');
  const nextBtn = h('button', { class: 'btn btn-primary', onClick: () => go(step + 1) }, 'Siguiente');
  const overlay = h('div', { class: 'review-overlay', style: { '--gc': color }, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Revisión semanal' },
    h('div', { class: 'review-bg' }),
    h('div', { class: 'review-top' }, dots, h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onClick: () => close() }, icon('close', 22))),
    stage,
    h('div', { class: 'review-nav' }, back, nextBtn));
  document.body.append(overlay);
  requestAnimationFrame(() => overlay.classList.add('in'));
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);

  function close() {
    document.removeEventListener('keydown', onKey, true);
    overlay.classList.remove('in');
    setTimeout(() => overlay.remove(), 350);
  }

  const textStep = (kicker, title, hint, key, placeholder) => h('div', { class: 'review-step' },
    h('div', { class: 'review-kicker' }, kicker),
    h('h2', { class: 'review-title' }, title),
    h('p', { class: 'muted' }, hint),
    h('textarea', { class: 'input review-text', rows: '6', maxlength: '4000', placeholder, onInput: (e) => (d[key] = e.target.value) }, d[key]));

  function render() {
    dots.replaceChildren(...Array.from({ length: STEPS }, (_, i) => h('i', { class: i === step ? 'on' : i < step ? 'done' : '' })));
    back.style.visibility = step === 0 ? 'hidden' : 'visible';
    nextBtn.textContent = step === 0 ? 'Ver mi informe' : step === STEPS - 1 ? (prev ? 'Guardar revisión' : `Cerrar la semana · +${state.settings.progression.reviewXp} XP`) : 'Siguiente';
    let el;
    if (step === 0) {
      el = h('div', { class: 'review-step review-intro' },
        h('div', { class: 'review-sys' }, h('span', { class: 'sys-dot' }), 'SISTEMA'),
        h('h1', { class: 'review-hero' }, 'Informe', h('br'), 'semanal'),
        h('div', { class: 'review-range' }, `${fmtShort(weekStart)} – ${fmtShort(addDays(weekStart, 6))}`),
        h('p', { class: 'muted' }, 'Cinco minutos para mirar atrás sin juzgarte, reconocer lo que has hecho y decidir en qué te vas a enfocar.'));
    } else if (step === 1) {
      const nXp = h('b'), nMis = h('b'), nAct = h('b'), nRate = h('b');
      el = h('div', { class: 'review-step' },
        h('div', { class: 'review-kicker' }, 'RESULTADO DE LA SEMANA'),
        h('div', { class: 'grade-wrap' },
          h('div', { class: `grade-stamp g-${rep.grade}` }, rep.grade),
          h('div', { class: 'grade-text' }, rep.text, h('small', null, `Puntuación ${rep.score}/100`))),
        h('div', { class: 'review-stats' },
          h('div', null, nXp, h('span', null, 'XP ganada')),
          h('div', null, nMis, h('span', null, 'misiones')),
          h('div', null, nAct, h('span', null, 'días activos')),
          h('div', null, nRate, h('span', null, 'cumplimiento'))),
        h('ul', { class: 'summary-lines review-lines' }, summaryLines(s, state).slice(0, 6).map((l, i) => h('li', { style: { animationDelay: `${1.4 + i * 0.12}s` } }, l))));
      countUp(nXp, s.xp, { delay: 600 });
      countUp(nMis, s.missions, { delay: 700 });
      countUp(nAct, s.activeDays, { delay: 800, format: (n) => `${Math.round(n)}/7` });
      countUp(nRate, s.rate.rate == null ? 0 : s.rate.rate * 100, { delay: 900, format: (n) => (s.rate.rate == null ? '—' : `${Math.round(n)}%`) });
      setTimeout(() => haptic('success'), 900);
    } else if (step === 2) {
      const hints = [s.bestDay ? `Tu mejor día fue el ${fmtShort(s.bestDay.date)}` : null, s.top ? `trabajaste sobre todo ${s.top.icon} ${s.top.name}` : null, s.goals.length ? `conseguiste: ${s.goals.join(', ')}` : null, perfect.best > 1 ? `tu mejor racha perfecta es de ${perfect.best} días` : null].filter(Boolean);
      el = textStep('VICTORIAS', '¿Qué ha ido bien?', hints.length ? `Pista: ${hints.join('; ')}.` : 'Por pequeño que sea, cuenta.', 'wins', 'He sido constante con…');
    } else if (step === 3) {
      el = textStep('APRENDIZAJE', '¿Qué mejorarías?', 'Sin culpa: ¿qué te frenó y qué harías distinto?', 'improve', 'Me ha costado… La próxima semana…');
    } else {
      const label = h('div', { class: 'rating-label' }, `${RATING_EMOJI[d.rating - 1]} ${d.rating}/10`);
      el = h('div', { class: 'review-step' },
        h('div', { class: 'review-kicker' }, 'PRÓXIMA SEMANA'),
        h('h2', { class: 'review-title' }, 'Tu enfoque'),
        h('p', { class: 'muted' }, 'Hasta tres prioridades. Aparecerán en Inicio toda la semana.'),
        h('div', { class: 'focus-inputs' }, d.focus.map((f, i) => h('div', { class: 'focus-input' }, h('span', { class: 'focus-num' }, String(i + 1)),
          h('input', { class: 'input input-bare', value: f, maxlength: '120', placeholder: ['Lo más importante', 'Segunda prioridad', 'Tercera prioridad'][i], onInput: (e) => (d.focus[i] = e.target.value) })))),
        h('div', { class: 'review-kicker', style: { marginTop: '18px' } }, '¿QUÉ NOTA LE DAS A LA SEMANA?'),
        label,
        h('input', { type: 'range', class: 'range rating-range', min: '1', max: '10', step: '1', value: String(d.rating), onInput: (e) => { d.rating = Number(e.target.value); label.textContent = `${RATING_EMOJI[d.rating - 1]} ${d.rating}/10`; haptic(); } }));
    }
    el.classList.add('enter');
    stage.replaceChildren(el);
    const ta = el.querySelector('textarea');
    if (ta && matchMedia('(pointer: fine)').matches) setTimeout(() => ta.focus(), 300);
  }

  function go(n) {
    if (n < 0) return;
    if (n >= STEPS) return save();
    step = n;
    haptic();
    render();
  }

  function save() {
    let r;
    try { r = ctx.store.commit('Revisión semanal', (st) => R.saveReview(st, weekStart, d, ctx.today)); }
    catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return; }
    // Final con recompensa
    stage.replaceChildren(h('div', { class: 'review-step review-final enter' },
      h('div', { class: `grade-stamp g-${rep.grade} small` }, rep.grade),
      h('h2', { class: 'review-title' }, 'Semana cerrada'),
      r && r.xpDelta ? h('div', { class: 'review-reward' }, `+${fmtNum(r.xpDelta)} XP`) : null,
      d.focus.some(Boolean) ? h('p', { class: 'muted' }, 'Tu enfoque ya está en Inicio. A por ello.') : h('p', { class: 'muted' }, 'Buen trabajo mirando atrás.')));
    dots.replaceChildren();
    back.style.visibility = 'hidden';
    nextBtn.textContent = 'Terminar';
    nextBtn.onclick = null;
    nextBtn.replaceWith(h('button', { class: 'btn btn-primary', onClick: () => close() }, 'Terminar'));
    haptic('success');
    burst(stage.querySelector('.grade-stamp'), color, 24);
    if (r && r.changed) ctx.actions.reward(`🧾 Revisión semanal · +${fmtNum(r.xpDelta)} XP`, r, { quiet: true });
  }

  render();
}

/** Historial de revisiones semanales. */
export function openReviewHistory(ctx) {
  openSheet({
    title: 'Revisiones semanales',
    className: 'sheet-tall',
    render(body) {
      const list = Object.values(ctx.state.reviews).sort((a, b) => b.weekStart.localeCompare(a.weekStart));
      const target = R.reviewTarget(ctx.state, ctx.today);
      body.append(h('div', { class: 'form' },
        target ? h('button', { class: 'btn btn-primary btn-block', onClick: () => openWeeklyReview(ctx, target) }, `Hacer la revisión de la semana del ${fmtShort(target)}`) : null,
        list.length ? h('div', { class: 'review-list' }, list.map((r) => h('button', { class: 'review-row', style: { '--gc': GRADE_COLORS[r.grade] }, onClick: () => openWeeklyReview(ctx, r.weekStart) },
          h('span', { class: 'review-row-grade' }, r.grade),
          h('div', { class: 'review-row-main' }, h('b', null, `Semana del ${fmtShort(r.weekStart)}`),
            h('span', { class: 'muted small' }, [`${RATING_EMOJI[r.rating - 1]} ${r.rating}/10`, `${fmtNum(r.xp)} XP`, r.focus.length ? `${r.focusDone.length}/${r.focus.length} enfoque` : null].filter(Boolean).join(' · ')),
            r.wins ? h('span', { class: 'small clamp-2' }, `✨ ${r.wins}`) : null),
          icon('chevronR', 16)))) : h('p', { class: 'muted center' }, 'Aún no has hecho ninguna revisión. Aparecen a partir del viernes.')));
    },
  });
}

