export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover' | 'hangar';

export type PlaneId = 'vanguard' | 'solar-wasp' | 'valkyrie-x' | 'apex-nova';

export type UpgradeKey = 'laser' | 'hull' | 'magnet';

export type EnemyKind = 'hunter' | 'obelisk' | 'shard';

export type ToastTone = 'gold' | 'cyan' | 'danger' | 'emerald';

export type MissionKind = 'gates' | 'kills' | 'coins' | 'perfect' | 'distance';

export interface PlaneDef {
  id: PlaneId;
  name: string;
  tagline: string;
  cost: number;
  hullBonus: number;
  speedBonus: number;
  fireRateMul: number;
  boltCount: 2 | 3;
  boltColor: number;
  boltHex: string;
  accentHex: string;
  hullColor: number;
  trimColor: number;
  canopyColor: number;
  plumeColor: number;
  plumeCoreColor: number;
  magnetBonus: number;
}

export interface UpgradeDef {
  key: UpgradeKey;
  name: string;
  tagline: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  accentHex: string;
}

export interface MissionDef {
  id: string;
  kind: MissionKind;
  label: string;
  target: number;
  rewardCoins: number;
}

export interface MissionState extends MissionDef {
  current: number;
  completed: boolean;
}

export interface ProgressSave {
  coins: number;
  unlockedPlanes: PlaneId[];
  selectedPlane: PlaneId;
  upgrades: Record<UpgradeKey, number>;
  highestLevel: number;
}

export interface HudToast {
  id: number;
  label: string;
  sublabel?: string;
  tone: ToastTone;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  isNewBest: boolean;
  rankTitle: string;
  nextRankTitle: string | null;
  nextRankScore: number | null;
  distance: number;
  levelReached: number;
  coinsEarned: number;
  totalCoins: number;
  sectorName: string;
  sectorIndex: number;
  gatesCleared: number;
  perfectGates: number;
  kills: number;
  grazes: number;
  maxCombo: number;
  durationSec: number;
}

export interface ReticleState {
  locked: boolean;
  screenX: number; // 0..1 normalized viewport
  screenY: number; // 0..1 normalized viewport
  targetKind: EnemyKind | null;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  rankTitle: string;
  coins: number;
  runCoins: number;
  level: number;
  levelProgress: number; // 0..1 inside current level
  selectedPlane: PlaneId;
  planeName: string;
  boltHex: string;
  distance: number;
  speedKmh: number;
  combo: number;
  comboTimerFrac: number; // 0..1
  feverActive: boolean;
  gateStreak: number;
  hull: number;
  maxHull: number;
  damageFlash: number; // 0..1 trailing flash
  overdrive: number; // 0..100
  overdriveActive: boolean;
  dashReady: boolean;
  dashCooldownFrac: number; // 0 ready, 1 cooling
  sectorIndex: number;
  sectorName: string;
  sectorProgress: number; // 0..1 inside current sector
  muted: boolean;
  reticle: ReticleState;
  toast: HudToast | null;
  summary: RunSummary | null;
  lowHullDanger: boolean;
  firingActive: boolean;
  progress: ProgressSave;
  missions: MissionState[];
}

export interface SectorPalette {
  id: string;
  name: string;
  startDistance: number;
  skyTop: number;
  skyHorizon: number;
  skySun: number;
  fogColor: number;
  fogDensity: number;
  waterDeep: number;
  waterShallow: number;
  waterGlint: number;
  sunColor: number;
  sunIntensity: number;
  sunDirection: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rockColor: number;
  accentColor: number;
  gateGlow: number;
}

export interface DifficultyParams {
  baseSpeed: number;
  maxSpeed: number;
  spawnIntervalSec: number;
  hunterChance: number;
  obeliskChance: number;
  shardChance: number;
  enemySpeedScale: number;
  gateRadius: number;
  maxActiveAttackers: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  bank: number; // roll angle rad
  pitch: number; // pitch angle rad
  hull: number;
  maxHull: number;
  invulnTimer: number;
  overdrive: number; // 0..100
  overdriveTimer: number;
  overdriveCooldown: number;
  barrelRollTimer: number;
  barrelRollCooldown: number;
  barrelRollDir: number; // -1 left, 1 right
  fireCooldown: number;
  speed: number; // m/s forward
  score: number;
  distance: number;
  combo: number;
  comboTimer: number;
  maxCombo: number;
  gatesCleared: number;
  perfectGates: number;
  gateStreak: number;
  kills: number;
  grazes: number;
  elapsedSec: number;
}

export interface EnemyLogicState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  baseX: number;
  baseY: number;
  hp: number;
  maxHp: number;
  radius: number;
  age: number;
  phase: 'approach' | 'telegraph' | 'attack' | 'recover' | 'dying';
  phaseTimer: number;
  attackToken: boolean;
  orbitAngle: number;
  sweepAngle: number;
  hitFlash: number;
  grazed: boolean;
  dead: boolean;
  deathTimer: number;
  seed: number;
}
