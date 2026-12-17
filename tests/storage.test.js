import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, compactState, migrate } from '../src/core/model.js';
import * as E from '../src/core/engine.js';
import { createStore, memoryStorage } from '../src/core/store.js';

const T = '2026-12-14';

function sample() {
  const s = emptyState();
  const [a, b] = s.categories;
  const t1 = E.addTask(s, { date: T, title: 'Doble', categoryIds: [a.id, b.id], notes: 'n', subtasks: [{ title: 'x' }] });
  const t2 = E.addTask(s, { date: T, title: 'Diaria', type: 'recurring', recurrence: { type: 'daily', interval: 1 } });
  E.addTask(s, { date: T, title: 'Simple' });
  E.setComplete(s, t1.id, T, true);
  E.setComplete(s, t2.id, T, true);
  return s;
}

test('el guardado compacto ocupa menos y se recupera idéntico', () => {
  const s = sample();
  const full = JSON.stringify(s), compact = JSON.stringify(compactState(s));
  assert.ok(compact.length < full.length * 0.8, `${compact.length} vs ${full.length}`);
  const back = migrate(JSON.parse(compact));
  assert.deepStrictEqual(back.tasks, s.tasks);
  assert.deepStrictEqual(back.completions, s.completions);
  assert.deepStrictEqual(E.categoryXp(back), E.categoryXp(s));
});

test('el almacén guarda compacto y deshacer restaura el estado completo', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  store.commit('a', (s) => E.addTask(s, { date: T, title: 'Una' }));
  const raw = JSON.parse(storage.getItem('lifesystem.state.v1'));
  assert.equal(raw.tasks[0].description, undefined);
  const t = store.get().tasks[0];
  store.commit('b', (s) => E.setComplete(s, t.id, T, true));
  assert.equal(store.undo(), 'b');
  assert.deepStrictEqual(store.get().tasks[0], t);
  assert.equal(Object.keys(store.get().completions).length, 0);
  const again = createStore(storage);
  assert.deepStrictEqual(again.get().tasks[0], t);
});
