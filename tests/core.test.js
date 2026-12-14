import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xpForNext, levelInfo, rankFor, goldEarned, totalXpForLevel, validateProgression, DEFAULT_PROGRESSION } from '../src/core/progression.js';
import { occursOn } from '../src/core/recurrence.js';
import { addDays, startOfWeek, monthGrid, isValidISO, addMonths } from '../src/core/dates.js';
import { emptyState, parseImport, validateTask } from '../src/core/model.js';
import * as E from '../src/core/engine.js';
import { createStore, memoryStorage } from '../src/core/store.js';

const T = '2026-12-14'; // lunes

function stateWith(...tasks) {
  const s = emptyState();
  for (const t of tasks) E.addTask(s, { date: T, title: 'Misión', ...t });
  return s;
}

// ── Progresión ──
test('fórmula de XP por nivel: round(200 × nivel^0,65)', () => {
  assert.equal(xpForNext(1), 200);
  assert.equal(xpForNext(2), Math.round(200 * 2 ** 0.65));
  assert.equal(xpForNext(10), Math.round(200 * 10 ** 0.65));
});

test('la XP sobrante se conserva al subir de nivel', () => {
  const info = levelInfo(250);
  assert.equal(info.level, 2);
  assert.equal(info.into, 50);
  const l3 = levelInfo(200 + xpForNext(2) + 7);
  assert.equal(l3.level, 3);
  assert.equal(l3.into, 7);
});

test('sin nivel máximo y totalXpForLevel coherente', () => {
  const xp = totalXpForLevel(250);
  assert.equal(levelInfo(xp).level, 250);
  assert.equal(levelInfo(xp - 1).level, 249);
});

test('rangos por nivel', () => {
  assert.equal(rankFor(1).id, 'E');
  assert.equal(rankFor(9).id, 'E');
  assert.equal(rankFor(10).id, 'D');
  assert.equal(rankFor(34).id, 'C');
  assert.equal(rankFor(35).id, 'B');
  assert.equal(rankFor(74).id, 'A');
  assert.equal(rankFor(99).id, 'S');
  assert.equal(rankFor(149).id, 'SS');
  assert.equal(rankFor(199).id, 'SSS');
  assert.equal(rankFor(5000).id, 'LEGEND');
});

test('Gold: 1 por cada 10 XP acumulando restos', () => {
  assert.equal(goldEarned(25), 2);
  assert.equal(goldEarned(25 + 25), 5);
  assert.equal(goldEarned(9), 0);
});

test('validación de progresión', () => {
  assert.deepEqual(validateProgression(DEFAULT_PROGRESSION), []);
  assert.ok(validateProgression({ ...DEFAULT_PROGRESSION, xpExponent: 0 }).length);
});

// ── Completar sin duplicar XP ──
test('completar suma XP una sola vez aunque se repita la acción', () => {
  const s = stateWith({ difficulty: 'hard' });
  const id = s.tasks[0].id;
  E.setComplete(s, id, T, true);
  E.setComplete(s, id, T, true);
  E.setComplete(s, id, T, true);
  assert.equal(E.totalXp(s), 100);
  assert.equal(Object.keys(s.completions).length, 1);
});

test('desmarcar revierte la XP exacta', () => {
  const s = stateWith({ difficulty: 'normal' }, { difficulty: 'easy' });
  E.setComplete(s, s.tasks[0].id, T);
  E.setComplete(s, s.tasks[1].id, T);
  assert.equal(E.totalXp(s), 75);
  const r = E.setComplete(s, s.tasks[0].id, T);
  assert.equal(r.done, false);
  assert.equal(r.xpDelta, -50);
  assert.equal(E.totalXp(s), 25);
});

test('XP manual sustituye a la automática', () => {
  const s = stateWith({ difficulty: 'easy', xp: 77, xpManual: true });
  assert.equal(s.tasks[0].xp, 77);
  E.setComplete(s, s.tasks[0].id, T);
  assert.equal(E.totalXp(s), 77);
});

test('la XP cuenta para el nivel general y la categoría sin duplicarse', () => {
  const s = stateWith({ difficulty: 'boss', categoryId: 'cat-knowledge' });
  const r = E.setComplete(s, s.tasks[0].id, T);
  assert.equal(E.totalXp(s), 1000);
  assert.equal(E.categoryXp(s)['cat-knowledge'], 1000);
  assert.ok(r.leveledUp);
  assert.equal(r.goldDelta, 100);
});

test('recurrente: cada ocurrencia se completa de forma independiente', () => {
  const s = stateWith({ recurrence: { type: 'daily', interval: 1 } });
  const id = s.tasks[0].id;
  E.setComplete(s, id, T);
  E.setComplete(s, id, addDays(T, 1));
  E.setComplete(s, id, addDays(T, 1), true);
  assert.equal(E.totalXp(s), 100);
  assert.throws(() => E.setComplete(s, id, addDays(T, -1)));
});

