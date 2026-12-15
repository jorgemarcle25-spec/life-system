import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, migrate } from '../src/core/model.js';
import * as E from '../src/core/engine.js';
import * as J from '../src/core/journal.js';
import * as R from '../src/core/review.js';
import { addDays } from '../src/core/dates.js';

const T = '2026-12-15'; // martes

test('Diario: guardar, recompensa única, validación y borrado', () => {
  const s = emptyState();
  assert.throws(() => J.saveEntry(s, addDays(T, 1), { mood: 4 }, T), /futuro/);
  assert.throws(() => J.saveEntry(s, T, {}, T), /Escribe algo/);
  let r = J.saveEntry(s, T, { mood: 4 }, T);
  assert.equal(r.xpDelta, 0, 'sólo el ánimo no da XP');
  r = J.saveEntry(s, T, { mood: 4, text: 'Hoy he entrenado y he estudiado.', gratitude: ['Familia', ''], tags: ['#gym'] }, T);
  assert.equal(r.xpDelta, 15);
  assert.deepEqual(s.journal[T].gratitude, ['Familia']);
  assert.deepEqual(s.journal[T].tags, ['gym']);
  r = J.saveEntry(s, T, { mood: 5, text: 'Editado, sigue contando una vez.' }, T);
  assert.equal(r.xpDelta, 0);
  assert.equal(E.totalXp(s), 15);
  J.saveEntry(s, addDays(T, -1), { mood: 3, text: 'Ayer fue normal, nada especial.' }, T);
  const st = J.journalStats(s, T);
  assert.equal(st.current, 2);
  assert.equal(st.moodAvg, 4);
  assert.equal(J.searchJournal(s, 'editado').length, 1);
  J.deleteEntry(s, T);
  assert.equal(E.totalXp(s), 15);
  assert.ok(!s.journal[T]);
});

test('Revisión semanal: semana objetivo, nota, enfoque y recompensa', () => {
  const s = emptyState();
  const prevWeek = '2026-12-07';
  assert.equal(R.reviewTarget(s, T), prevWeek, 'martes → semana anterior');
  assert.equal(R.reviewTarget(s, '2026-12-18'), '2026-12-14', 'viernes → semana actual');
  const t = E.addTask(s, { title: 'X', date: '2026-12-08' });
  E.setComplete(s, t.id, '2026-12-08', true, new Date('2026-12-08T10:00:00'));
  const rep = R.weekReport(s, prevWeek, T);
  assert.equal(rep.sum.rate.rate, 1);
  assert.ok(['A', 'B', 'C', 'D', 'S'].includes(rep.grade));
  assert.throws(() => R.saveReview(s, prevWeek, { rating: 0 }, T), /1 al 10/);
  const r = R.saveReview(s, prevWeek, { wins: 'Constancia', improve: 'Dormir', focus: ['Gym', 'Leer', '', 'Extra', 'Más'], rating: 8 }, T);
  assert.equal(r.xpDelta, 100);
  assert.deepEqual(s.reviews[prevWeek].focus, ['Gym', 'Leer', 'Extra']);
  assert.equal(R.reviewTarget(s, T), null);
  const f = R.currentFocus(s, T);
  assert.equal(f.weekStart, prevWeek);
  R.toggleFocus(s, prevWeek, 1);
  assert.deepEqual(s.reviews[prevWeek].focusDone, [1]);
  assert.equal(R.saveReview(s, prevWeek, { focus: ['Gym'], rating: 9 }, T).xpDelta, 0, 'editar no duplica');
  assert.deepEqual(s.reviews[prevWeek].focusDone, []);
  R.deleteReview(s, prevWeek);
  assert.equal(E.totalXp(s), 50, 'borrar la revisión retira su XP');
});

test('Nota semanal', () => {
  assert.equal(R.weekGrade({ rate: { rate: 1 }, activeDays: 7 }).grade, 'S');
  assert.equal(R.weekGrade({ rate: { rate: 0.3 }, activeDays: 2 }).grade, 'D');
  assert.equal(R.weekGrade({ rate: { rate: null }, activeDays: 6 }).grade, 'A');
});

test('migrate añade diario, revisiones y recordatorios', () => {
  const m = migrate({ settings: { reminders: { enabled: true } } });
  assert.deepEqual(m.journal, {});
  assert.equal(m.settings.reminders.enabled, true);
  assert.equal(m.settings.reminders.before, 10);
  assert.equal(m.settings.progression.reviewXp, 100);
});
