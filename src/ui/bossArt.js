// Criaturas procedurales para los Bosses: cada Boss tiene un cuerpo único generado
// a partir de su semilla (tipo de cuerpo, cuernos, alas, ojos, boca, tentáculos,
// colores). Las heridas se ven: con poca vida aparecen grietas brillantes.
// SVG puro, sin imágenes ni red.
import { tierOf } from '../core/bosses.js';

const NS = 'http://www.w3.org/2000/svg';
let uidN = 0;

const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (r, list) => list[Math.floor(r() * list.length)];
const f = (n) => Math.round(n * 10) / 10;

const TIER_HUE = { elite: 215, boss: 268, calamity: 352, monarch: 42 };
const EYE_COLORS = ['#ff3355', '#ffd23f', '#3dffb5', '#ff7a1a', '#e9f3ff', '#ff4df0', '#6af2ff'];
export const ARCHETYPES = ['beast', 'specter', 'eye', 'golem', 'wyrm', 'slime'];

/** Curva cerrada suave que pasa por los puntos (Catmull-Rom → Bézier). */
function smoothClosed(pts) {
  const n = pts.length;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return d + 'Z';
}

/** Puntos de un contorno alrededor de (cx, cy) con radios ruidosos y simétricos. */
function symmetricRing(r, cx, cy, rx, ry, n, wobble) {
  const half = [];
  for (let i = 0; i <= n / 2; i++) half.push(1 + (r() - 0.5) * wobble);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const k = half[i <= n / 2 ? i : n - i];
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return pts;
}

function bodyPath(type, r) {
  switch (type) {
    case 'golem': {
      // Contorno anguloso, sin suavizar
      const pts = symmetricRing(r, 100, 112, 52, 50, 10, 0.32);
      return 'M' + pts.map((p) => `${f(p[0])},${f(p[1])}`).join(' L') + 'Z';
    }
    case 'specter': {
      // Cúpula arriba y cola ondulada abajo
      const w = 40 + r() * 10, top = 50 + r() * 8, base = 150;
      const waves = 4 + Math.floor(r() * 2);
      let d = `M${100 - w},${f(base - 30)} C${100 - w},${top - 4} ${100 + w},${top - 4} ${100 + w},${f(base - 30)} L${100 + w},${base}`;
      const step = (2 * w) / waves;
      for (let i = 0; i < waves; i++) {
        const x0 = 100 + w - i * step;
        d += ` Q${f(x0 - step / 2)},${f(base + 18 + (i % 2) * 6)} ${f(x0 - step)},${base}`;
      }
      return d + 'Z';
    }
    case 'eye':
      return smoothClosed(symmetricRing(r, 100, 100, 48, 46, 12, 0.12));
    case 'slime': {
      const pts = symmetricRing(r, 100, 120, 56, 38, 12, 0.2);
      return smoothClosed(pts.map(([x, y]) => [x, y > 128 ? 136 + (y - 128) * 0.2 : y]));
    }
    case 'wyrm':
      return smoothClosed(symmetricRing(r, 100, 110, 40, 48, 12, 0.22));
    default: // beast
      return smoothClosed(symmetricRing(r, 100, 112, 50, 46, 14, 0.26));
  }
}

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, String(v));
  for (const k of kids.flat()) if (k) n.append(k);
  return n;
};

/** Pareja simétrica: dibuja la mitad izquierda y la refleja. */
const mirror = (node) => [node, el('g', { transform: 'translate(200,0) scale(-1,1)' }, node.cloneNode(true))];

function eyeShape(cx, cy, w, hgt, iris, slit, id) {
  return el('g', { class: 'ba-eye', style: `transform-origin:${cx}px ${cy}px` },
    el('path', { d: `M${f(cx - w)},${cy} Q${cx},${f(cy - hgt * 1.4)} ${f(cx + w)},${cy} Q${cx},${f(cy + hgt * 1.4)} ${f(cx - w)},${cy}Z`, fill: '#07040c' }),
    el('ellipse', { cx, cy, rx: f(w * 0.62), ry: f(hgt * 0.95), fill: iris, filter: `url(#${id}-glow)` }),
    el('ellipse', { cx, cy, rx: f(slit ? w * 0.12 : w * 0.26), ry: f(hgt * 0.85), fill: '#05020a' }),
    el('circle', { cx: f(cx - w * 0.22), cy: f(cy - hgt * 0.35), r: f(Math.max(1.2, w * 0.12)), fill: '#fff', opacity: 0.85 }));
}

