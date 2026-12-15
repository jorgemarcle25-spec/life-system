// Diario personal: estado de ánimo, energía, gratitud y texto libre por día.
// Escribir el diario de un día da una pequeña recompensa (una sola vez por día).
import { ledgerChange } from './engine.js';
import { isValidISO, addDays, rangeDays } from './dates.js';

export const MOODS = [
  { v: 1, emoji: '😞', label: 'Muy mal', color: '#ff5d6c' },
  { v: 2, emoji: '😕', label: 'Mal', color: '#ff8a3d' },
  { v: 3, emoji: '😐', label: 'Normal', color: '#f5c451' },
  { v: 4, emoji: '🙂', label: 'Bien', color: '#3ecf8e' },
  { v: 5, emoji: '😄', label: 'Genial', color: '#4f8cff' },
];
export const moodOf = (v) => MOODS.find((m) => m.v === v) || null;
export const journalKey = (date) => `journal@${date}`;

export const PROMPTS = [
  '¿Qué ha sido lo mejor de hoy?',
  '¿Qué has aprendido hoy?',
  '¿Qué te ha costado más y por qué?',
  '¿De qué estás orgulloso hoy?',
  '¿Qué harías diferente mañana?',
  '¿Qué te ha dado energía hoy? ¿Y qué te la ha quitado?',
  '¿Con quién has conectado hoy?',
  'Describe el día en tres palabras.',
  '¿Qué pequeño paso te ha acercado a tus objetivos?',
  '¿Qué te preocupa y qué parte depende de ti?',
];
export const promptFor = (date) => PROMPTS[Math.abs([...date].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) % PROMPTS.length];

function clean(input) {
  const gratitude = (Array.isArray(input.gratitude) ? input.gratitude : []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 5);
  const tags = (Array.isArray(input.tags) ? input.tags : []).map((x) => String(x || '').trim().replace(/^#/, '')).filter(Boolean).slice(0, 10);
  return {
    mood: Number.isInteger(input.mood) && input.mood >= 1 && input.mood <= 5 ? input.mood : null,
    energy: Number.isInteger(input.energy) && input.energy >= 1 && input.energy <= 5 ? input.energy : null,
    text: String(input.text || '').trim(),
    gratitude,
    tags,
  };
}

/** Una entrada cuenta para la recompensa si tiene ánimo y algo escrito. */
export const isRewarded = (e) => !!(e && e.mood && (e.text.length >= 10 || e.gratitude.length));

export function saveEntry(state, date, input, today, now = new Date()) {
  if (!isValidISO(date)) throw new Error('La fecha no es válida.');
  if (date > today) throw new Error('No puedes escribir el diario de un día futuro.');
  const e = clean(input);
  if (e.text.length > 20000) throw new Error('El texto es demasiado largo (máximo 20.000 caracteres).');
  if (!e.mood && !e.text && !e.gratitude.length) throw new Error('Escribe algo o elige cómo te sientes.');
  const prev = state.journal[date];
  state.journal[date] = { ...e, date, createdAt: prev ? prev.createdAt : now.toISOString(), updatedAt: now.toISOString() };
  const key = journalKey(date);
  const xp = state.settings.progression.journalXp ?? 15;
  if (isRewarded(state.journal[date]) && !state.completions[key] && xp > 0) {
    return ledgerChange(state, key, { title: 'Diario', date, day: date, at: now.toISOString(), xp, categoryId: null, minutes: 0, type: 'journal' });
  }
  return { changed: false, xpDelta: 0 };
}

export function deleteEntry(state, date) {
  delete state.journal[date];
  if (state.completions[journalKey(date)]) return ledgerChange(state, journalKey(date), null);
  return { changed: false };
}

export function journalStats(state, today) {
  const dates = Object.keys(state.journal).sort();
  const set = new Set(dates);
  let current = 0;
  let d = set.has(today) ? today : addDays(today, -1);
  while (set.has(d)) { current++; d = addDays(d, -1); }
  let best = 0, run = 0, prev = null;
  for (const x of dates) { run = prev && addDays(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; }
  const last30 = rangeDays(addDays(today, -29), today).map((x) => state.journal[x]).filter((e) => e && e.mood);
  const avg = last30.length ? last30.reduce((a, e) => a + e.mood, 0) / last30.length : null;
  const tags = {};
  for (const e of Object.values(state.journal)) for (const t of e.tags || []) tags[t] = (tags[t] || 0) + 1;
  return { total: dates.length, current, best, moodAvg: avg, moodDays: last30.length, topTags: Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 8) };
}

export function searchJournal(state, q) {
  const s = q.trim().toLowerCase();
  return Object.values(state.journal)
    .filter((e) => !s || e.text.toLowerCase().includes(s) || e.gratitude.some((g) => g.toLowerCase().includes(s)) || (e.tags || []).some((t) => t.toLowerCase().includes(s.replace(/^#/, ''))))
    .sort((a, b) => b.date.localeCompare(a.date));
}
