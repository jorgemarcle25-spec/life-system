// Bloqueo de la app con Face ID / Touch ID (passkey local mediante WebAuthn) y código.
// Es una pantalla de privacidad frente a miradas ajenas: los datos no se cifran.
import { h, icon, openSheet, haptic, toast, choose } from './dom.js';

const KEY = 'lifesystem.lock.v1';
const RELOCK_MS = 60 * 1000;
export const getLock = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const setLock = (v) => (v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  return b64(await crypto.subtle.digest('SHA-256', data));
}

export async function biometricsAvailable() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}

async function createPasskey() {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: rand(32),
    rp: { name: 'LIFE SYSTEM' },
    user: { id: rand(16), name: 'life-system', displayName: 'LIFE SYSTEM' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
    timeout: 60000,
  } });
  return b64(cred.rawId);
}

async function verifyPasskey(credId) {
  await navigator.credentials.get({ publicKey: { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: unb64(credId), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } });
  return true;
}

let locked = false;
/** Muestra la pantalla de bloqueo si está activado. Resuelve al desbloquear. */
export function guard() {
  const lock = getLock();
  if (!lock || !lock.enabled || locked) return Promise.resolve();
  locked = true;
  return new Promise((resolve) => {
    let pin = '';
    let fails = 0;
    let waitUntil = 0;
    const dotsEl = h('div', { class: 'pin-dots' });
    const msg = h('div', { class: 'lock-msg' }, 'Introduce tu código');
    const paintDots = () => dotsEl.replaceChildren(...Array.from({ length: lock.pinLength }, (_, i) => h('i', { class: i < pin.length ? 'on' : '' })));
    const done = () => { haptic('success'); el.classList.add('unlocked'); setTimeout(() => { el.remove(); locked = false; resolve(); }, 550); };
    const tryBio = async () => {
      if (!lock.credId) return;
      try { await verifyPasskey(lock.credId); done(); } catch { msg.textContent = 'No se pudo verificar. Usa tu código.'; }
    };
    const press = async (k) => {
      if (Date.now() < waitUntil) return;
      haptic();
      if (k === 'del') pin = pin.slice(0, -1);
      else if (pin.length < lock.pinLength) pin += k;
      paintDots();
      if (pin.length === lock.pinLength) {
        if ((await hashPin(pin, lock.salt)) === lock.pinHash) return done();
        fails++;
        pin = '';
        haptic('error');
        dotsEl.classList.remove('shake'); void dotsEl.offsetWidth; dotsEl.classList.add('shake');
        if (fails >= 5) { waitUntil = Date.now() + 30000; msg.textContent = 'Demasiados intentos. Espera 30 segundos.'; setTimeout(() => (msg.textContent = 'Introduce tu código'), 30000); }
        else msg.textContent = 'Código incorrecto';
        setTimeout(paintDots, 350);
      }
    };
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', lock.credId ? 'bio' : '', '0', 'del'];
    const el = h('div', { class: 'lock-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'App bloqueada' },
      h('div', { class: 'lock-ring' }, h('div', { class: 'lock-ring-inner' }, icon('shield', 34))),
      h('div', { class: 'lock-title' }, 'LIFE SYSTEM'),
      msg, dotsEl,
      h('div', { class: 'pin-pad' }, keys.map((k) => k === '' ? h('span')
        : h('button', { class: `pin-key ${k === 'bio' || k === 'del' ? 'alt' : ''}`, 'aria-label': k === 'bio' ? 'Desbloquear con Face ID' : k === 'del' ? 'Borrar' : k, onClick: () => (k === 'bio' ? tryBio() : press(k)) },
          k === 'bio' ? icon('faceid', 26) : k === 'del' ? '⌫' : k))),
      h('button', { class: 'link-btn lock-forgot', onClick: () => forgot(lock, () => done()) }, '¿Olvidaste el código?'));
    document.body.append(el);
    paintDots();
    document.addEventListener('keydown', function onKey(e) {
      if (!document.body.contains(el)) return document.removeEventListener('keydown', onKey);
      if (/^[0-9]$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') press('del');
    });
    if (lock.credId) setTimeout(tryBio, 400);
  });
}

async function forgot(lock, onDone) {
  const ok = await choose({ title: 'Quitar el bloqueo', message: 'El bloqueo es una pantalla de privacidad, no cifra tus datos. Si has olvidado el código, puedes quitarlo: tus datos no se borran.', options: [{ id: 'ok', label: 'Quitar el bloqueo', danger: true }] });
  if (!ok) return;
  setLock(null);
  toast('Bloqueo desactivado. Puedes activarlo de nuevo en Perfil.');
  onDone();
}

/** Vuelve a bloquear al regresar tras más de un minuto fuera. */
export function watchRelock() {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > RELOCK_MS) guard();
  });
}