function deadEye(cx, cy, w) {
  return el('g', { stroke: '#cfd3e0', 'stroke-width': 3, 'stroke-linecap': 'round' },
    el('line', { x1: cx - w * 0.6, y1: cy - w * 0.6, x2: cx + w * 0.6, y2: cy + w * 0.6 }),
    el('line', { x1: cx + w * 0.6, y1: cy - w * 0.6, x2: cx - w * 0.6, y2: cy + w * 0.6 }));
}

/**
 * Genera la criatura. opts: { size, hpPct (0–1 vida restante), defeated, animate }
 * Devuelve un elemento <div class="boss-art">.
 */
export function bossArt(boss, { size = 120, hpPct = 1, defeated = false, animate = true } = {}) {
  const r = rng(boss.seed >>> 0 || 1);
  const id = `ba${++uidN}`;
  const tier = tierOf(boss.tier);
  const type = boss.archetype || ARCHETYPES[Math.floor(r() * ARCHETYPES.length)];
  const hue = (TIER_HUE[tier.id] + Math.floor((r() - 0.5) * 50) + 360) % 360;
  const dark = `hsl(${hue},48%,12%)`, mid = `hsl(${hue},62%,32%)`, light = `hsl(${hue},78%,56%)`, glow = `hsl(${hue},100%,68%)`;
  const iris = pick(r, EYE_COLORS);
  const tierRank = ['elite', 'boss', 'calamity', 'monarch'].indexOf(tier.id);

  const defs = el('defs', {},
    el('radialGradient', { id: `${id}-body`, cx: '50%', cy: '32%', r: '75%' },
      el('stop', { offset: '0%', 'stop-color': light }), el('stop', { offset: '55%', 'stop-color': mid }), el('stop', { offset: '100%', 'stop-color': dark })),
    el('radialGradient', { id: `${id}-aura`, cx: '50%', cy: '50%', r: '50%' },
      el('stop', { offset: '0%', 'stop-color': glow, 'stop-opacity': 0.55 }), el('stop', { offset: '60%', 'stop-color': glow, 'stop-opacity': 0.12 }), el('stop', { offset: '100%', 'stop-color': glow, 'stop-opacity': 0 })),
    el('linearGradient', { id: `${id}-horn`, x1: '0', y1: '1', x2: '0', y2: '0' },
      el('stop', { offset: '0%', 'stop-color': dark }), el('stop', { offset: '100%', 'stop-color': tier.id === 'monarch' ? '#ffe9a8' : '#e8e2f5' })),
    el('filter', { id: `${id}-glow`, x: '-50%', y: '-50%', width: '200%', height: '200%' },
      el('feGaussianBlur', { stdDeviation: 1.6, result: 'b' }),
      el('feMerge', {}, el('feMergeNode', { in: 'b' }), el('feMergeNode', { in: 'SourceGraphic' }))));

  const back = [], front = [], extras = [];

  // Aura y anillo de runas
  back.push(el('circle', { class: 'ba-aura', cx: 100, cy: 105, r: 92, fill: `url(#${id}-aura)` }));
  if (tierRank >= 1) back.push(el('circle', { class: 'ba-ring', cx: 100, cy: 105, r: 84, fill: 'none', stroke: glow, 'stroke-opacity': 0.35, 'stroke-width': 1.2, 'stroke-dasharray': tierRank >= 2 ? '2 6 10 6' : '3 9' }));

  // Alas
  if (type === 'wyrm' || ((type === 'beast' || type === 'golem') && r() < 0.35)) {
    const span = 70 + r() * 18, lift = 30 + r() * 20;
    const wing = el('path', { class: 'ba-wing', d: `M${100 - 28},95 C${f(100 - span * 0.6)},${f(70 - lift)} ${f(100 - span)},${f(60 - lift * 0.5)} ${f(100 - span - 6)},${f(80 - lift * 0.4)} L${f(100 - span + 10)},${f(110 - lift * 0.2)} L${f(100 - span * 0.75)},${f(100 - lift * 0.2)} L${f(100 - span * 0.6)},${f(124 - lift * 0.15)} L${f(100 - span * 0.42)},112 L${100 - 30},128Z`, fill: dark, stroke: mid, 'stroke-width': 1.5, style: 'transform-origin:72px 110px' });
    back.push(...mirror(wing));
  }

  // Tentáculos / patas
  if (type === 'eye' || type === 'specter' || (type === 'slime' && r() < 0.5) || (type === 'beast' && r() < 0.3)) {
    const n = type === 'eye' ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const x0 = 100 - 18 - i * 14, len = 34 + r() * 20, curl = 10 + r() * 14;
      const t = el('path', { class: 'ba-tentacle', d: `M${x0},132 C${x0 - curl},${f(132 + len * 0.4)} ${x0 + curl * 0.6},${f(132 + len * 0.7)} ${f(x0 - curl * 0.8)},${f(132 + len)}`, fill: 'none', stroke: mid, 'stroke-width': f(7 - i * 1.2), 'stroke-linecap': 'round', style: `transform-origin:${x0}px 132px;animation-delay:${-i * 0.6}s` });
      back.push(...mirror(t));
    }
  }

  // Cuernos
  const hornPairs = type === 'eye' || type === 'slime' ? (r() < 0.4 ? 1 : 0) : 1 + Math.floor(r() * (type === 'beast' || type === 'wyrm' ? 2.4 : 1.6));
  for (let i = 0; i < hornPairs; i++) {
    const bx = 100 - 18 - i * 15, by = type === 'specter' ? 62 + i * 6 : 72 + i * 8, len = 26 + r() * 22 - i * 4, bend = (r() - 0.3) * 26;
    const horn = el('path', { d: `M${bx - 6},${by + 6} Q${f(bx - 10 - bend)},${f(by - len * 0.6)} ${f(bx - 4 - bend * 1.4)},${f(by - len)} Q${f(bx + 2 - bend * 0.3)},${f(by - len * 0.45)} ${bx + 7},${by + 4}Z`, fill: `url(#${id}-horn)`, stroke: dark, 'stroke-width': 1 });
    back.push(...mirror(horn));
  }

  // Púas en el lomo (bestias y gólems)
  if ((type === 'beast' || type === 'golem') && r() < 0.6) {
    for (let i = 0; i < 3; i++) {
      const x = 100 - 44 + i * 6, y = 98 - i * 9;
      back.push(...mirror(el('path', { d: `M${x},${y + 8} L${x - 10},${y - 4} L${x + 6},${y}Z`, fill: dark })));
    }
  }

  // Cuerpo
  const body = el('path', { class: 'ba-body', d: bodyPath(type, r), fill: `url(#${id}-body)`, stroke: glow, 'stroke-opacity': 0.35, 'stroke-width': 1.2 });
  // Brillo superior
  const sheen = el('ellipse', { cx: 100, cy: type === 'specter' ? 72 : 84, rx: 26, ry: 10, fill: '#fff', opacity: 0.08 });

  // Marcas / runas en el cuerpo
  if (r() < 0.6) {
    const rx = 100, ry = type === 'specter' ? 120 : 136;
    extras.push(el('path', { d: `M${rx - 10},${ry} L${rx},${ry - 10} L${rx + 10},${ry} L${rx},${ry + 6}Z`, fill: 'none', stroke: glow, 'stroke-width': 1.3, opacity: 0.55, filter: `url(#${id}-glow)` }));
  }

  // Ojos
  const eyes = [];
  const slit = r() < 0.55;
  const eyeY = type === 'specter' ? 92 : type === 'slime' ? 112 : 100;
  const layout = type === 'eye' ? [[100, 100, 28, 20]] : pick(r, [
    [[82, eyeY, 14, 8], [118, eyeY, 14, 8]],
    [[83, eyeY + 2, 12, 7], [117, eyeY + 2, 12, 7], [100, eyeY - 16, 8, 5]],
    [[80, eyeY + 2, 12, 7], [120, eyeY + 2, 12, 7], [89, eyeY - 14, 8, 5], [111, eyeY - 14, 8, 5]],
    [[100, eyeY - 4, 19, 12]],
  ]);
  for (const [x, y, w, hh] of layout) {
    eyes.push(defeated ? deadEye(x, y, w) : eyeShape(x, y, w, hh, iris, slit, id));
    // Ceño fruncido sobre los ojos laterales
    if (type !== 'eye' && x !== 100 && w >= 12) {
      const s2 = x < 100 ? 1 : -1;
      eyes.push(el('path', { d: `M${f(x - s2 * w * 1.1)},${f(y - hh - 6)} L${f(x + s2 * w * 0.9)},${f(y - hh + 1)}`, stroke: dark, 'stroke-width': 4, 'stroke-linecap': 'round' }));
    }
  }

  // Boca
  let mouth = null;
  const mY = type === 'eye' ? 140 : type === 'specter' ? 118 : type === 'slime' ? 132 : 126;
  if (type === 'specter') mouth = el('ellipse', { cx: 100, cy: mY, rx: 10, ry: defeated ? 3 : 8, fill: '#06030b' });
  else if (type === 'golem') mouth = el('path', { d: `M84,${mY} L92,${mY - 3} L100,${mY + 2} L108,${mY - 3} L116,${mY}`, fill: 'none', stroke: iris, 'stroke-width': 2.4, filter: `url(#${id}-glow)`, opacity: defeated ? 0.3 : 1 });
  else if (type !== 'eye' || r() < 0.5) {
    const w = 18 + r() * 8, n = 5 + Math.floor(r() * 3);
    let teethTop = '', teethBot = '';
    for (let i = 0; i < n; i++) {
      const x0 = 100 - w + (2 * w * i) / n, x1 = 100 - w + (2 * w * (i + 1)) / n;
      teethTop += `M${f(x0)},${mY - 4} L${f((x0 + x1) / 2)},${mY + 3} L${f(x1)},${mY - 4}Z `;
      if (i % 2) teethBot += `M${f(x0)},${mY + 7} L${f((x0 + x1) / 2)},${mY + 1} L${f(x1)},${mY + 7}Z `;
    }
    mouth = el('g', { class: 'ba-mouth' },
      el('path', { d: `M${f(100 - w)},${mY - 4} Q100,${mY + 14} ${f(100 + w)},${mY - 4} Q100,${mY + 2} ${f(100 - w)},${mY - 4}Z`, fill: '#09040e' }),
      el('path', { d: teethTop + teethBot, fill: '#f2eef8' }));
  }

  // Heridas: grietas brillantes según la vida perdida
  const wounds = [];
  const lost = 1 - Math.max(0, Math.min(1, hpPct));
  const nCracks = defeated ? 4 : lost > 0.75 ? 3 : lost > 0.45 ? 2 : lost > 0.2 ? 1 : 0;
  const cr = rng((boss.seed >>> 0) ^ 0x9e3779b9);
  for (let i = 0; i < nCracks; i++) {
    let x = 70 + cr() * 60, y = 95 + cr() * 40;
    let d = `M${f(x)},${f(y)}`;
    for (let k = 0; k < 4; k++) { x += (cr() - 0.5) * 16; y += 4 + cr() * 7; d += ` L${f(x)},${f(y)}`; }
    wounds.push(el('path', { d, fill: 'none', stroke: defeated ? '#8a8fa3' : '#ffb08a', 'stroke-width': 1.6, 'stroke-linecap': 'round', filter: `url(#${id}-glow)`, opacity: 0.9 }));
  }

  // Corona para los Monarcas
  if (tier.id === 'monarch') {
    const cy = type === 'specter' ? 52 : 62;
    front.push(el('path', { d: `M76,${cy + 8} L80,${cy - 8} L88,${cy + 2} L94,${cy - 14} L100,${cy} L106,${cy - 14} L112,${cy + 2} L120,${cy - 8} L124,${cy + 8}Z`, fill: '#f5c451', stroke: '#8a5a00', 'stroke-width': 1, filter: `url(#${id}-glow)` }),
      el('circle', { cx: 100, cy: cy + 2, r: 2.6, fill: '#ff3355' }));
  }

  // Partículas
  const motes = [];
  for (let i = 0; i < 6 + tierRank * 2; i++) {
    const a = r() * Math.PI * 2, rad = 60 + r() * 28;
    motes.push(el('circle', { class: 'ba-mote', cx: f(100 + Math.cos(a) * rad), cy: f(105 + Math.sin(a) * rad), r: f(0.8 + r() * 1.8), fill: glow, style: `animation-delay:${f(-r() * 4)}s` }));
  }

  const creature = el('g', { class: 'ba-creature' }, ...back.slice(tierRank >= 1 ? 2 : 1), body, sheen, ...extras, ...wounds, ...eyes, mouth, ...front);
  const svg = el('svg', { viewBox: '0 0 200 200', width: size, height: size, role: 'img', 'aria-label': `${boss.name}` },
    defs, ...back.slice(0, tierRank >= 1 ? 2 : 1), ...motes,
    el('g', { class: 'ba-float' }, el('g', { class: 'ba-breathe' }, creature)),
    el('ellipse', { class: 'ba-shadow', cx: 100, cy: 186, rx: 46, ry: 6, fill: '#000', opacity: 0.45 }));
  const wrap = document.createElement('div');
  wrap.className = `boss-art ${animate && !defeated ? 'is-alive' : ''} ${defeated ? 'is-defeated' : ''} ${lost > 0.75 && !defeated ? 'is-critical' : ''}`;
  wrap.style.setProperty('--glow', glow);
  wrap.dataset.type = type;
  wrap.append(svg);
  return wrap;
}
