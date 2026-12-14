// Gráficos SVG ligeros con información al tocar/pasar el ratón.
import { h, s, fmtNum } from './dom.js';

function withTooltip(svg, wrapClass = '') {
  const tip = h('div', { class: 'chart-tip', role: 'status' });
  const wrap = h('div', { class: `chart ${wrapClass}` }, svg, tip);
  const show = (target, text, x, y) => {
    tip.textContent = text;
    tip.classList.add('show');
    const wr = wrap.getBoundingClientRect();
    const left = Math.max(8, Math.min(wr.width - 8, x - wr.left));
    tip.style.left = `${left}px`;
    tip.style.top = `${y - wr.top}px`;
    wrap.querySelectorAll('.is-hot').forEach((n) => n.classList.remove('is-hot'));
    target.classList.add('is-hot');
  };
  const hide = () => { tip.classList.remove('show'); wrap.querySelectorAll('.is-hot').forEach((n) => n.classList.remove('is-hot')); };
  wrap.addEventListener('pointerover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) return;
    const r = t.getBoundingClientRect();
    show(t, t.dataset.tip, r.left + r.width / 2, r.top);
  });
  wrap.addEventListener('pointerleave', hide);
  return wrap;
}

/** Barras verticales. data: [{ label, value, tip }] */
export function barChart(data, { height = 150, unit = 'XP', showEvery = 1, highlightLast = false } = {}) {
  const W = 320, H = height, padB = 20, padT = 10;
  const max = Math.max(1, ...data.map((d) => d.value));
  const n = data.length;
  const slot = W / n;
  const bw = Math.max(2, Math.min(22, slot - 2));
  const plotH = H - padB - padT;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', preserveAspectRatio: 'none', role: 'img', 'aria-label': `Gráfico de barras de ${unit}` });
  // Rejilla recesiva
  for (const f of [0.5, 1]) svg.append(s('line', { x1: 0, x2: W, y1: padT + plotH * (1 - f), y2: padT + plotH * (1 - f), class: 'grid' }));
  svg.append(s('line', { x1: 0, x2: W, y1: padT + plotH, y2: padT + plotH, class: 'axis' }));
  data.forEach((d, i) => {
    const x = i * slot + (slot - bw) / 2;
    const bh = d.value > 0 ? Math.max(3, (d.value / max) * plotH) : 0;
    const y = padT + plotH - bh;
    const r = Math.min(4, bw / 2, bh);
    if (bh > 0) {
      // Extremo de datos redondeado, anclado a la línea base
      svg.append(s('path', { class: `bar ${highlightLast && i === n - 1 ? 'bar-hi' : ''}`, d: `M${x},${y + bh}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${y + bh}Z` }));
    }
    // Zona táctil mayor que la marca
    svg.append(s('rect', { x: i * slot, y: padT, width: slot, height: plotH, class: 'hit', dataset: { tip: d.tip || `${d.label}: ${fmtNum(d.value)} ${unit}` } }));
    if (i % showEvery === 0) svg.append(s('text', { x: x + bw / 2, y: H - 5, class: 'tick', 'text-anchor': 'middle' }, d.label));
  });
  const wrap = withTooltip(svg);
  wrap.prepend(h('div', { class: 'chart-max' }, `máx ${fmtNum(max)} ${unit}`));
  return wrap;
}

/** Línea simple (una serie). points: [{ label, value, tip }] */
export function lineChart(points, { height = 140, unit = '' } = {}) {
  const W = 320, H = height, padB = 20, padT = 12, padX = 6;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const plotH = H - padB - padT;
  const x = (i) => padX + (i / Math.max(1, points.length - 1)) * (W - padX * 2);
  const y = (v) => padT + plotH - ((v - min) / span) * plotH;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Gráfico de evolución' });
  svg.append(s('line', { x1: 0, x2: W, y1: padT + plotH, y2: padT + plotH, class: 'axis' }));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  svg.append(s('path', { d: `${d}L${x(points.length - 1)},${padT + plotH}L${x(0)},${padT + plotH}Z`, class: 'area' }));
  svg.append(s('path', { d, class: 'line', 'vector-effect': 'non-scaling-stroke' }));
  const last = points.length - 1;
  svg.append(s('circle', { cx: x(last), cy: y(points[last].value), r: 3.5, class: 'line-end' }));
  const step = Math.max(1, Math.ceil(points.length / 6));
  points.forEach((p, i) => {
    const w = (W - padX * 2) / Math.max(1, points.length - 1);
    svg.append(s('rect', { x: x(i) - w / 2, y: padT, width: w, height: plotH, class: 'hit', dataset: { tip: p.tip || `${p.label}: ${fmtNum(p.value)} ${unit}` } }));
    if (i % step === 0 || i === last) svg.append(s('text', { x: x(i), y: H - 5, class: 'tick', 'text-anchor': i === 0 ? 'start' : i === last ? 'end' : 'middle' }, p.label));
  });
  return withTooltip(svg);
}

