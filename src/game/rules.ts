import {
  BEST_SCORE_STORAGE_KEY,
  PLAY_BOUNDS,
  PLAYER_CONSTANTS,
  RANK_THRESHOLDS,
  SCORE_VALUES,
  SECTOR_LENGTH_M,
  SECTORS,
} from './config';
import type {
  DifficultyParams,
  EnemyLogicState,
  PlayerState,
  RunSummary,
  SectorPalette,
} from './types';

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

export function lerpColorHex(a: number, b: number, t: number): number {
  const k = clamp(t, 0, 1);
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

export interface SectorBlend {
  index: number;
  current: SectorPalette;
  next: SectorPalette;
  blendT: number;
  progress: number;
  cycleCount: number;
}

/**
 * Returns the active sector and smooth transition blend toward the next biome.
 * Sectors cycle smoothly forever so long runs remain visually dramatic.
 */
export function getSectorBlend(distance: number): SectorBlend {
  const safeDist = Math.max(0, distance);
  const totalSectorIndex = Math.floor(safeDist / SECTOR_LENGTH_M);
  const index = totalSectorIndex % SECTORS.length;
  const nextIndex = (index + 1) % SECTORS.length;
  const localDist = safeDist - totalSectorIndex * SECTOR_LENGTH_M;
  const progress = clamp(localDist / SECTOR_LENGTH_M, 0, 1);
  // Blend seamlessly across the final 16% of each sector.
  const blendStart = 0.84;
  const blendT = progress > blendStart ? smoothstep((progress - blendStart) / (1 - blendStart)) : 0;

  return {
    index,
    current: SECTORS[index],
    next: SECTORS[nextIndex],
    blendT,
    progress,
    cycleCount: Math.floor(totalSectorIndex / SECTORS.length),
  };
}

/**
 * Multi-knob difficulty curve keeping the opening ~12s approachable, then
 * smoothly escalating speed, spawn cadence, archetype mix, and attacker tokens.
 */
export function computeDifficulty(distance: number, elapsedSec: number): DifficultyParams {
  const ramp = clamp(elapsedSec / 115 + distance / 3600, 0, 1);
  const openingEase = smoothstep(clamp(elapsedSec / 14, 0, 1));

  const baseSpeed = lerp(52, 88, ramp);
  const maxSpeed = lerp(68, 122, ramp);
  const spawnIntervalSec = lerp(2.15, 0.92, ramp * 0.85 + openingEase * 0.15);

  const shardChance = lerp(0.65, 0.34, ramp);
  const hunterChance = lerp(0.22, 0.42, ramp);
  const obeliskChance = Math.max(0.08, 1 - shardChance - hunterChance);

  return {
    baseSpeed,
    maxSpeed,
    spawnIntervalSec,
    hunterChance,
    obeliskChance,
    shardChance,
    enemySpeedScale: lerp(0.88, 1.48, ramp),
    gateRadius: lerp(5.4, 3.85, ramp),
    maxActiveAttackers: ramp < 0.3 ? 1 : ramp < 0.7 ? 2 : 3,
  };
}

export function createInitialPlayerState(): PlayerState {
  return {
    x: 0,
    y: 9.2,
    vx: 0,
    vy: 0,
    bank: 0,
    pitch: 0,
    hull: PLAYER_CONSTANTS.maxHull,
    maxHull: PLAYER_CONSTANTS.maxHull,
    invulnTimer: 0,
    overdrive: 65,
    overdriveTimer: 0,
    overdriveCooldown: 0,
    barrelRollTimer: 0,
    barrelRollCooldown: 0,
    barrelRollDir: 1,
    fireCooldown: 0,
    speed: 52,
    score: 0,
    distance: 0,
    combo: 1,
    comboTimer: 0,
    maxCombo: 1,
    gatesCleared: 0,
    perfectGates: 0,
    gateStreak: 0,
    kills: 0,
    grazes: 0,
    elapsedSec: 0,
  };
}

export function incrementCombo(player: PlayerState, step = 1): number {
  player.combo = clamp(player.combo + step, 1, PLAYER_CONSTANTS.maxCombo);
  player.comboTimer = PLAYER_CONSTANTS.comboDuration;
  if (player.combo > player.maxCombo) {
    player.maxCombo = player.combo;
  }
  return player.combo;
}

export function awardScore(player: PlayerState, basePoints: number, boostCombo = false): number {
  if (boostCombo) {
    incrementCombo(player, 1);
  } else {
    player.comboTimer = Math.max(player.comboTimer, PLAYER_CONSTANTS.comboDuration * 0.65);
  }
  const gained = Math.round(basePoints * player.combo);
  player.score += gained;
  return gained;
}

export function tickComboTimer(player: PlayerState, dt: number): void {
  if (player.comboTimer > 0) {
    player.comboTimer = Math.max(0, player.comboTimer - dt);
    if (player.comboTimer === 0 && player.combo > 1) {
      player.combo = Math.max(1, player.combo - 1);
      if (player.combo > 1) {
        player.comboTimer = PLAYER_CONSTANTS.comboDuration * 0.55;
      }
    }
  }
}

export function tryActivateOverdrive(player: PlayerState): boolean {
  if (
    player.overdriveTimer > 0 ||
    player.overdriveCooldown > 0 ||
    player.overdrive < PLAYER_CONSTANTS.overdriveCost
  ) {
    return false;
  }
  player.overdrive = Math.max(0, player.overdrive - PLAYER_CONSTANTS.overdriveCost);
  player.overdriveTimer = PLAYER_CONSTANTS.overdriveDuration;
  player.overdriveCooldown = PLAYER_CONSTANTS.overdriveCooldown;
  return true;
}

export function tryBarrelRoll(player: PlayerState, dir: number): boolean {
  if (player.barrelRollTimer > 0 || player.barrelRollCooldown > 0) {
    return false;
  }
  const sign = dir < 0 ? -1 : 1;
  player.barrelRollDir = sign;
  player.barrelRollTimer = PLAYER_CONSTANTS.barrelRollDuration;
  player.barrelRollCooldown = PLAYER_CONSTANTS.barrelRollCooldown;
  player.vx = sign * PLAYER_CONSTANTS.barrelRollImpulse;
  return true;
}

export function repairHull(player: PlayerState, amount = 1): boolean {
  if (player.hull >= player.maxHull) {
    return false;
  }
  player.hull = Math.min(player.maxHull, player.hull + amount);
  return true;
}

export function computePilotRank(score: number): {
  title: string;
  nextTitle: string | null;
  nextScore: number | null;
} {
  let activeIndex = 0;
  for (let i = 0; i < RANK_THRESHOLDS.length; i++) {
    if (score >= RANK_THRESHOLDS[i].minScore) {
      activeIndex = i;
    }
  }
  const next = RANK_THRESHOLDS[activeIndex + 1] ?? null;
  return {
    title: RANK_THRESHOLDS[activeIndex].title,
    nextTitle: next ? next.title : null,
    nextScore: next ? next.minScore : null,
  };
}

export function applyPlayerDamage(player: PlayerState, amount = 1): {
  damaged: boolean;
  dead: boolean;
} {
  if (player.invulnTimer > 0 || player.overdriveTimer > 0 || player.barrelRollTimer > 0) {
    return { damaged: false, dead: false };
  }
  player.hull = Math.max(0, player.hull - amount);
  player.invulnTimer = PLAYER_CONSTANTS.invulnAfterHit;
  player.combo = 1;
  player.comboTimer = 0;
  player.gateStreak = 0;
  return {
    damaged: true,
    dead: player.hull <= 0,
  };
}

export type CollisionOutcome = 'hit' | 'graze' | 'none';

export function evaluateSphereProximity(
  ax: number,
  ay: number,
  az: number,
  ar: number,
  bx: number,
  by: number,
  bz: number,
  br: number,
  grazeMargin: number = PLAYER_CONSTANTS.grazeMargin,
): CollisionOutcome {
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  const distSq = dx * dx + dy * dy + dz * dz;
  const hitR = ar + br;
  if (distSq <= hitR * hitR) {
    return 'hit';
  }
  const grazeR = hitR + grazeMargin;
  if (distSq <= grazeR * grazeR) {
    return 'graze';
  }
  return 'none';
}

export function stepPlayerMovement(
  player: PlayerState,
  inputX: number,
  inputY: number,
  dt: number,
  difficulty: DifficultyParams,
): void {
  const mag = Math.hypot(inputX, inputY);
  const nx = mag > 1 ? inputX / mag : inputX;
  const ny = mag > 1 ? inputY / mag : inputY;

  const dampFactor = 1 - Math.exp(-PLAYER_CONSTANTS.damping * dt);
  const targetVx = nx * PLAYER_CONSTANTS.maxLateralSpeed;
  const targetVy = ny * PLAYER_CONSTANTS.maxVerticalSpeed;

  player.vx += (targetVx - player.vx) * dampFactor;
  player.vy += (targetVy - player.vy) * dampFactor;

  player.x = clamp(player.x + player.vx * dt, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
  player.y = clamp(player.y + player.vy * dt, PLAY_BOUNDS.minY, PLAY_BOUNDS.maxY);

  // Softly damp wall velocity when clamped
  if (player.x <= PLAY_BOUNDS.minX + 0.01 && player.vx < 0) player.vx *= 0.2;
  if (player.x >= PLAY_BOUNDS.maxX - 0.01 && player.vx > 0) player.vx *= 0.2;
  if (player.y <= PLAY_BOUNDS.minY + 0.01 && player.vy < 0) player.vy *= 0.2;
  if (player.y >= PLAY_BOUNDS.maxY - 0.01 && player.vy > 0) player.vy *= 0.2;

  const targetBank = -clamp(player.vx / PLAYER_CONSTANTS.maxLateralSpeed, -1, 1) * 0.62;
  const targetPitch = clamp(player.vy / PLAYER_CONSTANTS.maxVerticalSpeed, -1, 1) * 0.28;
  const rotDamp = 1 - Math.exp(-11 * dt);
  player.bank += (targetBank - player.bank) * rotDamp;
  player.pitch += (targetPitch - player.pitch) * rotDamp;

  // Timers
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.overdriveCooldown > 0) {
    player.overdriveCooldown = Math.max(0, player.overdriveCooldown - dt);
  }
  if (player.barrelRollTimer > 0) {
    player.barrelRollTimer = Math.max(0, player.barrelRollTimer - dt);
  }
  if (player.barrelRollCooldown > 0) {
    player.barrelRollCooldown = Math.max(0, player.barrelRollCooldown - dt);
  }
  if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - dt);

  if (player.overdriveTimer > 0) {
    player.overdriveTimer = Math.max(0, player.overdriveTimer - dt);
  } else {
    player.overdrive = Math.min(100, player.overdrive + PLAYER_CONSTANTS.overdrivePassiveRegen * dt);
  }

  const targetSpeed =
    difficulty.baseSpeed +
    (player.overdriveTimer > 0 ? PLAYER_CONSTANTS.overdriveSpeedBoost : 0) +
    Math.min(18, (player.combo - 1) * 2.1);
  player.speed += (targetSpeed - player.speed) * (1 - Math.exp(-3.4 * dt));

  const dz = player.speed * dt;
  player.distance += dz;
  player.score += dz * SCORE_VALUES.distancePerMeter;
  player.elapsedSec += dt;
  tickComboTimer(player, dt);
}

