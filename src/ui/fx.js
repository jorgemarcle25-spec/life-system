// Efectos: XP flotante, ventanas de «SISTEMA» y celebración de subida de nivel.
import { sfx } from './sound.js';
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
export function systemWindow({ kicker = 'SISTEMA', title, big, subtitle, rank, tone = 'level', action }) {
  queue.push({ kicker, title, big, subtitle, rank, tone, action });
  if (!showing) next();
}

function next() {
  const item = queue.shift();
  if (!item) { showing = false; return; }
  showing = true;
  haptic('success');
  sfx(item.tone === 'rank' || item.tone === 'boss' ? 'rank' : item.tone === 'level' || item.tone === 'goal' || item.tone === 'attr' ? 'level' : 'achievement');
  const particles = reduced() ? [] : Array.from({ length: 24 }, (_, i) =>
    h('i', { class: 'particle', style: { '--a': `${(360 / 24) * i}deg`, '--d': `${90 + Math.random() * 120}px`, '--t': `${0.9 + Math.random() * 0.8}s` } }));
  const el = h('div', { class: `sys-overlay tone-${item.tone}`, role: 'alertdialog', 'aria-label': item.title },
    h('div', { class: 'sys-burst' }, particles),
    h('div', { class: 'sys-window' },
      h('div', { class: 'sys-kicker' }, h('span', { class: 'sys-dot' }), item.kicker),
      h('div', { class: 'sys-title' }, item.title),
      item.big != null ? h('div', { class: `sys-big ${item.rank ? 'rank-text rank-' + item.rank : ''}` }, item.big) : null,
      item.subtitle ? h('div', { class: 'sys-sub' }, item.subtitle) : null,
      item.action ? h('div', { class: 'sys-actions' },
        h('button', { class: 'btn btn-primary', onClick: (e) => { e.stopPropagation(); close(); } }, 'Continuar'),
        h('button', { class: 'btn btn-ghost', onClick: (e) => { e.stopPropagation(); close(); item.action.fn(); } }, item.action.label))
        : h('div', { class: 'sys-hint' }, 'Toca para continuar')));
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => { el.remove(); next(); }, 300);
  };
  el.addEventListener('click', close);
  const timer = setTimeout(close, item.action ? 8000 : 4200);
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

/** Explosión de partículas desde un elemento (al completar). */
export function burst(anchor, color = 'var(--accent)', n = 14) {
  if (reduced() || !anchor || !anchor.getBoundingClientRect) return;
  const r = anchor.getBoundingClientRect();
  if (!r.width) return;
  const host = h('div', { class: 'burst', style: { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px`, '--bc': color } },
    h('span', { class: 'burst-ring' }),
    Array.from({ length: n }, (_, i) => h('i', { style: { '--a': `${(360 / n) * i + Math.random() * 12}deg`, '--d': `${26 + Math.random() * 30}px`, '--s': `${3 + Math.random() * 3}px` } })));
  document.body.append(host);
  setTimeout(() => host.remove(), 900);
}

let bannerHost;
/** Banner de logro desbloqueado (arriba, con brillo de su rareza). */
export function achievementBanner(a) {
  if (!bannerHost) { bannerHost = h('div', { class: 'ach-host', 'aria-live': 'polite' }); document.body.append(bannerHost); }
  haptic('success');
  sfx('achievement');
  const el = h('div', { class: `ach-banner r-${a.rarity}`, style: { '--rc': a.rarityInfo.color }, role: 'status' },
    h('div', { class: 'ach-banner-shine' }),
    h('div', { class: 'ach-banner-icon' }, a.icon),
    h('div', { class: 'ach-banner-main' },
      h('div', { class: 'ach-banner-kicker' }, `Logro ${a.rarityInfo.label.toLowerCase()} desbloqueado`),
      h('div', { class: 'ach-banner-name' }, a.name),
      h('div', { class: 'ach-banner-sub' }, a.desc)),
    h('div', { class: 'ach-banner-gold' }, `+${a.rarityInfo.gold}`, h('small', null, 'Gold')));
  el.addEventListener('click', () => dismiss());
  bannerHost.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const t = setTimeout(() => dismiss(), 3800);
  function dismiss() { clearTimeout(t); el.classList.remove('in'); el.classList.add('out'); setTimeout(() => el.remove(), 400); }
}

/** Aviso de golpe a un Boss con su barra de vida. */
export function bossHit(boss, st, dmg) {
  sfx('hit');
  if (!bannerHost) { bannerHost = h('div', { class: 'ach-host', 'aria-live': 'polite' }); document.body.append(bannerHost); }
  const before = Math.min(st.hpMax, st.hp + Math.round(dmg * (st.source === 'tasks' ? st.hpMax / Math.max(1, st.linked.filter((t) => t.recurrence.type === 'none').reduce((a, t) => a + Math.max(1, t.xp), 0)) : 0)));
  const el = h('div', { class: 'boss-hit', style: { '--aura': st.tier.aura }, role: 'status' },
    h('div', { class: 'boss-hit-icon' }, boss.icon),
    h('div', { class: 'boss-hit-main' },
      h('div', { class: 'boss-hit-top' }, h('b', null, boss.name), h('span', { class: 'boss-hit-dmg' }, st.ready ? '¡HP a 0!' : `−${fmtNum(before - st.hp)} HP`)),
      h('div', { class: 'hpbar' }, h('div', { class: 'hpbar-ghost', style: { width: `${(before / st.hpMax) * 100}%` } }), h('div', { class: 'hpbar-fill', style: { width: `${(before / st.hpMax) * 100}%` } })),
      h('div', { class: 'boss-hit-sub' }, st.ready ? 'Ve a Objetivos → Bosses y asesta el golpe final' : `${fmtNum(st.hp)} / ${fmtNum(st.hpMax)} HP`)));
  bannerHost.append(el);
  requestAnimationFrame(() => {
    el.classList.add('in');
    setTimeout(() => { el.classList.add('hit'); el.querySelector('.hpbar-fill').style.width = `${(st.hp / st.hpMax) * 100}%`; }, 350);
    setTimeout(() => { el.querySelector('.hpbar-ghost').style.width = `${(st.hp / st.hpMax) * 100}%`; }, 900);
  });
  setTimeout(() => { el.classList.remove('in'); el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3200);
}

/** Animación de contador numérico. */
export function countUp(el, to, { from = 0, duration = 1100, format = (n) => fmtNum(n), delay = 0 } = {}) {
  if (!el) return;
  if (reduced()) { el.textContent = format(to); return; }
  el.textContent = format(from);
  setTimeout(() => {
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = format(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, delay);
}
