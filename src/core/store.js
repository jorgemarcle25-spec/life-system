// Almacén con guardado automático, historial para deshacer y copias de seguridad locales.
import { emptyState, migrate, compactState } from './model.js';

const KEY = 'lifesystem.state.v1';
const BACKUPS_KEY = 'lifesystem.backups.v1';
const MAX_UNDO = 50;
// Memoria máxima del historial de deshacer (caracteres): con muchos datos se guardan menos pasos.
const UNDO_BUDGET = 6_000_000;
const MAX_BACKUPS = 7;
// Presupuesto (en caracteres) para datos + copias: Safari limita localStorage a ~5 MB.
export const STORAGE_BUDGET = 2_400_000;

export function createStore(storage = globalThis.localStorage, { now = () => new Date(), afterMutate = null, persistDelay = 0, onError = null } = {}) {
  let state;
  let saveTimer = null;
  let rev = 0; // aumenta con cada cambio: sirve para cachear cálculos derivados
  const undoStack = [];
  const listeners = new Set();
  let lastError = null;

  try {
    const raw = storage.getItem(KEY);
    state = raw ? migrate(JSON.parse(raw)) : emptyState(now());
  } catch (e) {
    // Datos dañados: no se sobrescriben; se conservan aparte para poder recuperarlos.
    try { storage.setItem(KEY + '.corrupt.' + Date.now(), storage.getItem(KEY)); } catch {}
    state = emptyState(now());
    lastError = 'No se pudieron leer los datos guardados. Se ha creado una copia del archivo dañado.';
  }

  // Guardar los datos siempre tiene prioridad sobre las copias locales:
  // si no cabe, se liberan copias antiguas y se reintenta.
  function persist() {
    const data = serialize();
    try { storage.setItem(KEY, data); return true; } catch {}
    try {
      const list = JSON.parse(storage.getItem(BACKUPS_KEY) || '[]');
      while (list.length) {
        list.pop();
        try { list.length ? storage.setItem(BACKUPS_KEY, JSON.stringify(list)) : storage.removeItem(BACKUPS_KEY); } catch {}
        try { storage.setItem(KEY, data); lastError = 'Espacio casi lleno: se han borrado copias locales antiguas. Exporta tus datos desde Perfil.'; return true; } catch {}
      }
    } catch {}
    lastError = 'No se pudo guardar: el almacenamiento del dispositivo está lleno. Exporta tus datos desde Perfil.';
    return false;
  }

  // Guardado diferido: varios cambios seguidos se escriben una sola vez y la
  // interfaz responde antes. `flush()` fuerza la escritura (al salir de la app).
  function save() {
    if (persistDelay <= 0) return report(persist());
    if (saveTimer) return;
    saveTimer = setTimeout(flush, persistDelay);
  }
  function flush() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    report(persist());
  }
  function report() {
    if (lastError && onError) { const e = lastError; lastError = null; onError(e); }
  }

  // La última serialización se reutiliza como copia para deshacer en el siguiente cambio.
  let cache = { rev: -1, str: '' };
  const serialize = () => {
    if (cache.rev === rev) return cache.str;
    const str = JSON.stringify(compactState(state));
    cache = { rev, str };
    return str;
  };
  let undoSize = 0;
  function pushUndo(label, snapshot) {
    undoStack.push({ label, snapshot });
    undoSize += snapshot.length;
    while (undoStack.length > 1 && (undoStack.length > MAX_UNDO || undoSize > UNDO_BUDGET)) undoSize -= undoStack.shift().snapshot.length;
  }
  function popUndo() {
    const e = undoStack.pop();
    if (e) undoSize -= e.snapshot.length;
    return e;
  }

  const notify = (meta) => { rev++; listeners.forEach((fn) => fn(state, meta)); };

  return {
    get: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    flush,
    rev: () => rev,
    takeError() { const e = lastError; lastError = null; return e; },

    /**
     * Ejecuta una mutación de forma atómica: si `fn` lanza un error, el estado
     * se restaura y no se guarda nada. Cada commit puede deshacerse.
     */
    commit(label, fn) {
      const snapshot = serialize();
      let result;
      let extra;
      try {
        result = fn(state);
        // Reglas derivadas (p. ej. bonificación de racha) dentro del mismo cambio atómico
        if (afterMutate) extra = afterMutate(state, label);
      } catch (e) {
        state = migrate(JSON.parse(snapshot));
        throw e;
      }
      cache.rev = -1;
      pushUndo(label, snapshot);
      save();
      notify({ label, extra });
      return result;
    },

    canUndo: () => undoStack.length > 0,
    undoLabel: () => (undoStack.length ? undoStack[undoStack.length - 1].label : null),
    undo() {
      const entry = popUndo();
      if (!entry) return null;
      state = migrate(JSON.parse(entry.snapshot));
      cache.rev = -1;
      save();
      notify({ label: 'undo', undone: entry.label });
      return entry.label;
    },

    /** Sustituye todo el estado (importación / restauración / borrado). */
    replace(next, label = 'replace') {
      pushUndo(label, serialize());
      state = migrate(next);
      cache.rev = -1;
      flush();
      notify({ label });
    },

    reset() {
      this.replace(emptyState(now()), 'reset');
    },

    // ── Copias de seguridad locales ──
    listBackups() {
      try { return JSON.parse(storage.getItem(BACKUPS_KEY) || '[]'); } catch { return []; }
    },
    createBackup(reason = 'manual') {
      flush();
      const list = this.listBackups();
      const data = serialize();
      list.unshift({ id: String(now().getTime()), at: now().toISOString(), reason, data });
      while (list.length > MAX_BACKUPS) list.pop();
      // Sólo las copias que quepan en el presupuesto junto a los datos (al menos la más reciente).
      while (list.length > 1 && data.length + list.reduce((a, b) => a + b.data.length, 0) > STORAGE_BUDGET) list.pop();
      try { storage.setItem(BACKUPS_KEY, JSON.stringify(list)); return true; } catch {
        // Si no cabe, conserva sólo la más reciente.
        try { storage.setItem(BACKUPS_KEY, JSON.stringify(list.slice(0, 1))); return true; } catch { return false; }
      }
    },
    /** Copia automática una vez al día como máximo. */
    autoBackup() {
      const last = this.listBackups().find((b) => b.reason === 'auto');
      if (!last || now() - new Date(last.at) > 20 * 3600 * 1000) this.createBackup('auto');
    },
    restoreBackup(id) {
      const b = this.listBackups().find((x) => x.id === id);
      if (!b) throw new Error('La copia no existe.');
      this.replace(JSON.parse(b.data), 'restore');
    },
    deleteBackups() { storage.removeItem(BACKUPS_KEY); },
    /** Uso aproximado del almacenamiento local (caracteres). */
    usage() {
      flush();
      const d = (storage.getItem(KEY) || '').length;
      const b = (storage.getItem(BACKUPS_KEY) || '').length;
      return { data: d, backups: b, total: d + b, budget: STORAGE_BUDGET };
    },
  };
}

/** Almacenamiento en memoria (para pruebas). */
export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}
