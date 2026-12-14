// Efectos: XP flotante, ventanas de «SISTEMA» y celebración de subida de nivel.
import { h, haptic, fmtNum } from './dom.js';

let animationsEnabled = true;
export const setAnimations = (v) => {
  animationsEnabled = v;
  document.documentElement.classList.toggle('reduce-motion', !v);
};
const reduced = () => !animationsEnabled || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function xpFloat(anchor, xp, gold) {
  if (reduced() || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const el = h('div', { class: 'xp-float', style: { left: `${r.left + r.width / 2}px`, top: `${r.top}px` } },
    h('span', { class: 'xp-float-xp' }, `+${fmtNum(xp)} XP`),
    gold > 0 ? h('span', { class: 'xp-float-gold' }, `+${gold} G`) : null);
  document.body.append(el);
  setTimeout(() => el.remove(), 1400);
}

const queue = [];
let showing = false;

/** Ventana de sistema a pantalla completa (subida de nivel, rango, atributo). */
export function systemWindow({ kicker = 'SISTEMA', title, big, subtitle, rank, tone = 'level' }) {
  queue.push({ kicker, title, big, subtitle, rank, tone });
  if (!showing) next();
}

function next() {
  const item = queue.shift();
  if (!item) { showing = false; return; }
  showing = true;
  haptic('success');
  const particles = reduced() ? [] : Array.from({ length: 24 }, (_, i) =>
    h('i', { class: 'particle', style: { '--a': `${(360 / 24) * i}deg`, '--d': `${90 + Math.random() * 120}px`, '--t': `${0.9 + Math.random() * 0.8}s` } }));
  const el = h('div', { class: `sys-overlay tone-${item.tone}`, role: 'alertdialog', 'aria-label': item.title },
    h('div', { class: 'sys-burst' }, particles),
    h('div', { class: 'sys-window' },
      h('div', { class: 'sys-kicker' }, h('span', { class: 'sys-dot' }), item.kicker),
      h('div', { class: 'sys-title' }, item.title),
      item.big != null ? h('div', { class: `sys-big ${item.rank ? 'rank-text rank-' + item.rank : ''}` }, item.big) : null,
      item.subtitle ? h('div', { class: 'sys-sub' }, item.subtitle) : null,
      h('div', { class: 'sys-hint' }, 'Toca para continuar')));
  const close = () => {
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => { el.remove(); next(); }, 300);
  };
  el.addEventListener('click', close);
  const timer = setTimeout(close, 4200);
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
}

/** Muestra las celebraciones correspondientes al resultado de completar una misión. */
export function celebrate(result) {
  if (!result || !result.done) return;
  if (result.leveledUp) {
    systemWindow({ title: 'Has subido de nivel', big: `NIVEL ${result.after.level}`, subtitle: `${fmtNum(result.after.needed - result.after.into)} XP para el siguiente nivel`, tone: 'level' });
  }
  if (result.rankUp) {
    systemWindow({ kicker: 'ASCENSO DE RANGO', title: 'Nuevo rango alcanzado', big: result.after.rank.id === 'LEGEND' ? 'LEGEND' : `RANGO ${result.after.rank.id}`, rank: result.after.rank.id, subtitle: 'Tu poder ha sido reconocido por el Sistema.', tone: 'rank' });
  }
  if (result.categoryLeveledUp && result.category) {
    systemWindow({ kicker: 'ATRIBUTO', title: `${result.category.icon} ${result.category.name}`, big: `NIVEL ${result.category.level}`, subtitle: 'Tu atributo ha mejorado.', tone: 'attr' });
  }
}