test('editar una misión puntual completada sincroniza la XP (sin duplicar)', () => {
  const s = stateWith({ difficulty: 'normal' });
  const id = s.tasks[0].id;
  E.setComplete(s, id, T);
  E.updateTask(s, id, { difficulty: 'very_hard' });
  assert.equal(E.totalXp(s), 200);
  E.updateTask(s, id, { date: addDays(T, 3) });
  assert.equal(E.totalXp(s), 200);
  assert.ok(E.isDone(s, s.tasks[0], addDays(T, 3)));
});

test('editar una recurrente no reescribe la XP ya ganada', () => {
  const s = stateWith({ difficulty: 'normal', recurrence: { type: 'daily', interval: 1 } });
  const id = s.tasks[0].id;
  E.setComplete(s, id, T);
  E.updateTask(s, id, { difficulty: 'hard' });
  E.setComplete(s, id, addDays(T, 1));
  assert.equal(E.totalXp(s), 150);
});

test('eliminar una misión no borra la XP conseguida', () => {
  const s = stateWith({ difficulty: 'normal' });
  E.setComplete(s, s.tasks[0].id, T);
  E.deleteTask(s, s.tasks[0].id);
  assert.equal(s.tasks.length, 0);
  assert.equal(E.totalXp(s), 50);
});

test('validación de formularios', () => {
  const s = emptyState();
  assert.throws(() => E.addTask(s, { title: '  ', date: T }), /nombre/);
  assert.throws(() => E.addTask(s, { title: 'x', date: '2026-02-30' }), /fecha/);
  assert.throws(() => E.addTask(s, { title: 'x', date: T, time: '25:00' }), /hora/);
  assert.throws(() => E.addTask(s, { title: 'x', date: T, due: addDays(T, -1) }), /límite/);
  assert.throws(() => E.addTask(s, { title: 'x', date: T, recurrence: { type: 'weekly', interval: 1, days: [] } }), /día/);
  assert.equal(validateTask({ ...s, title: 'ok', date: T, xp: 10, difficulty: 'easy', type: 'daily', priority: 'low' }).length, 0);
});

// ── Recurrencia y fechas ──
test('recurrencias', () => {
  const base = { date: T, exceptions: [] };
  assert.ok(occursOn({ ...base, recurrence: { type: 'daily', interval: 2 } }, addDays(T, 4)));
  assert.ok(!occursOn({ ...base, recurrence: { type: 'daily', interval: 2 } }, addDays(T, 3)));
  const wk = { ...base, recurrence: { type: 'weekly', interval: 1, days: [1, 3] } };
  assert.ok(occursOn(wk, addDays(T, 2))); // miércoles
  assert.ok(!occursOn(wk, addDays(T, 1)));
  const biweek = { ...base, recurrence: { type: 'weekly', interval: 2, days: [1] } };
  assert.ok(!occursOn(biweek, addDays(T, 7)));
  assert.ok(occursOn(biweek, addDays(T, 14)));
  const m31 = { date: '2026-01-31', exceptions: [], recurrence: { type: 'monthly', interval: 1 } };
  assert.ok(occursOn(m31, '2026-02-28'));
  assert.ok(occursOn(m31, '2026-03-31'));
  assert.ok(!occursOn({ ...base, recurrence: { type: 'daily', interval: 1, until: addDays(T, 2) } }, addDays(T, 3)));
  assert.ok(!occursOn({ ...base, exceptions: [addDays(T, 1)], recurrence: { type: 'daily', interval: 1 } }, addDays(T, 1)));
  assert.ok(occursOn({ ...base, recurrence: { type: 'weekdays' } }, addDays(T, 4)));
  assert.ok(!occursOn({ ...base, recurrence: { type: 'weekdays' } }, addDays(T, 5)));
});

test('fechas', () => {
  assert.equal(startOfWeek('2026-12-20', 1), T);
  assert.equal(startOfWeek('2026-12-20', 0), '2026-12-20');
  assert.ok(isValidISO('2028-02-29'));
  assert.ok(!isValidISO('2027-02-29'));
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(monthGrid('2026-12-01', 1).length, 5);
  assert.equal(addDays('2026-03-28', 2), '2026-03-30'); // cambio de hora europeo
});

// ── Agenda ──
test('mover una misión puntual y una ocurrencia recurrente', () => {
  const s = stateWith({ title: 'A' }, { title: 'R', recurrence: { type: 'daily', interval: 1 } });
  const [a, r] = s.tasks;
  E.moveTask(s, a.id, T, addDays(T, 2));
  assert.equal(E.findTask(s, a.id).date, addDays(T, 2));
  E.moveTask(s, r.id, addDays(T, 1), addDays(T, 3));
  assert.equal(E.itemsOn(s, addDays(T, 1)).length, 0);
  assert.equal(E.itemsOn(s, addDays(T, 3)).length, 2); // recurrente + copia
  E.setComplete(s, r.id, T);
  assert.throws(() => E.moveTask(s, r.id, T, addDays(T, 5)), /Desmarca/);
});