/** Gráfico radial de atributos. items: [{ label, icon, value, color, tip }] (value = nivel) */
export function radarChart(items, { size = 280 } = {}) {
  const n = items.length;
  const C = size / 2, R = size / 2 - 42;
  const max = Math.max(5, ...items.map((i) => i.value));
  const pt = (i, f) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [C + Math.cos(a) * R * f, C + Math.sin(a) * R * f];
  };
  const svg = s('svg', { viewBox: `0 0 ${size} ${size}`, class: 'radar-svg', role: 'img', 'aria-label': 'Gráfico radial de atributos' });
  if (n < 3) {
    svg.append(s('text', { x: C, y: C, 'text-anchor': 'middle', class: 'tick' }, 'Se necesitan 3 categorías o más'));
    return withTooltip(svg, 'chart-radar');
  }
  for (const f of [0.25, 0.5, 0.75, 1]) svg.append(s('polygon', { class: 'radar-ring', points: items.map((_, i) => pt(i, f).join(',')).join(' ') }));
  items.forEach((_, i) => { const [x2, y2] = pt(i, 1); svg.append(s('line', { x1: C, y1: C, x2, y2, class: 'radar-spoke' })); });
  const poly = items.map((it, i) => pt(i, Math.max(0.04, it.value / max)).join(',')).join(' ');
  svg.append(s('polygon', { class: 'radar-area', points: poly }));
  items.forEach((it, i) => {
    const [px, py] = pt(i, Math.max(0.04, it.value / max));
    svg.append(s('circle', { cx: px, cy: py, r: 4, class: 'radar-dot', style: `fill:${it.color}` }));
    svg.append(s('circle', { cx: px, cy: py, r: 16, class: 'hit', dataset: { tip: it.tip } }));
    const [lx, ly] = pt(i, 1.2);
    svg.append(s('text', { x: lx, y: ly, class: 'radar-label', 'text-anchor': Math.abs(lx - C) < 8 ? 'middle' : lx < C ? 'end' : 'start', 'dominant-baseline': 'middle' }, `${it.icon} ${it.value}`));
  });
  return withTooltip(svg, 'chart-radar');
}

/** Calendario de actividad tipo GitHub. counts: { 'YYYY-MM-DD': n }, days: lista de fechas ordenada (múltiplo de 7, empieza en lunes) */
export function heatmap(days, counts, { fmt = (d) => d } = {}) {
  const weeks = Math.ceil(days.length / 7);
  const cell = 11, gap = 3;
  const W = weeks * (cell + gap), H = 7 * (cell + gap);
  const max = Math.max(1, ...days.map((d) => counts[d] || 0));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'heat-svg', role: 'img', 'aria-label': 'Calendario de actividad' });
  days.forEach((d, i) => {
    const c = counts[d] || 0;
    const level = c === 0 ? 0 : Math.min(4, Math.ceil((c / max) * 4));
    svg.append(s('rect', { x: Math.floor(i / 7) * (cell + gap), y: (i % 7) * (cell + gap), width: cell, height: cell, rx: 2.5, class: `heat heat-${level}`,
      dataset: { tip: `${fmt(d)}: ${c} ${c === 1 ? 'misión' : 'misiones'}` } }));
  });
  const wrap = withTooltip(svg, 'chart-heat');
  wrap.append(h('div', { class: 'heat-legend' }, 'Menos', [0, 1, 2, 3, 4].map((l) => h('i', { class: `heat-sw heat-${l}` })), 'Más'));
  return wrap;
}

/** Barras horizontales con etiqueta directa. rows: [{ label, value, color, display }] */
export function hBars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h('div', { class: 'hbars' }, rows.map((r) => h('div', { class: 'hbar-row' },
    h('div', { class: 'hbar-label' }, r.label),
    h('div', { class: 'hbar-track' }, h('div', { class: 'hbar-fill', style: { width: `${(r.value / max) * 100}%`, background: r.color || 'var(--accent)' } })),
    h('div', { class: 'hbar-value' }, r.display ?? fmtNum(r.value)))));
}
