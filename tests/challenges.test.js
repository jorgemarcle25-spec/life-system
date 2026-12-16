import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/core/model.js';
import * as E from '../src/core/engine.js';
import * as C from '../src/core/challenges.js';
import * as Act from '../src/core/activity.js';

const T = '2026-12-15';

test('retos: tres por día, deterministas y sin duplicar tipos', () => {
  const s = emptyState();
  const a = C.dailyChallenges(s, T).map((c) => c.id);
  assert.equal(a.length, 3);
  assert.deepEqual(C.dailyChallenges(s, T).map((c) => c.id), a);
  assert.equal(new Set(a).size, 3);
  for (let i = 0; i < 60; i++) {
    const d = `2027-0${1 + (i % 9)}-${String(1 + (i % 28)).padStart(2, '0')}`;
    const ids = C.dailyChallenges(s, d).map((c) => c.id);
    assert.ok(ids.filter((x) => x.startsWith('missions')).length <= 1);
    assert.ok(!ids.some((x) => x.startsWith('habit')), 'sin hábitos no hay retos de hábitos');
  }
});

test('retos: conceden y retiran XP al cumplir / dejar de cumplir, sin duplicar', () => {
  const s = emptyState();
  // Fijar los retos del día a uno conocido: buscar una fecha con «missions3»
  let day = T;
  for (let i = 0; i < 400 && !C.dailyChallenges(s, day).some((c) => c.id === 'missions3'); i++) day = E.addTask ? `2027-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}` : day;
  assert.ok(C.dailyChallenges(s, day).some((c) => c.id === 'missions3'));
  const ids = [1, 2, 3].map((n) => E.addTask(s, { title: `M${n}`, date: day, difficulty: 'easy' }).id);
  const base = E.totalXp(s);
  const now = new Date(day + 'T09:00:00');
  for (const id of ids.slice(0, 2)) E.setComplete(s, id, day, true, now);
  C.syncChallenges(s, day);
  assert.ok(!s.completions[C.challengeKey(day, 'missions3')]);
  E.setComplete(s, ids[2], day, true, now);
  const r = C.syncChallenges(s, day);
  assert.ok(r && r.awarded.some((a) => a.id === 'missions3'));
  const k = C.challengeKey(day, 'missions3');
  assert.equal(s.completions[k].type, 'challenge');
  // Repetir la sincronización no duplica
  assert.equal(C.syncChallenges(s, day), null);
  // Desmarcar retira el premio
  E.setComplete(s, ids[2], day, false);
  C.syncChallenges(s, day);
  assert.ok(!s.completions[k]);
  assert.equal(E.totalXp(s), base + 2 * s.tasks[0].xp + Object.values(s.completions).filter((c) => c.type === 'challenge').reduce((a, c) => a + c.xp, 0));
  // Los registros de retos no se retiran a mano
  E.setComplete(s, ids[2], day, true, now);
  C.syncChallenges(s, day);
  assert.equal(Act.canRemove(s, s.completions[k]), false);
});

test('retos: los tres cumplidos dan la bonificación y se pueden desactivar', () => {
  const s = emptyState();
  const day = T;
  const st0 = C.challengeStatus(s, day);
  assert.equal(st0.doneCount, 0);
  // Cumplir todo con muchas misiones variadas, difíciles, de prioridad alta, por la mañana y largas
  const cats = s.categories.map((c) => c.id);
  for (let i = 0; i < 6; i++) {
    const t = E.addTask(s, { title: `X${i}`, date: day, difficulty: 'hard', priority: 'high', duration: 30, categoryId: cats[i % 3] });
    E.setComplete(s, t.id, day, true, new Date(day + 'T08:00:00'));
  }
  s.journal[day] = { mood: 4, text: 'hoy ha sido un buen día', gratitude: [] };
  const st = C.challengeStatus(s, day);
  assert.equal(st.allDone, true, JSON.stringify(st.list));
  const r = C.syncChallenges(s, day);
  assert.ok(r.awarded.some((a) => a.id === 'all'));
  assert.equal(s.completions[C.challengeKey(day, 'all')].xp, C.ALL_BONUS);
  const s2 = emptyState();
  s2.settings.challenges = false;
  assert.equal(C.syncChallenges(s2, day), null);
});

import { createStore, memoryStorage } from '../src/core/store.js';
test('store: guardado diferido, flush y aviso de error', async () => {
  const mem = memoryStorage();
  const errors = [];
  const st = createStore(mem, { persistDelay: 30, onError: (m) => errors.push(m) });
  st.commit('a', (s) => { s.player.name = 'Ana'; });
  st.commit('b', (s) => { s.player.name = 'Bea'; });
  assert.equal(mem.getItem('lifesystem.state.v1'), null, 'aún no se ha escrito');
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(JSON.parse(mem.getItem('lifesystem.state.v1')).player.name, 'Bea');
  st.commit('c', (s) => { s.player.name = 'Cris'; });
  st.flush();
  assert.equal(JSON.parse(mem.getItem('lifesystem.state.v1')).player.name, 'Cris');
  // Almacenamiento lleno: el error llega por onError
  mem.setItem = () => { throw new Error('QuotaExceeded'); };
  st.commit('d', (s) => { s.player.name = 'Dani'; });
  st.flush();
  assert.equal(errors.length, 1);
  assert.match(errors[0], /lleno/);
});

test('actividad: recentActivity coincide con ordenar todo', () => {
  const s = emptyState();
  for (let i = 0; i < 40; i++) s.completions['k' + i] = { key: 'k' + i, at: new Date(2026, 0, 1 + ((i * 17) % 40)).toISOString(), xp: 1, hidden: i % 7 === 0 };
  const a = Act.recentActivity(s, 5).recent.map((c) => c.key);
  const b = Act.activityList(s).slice(0, 5).map((c) => c.key);
  assert.deepEqual(a, b);
});
