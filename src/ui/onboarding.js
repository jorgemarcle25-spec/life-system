// Guía de bienvenida: se muestra una vez y se puede volver a abrir desde Perfil.
import { h, icon, haptic } from './dom.js';

const KEY = 'lifesystem.onboarded.v1';

const SLIDES = [
  { emoji: '⚡', kicker: 'SISTEMA', title: 'Bienvenido al Sistema', text: 'Tu vida es ahora un RPG. Cada misión que cumples te da experiencia, sube tu nivel y mejora tus atributos.', name: true },
  { emoji: '⚔️', kicker: 'MISIONES', title: 'Cumple misiones, gana XP', text: 'Crea misiones con el botón +. Al marcarlas ganas XP y Gold; si te equivocas, desmárcalas y la XP vuelve a su sitio. Las misiones que no haces nunca restan.' },
  { emoji: '🔥', kicker: 'CONSTANCIA', title: 'Rachas y retos diarios', text: 'Completa todas tus misiones del día para encadenar días perfectos con XP extra. Cada día el Sistema te propone 3 retos nuevos con recompensa.' },
  { emoji: '🎯', kicker: 'OBJETIVOS', title: 'Objetivos, hábitos y Bosses', text: 'Cada semana aparece un Boss nuevo: todas tus misiones le quitan vida. También puedes invocar tus propios Bosses y vincularles misiones, además de definir objetivos y hábitos.' },
  { emoji: '✦', kicker: 'ASISTENTE', title: 'El Sistema propone, tú decides', text: 'El botón ✦ de Inicio sugiere cómo organizar tu día y crea misiones escribiendo con naturalidad. Nunca cambia tu agenda sin que pulses «Aplicar».' },
  { emoji: '🔒', kicker: 'PRIVACIDAD', title: 'Todo se queda en tu iPhone', text: 'Sin cuentas, sin anuncios y sin internet. Como tus datos sólo están aquí, guarda de vez en cuando una copia en Archivos o iCloud Drive: el Sistema te lo recordará.' },
];

export function maybeOnboard(ctx) {
  try { if (localStorage.getItem(KEY)) return; } catch { return; }
  setTimeout(() => openOnboarding(ctx), 400);
}

export function openOnboarding(ctx) {
  let i = 0;
  const askName = ctx.state.player.name === 'Jugador';
  const nameInput = h('input', { class: 'input input-lg ob-name', placeholder: 'Tu nombre de jugador', maxlength: '30', value: askName ? '' : ctx.state.player.name, enterkeyhint: 'next' });
  const stage = h('div', { class: 'ob-stage' });
  const dots = h('div', { class: 'ob-dots' }, SLIDES.map(() => h('i')));
  const back = h('button', { class: 'btn btn-ghost', onClick: () => go(i - 1) }, 'Atrás');
  const next = h('button', { class: 'btn btn-primary', onClick: () => (i === SLIDES.length - 1 ? finish() : go(i + 1)) });
  const skip = h('button', { class: 'link-btn ob-skip', onClick: () => finish() }, 'Saltar');
  const root = h('div', { class: 'ob-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Guía de bienvenida' },
    h('div', { class: 'ob-glow' }), skip, stage, dots, h('div', { class: 'ob-nav' }, back, next));

  function paint(dir = 1) {
    const s = SLIDES[i];
    stage.replaceChildren(h('div', { class: 'ob-slide', style: { '--dir': dir } },
      h('div', { class: 'ob-emoji' }, s.emoji),
      h('div', { class: 'ob-kicker' }, h('span', { class: 'sys-dot' }), s.kicker),
      h('h2', { class: 'ob-title' }, s.title),
      h('p', { class: 'ob-text' }, s.text),
      s.name && askName ? nameInput : null));
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
    back.style.visibility = i ? 'visible' : 'hidden';
    next.replaceChildren(i === SLIDES.length - 1 ? 'Empezar' : 'Siguiente', i === SLIDES.length - 1 ? null : icon('chevronR', 16));
  }
  function go(k) {
    if (k < 0 || k >= SLIDES.length) return;
    const dir = k > i ? 1 : -1;
    i = k;
    haptic();
    paint(dir);
  }
  function finish() {
    const v = nameInput.value.trim();
    if (askName && v) ctx.store.commit('Cambiar nombre', (s) => { s.player.name = v.slice(0, 30); });
    try { localStorage.setItem(KEY, new Date().toISOString()); } catch {}
    root.classList.add('closing');
    setTimeout(() => root.remove(), 280);
  }
  // Deslizar con el dedo
  let x0 = null;
  root.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
  });
  root.addEventListener('keydown', (e) => {
    if (e.target === nameInput && e.key === 'Enter') go(i + 1);
    else if (e.key === 'ArrowRight' && e.target !== nameInput) go(i + 1);
    else if (e.key === 'ArrowLeft' && e.target !== nameInput) go(i - 1);
  });
  paint();
  document.body.append(root);
}