export function openLockSettings(ctx) {
  openSheet({
    title: 'Bloqueo de la app',
    render(body, sheet) {
      const paint = async () => {
        const lock = getLock();
        const bio = await biometricsAvailable();
        if (lock && lock.enabled) {
          body.replaceChildren(h('div', { class: 'form' },
            h('div', { class: 'notice ok' }, icon('shield', 16), ` Bloqueo activado${lock.credId ? ' con Face ID / Touch ID y código' : ' con código'}.`),
            !lock.credId && bio ? h('button', { class: 'btn btn-primary btn-block', onClick: async () => {
              try { lock.credId = await createPasskey(); setLock(lock); toast('Face ID activado'); haptic('success'); paint(); }
              catch { toast('No se pudo activar Face ID', { tone: 'error' }); }
            } }, 'Añadir Face ID / Touch ID') : null,
            h('button', { class: 'btn btn-ghost btn-block', onClick: () => { sheet.close(); guard(); } }, 'Bloquear ahora'),
            h('button', { class: 'btn btn-ghost btn-danger-text btn-block', onClick: async () => {
              const ok = await choose({ title: 'Desactivar bloqueo', options: [{ id: 'ok', label: 'Desactivar', danger: true }] });
              if (!ok) return;
              setLock(null); toast('Bloqueo desactivado'); paint();
            } }, 'Desactivar bloqueo'),
            h('p', { class: 'hint' }, 'La app se bloquea al abrirla y al volver tras más de un minuto fuera. Es una pantalla de privacidad: los datos no se cifran.')));
          return;
        }
        let first = null;
        const input = h('input', { class: 'input input-lg pin-input', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '6', autocomplete: 'off', placeholder: '••••' });
        const label = h('div', { class: 'field-label' }, 'Elige un código de 4 a 6 cifras');
        const err = h('div', { class: 'form-errors' });
        const next = async () => {
          const v = input.value.trim();
          if (!/^[0-9]{4,6}$/.test(v)) { err.textContent = 'El código debe tener entre 4 y 6 cifras.'; err.classList.add('show'); haptic('error'); return; }
          if (first == null) { first = v; input.value = ''; label.textContent = 'Repite el código'; err.classList.remove('show'); input.focus(); return; }
          if (v !== first) { first = null; input.value = ''; label.textContent = 'No coinciden. Elige un código de 4 a 6 cifras'; haptic('error'); return; }
          const salt = b64(rand(16));
          const lockObj = { enabled: true, pinLength: v.length, salt, pinHash: await hashPin(v, salt), credId: null };
          if (bio) { try { lockObj.credId = await createPasskey(); } catch {} }
          setLock(lockObj);
          haptic('success');
          toast(lockObj.credId ? 'Bloqueo con Face ID activado' : 'Bloqueo con código activado');
          paint();
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); });
        body.replaceChildren(h('div', { class: 'form' },
          h('p', { class: 'muted' }, bio ? 'Protege LIFE SYSTEM con Face ID o Touch ID. El código sirve de respaldo.' : 'Protege LIFE SYSTEM con un código. (Face ID no está disponible en este navegador.)'),
          err, label, input,
          h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: next }, 'Continuar')));
        setTimeout(() => input.focus(), 300);
      };
      paint();
    },
  });
}
