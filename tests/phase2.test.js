import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, migrate } from '../src/core/model.js';
import { addDays } from '../src/core/dates.js';
import * as E from '../src/core/engine.js';
import * as G from '../src/core/goals.js';
import * as H from '../src/core/habits.js';
import { periodSummary, summaryLines, periodRange, categoryHistory } from '../src/core/stats.js';

const T = '2026-12-14'; // lunes
const at = (iso, h = 10) => new Date(`${iso}T${String(h).padStart(2, '0')}:00:00`);

// ── Objetivos ──
test('objetivo: validación', () => {
  const s = emptyState();
  assert.throws(() => G.addGoal(s, { name: '', startDate: T }), /nombre/);
  assert.throws(() => G.addGoal(s, { name: 'x', startDate: T, targetDate: addDays(T, -1) }), /anterior/);
  assert.throws(() => G.addGoal(s, { name: 'x', startDate: T, tracking: 'quantity', target: 0 }), /cantidad/);
  assert.throws(() => G.addGoal(s, { name: 'x', startDate: T, tracking: 'stages' }), /hito/);
  assert.throws(() => G.addGoal(s, { name: 'x', startDate: T, tracking: 'time' }), /horas/);
});

test('objetivo cuantificable: leer 12 libros', () => {
  const s = emptyState();
  const g = G.addGoal(s, { name: 'Leer 12 libros', startDate: T, tracking: 'quantity', target: 12, unit: 'libros', xp: 500 });
  G.logGoalProgress(s, g.id, { add: 1, note: 'El Quijote' });
  G.logGoalProgress(s, g.id, { add: 2 });
  const p = G.goalProgress(s, G.findGoal(s, g.id));
  assert.equal(p.value, 3);
  assert.equal(p.pct, 0.25);
  assert.equal(p.label, '3 / 12 libros');
  assert.equal(G.findGoal(s, g.id).history.filter((h) => h.kind === 'progress').length, 2);
  assert.throws(() => G.logGoalProgress(s, g.id, { set: -1 }), /válida/);
});

test('objetivo por misiones, tiempo, manual y etapas', () => {
  const s = emptyState();
  const gT = G.addGoal(s, { name: 'Proyecto', startDate: T, tracking: 'tasks' });
  const a = E.addTask(s, { title: 'A', date: T, goalId: gT.id, duration: 60 });
  E.addTask(s, { title: 'B', date: T, goalId: gT.id });
  E.setComplete(s, a.id, T);
  assert.equal(G.goalProgress(s, gT).pct, 0.5);

  const gTime = G.addGoal(s, { name: 'Inglés', startDate: T, tracking: 'time', targetMinutes: 600 });
  E.updateTask(s, a.id, { goalId: gTime.id }); // minutos de la misión cuentan
  G.logGoalProgress(s, gTime.id, { minutes: 120 });
  assert.equal(G.goalProgress(s, G.findGoal(s, gTime.id)).value, 180);

  const gM = G.addGoal(s, { name: 'M', startDate: T, tracking: 'manual' });
  G.logGoalProgress(s, gM.id, { percent: 40 });
  assert.equal(G.goalProgress(s, G.findGoal(s, gM.id)).pct, 0.4);
  assert.throws(() => G.logGoalProgress(s, gM.id, { percent: 140 }));

  const gS = G.addGoal(s, { name: 'Bach', startDate: T, tracking: 'stages', milestones: [{ title: '1º' }, { title: '2º' }] });
  G.toggleMilestone(s, gS.id, G.findGoal(s, gS.id).milestones[0].id);
  assert.equal(G.goalProgress(s, G.findGoal(s, gS.id)).pct, 0.5);
});

test('completar objetivo otorga XP una sola vez y reabrir la revierte', () => {
  const s = emptyState();
  const g = G.addGoal(s, { name: 'Certificación', startDate: T, xp: 800, categoryId: 'cat-knowledge' });
  const r = G.completeGoal(s, g.id, at(T));
  assert.equal(r.xpDelta, 800);
  G.completeGoal(s, g.id, at(T));
  assert.equal(E.totalXp(s), 800);
  assert.equal(E.categoryXp(s)['cat-knowledge'], 800);
  assert.equal(G.goalsCompletedInRange(s, T, T), 1);
  G.updateGoal(s, g.id, { xp: 1000 });
  assert.equal(E.totalXp(s), 1000);
  G.reopenGoal(s, g.id);
  assert.equal(E.totalXp(s), 0);
  assert.equal(G.findGoal(s, g.id).status, 'active');
});

test('eliminar objetivo desvincula misiones y conserva XP', () => {
  const s = emptyState();
  const g = G.addGoal(s, { name: 'G', startDate: T, xp: 100 });
  const t = E.addTask(s, { title: 'A', date: T, goalId: g.id });
  G.completeGoal(s, g.id);
  G.deleteGoal(s, g.id);
  assert.equal(E.findTask(s, t.id).goalId, null);
  assert.equal(E.totalXp(s), 100);
  assert.throws(() => E.addTask(s, { title: 'B', date: T, goalId: g.id }), /objetivo/);
});