export interface EnemyStepResult {
  shouldFireProjectile: boolean;
}

/**
 * Distinct movement and telegraph policies for the 3 enemy archetypes:
 * - Hunter: intercepts laterally, acquires attack token, telegraphs 0.65s laser lance, then fires
 * - Obelisk: tall pylon that drifts forward while rotating a sweeping beam curtain with telegraph pulse
 * - Shard: spinning octahedral mine weaving in an orbital figure-eight cluster
 */
export function stepEnemyPolicy(
  enemy: EnemyLogicState,
  playerX: number,
  playerY: number,
  playerSpeed: number,
  enemySpeedScale: number,
  dt: number,
): EnemyStepResult {
  if (enemy.dead) {
    enemy.deathTimer += dt;
    enemy.z += playerSpeed * 0.45 * dt;
    return { shouldFireProjectile: false };
  }

  enemy.age += dt;
  if (enemy.hitFlash > 0) {
    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 6);
  }

  let shouldFireProjectile = false;

  if (enemy.kind === 'hunter') {
    const approachRate =
      enemy.z < -58 ? playerSpeed * 0.85 : enemy.z < -34 ? playerSpeed * 0.25 : playerSpeed * 0.55;
    enemy.z += approachRate * dt;

    // Smooth lateral pursuit with sinusoidal flank weave
    const desiredX = clamp(
      playerX + Math.sin(enemy.age * 2.1 + enemy.seed * 6.28) * 6.5,
      PLAY_BOUNDS.minX + 3,
      PLAY_BOUNDS.maxX - 3,
    );
    const desiredY = clamp(
      playerY + Math.cos(enemy.age * 1.6 + enemy.seed * 4.1) * 2.6,
      PLAY_BOUNDS.minY + 1.5,
      PLAY_BOUNDS.maxY - 1.5,
    );
    const chaseDamp = 1 - Math.exp(-2.6 * enemySpeedScale * dt);
    enemy.x += (desiredX - enemy.x) * chaseDamp;
    enemy.y += (desiredY - enemy.y) * chaseDamp;

    if (enemy.phase === 'approach' && enemy.attackToken && enemy.z > -105 && enemy.z < -26) {
      enemy.phase = 'telegraph';
      enemy.phaseTimer = 0.68;
    } else if (enemy.phase === 'telegraph') {
      enemy.phaseTimer -= dt;
      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'attack';
        enemy.phaseTimer = 0.22;
        shouldFireProjectile = true;
      }
    } else if (enemy.phase === 'attack') {
      enemy.phaseTimer -= dt;
      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'recover';
        enemy.phaseTimer = 1.4;
      }
    } else if (enemy.phase === 'recover') {
      enemy.phaseTimer -= dt;
      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'approach';
      }
    }
  } else if (enemy.kind === 'obelisk') {
    enemy.z += playerSpeed * dt;
    enemy.sweepAngle += (0.95 + enemySpeedScale * 0.35) * dt;
    if (enemy.phase === 'approach' && enemy.z > -115) {
      enemy.phase = 'telegraph';
      enemy.phaseTimer = 0.65;
    } else if (enemy.phase === 'telegraph') {
      enemy.phaseTimer -= dt;
      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'attack';
        enemy.phaseTimer = 99;
      }
    }
  } else {
    // Shard mine: orbital figure-eight drift
    enemy.z += playerSpeed * 0.96 * dt;
    enemy.orbitAngle += (1.85 * enemySpeedScale) * dt;
    enemy.x = clamp(
      enemy.baseX + Math.sin(enemy.orbitAngle) * 4.4,
      PLAY_BOUNDS.minX + 1.5,
      PLAY_BOUNDS.maxX - 1.5,
    );
    enemy.y = clamp(
      enemy.baseY + Math.sin(enemy.orbitAngle * 2) * 2.1,
      PLAY_BOUNDS.minY + 1,
      PLAY_BOUNDS.maxY - 1,
    );
    if (enemy.z > -48 && enemy.phase === 'approach') {
      enemy.phase = 'telegraph';
      enemy.phaseTimer = 0.55;
    }
  }

  return { shouldFireProjectile };
}

export function buildRunSummary(player: PlayerState, previousBest: number): RunSummary {
  const finalScore = Math.round(player.score);
  const bestScore = Math.max(finalScore, Math.round(previousBest));
  const sector = getSectorBlend(player.distance);
  const rank = computePilotRank(bestScore);
  return {
    score: finalScore,
    bestScore,
    isNewBest: finalScore > previousBest && finalScore > 0,
    rankTitle: rank.title,
    nextRankTitle: rank.nextTitle,
    nextRankScore: rank.nextScore,
    distance: Math.round(player.distance),
    levelReached: Math.max(1, Math.floor(Math.max(0, player.distance) / 480) + 1),
    coinsEarned: 0,
    totalCoins: 0,
    sectorName: sector.current.name,
    sectorIndex: sector.index + 1 + sector.cycleCount * SECTORS.length,
    gatesCleared: player.gatesCleared,
    perfectGates: player.perfectGates,
    kills: player.kills,
    grazes: player.grazes,
    maxCombo: player.maxCombo,
    durationSec: Math.round(player.elapsedSec),
  };
}

export function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    if (!raw) return 0;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score: number): void {
  try {
    const safe = Math.max(0, Math.round(score));
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(safe));
  } catch {
    // ignore storage quota errors
  }
}
