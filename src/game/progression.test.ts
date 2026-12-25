import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLevelFromDistance,
  createDefaultProgress,
  createInitialMissions,
  evaluateMissions,
  getEffectiveMaxHull,
  getLaserStats,
  getMagnetRadius,
  getUpgradeCost,
  purchasePlane,
  purchaseUpgrade,
  selectPlane,
} from './progression';

test('purchasePlane rejects insufficient coins and unlocks & equips on purchase', () => {
  const p = createDefaultProgress();
  assert.equal(purchasePlane(p, 'solar-wasp'), null);

  const rich = { ...p, coins: 400 };
  const bought = purchasePlane(rich, 'solar-wasp');
  assert.ok(bought);
  assert.equal(bought.coins, 50);
  assert.ok(bought.unlockedPlanes.includes('solar-wasp'));
  assert.equal(bought.selectedPlane, 'solar-wasp');

  // Cannot re-buy already owned plane
  assert.equal(purchasePlane(bought, 'solar-wasp'), null);
});

test('selectPlane switches only among unlocked aircraft', () => {
  let p = createDefaultProgress();
  assert.equal(selectPlane(p, 'valkyrie-x'), null);

  p = { ...p, unlockedPlanes: ['vanguard', 'solar-wasp'] };
  const switched = selectPlane(p, 'solar-wasp');
  assert.ok(switched);
  assert.equal(switched.selectedPlane, 'solar-wasp');
});

test('purchaseUpgrade scales laser, hull, magnet and stops at max level', () => {
  let p = { ...createDefaultProgress(), coins: 5000 };
  const baseHull = getEffectiveMaxHull(p);
  const baseLaser = getLaserStats(p);
  const baseMagnet = getMagnetRadius(p);

  const uHull = purchaseUpgrade(p, 'hull');
  assert.ok(uHull);
  assert.equal(getEffectiveMaxHull(uHull), baseHull + 1);

  const uLaser = purchaseUpgrade(uHull, 'laser');
  assert.ok(uLaser);
  assert.ok(getLaserStats(uLaser).boltScale > baseLaser.boltScale);

  const uMag = purchaseUpgrade(uLaser, 'magnet');
  assert.ok(uMag);
  assert.ok(getMagnetRadius(uMag) > baseMagnet);

  // Max level returns null cost and rejects purchase
  const maxed = { ...uMag, upgrades: { ...uMag.upgrades, laser: 5 } };
  assert.equal(getUpgradeCost('laser', 5), null);
  assert.equal(purchaseUpgrade(maxed, 'laser'), null);
});

test('computeLevelFromDistance advances cleanly across thresholds', () => {
  const lv1 = computeLevelFromDistance(0);
  assert.equal(lv1.level, 1);
  assert.equal(lv1.progress, 0);

  const mid = computeLevelFromDistance(240);
  assert.equal(mid.level, 1);
  assert.equal(mid.progress, 0.5);

  const lv3 = computeLevelFromDistance(960);
  assert.equal(lv3.level, 3);
});

test('evaluateMissions awards reward coins exactly once when target is met', () => {
  const missions = createInitialMissions();
  const r1 = evaluateMissions(missions, {
    gatesCleared: 3,
    kills: 1,
    coinsPicked: 4,
    perfectGates: 0,
    distance: 200,
  });
  assert.equal(r1.completedRewards.length, 1);
  assert.ok(r1.completedRewards[0].coins > 0);
  assert.equal(r1.nextMissions[0].completed, true);

  // Running again with same stats does NOT double-award
  const r2 = evaluateMissions(r1.nextMissions, {
    gatesCleared: 3,
    kills: 1,
    coinsPicked: 4,
    perfectGates: 0,
    distance: 200,
  });
  assert.equal(r2.completedRewards.length, 0);
});