// ── Hábitos ──
test('rachas tolerantes: un fallo no rompe, dos seguidos sí', () => {
  assert.deepEqual(H.tolerantStreaks(['hit', 'hit', 'miss', 'hit', 'hit']), { current: 4, best: 4 });
  assert.deepEqual(H.tolerantStreaks(['hit', 'hit', 'hit', 'miss', 'miss', 'hit']), { current: 1, best: 3 });
  assert.deepEqual(H.tolerantStreaks(['hit', 'skip', 'skip', 'hit']), { current: 2, best: 2 });
});

test('hábito diario: registro, XP única, descansos y estadísticas', () => {
  const s = emptyState();
  const h = H.addHabit(s, { name: 'Meditar', startDate: addDays(T, -6), difficulty: 'easy', categoryId: 'cat-health' });
  const now = at(T, 20);
  for (const d of [-6, -5, -4, -2, -1, 0]) H.toggleHabit(s, h.id, addDays(T, d), now);
  assert.equal(E.totalXp(s), 25 * 6);
  H.toggleHabit(s, h.id, T, now); // desmarcar
  H.toggleHabit(s, h.id, T, now); // volver a marcar
  assert.equal(E.totalXp(s), 25 * 6);
  assert.throws(() => H.toggleHabit(s, h.id, addDays(T, 1), now), /futuros/);
  let st = H.habitStats(s, H.findHabit(s, h.id), T);
  assert.equal(st.current, 6); // el fallo de -3 se perdona
  assert.equal(st.consistency, 6 / 7);
  H.setRestDay(s, h.id, addDays(T, -3), true);
  st = H.habitStats(s, H.findHabit(s, h.id), T);
  assert.equal(st.consistency, 1);
  assert.equal(H.dayStatus(s, H.findHabit(s, h.id), addDays(T, -3), T), 'rest');
  assert.throws(() => H.setRestDay(s, h.id, T, true), /completado/);
});

test('hábito en días concretos sólo cuenta esos días', () => {
  const s = emptyState();
  const h = H.addHabit(s, { name: 'Gimnasio', startDate: addDays(T, -7), frequency: { type: 'days', days: [1, 3, 5] } });
  assert.ok(H.isScheduled(h, T));
  assert.ok(!H.isScheduled(h, addDays(T, 1)));
  assert.equal(H.dayStatus(s, h, addDays(T, -6), T), 'off'); // martes
  assert.equal(H.habitsForDay(s, addDays(T, 1), T).length, 0);
  assert.throws(() => H.addHabit(s, { name: 'x', startDate: T, frequency: { type: 'days', days: [] } }), /día/);
});

test('hábito semanal: veces por semana', () => {
  const s = emptyState();
  const h = H.addHabit(s, { name: 'Correr', startDate: addDays(T, -14), frequency: { type: 'weekly', times: 2 } });
  for (const d of [-14, -12, -7, -5, 0]) H.toggleHabit(s, h.id, addDays(T, d), at(T));
  const st = H.habitStats(s, H.findHabit(s, h.id), T);
  assert.equal(st.unit, 'semanas');
  assert.equal(st.current, 2);
  assert.equal(st.thisWeek, 1);
  assert.equal(st.consistency, 1);
});

// ── Resúmenes ──
test('resúmenes de periodo y frases', () => {
  const s = emptyState();
  const t = E.addTask(s, { title: 'A', date: T, categoryId: 'cat-knowledge', duration: 30 });
  E.setComplete(s, t.id, T, true, at(T));
  const prev = E.addTask(s, { title: 'P', date: addDays(T, -7), difficulty: 'hard' });
  E.setComplete(s, prev.id, addDays(T, -7), true, at(addDays(T, -7)));
  const sum = periodSummary(s, 'week', T, T);
  assert.equal(sum.xp, 50);
  assert.equal(sum.xpPrev, 100);
  assert.equal(sum.top.id, 'cat-knowledge');
  const lines = summaryLines(sum, s).join(' ');
  assert.match(lines, /50 XP/);
  assert.match(lines, /tendencia/);
  assert.deepEqual(periodRange('month', '2026-02-10'), { from: '2026-02-01', to: '2026-02-28', prevFrom: '2026-01-01', prevTo: '2026-01-31' });
  const hist = categoryHistory(s, 'cat-knowledge', T);
  assert.equal(hist.series.at(-1).xp, 50);
  assert.equal(hist.minutes, 30);
});

test('migración añade objetivos y hábitos a datos de la fase 1', () => {
  const old = emptyState();
  delete old.goals; delete old.habits;
  const s = migrate(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(s.goals, []);
  assert.deepEqual(s.habits, []);
});
