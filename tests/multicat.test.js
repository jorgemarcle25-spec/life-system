import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/core/model.js';
import * as E from '../src/core/engine.js';

const T = '2026-12-14';

test('una misión con varios atributos da su XP completa a cada uno', () => {
  const s = emptyState();
  const [a, b, c] = s.categories;
  const t = E.addTask(s, { date: T, title: 'Correr leyendo', categoryIds: [a.id, b.id], difficulty: 'normal' });
  assert.deepEqual(t.categoryIds, [a.id, b.id]);
  assert.equal(t.categoryId, a.id);
  E.setComplete(s, t.id, T, true);
  const xp = E.categoryXp(s);
  assert.equal(xp[a.id], t.xp);
  assert.equal(xp[b.id], t.xp);
  assert.equal(xp[c.id] || 0, 0);
  assert.ok(E.matchesFilters(t, false, { categoryId: b.id }));
  assert.ok(!E.matchesFilters(t, false, { categoryId: c.id }));
  E.setComplete(s, t.id, T, false);
  assert.equal(E.categoryXp(s)[b.id], 0);
});

test('las misiones antiguas con un solo categoryId siguen funcionando', () => {
  const s = emptyState();
  const a = s.categories[0];
  const t = E.addTask(s, { date: T, title: 'Antigua', categoryId: a.id });
  assert.deepEqual(t.categoryIds, [a.id]);
  E.setComplete(s, t.id, T, true);
  assert.equal(E.categoryXp(s)[a.id], t.xp);
});

test('borrar un atributo lo quita de las misiones con varios', () => {
  const s = emptyState();
  const [a, b] = s.categories;
  const t = E.addTask(s, { date: T, title: 'Doble', categoryIds: [a.id, b.id] });
  E.setComplete(s, t.id, T, true);
  E.deleteCategory(s, a.id);
  const task = s.tasks.find((x) => x.id === t.id);
  assert.deepEqual(task.categoryIds, [b.id]);
  assert.equal(task.categoryId, b.id);
  assert.equal(E.categoryXp(s)[b.id], t.xp);
});

test('un atributo inexistente no valida', () => {
  const s = emptyState();
  assert.throws(() => E.addTask(s, { date: T, title: 'X', categoryIds: [s.categories[0].id, 'nope'] }));
});

test('eliminar un solo día de una recurrente completada conserva su XP', () => {
  const s = emptyState();
  const t = E.addTask(s, { date: T, title: 'Diaria', type: 'recurring', recurrence: { type: 'daily', interval: 1 } });
  E.setComplete(s, t.id, T, true);
  const before = E.playerSummary(s).total;
  E.deleteTask(s, t.id, 'occurrence', T);
  assert.equal(E.playerSummary(s).total, before);
  assert.equal(E.itemsOn(s, T).length, 0);
});
