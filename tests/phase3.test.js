import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, migrate } from '../src/core/model.js';
import * as E from '../src/core/engine.js';
import * as G from '../src/core/goals.js';
import * as B from '../src/core/bosses.js';
import * as S from '../src/core/shop.js';
import { syncAchievements, achievementList, achievementStats, ACHIEVEMENTS } from '../src/core/achievements.js';

const T = '2026-12-15';
const at = (h = 10) => new Date(`${T}T${String(h).padStart(2, '0')}:00:00`);

test('Boss: las misiones vinculadas le quitan vida y el golpe final da la recompensa', () => {
  const s = emptyState();
  assert.throws(() => B.addBoss(s, { name: '' }), /nombre/);
  const b = B.addBoss(s, { name: 'Dragón del Examen', tier: 'elite', categoryId: 'cat-knowledge' });
  assert.equal(b.xp, 500);
  let st = B.bossStatus(s, b);
  assert.equal(st.hp, 1000);
  assert.equal(st.ready, false, 'sin misiones no se puede derrotar');
  const t1 = E.addTask(s, { title: 'Tema 1', date: T, difficulty: 'normal', bossId: b.id });
  const t2 = E.addTask(s, { title: 'Tema 2', date: T, difficulty: 'hard', bossId: b.id });
  assert.throws(() => E.addTask(s, { title: 'x', date: T, bossId: 'nope' }), /Boss/);
  E.setComplete(s, t1.id, T, true, at());
  st = B.bossStatus(s, b);
  assert.equal(Math.round(st.pct * 150), 50);
  assert.equal(st.hp, Math.round(1000 * (100 / 150)));
  assert.equal(st.hits.length, 1);
  assert.throws(() => B.defeatBoss(s, b.id), /quedan/);
  E.setComplete(s, t2.id, T, true, at());
  assert.ok(B.bossStatus(s, b).ready);
  const xp = E.totalXp(s);
  const r = B.defeatBoss(s, b.id, at(12));
  assert.equal(r.xpDelta, 500);
  assert.equal(E.totalXp(s), xp + 500);
  assert.throws(() => B.defeatBoss(s, b.id), /ya ha sido/);
  B.reviveBoss(s, b.id);
  assert.equal(E.totalXp(s), xp);
  B.defeatBoss(s, b.id, at(12));
  B.deleteBoss(s, b.id);
  assert.equal(s.tasks.find((t) => t.id === t1.id).bossId, null);
  assert.equal(E.totalXp(s), xp + 500, 'la XP ganada se conserva');
});

test('Boss nacido de un objetivo: el avance del objetivo es el daño', () => {
  const s = emptyState();
  const g = G.addGoal(s, { name: 'Ahorrar', startDate: T, tracking: 'quantity', target: 1000, unit: '€' });
  const b = B.bossFromGoal(s, g.id, 'calamity');
  assert.throws(() => B.bossFromGoal(s, g.id), /ya tiene/);
  G.logGoalProgress(s, g.id, { add: 250 });
  assert.equal(B.bossStatus(s, b).hp, 3750);
  G.logGoalProgress(s, g.id, { set: 1000 });
  assert.ok(B.bossStatus(s, b).ready);
  B.defeatBoss(s, b.id);
  assert.equal(s.completions[B.bossKey(b.id)].type, 'bossWin');
});

test('Tienda: comprar gasta Gold, no deja ir a negativo y respeta las únicas', () => {
  const s = emptyState();
  assert.throws(() => S.addReward(s, { name: 'x', cost: 0 }), /precio/);
  const r = S.addReward(s, { name: 'Pizza', cost: 30 });
  const once = S.addReward(s, { name: 'Viaje', cost: 10, repeatable: false });
  assert.throws(() => S.buyReward(s, r.id), /faltan 30/);
  const t = E.addTask(s, { title: 'Boss', date: T, difficulty: 'boss' });
  E.setComplete(s, t.id, T, true, at());
  assert.equal(E.playerSummary(s).gold, 100);
  S.buyReward(s, r.id);
  S.buyReward(s, once.id);
  assert.throws(() => S.buyReward(s, once.id), /Ya la has/);
  assert.equal(E.playerSummary(s).gold, 60);
  const p = s.purchases[0];
  S.toggleUsed(s, p.id);
  assert.ok(s.purchases[0].used);
  S.deleteReward(s, r.id);
  assert.equal(s.purchases.length, 2, 'las compras se conservan');
  assert.equal(E.playerSummary(s).gold, 60);
});

test('Gold heredado (goldSpent) sigue contando', () => {
  const m = migrate({ goldSpent: 5, tasks: [] });
  assert.equal(E.playerSummary(m).gold, -5);
  assert.deepEqual(m.bosses, []);
  assert.deepEqual(m.achievements, {});
});

test('Logros: se desbloquean una vez, dan Gold y son permanentes', () => {
  const s = emptyState();
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length, 'ids únicos');
  assert.deepEqual(syncAchievements(s, T), []);
  const t = E.addTask(s, { title: 'Madrugar', date: T, difficulty: 'normal', categoryId: 'cat-health' });
  E.setComplete(s, t.id, T, true, at(6));
  const fresh = syncAchievements(s, T, at(6)).map((a) => a.id).sort();
  assert.deepEqual(fresh, ['early_bird', 'first_mission']);
  assert.equal(E.playerSummary(s).gold, 5 + 10 + 25);
  assert.deepEqual(syncAchievements(s, T), [], 'no se repiten');
  E.setComplete(s, t.id, T, false);
  syncAchievements(s, T);
  assert.ok(s.achievements.first_mission, 'desmarcar no retira el logro');
  const list = achievementList(s, T);
  const m10 = list.find((a) => a.id === 'missions_10');
  assert.equal(m10.target, 10);
  assert.equal(m10.unlocked, null);
});

test('Logros: estadísticas de niveles, rachas y Bosses', () => {
  const s = emptyState();
  const b = B.addBoss(s, { name: 'Rey', tier: 'monarch' });
  const t = E.addTask(s, { title: 'Golpe', date: T, bossId: b.id, type: 'boss', difficulty: 'boss' });
  E.setComplete(s, t.id, T, true, at());
  B.defeatBoss(s, b.id, at());
  const st = achievementStats(s, T);
  assert.equal(st.bossesDefeated, 1);
  assert.equal(st.monarchsDefeated, 1);
  assert.equal(st.bossMissions, 1);
  const ids = syncAchievements(s, T).map((a) => a.id);
  assert.ok(ids.includes('monarch') && ids.includes('boss_1') && ids.includes('boss_mission'));
});

test('Eliminar un objetivo conseguido: conservar o retirar su XP', () => {
  const s = emptyState();
  const a = G.addGoal(s, { name: 'A', startDate: T, tracking: 'manual', xp: 300 });
  const b = G.addGoal(s, { name: 'B', startDate: T, tracking: 'manual', xp: 200 });
  G.completeGoal(s, a.id); G.completeGoal(s, b.id);
  assert.equal(E.totalXp(s), 500);
  G.deleteGoal(s, a.id);
  assert.equal(E.totalXp(s), 500);
  G.deleteGoal(s, b.id, { keepXp: false });
  assert.equal(E.totalXp(s), 300);
  assert.equal(s.goals.length, 0);
});
