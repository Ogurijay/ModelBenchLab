import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hitDamage, partMultiplier, koDuration, throwSpeed, roundOutcome, applyScore, matchWinner,
  teamAssignments, conveyorVelocity, isSuddenDeath, SUDDEN_DEATH_AT, ROUND_LIMIT, clamp, damp,
} from '../src/rules.js';

test('部位倍率:头 > 躯干 > 四肢', () => {
  assert.ok(partMultiplier('head') > partMultiplier('torso'));
  assert.ok(partMultiplier('torso') > partMultiplier('armL'));
});

test('伤害随相对速度增长但有上限', () => {
  const slow = hitDamage(10, 1, 'torso');
  const fast = hitDamage(10, 8, 'torso');
  const insane = hitDamage(10, 80, 'torso');
  assert.equal(slow, 10);
  assert.ok(fast > slow);
  assert.equal(insane, 28);
});

test('晕倒时长递增且封顶', () => {
  assert.equal(koDuration(0), 4.5);
  assert.equal(koDuration(1), 5.8);
  assert.equal(koDuration(99), 9);
});

test('举过头顶扔得更远,清醒目标扔不远', () => {
  assert.ok(throwSpeed(true, false) > throwSpeed(false, false));
  assert.ok(throwSpeed(true, true) < throwSpeed(true, false));
});

test('回合胜负:只剩一方得胜,全灭平局,超时平局', () => {
  const c = (alive, team) => ({ alive, team });
  assert.deepEqual(roundOutcome([c(true, 0), c(false, 1), c(false, 1)], 10), { over: true, winner: 0, draw: false });
  assert.deepEqual(roundOutcome([c(false, 0), c(false, 1)], 10), { over: true, winner: null, draw: true });
  assert.equal(roundOutcome([c(true, 0), c(true, 1)], 10).over, false);
  assert.deepEqual(roundOutcome([c(true, 0), c(true, 1)], ROUND_LIMIT), { over: true, winner: null, draw: true });
});

test('练习场只有一方时回合不会结束', () => {
  assert.equal(roundOutcome([{ alive: true, team: 0 }, { alive: true, team: 0 }], 50).over, false);
});

test('计分与比赛胜者', () => {
  let s = { 0: 0, 1: 0 };
  s = applyScore(s, 1); s = applyScore(s, 1); s = applyScore(s, null);
  assert.deepEqual(s, { 0: 0, 1: 2 });
  assert.equal(matchWinner(s, 3), null);
  assert.equal(matchWinner(applyScore(s, 1), 3), '1');
});

test('团队分配:总人数凑成偶数且两队人数相等', () => {
  for (const bots of [1, 2, 3, 4, 5, 6, 7]) {
    const t = teamAssignments(bots);
    assert.equal(t.length % 2, 0);
    assert.equal(t.filter((x) => x === 0).length, t.filter((x) => x === 1).length);
    assert.equal(t[0], 0);
  }
});

test('传送带叠加期望速度', () => {
  assert.deepEqual(conveyorVelocity({ x: 1, z: 0 }, { x: 0, z: 2 }), { x: 1, z: 2 });
});

test('突然死亡时间与数值工具', () => {
  assert.equal(isSuddenDeath(SUDDEN_DEATH_AT - 0.01), false);
  assert.equal(isSuddenDeath(SUDDEN_DEATH_AT), true);
  assert.equal(clamp(5, 0, 3), 3);
  assert.ok(Math.abs(damp(0, 10, 1000, 1) - 10) < 1e-6);
});
