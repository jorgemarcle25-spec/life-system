import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/core/model.js';
import * as E from '../src/core/engine.js';
import * as A from '../src/core/assistant.js';
import * as Act from '../src/core/activity.js';
import * as G from '../src/core/goals.js';
import * as J from '../src/core/journal.js';
import { addDays } from '../src/core/dates.js';

const T = '2026-12-15'; // martes
const at = (h, m = 0) => new Date(2026, 11, 15, h, m);

test('Lenguaje natural: fecha, hora, duración, dificultad, categoría', () => {
  const s = emptyState();
  let r = A.parseMission('Correr 30 min mañana a las 7:30 difícil', T, s);
  assert.equal(r.input.title, 'Correr');
  assert.equal(r.input.date, addDays(T, 1));
  assert.equal(r.input.time, '07:30');
  assert.equal(r.input.duration, 30);
  assert.equal(r.input.difficulty, 'hard');
  assert.equal(r.input.categoryId, 'cat-health');
  r = A.parseMission('llamar a mamá el viernes a las 8 de la tarde urgente', T, s);
  assert.equal(r.input.title, 'Llamar a mamá');
  assert.equal(r.input.date, '2026-12-18');
  assert.equal(r.input.time, '20:00');
  assert.equal(r.input.priority, 'critical');
  assert.equal(r.input.categoryId, 'cat-social');
  r = A.parseMission('Leer 20 páginas cada día #conoc', T, s);
  assert.equal(r.input.recurrence.type, 'daily');
  assert.equal(r.input.categoryId, 'cat-knowledge');
  assert.equal(r.input.title, 'Leer 20 páginas');
  r = A.parseMission('Estudiar 1h 30 el martes', T, s);
  assert.equal(r.input.duration, 90);
  assert.equal(r.input.date, addDays(T, 7), 'el martes siguiente, no hoy');
  r = A.parseMission('Pagar factura el 3/1', T, s);
  assert.equal(r.input.date, '2027-01-03');
  assert.equal(A.parseMission('  mañana ', T, s), null);
  // Lo propuesto es una misión válida
  E.addTask(s, A.parseMission('Gym 45 min hoy a las 18:00', T, s).input);
  assert.equal(s.tasks[0].time, '18:00');
});

test('Planificar el día: huecos libres, prioridad y sin pisar horas', () => {
  const s = emptyState();
  E.addTask(s, { title: 'Reunión', date: T, time: '10:00', duration: 60 });
  E.addTask(s, { title: 'Baja', date: T, priority: 'low' });
  E.addTask(s, { title: 'Crítica', date: T, priority: 'critical', duration: 90 });
  E.addTask(s, { title: 'Rutina', date: T, recurrence: { type: 'daily', interval: 1 }, type: 'recurring' });
  const { ops } = A.planDay(s, T, { now: at(8, 0) });
  assert.equal(ops.length, 2, 'las recurrentes no se tocan');
  assert.equal(ops[0].title, 'Crítica');
  assert.equal(ops[0].time, '08:15');
  // la crítica (90 min) chocaría con la reunión a las 10 → la baja va después
  assert.equal(ops[1].time, '11:10');
  const n = A.applyOps(s, ops);
  assert.equal(n, 2);
  assert.equal(s.tasks.find((t) => t.title === 'Baja').time, '11:10');
});

test('Sugerencias: atrasadas, aplicar mueve sin tocar la XP', () => {
  const s = emptyState();
  E.addTask(s, { title: 'Vieja', date: addDays(T, -3), priority: 'high' });
  E.addTask(s, { title: 'Otra vieja', date: addDays(T, -2), priority: 'low' });
  const sug = A.analyze(s, T, at(9));
  const o = sug.find((x) => x.id === 'overdue');
  assert.ok(o);
  assert.equal(o.ops.length, 2);
  assert.equal(o.ops[0].to, T, 'la importante va a hoy');
  const xp0 = E.totalXp(s);
  A.applyOps(s, o.ops);
  assert.equal(E.overdueItems(s, T).length, 0);
  assert.equal(E.totalXp(s), xp0);
  assert.ok(!A.analyze(s, T, at(9)).some((x) => x.id === 'overdue'));
});

test('Contexto para la IA: sin diario salvo que se permita', () => {
  const s = emptyState();
  J.saveEntry(s, T, { mood: 4, text: 'Texto privado del diario' }, T);
  assert.ok(!JSON.stringify(A.contextForAI(s, T)).includes('privado'));
  assert.ok(JSON.stringify(A.contextForAI(s, T, { includeJournal: true })).includes('privado'));
});

test('Actividad: ocultar conserva la XP, retirar la devuelve', () => {
  const s = emptyState();
  const g = G.addGoal(s, { name: 'Abdominales', startDate: T, tracking: 'manual', xp: 500 });
  G.completeGoal(s, g.id);
  const key = `goal:${g.id}`;
  assert.equal(Act.canRemove(s, s.completions[key]), false, 'objetivo aún conseguido');
  G.deleteGoal(s, g.id, { keepXp: true });
  assert.equal(E.totalXp(s), 500);
  Act.setHidden(s, key, true);
  assert.equal(Act.activityList(s).length, 0);
  assert.equal(E.totalXp(s), 500);
  assert.equal(Act.canRemove(s, s.completions[key]), true, 'objetivo huérfano');
  Act.removeActivity(s, key);
  assert.equal(E.totalXp(s), 0);
  // Diario: retirar elimina la entrada
  J.saveEntry(s, T, { mood: 3, text: 'Un día tranquilo de estudio.' }, T);
  Act.removeActivity(s, `journal@${T}`);
  assert.equal(E.totalXp(s), 0);
  assert.ok(!s.journal[T]);
});

test('Almacenamiento lleno: los datos tienen prioridad sobre las copias locales', async () => {
  const { createStore } = await import('../src/core/store.js');
  const m = new Map();
  const LIMIT = 60_000;
  const storage = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { const total = [...m].reduce((a, [kk, vv]) => a + (kk === k ? 0 : vv.length), 0) + String(v).length; if (total > LIMIT) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: (k) => m.delete(k),
  };
  const store = createStore(storage);
  store.commit('seed', (s) => { for (let i = 0; i < 40; i++) E.addTask(s, { title: 'Misión ' + i, date: T }); });
  for (let i = 0; i < 5; i++) store.createBackup('manual');
  assert.ok(store.listBackups().length >= 1);
  // Crecer hasta que no quepan datos + copias: el guardado debe seguir funcionando
  store.commit('más', (s) => { for (let i = 0; i < 60; i++) E.addTask(s, { title: 'Otra misión ' + i, date: T }); });
  const saved = JSON.parse(m.get('lifesystem.state.v1'));
  assert.equal(saved.tasks.length, 100, 'los datos se guardaron completos');
  assert.ok(store.usage().total <= LIMIT);
});
