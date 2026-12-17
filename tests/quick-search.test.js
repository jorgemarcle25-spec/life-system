import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/core/model.js';
import * as Q from '../src/core/quick.js';
import * as E from '../src/core/engine.js';

test('misiones rápidas: búsqueda sin tildes, por uso, y serie diaria única', () => {
  const s = emptyState();
  Q.addQuick(s, { title: 'Leer 20 páginas' });
  Q.addQuick(s, { title: 'Gimnasio pierna' });
  Q.addQuick(s, { title: 'Lectura de inglés' });
  s.quickMissions[2].uses = 9;
  assert.deepEqual(Q.searchQuick(s, 'le').map((x) => x.title), ['Lectura de inglés', 'Leer 20 páginas']);
  assert.deepEqual(Q.searchQuick(s, 'PAGINAS').map((x) => x.title), ['Leer 20 páginas']);
  assert.deepEqual(Q.searchQuick(s, 'gim pier').map((x) => x.title), ['Gimnasio pierna']);
  assert.equal(Q.searchQuick(s, '').length, 3);
  const id = s.quickMissions[1].id;
  const t = Q.useQuickDaily(s, id, '2026-12-17');
  assert.equal(t.recurrence.type, 'daily');
  assert.ok(E.itemsOn(s, '2027-01-05').some((i) => i.task.id === t.id), 'aparece cualquier día futuro');
  assert.throws(() => Q.useQuickDaily(s, id, '2026-12-18'), /ya se repite/);
  assert.equal(Q.quickUsedOn(s, '2026-12-17')[id], undefined, 'la serie no cuenta como añadida puntual');
});
