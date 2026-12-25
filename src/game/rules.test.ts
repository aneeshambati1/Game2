import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPlayerDamage,
  awardScore,
  buildRunSummary,
  computeDifficulty,
  computePilotRank,
  createInitialPlayerState,
  evaluateSphereProximity,
  getSectorBlend,
  lerpColorHex,
  repairHull,
  stepEnemyPolicy,
  stepPlayerMovement,
  tickComboTimer,
  tryActivateOverdrive,
  tryBarrelRoll,
} from './rules';
import { PLAYER_CONSTANTS, SECTOR_LENGTH_M } from './config';
import type { EnemyLogicState } from './types';

test('sector blend starts in Obsidian Strait and smoothly transitions near end of sector', () => {
  const start = getSectorBlend(0);
  assert.equal(start.index, 0);
  assert.equal(start.current.name, 'OBSIDIAN STRAIT');
  assert.equal(start.blendT, 0);

  const transition = getSectorBlend(SECTOR_LENGTH_M * 0.94);
  assert.equal(transition.index, 0);
  assert.equal(transition.next.name, 'AMBER CALDERA');
  assert.ok(transition.blendT > 0.2 && transition.blendT < 1);

  const second = getSectorBlend(SECTOR_LENGTH_M + 10);
  assert.equal(second.index, 1);
  assert.equal(second.current.name, 'AMBER CALDERA');

  const cycle = getSectorBlend(SECTOR_LENGTH_M * 3 + 50);
  assert.equal(cycle.index, 0);
  assert.equal(cycle.cycleCount, 1);
});

test('lerpColorHex interpolates RGB channels cleanly', () => {
  assert.equal(lerpColorHex(0x000000, 0xffffff, 0), 0x000000);
  assert.equal(lerpColorHex(0x000000, 0xffffff, 1), 0xffffff);
  assert.equal(lerpColorHex(0xff0000, 0x0000ff, 0.5), 0x800080);
});

test('difficulty ramp starts approachable and escalates across multiple knobs', () => {
  const early = computeDifficulty(20, 2);
  const late = computeDifficulty(3800, 120);

  assert.ok(late.baseSpeed > early.baseSpeed);
  assert.ok(late.spawnIntervalSec < early.spawnIntervalSec);
  assert.ok(late.hunterChance > early.hunterChance);
  assert.ok(late.enemySpeedScale > early.enemySpeedScale);
  assert.ok(late.gateRadius < early.gateRadius);
  assert.ok(late.maxActiveAttackers > early.maxActiveAttackers);
});

test('combo escalates on boost, multiplies score, and decays when idle', () => {
  const p = createInitialPlayerState();
  assert.equal(p.combo, 1);

  const g1 = awardScore(p, 100, true);
  assert.equal(p.combo, 2);
  assert.equal(g1, 200);

  const g2 = awardScore(p, 100, true);
  assert.equal(p.combo, 3);
  assert.equal(g2, 300);

  tickComboTimer(p, PLAYER_CONSTANTS.comboDuration + 0.1);
  assert.equal(p.combo, 2);
  assert.equal(p.maxCombo, 3);
});

test('overdrive grants speed surge, consumes energy, and blocks damage', () => {
  const p = createInitialPlayerState();
  p.overdrive = 80;
  assert.equal(tryActivateOverdrive(p), true);
  assert.ok(p.overdriveTimer > 0);
  assert.equal(p.overdrive, 80 - PLAYER_CONSTANTS.overdriveCost);

  const dmg = applyPlayerDamage(p, 1);
  assert.equal(dmg.damaged, false);
  assert.equal(p.hull, p.maxHull);

  // Insufficient energy fails cleanly
  p.overdriveTimer = 0;
  p.overdriveCooldown = 0;
  p.overdrive = 5;
  assert.equal(tryActivateOverdrive(p), false);
});

test('player damage reaches zero hull gameover state and resets combo', () => {
  const p = createInitialPlayerState();
  p.combo = 5;
  for (let i = 0; i < PLAYER_CONSTANTS.maxHull - 1; i++) {
    p.invulnTimer = 0;
    const res = applyPlayerDamage(p, 1);
    assert.equal(res.damaged, true);
    assert.equal(res.dead, false);
    assert.equal(p.combo, 1);
  }
  p.invulnTimer = 0;
  const final = applyPlayerDamage(p, 1);
  assert.equal(final.damaged, true);
  assert.equal(final.dead, true);
  assert.equal(p.hull, 0);
});

test('sphere proximity distinguishes hit, graze, and none accurately', () => {
  assert.equal(evaluateSphereProximity(0, 0, 0, 1.5, 1.2, 0, 0, 1.0, 2.5), 'hit');
  assert.equal(evaluateSphereProximity(0, 0, 0, 1.5, 3.8, 0, 0, 1.0, 2.5), 'graze');
  assert.equal(evaluateSphereProximity(0, 0, 0, 1.5, 8.0, 0, 0, 1.0, 2.5), 'none');
});

