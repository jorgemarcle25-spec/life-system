// Utilidades mínimas de DOM sin dependencias. Todo el texto se inserta con
// textContent; sólo los iconos (constantes del propio código) usan innerHTML.

const SVG_NS = 'http://www.w3.org/2000/svg';

function applyProps(el, props, isSvg) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') isSvg ? el.setAttribute('class', v) : (el.className = v);
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) {
        if (val == null) continue;
        if (prop.startsWith('--')) el.style.setProperty(prop, val);
        else el.style[prop] = val;
      }
    }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' && !isSvg) el.value = v;
    else if (k === 'checked' && !isSvg) el.checked = !!v;
    else if (k === 'trustedHTML') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  applyProps(el, props, false);
  append(el, children);
  return el;
}

export function s(tag, props, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  applyProps(el, props, true);
  append(el, children);
  return el;
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevronL: '<path d="m15 5-7 7 7 7"/>',
  chevronR: '<path d="m9 5 7 7-7 7"/>',
  chevronD: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  filter: '<path d="M3 5h18l-7 8.5V20l-4-2v-4.5z"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  flame: '<path d="M12 22c4 0 7-2.7 7-7 0-4-3-6.5-4-10-2 2-3 3.5-3 6-1-1-2-2-2-4-2.5 2-5 5-5 8 0 4.3 3 7 7 7z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5h4a1.75 1.75 0 0 1 0 3.5h-3a1.75 1.75 0 0 0 0 3.5h4"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  sword: '<path d="M14.5 3.5H20.5V9.5L9 21 3 15z"/><path d="M5 13l6 6M3 21l3-3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3" fill="currentColor"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  faceid: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9v1.5M15 9v1.5M12 9v4h-1M9.5 16a4 4 0 0 0 5 0"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  book: '<path d="M5 4h9a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z"/><path d="M5 16a4 4 0 0 1 4-4h9"/>',
  widget: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 11h6M9 15h6"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M9 20h6M10 17h4"/>',
  shop: '<path d="M4 9h16l-1 11H5z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/>',
};

export function icon(name, size = 20, extraClass = '') {
  return h('span', {
    class: `ic ${extraClass}`,
    'aria-hidden': 'true',
    trustedHTML: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`,
  });
}

export const fmtNum = (n) => Math.round(n).toLocaleString('es-ES');

// ───────────── Vibraciones hápticas ─────────────
let hapticsEnabled = true;
let switchLabel = null;
export const setHaptics = (v) => (hapticsEnabled = v);

/** iOS no expone navigator.vibrate; Safari 18+ produce un toque háptico al activar un <input switch>. */
export function haptic(kind = 'light') {
  if (!hapticsEnabled) return;
  try {
    if (navigator.vibrate) {
      navigator.vibrate(kind === 'success' ? [12, 60, 18] : kind === 'error' ? [30, 40, 30] : kind === 'heavy' ? 25 : 10);
      return;
    }
    if (!switchLabel) {
      switchLabel = h('label', { 'aria-hidden': 'true', style: { position: 'fixed', left: '-9999px', opacity: '0' } }, h('input', { type: 'checkbox', switch: true, tabindex: '-1' }));
      document.body.append(switchLabel);
    }
    switchLabel.click();
    if (kind === 'success' || kind === 'error') setTimeout(() => switchLabel.click(), 90);
  } catch {}
}

// ───────────── Avisos (toasts) ─────────────
let toastHost;
export function toast(message, { action, timeout = 4000, tone = 'default' } = {}) {
  if (!toastHost) { toastHost = h('div', { class: 'toast-host', role: 'status', 'aria-live': 'polite' }); document.body.append(toastHost); }
  toastHost.replaceChildren();
  const el = h('div', { class: `toast toast-${tone}` },
    h('span', { class: 'toast-msg' }, message),
    action && h('button', { class: 'toast-action', onClick: () => { action.fn(); dismiss(); } }, action.label));
  let timer;
  const dismiss = () => { clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  toastHost.append(el);
  timer = setTimeout(dismiss, timeout);
  return dismiss;
}

// ───────────── Hojas inferiores (sheets) ─────────────
const sheetStack = [];

export function openSheet({ title, render, onClose, className = '', actions }) {
  const backdrop = h('div', { class: 'sheet-backdrop' });
  const body = h('div', { class: 'sheet-body' });
  const header = h('div', { class: 'sheet-header' },
    h('div', { class: 'sheet-grabber' }),
    h('div', { class: 'sheet-titlebar' },
      h('h2', { class: 'sheet-title' }, title || ''),
      actions || null,
      h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onClick: () => close() }, icon('close', 20))));
  const panel = h('div', { class: `sheet ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' }, header, body);
  const root = h('div', { class: 'sheet-root' }, backdrop, panel);
  let closed = false;

  function close(result) {
    if (closed) return;
    closed = true;
    root.classList.add('closing');
    const i = sheetStack.indexOf(api);
    if (i >= 0) sheetStack.splice(i, 1);
    setTimeout(() => root.remove(), 260);
    if (!sheetStack.length) document.documentElement.classList.remove('sheet-open');
    onClose && onClose(result);
  }
  const api = { close, body, panel, setTitle: (t) => (header.querySelector('.sheet-title').textContent = t) };

  backdrop.addEventListener('click', () => close());

  // Deslizar hacia abajo para cerrar desde la cabecera.
  let startY = null, dy = 0;
  header.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; startY = e.clientY; dy = 0; panel.style.transition = 'none'; header.setPointerCapture(e.pointerId); });
  header.addEventListener('pointermove', (e) => { if (startY == null) return; dy = Math.max(0, e.clientY - startY); panel.style.transform = `translateY(${dy}px)`; });
  const end = () => { if (startY == null) return; startY = null; panel.style.transition = ''; panel.style.transform = ''; if (dy > 110) close(); };
  header.addEventListener('pointerup', end);
  header.addEventListener('pointercancel', end);

  render(body, api);
  document.body.append(root);
  document.documentElement.classList.add('sheet-open');
  sheetStack.push(api);
  requestAnimationFrame(() => root.classList.add('open'));
  return api;
}

