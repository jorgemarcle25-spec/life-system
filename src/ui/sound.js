// Efectos de sonido sintetizados con Web Audio: sin archivos, sin red, muy ligeros.
// En iPhone respetan el modo silencio y suenan sólo tras la primera interacción.
let enabled = true;
let ac = null;
let master = null;

export function setSounds(on) { enabled = !!on; }
export const soundsEnabled = () => enabled;

function ctx() {
  if (ac) return ac;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ac = new AC();
  master = ac.createGain();
  master.gain.value = 0.22;
  master.connect(ac.destination);
  return ac;
}

/** iOS exige crear/reanudar el audio dentro de un gesto del usuario. */
export function unlockAudio() {
  const handler = () => {
    if (!enabled) return;
    const a = ctx();
    if (a && a.state === 'suspended') a.resume().catch(() => {});
  };
  ['pointerdown', 'touchend', 'keydown'].forEach((ev) => document.addEventListener(ev, handler, { passive: true }));
}

function tone(freq, start, dur, { type = 'sine', vol = 1, slide = 0 } = {}) {
  const a = ac;
  const o = a.createOscillator();
  const g = a.createGain();
  const t0 = a.currentTime + start;
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

const SOUNDS = {
  // Misión completada: dos notas ascendentes, brillantes
  complete: () => { tone(880, 0, 0.12, { type: 'triangle', vol: 0.7 }); tone(1318.5, 0.07, 0.22, { type: 'triangle', vol: 0.6 }); },
  // Moneda / compra
  coin: () => { tone(987.8, 0, 0.08, { type: 'square', vol: 0.25 }); tone(1318.5, 0.07, 0.25, { type: 'square', vol: 0.25 }); },
  // Reto cumplido: tres notas
  challenge: () => [659.3, 880, 1174.7].forEach((f, i) => tone(f, i * 0.08, 0.2, { type: 'triangle', vol: 0.55 })),
  // Subida de nivel: arpegio y acorde final
  level: () => {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.25, { type: 'triangle', vol: 0.6 }));
    [1046.5, 1318.5, 1568].forEach((f) => tone(f, 0.4, 0.7, { type: 'sine', vol: 0.35 }));
  },
  // Ascenso de rango: más grave y épico
  rank: () => {
    [261.6, 392, 523.3].forEach((f, i) => tone(f, i * 0.14, 0.5, { type: 'sawtooth', vol: 0.18 }));
    [523.3, 659.3, 784, 1046.5].forEach((f) => tone(f, 0.45, 1.1, { type: 'triangle', vol: 0.3 }));
  },
  // Logro desbloqueado
  achievement: () => { tone(784, 0, 0.15, { type: 'triangle', vol: 0.5 }); tone(1174.7, 0.1, 0.18, { type: 'triangle', vol: 0.5 }); tone(1568, 0.2, 0.4, { type: 'sine', vol: 0.4 }); },
  // Golpe a un Boss
  hit: () => { tone(180, 0, 0.18, { type: 'sawtooth', vol: 0.35, slide: 0.5 }); tone(90, 0.02, 0.25, { type: 'sine', vol: 0.6, slide: 0.6 }); },
};

export function sfx(name) {
  if (!enabled || !SOUNDS[name]) return;
  try {
    const a = ctx();
    if (!a) return;
    if (a.state === 'suspended') a.resume().catch(() => {});
    SOUNDS[name]();
  } catch {}
}