test('three enemy policies exhibit distinct behaviors and hunter telegraph firing', () => {
  const hunter: EnemyLogicState = {
    id: 1,
    kind: 'hunter',
    x: 10,
    y: 10,
    z: -70,
    baseX: 10,
    baseY: 10,
    hp: 3,
    maxHp: 3,
    radius: 1.8,
    age: 0,
    phase: 'approach',
    phaseTimer: 0,
    attackToken: true,
    orbitAngle: 0,
    sweepAngle: 0,
    hitFlash: 0,
    grazed: false,
    dead: false,
    deathTimer: 0,
    seed: 0.25,
  };
  let fired = false;
  for (let i = 0; i < 45; i++) {
    const res = stepEnemyPolicy(hunter, 0, 9, 55, 1.0, 0.04);
    if (res.shouldFireProjectile) fired = true;
  }
  assert.equal(fired, true, 'Hunter with attack token should telegraph and fire');

  const obelisk: EnemyLogicState = { ...hunter, id: 2, kind: 'obelisk', x: 0, y: 8, z: -90, phase: 'approach' };
  stepEnemyPolicy(obelisk, 0, 9, 55, 1.0, 0.1);
  assert.ok(obelisk.sweepAngle > 0, 'Obelisk should rotate its sweep beam');
  assert.equal(obelisk.phase, 'telegraph');

  const shard: EnemyLogicState = { ...hunter, id: 3, kind: 'shard', x: 0, y: 8, baseX: 0, baseY: 8, z: -80, phase: 'approach' };
  stepEnemyPolicy(shard, 0, 9, 55, 1.0, 0.25);
  assert.notEqual(shard.x, shard.baseX, 'Shard mine should orbit laterally');
});

test('stepPlayerMovement stays within play bounds and advances distance & score', () => {
  const p = createInitialPlayerState();
  const diff = computeDifficulty(0, 0);
  for (let i = 0; i < 60; i++) {
    stepPlayerMovement(p, 1, 1, 0.03, diff);
  }
  assert.ok(p.x <= 22 && p.x >= 0);
  assert.ok(p.y <= 19.5 && p.y >= 9);
  assert.ok(p.distance > 70);
  assert.ok(p.score > 20);
  assert.ok(p.bank < 0, 'Banking right should tilt negatively around Z');
});

test('buildRunSummary marks new best score cleanly', () => {
  const p = createInitialPlayerState();
  p.score = 4280.6;
  p.distance = 1230;
  p.gatesCleared = 8;
  p.perfectGates = 3;
  p.kills = 6;
  p.grazes = 5;
  p.maxCombo = 6;
  p.elapsedSec = 24.4;

  const summary = buildRunSummary(p, 2000);
  assert.equal(summary.score, 4281);
  assert.equal(summary.bestScore, 4281);
  assert.equal(summary.isNewBest, true);
  assert.equal(summary.perfectGates, 3);
  assert.equal(summary.sectorName, 'AMBER CALDERA');
  assert.equal(summary.sectorIndex, 2);
  assert.ok(summary.rankTitle.length > 0);
});

test('tryBarrelRoll grants impulse, i-frames, enforces cooldown, and damage resets gate streak', () => {
  const p = createInitialPlayerState();
  p.gateStreak = 4;

  assert.equal(tryBarrelRoll(p, -1), true);
  assert.equal(p.barrelRollDir, -1);
  assert.ok(p.barrelRollTimer > 0);
  assert.ok(p.vx < -20);

  // Blocked while on cooldown
  assert.equal(tryBarrelRoll(p, 1), false);

  // I-frames negate damage and preserve gate streak
  const dodged = applyPlayerDamage(p, 1);
  assert.equal(dodged.damaged, false);
  assert.equal(p.gateStreak, 4);

  // Real hit after i-frames expire damages and clears streak
  p.barrelRollTimer = 0;
  p.invulnTimer = 0;
  const hit = applyPlayerDamage(p, 1);
  assert.equal(hit.damaged, true);
  assert.equal(p.gateStreak, 0);
});

test('repairHull restores hull up to maxHull and returns false when already full', () => {
  const p = createInitialPlayerState();
  assert.equal(repairHull(p, 1), false);

  p.hull = 3;
  assert.equal(repairHull(p, 1), true);
  assert.equal(p.hull, 4);

  assert.equal(repairHull(p, 5), true);
  assert.equal(p.hull, p.maxHull);
});

test('computePilotRank progresses through tiers and caps cleanly at top rank', () => {
  const rookie = computePilotRank(0);
  assert.equal(rookie.title, 'ROOKIE');
  assert.ok(rookie.nextTitle !== null && rookie.nextScore !== null);

  const legend = computePilotRank(1_000_000);
  assert.equal(legend.nextTitle, null);
  assert.equal(legend.nextScore, null);
});