export const closeTopSheet = () => { const top = sheetStack[sheetStack.length - 1]; if (top) { top.close(); return true; } return false; };
export const hasOpenSheet = () => sheetStack.length > 0;

/** Diálogo de confirmación. options: [{ id, label, danger }] → Promise<id | null> */
export function choose({ title, message, options }) {
  return new Promise((resolve) => {
    let picked = null;
    openSheet({
      title,
      className: 'sheet-compact',
      onClose: () => resolve(picked),
      render(body, api) {
        if (message) body.append(h('p', { class: 'dialog-msg' }, message));
        body.append(h('div', { class: 'dialog-actions' },
          options.map((o) => h('button', { class: `btn ${o.danger ? 'btn-danger' : o.primary ? 'btn-primary' : 'btn-ghost'} btn-block`, onClick: () => { picked = o.id; api.close(); } }, o.label)),
          h('button', { class: 'btn btn-ghost btn-block', onClick: () => api.close() }, 'Cancelar')));
      },
    });
  });
}

export async function confirmDialog({ title, message, confirmLabel = 'Confirmar', danger = false }) {
  return (await choose({ title, message, options: [{ id: 'ok', label: confirmLabel, danger, primary: !danger }] })) === 'ok';
}

/** Campo de formulario con etiqueta. */
// Sólo se usa <label> cuando el control es un campo de formulario. Con grupos de
// botones (ánimo, dificultad...) Safari en iPhone reenvía el toque al primer botón
// de la etiqueta y pisa la elección, así que van en un <div role="group">.
const isFormControl = (el) => el instanceof Element && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
export const field = (label, control, hint) => h(isFormControl(control) ? 'label' : 'div', { class: 'field', role: isFormControl(control) ? null : 'group', 'aria-label': isFormControl(control) ? null : (typeof label === 'string' ? label : null) },
  h('span', { class: 'field-label' }, label), control, hint && h('span', { class: 'field-hint' }, hint));

/** Grupo de chips de selección única. */
export function chipGroup(options, value, onChange, { allowNone = false, className = '' } = {}) {
  const wrap = h('div', { class: `chips ${className}`, role: 'radiogroup' });
  const paint = () => wrap.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.value === String(value ?? ''))));
  for (const o of options) {
    const b = h('button', { type: 'button', class: 'chip', role: 'radio', dataset: { value: String(o.id ?? '') }, style: o.color ? { '--chip-color': o.color } : null, onClick: () => {
      value = allowNone && String(value) === String(o.id) ? null : o.id;
      paint();
      haptic();
      onChange(value);
    } }, o.icon ? h('span', { class: 'chip-icon' }, o.icon) : null, o.label);
    wrap.append(b);
  }
  paint();
  return wrap;
}

/** Grupo de chips de selección múltiple (botones conmutables). */
export function multiChipGroup(options, values, onChange, { className = '' } = {}) {
  let sel = [...(values || [])];
  const wrap = h('div', { class: `chips ${className}`, role: 'group' });
  const paint = () => wrap.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(sel.includes(c.dataset.value))));
  for (const o of options) {
    const id = String(o.id);
    wrap.append(h('button', { type: 'button', class: 'chip', dataset: { value: id }, style: o.color ? { '--chip-color': o.color } : null, onClick: () => {
      sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
      paint(); haptic(); onChange([...sel]);
    } }, o.icon ? h('span', { class: 'chip-icon' }, o.icon) : null, o.label));
  }
  paint();
  return wrap;
}

export function download(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const file = new File([blob], filename, { type: mime });
  // Calendario: abrir el archivo directamente para que iOS ofrezca «Añadir todo».
  if (mime === 'text/calendar' && /iPhone|iPad/.test(navigator.userAgent)) {
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank') || (location.href = url);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  // En iPhone, compartir permite guardar en Archivos; si no, descarga directa.
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad/.test(navigator.userAgent)) {
    return navigator.share({ files: [file], title: filename }).catch(() => {});
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pickFile(accept = 'application/json,.json') {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      input.remove();
      resolve(f ? await f.text() : null);
    });
    document.body.append(input);
    input.click();
  });
}