test('traslado automático de atrasadas', () => {
  const s = stateWith({ title: 'vieja', date: addDays(T, -3) }, { title: 'hecha', date: addDays(T, -2) });
  E.setComplete(s, s.tasks[1].id, addDays(T, -2));
  assert.equal(E.overdueItems(s, T).length, 1);
  assert.equal(E.rolloverOverdue(s, T), 1);
  assert.equal(s.tasks[0].date, T);
  assert.equal(s.tasks[0].rolledFrom, addDays(T, -3));
  assert.equal(s.tasks[1].date, addDays(T, -2));
});

test('duplicar semana y plantillas', () => {
  const s = stateWith({ title: 'L', date: T, subtasks: [{ title: 'sub' }] }, { title: 'X', date: addDays(T, 2) }, { title: 'R', recurrence: { type: 'daily', interval: 1 } });
  E.setComplete(s, s.tasks[0].id, T);
  assert.equal(E.duplicateWeek(s, T), 2);
  const next = E.itemsOn(s, addDays(T, 7));
  assert.ok(next.some((i) => i.task.title === 'L' && !i.done));
  const tpl = E.saveWeekTemplate(s, T, 'Semana tipo');
  assert.equal(tpl.items.length, 2);
  assert.equal(E.applyTemplate(s, tpl.id, addDays(T, 21)), 2);
  assert.ok(E.itemsOn(s, addDays(T, 23)).some((i) => i.task.title === 'X'));
});

test('racha', () => {
  const s = stateWith({ title: 'R', date: addDays(T, -5), recurrence: { type: 'daily', interval: 1 } });
  const id = s.tasks[0].id;
  for (const d of [-5, -4, -2, -1]) E.setComplete(s, id, addDays(T, d), true, new Date(addDays(T, d) + 'T10:00:00'));
  const st = E.streak(s, T);
  assert.equal(st.current, 2);
  assert.equal(st.best, 2);
  assert.equal(st.activeToday, false);
});

test('eliminar categoría conserva la XP general', () => {
  const s = stateWith({ categoryId: 'cat-health' });
  E.setComplete(s, s.tasks[0].id, T);
  E.deleteCategory(s, 'cat-health');
  assert.equal(E.totalXp(s), 50);
  assert.equal(s.tasks[0].categoryId, null);
});

// ── Store ──
test('store: guardado automático, persistencia y deshacer', () => {
  const storage = memoryStorage();
  const st = createStore(storage);
  const t = st.commit('add', (s) => E.addTask(s, { title: 'A', date: T }));
  st.commit('complete', (s) => E.setComplete(s, t.id, T));
  assert.equal(E.totalXp(st.get()), 50);
  const reopened = createStore(storage);
  assert.equal(E.totalXp(reopened.get()), 50);
  st.undo();
  assert.equal(E.totalXp(st.get()), 0);
  assert.equal(E.totalXp(createStore(storage).get()), 0);
});

test('store: un commit que falla no deja cambios a medias', () => {
  const st = createStore(memoryStorage());
  assert.throws(() => st.commit('bad', (s) => { s.player.name = 'X'; throw new Error('boom'); }));
  assert.equal(st.get().player.name, 'Jugador');
  assert.equal(st.canUndo(), false);
});

test('exportar / importar JSON', () => {
  const st = createStore(memoryStorage());
  st.commit('add', (s) => E.addTask(s, { title: 'A', date: T }));
  const json = JSON.stringify({ app: 'life-system', data: st.get() });
  const parsed = parseImport(json);
  assert.equal(parsed.tasks[0].title, 'A');
  assert.throws(() => parseImport('{nope'), /JSON/);
  assert.throws(() => parseImport('{"foo":1}'), /LIFE SYSTEM/);
});

test('copias de seguridad y restauración', () => {
  const st = createStore(memoryStorage());
  st.commit('add', (s) => E.addTask(s, { title: 'A', date: T }));
  st.createBackup('manual');
  st.reset();
  assert.equal(st.get().tasks.length, 0);
  st.restoreBackup(st.listBackups()[0].id);
  assert.equal(st.get().tasks.length, 1);
});

test('CSV de estadísticas', () => {
  const s = stateWith({ categoryId: 'cat-knowledge', duration: 30 });
  E.setComplete(s, s.tasks[0].id, T, true, new Date(T + 'T09:00:00'));
  const csv = E.statsCSV(s, T, T).split('\n');
  assert.equal(csv.length, 2);
  assert.match(csv[1], /^2026-12-14;50;1;30;50;/);
});
