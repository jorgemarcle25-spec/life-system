import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, migrate } from '../src/core/model.js';
import * as E from '../src/core/engine.js';
import { streakBonus, syncStreaks, streakInfo, streakKey } from '../src/core/streaks.js';
import { addQuick, useQuick, updateQuick, deleteQuick, quickUsedOn, quickFromTask } from '../src/core/quick.js';
import { createStore, memoryStorage } from '../src/core/store.js';

const D0 = '2026-03-02';
import { addDays } from '../src/core/dates.js';
const d = (n) => addDays(D0, n);

function fresh() {
  const s = emptyState(new Date('2026-03-02T09:00:00'));
  s.streakSince = D0;
  return s;
}
const add = (s, date, extra = {}) => E.addTask(s, { title: 'M ' + date, date, difficulty: 'easy', ...extra });

test('bonificación de racha: crece, tiene tope y premia hitos', () => {
  assert.equal(streakBonus(1), 0);
  assert.equal(streakBonus(2), 10);
  assert.equal(streakBonus(5), 40);
  assert.equal(streakBonus(7), 60 + 100);
  assert.equal(streakBonus(40), 150);
  assert.equal(streakBonus(30), 150 + 500);
  assert.equal(streakBonus(3, { streakPerDay: 25, streakMax: 40 }), 40);
});

test('días perfectos seguidos dan XP extra y desmarcar la retira', () => {
  const s = fresh();
  const a = add(s, d(0)), b = add(s, d(1)), c = add(s, d(1));
  E.setComplete(s, a.id, d(0));
  let r = syncStreaks(s, d(1));
  assert.equal(r.awarded.length, 0); // día 1: sin bonificación
  E.setComplete(s, b.id, d(1));
  r = syncStreaks(s, d(1));
  assert.equal(r.awarded.length, 0, 'aún falta una misión');
  E.setComplete(s, c.id, d(1));
  r = syncStreaks(s, d(1));
  assert.deepEqual(r.awarded.map((x) => [x.date, x.run, x.xp]), [[d(1), 2, 10]]);
  assert.equal(s.completions[streakKey(d(1))].xp, 10);
  // Repetir no duplica
  r = syncStreaks(s, d(1));
  assert.equal(r.xpDelta, 0);
  const xp = E.totalXp(s);
  E.setComplete(s, c.id, d(1));
  r = syncStreaks(s, d(1));
  assert.equal(r.revoked.length, 1);
  assert.equal(E.totalXp(s), xp - 10 - 25);
});

test('días sin misiones no rompen la racha; un día incompleto sí', () => {
  const s = fresh();
  const ids = [0, 1, 3, 4].map((n) => add(s, d(n)).id);
  ids.forEach((id, i) => E.setComplete(s, id, d([0, 1, 3, 4][i])));
  syncStreaks(s, d(4));
  assert.equal(s.completions[streakKey(d(4))].run, 4, 'el día 2 vacío es neutro');
  assert.equal(streakInfo(s, d(4)).current, 4);
  const miss = add(s, d(5));
  add(s, d(6));
  const info = streakInfo(s, d(6));
  assert.equal(info.current, 0, 'el día 5 incompleto rompe la racha');
  assert.equal(streakInfo(s, d(5)).current, 4, 'hoy pendiente no rompe la racha');
  assert.equal(streakInfo(s, d(5)).nextBonus, streakBonus(5));
  E.setComplete(s, miss.id, d(5));
  syncStreaks(s, d(5));
  assert.equal(streakInfo(s, d(5)).current, 5);
  assert.equal(streakInfo(s, d(5)).todayBonus, streakBonus(5));
});

test('las misiones recurrentes cuentan y las anteriores a streakSince no', () => {
  const s = fresh();
  const r = E.addTask(s, { title: 'Leer', date: addDays(D0, -10), recurrence: { type: 'daily' } });
  E.setComplete(s, r.id, d(0)); E.setComplete(s, r.id, d(1)); E.setComplete(s, r.id, addDays(D0, -1));
  syncStreaks(s, d(1));
  assert.ok(!s.completions[streakKey(addDays(D0, -1))]);
  assert.equal(s.completions[streakKey(d(1))].run, 2);
});

test('el almacén aplica la racha dentro de cada commit y deshacer la quita', () => {
  const store = createStore(memoryStorage(), { afterMutate: (s) => syncStreaks(s, d(1)) });
  store.commit('x', (s) => { s.streakSince = D0; });
  const a = store.commit('a', (s) => add(s, d(0)));
  const b = store.commit('b', (s) => add(s, d(1)));
  store.commit('c', (s) => E.setComplete(s, a.id, d(0)));
  store.commit('c', (s) => E.setComplete(s, b.id, d(1)));
  assert.ok(store.get().completions[streakKey(d(1))]);
  store.undo();
  assert.ok(!store.get().completions[streakKey(d(1))]);
});

test('la bonificación no cuenta como misión en los resúmenes y migrate añade los campos', () => {
  const m = migrate({ tasks: [] });
  assert.deepEqual(m.quickMissions, []);
  assert.match(m.streakSince, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(m.settings.progression.streakPerDay, 10);
});

test('misiones rápidas: crear, usar en un día, contar y editar', () => {
  const s = fresh();
  assert.throws(() => addQuick(s, { title: '' }));
  const q = addQuick(s, { title: 'Gimnasio', type: 'daily', difficulty: 'hard', categoryId: 'cat-health', duration: 60, subtasks: ['Calentar', 'Pesas'] });
  const t = useQuick(s, q.id, d(0));
  assert.equal(t.title, 'Gimnasio');
  assert.equal(t.date, d(0));
  assert.equal(t.xp, 100);
  assert.equal(t.quickId, q.id);
  assert.deepEqual(t.subtasks.map((x) => x.title), ['Calentar', 'Pesas']);
  assert.equal(s.quickMissions[0].uses, 1);
  assert.deepEqual(quickUsedOn(s, d(0)), { [q.id]: 1 });
  updateQuick(s, q.id, { title: 'Gym', xpManual: true, xp: 70 });
  const t2 = useQuick(s, q.id, d(1));
  assert.equal(t2.title, 'Gym'); assert.equal(t2.xp, 70);
  assert.equal(t.title, 'Gimnasio', 'las misiones ya creadas no cambian');
  const q2 = addQuick(s, quickFromTask(t));
  assert.deepEqual(q2.subtasks, ['Calentar', 'Pesas']);
  deleteQuick(s, q.id);
  assert.equal(s.quickMissions.length, 1);
  assert.ok(s.tasks.find((x) => x.id === t.id), 'borrar la rápida no borra misiones');
});
