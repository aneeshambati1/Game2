import {
  LEVEL_DISTANCE_M,
  MISSION_POOL,
  PLANES,
  PLAYER_CONSTANTS,
  PROGRESS_STORAGE_KEY,
  UPGRADES,
} from './config';
import type {
  MissionState,
  PlaneDef,
  PlaneId,
  ProgressSave,
  UpgradeKey,
} from './types';

export function createDefaultProgress(): ProgressSave {
  return {
    coins: 0,
    unlockedPlanes: ['vanguard'],
    selectedPlane: 'vanguard',
    upgrades: {
      laser: 1,
      hull: 1,
      magnet: 1,
    },
    highestLevel: 1,
  };
}

export function getPlaneDef(id: PlaneId): PlaneDef {
  return PLANES.find((p) => p.id === id) ?? PLANES[0];
}

export function getEffectiveMaxHull(progress: ProgressSave): number {
  const plane = getPlaneDef(progress.selectedPlane);
  const upgradeBonus = Math.max(0, (progress.upgrades.hull ?? 1) - 1);
  return PLAYER_CONSTANTS.maxHull + plane.hullBonus + upgradeBonus;
}

export function getMagnetRadius(progress: ProgressSave): number {
  const plane = getPlaneDef(progress.selectedPlane);
  const lv = Math.max(1, progress.upgrades.magnet ?? 1);
  return 4.5 + (lv - 1) * 3.8 + plane.magnetBonus;
}

export function getLaserStats(progress: ProgressSave): {
  damage: number;
  boltScale: number;
  fireInterval: number;
  boltCount: 2 | 3;
  boltColor: number;
} {
  const plane = getPlaneDef(progress.selectedPlane);
  const lv = Math.max(1, progress.upgrades.laser ?? 1);
  return {
    damage: 1 + Math.floor((lv - 1) / 2) + (lv >= 5 ? 1 : 0),
    boltScale: 1 + (lv - 1) * 0.16,
    fireInterval: PLAYER_CONSTANTS.fireInterval * plane.fireRateMul * (1 - (lv - 1) * 0.04),
    boltCount: plane.boltCount,
    boltColor: plane.boltColor,
  };
}

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number | null {
  const def = UPGRADES.find((u) => u.key === key);
  if (!def || currentLevel >= def.maxLevel) return null;
  return def.baseCost + (currentLevel - 1) * def.costStep;
}

export function purchasePlane(progress: ProgressSave, id: PlaneId): ProgressSave | null {
  if (progress.unlockedPlanes.includes(id)) return null;
  const def = getPlaneDef(id);
  if (progress.coins < def.cost) return null;
  return {
    ...progress,
    coins: progress.coins - def.cost,
    unlockedPlanes: [...progress.unlockedPlanes, id],
    selectedPlane: id,
  };
}

export function selectPlane(progress: ProgressSave, id: PlaneId): ProgressSave | null {
  if (!progress.unlockedPlanes.includes(id)) return null;
  if (progress.selectedPlane === id) return progress;
  return {
    ...progress,
    selectedPlane: id,
  };
}

export function purchaseUpgrade(progress: ProgressSave, key: UpgradeKey): ProgressSave | null {
  const cur = progress.upgrades[key] ?? 1;
  const cost = getUpgradeCost(key, cur);
  if (cost === null || progress.coins < cost) return null;
  return {
    ...progress,
    coins: progress.coins - cost,
    upgrades: {
      ...progress.upgrades,
      [key]: cur + 1,
    },
  };
}

export function computeLevelFromDistance(distance: number): {
  level: number;
  progress: number;
  nextTargetM: number;
} {
  const safeDist = Math.max(0, distance);
  const idx = Math.floor(safeDist / LEVEL_DISTANCE_M);
  const local = safeDist - idx * LEVEL_DISTANCE_M;
  return {
    level: idx + 1,
    progress: Math.min(1, Math.max(0, local / LEVEL_DISTANCE_M)),
    nextTargetM: (idx + 1) * LEVEL_DISTANCE_M,
  };
}

export function createInitialMissions(): MissionState[] {
  return MISSION_POOL.slice(0, 3).map((m) => ({
    ...m,
    current: 0,
    completed: false,
  }));
}

export interface RunMissionStats {
  gatesCleared: number;
  kills: number;
  coinsPicked: number;
  perfectGates: number;
  distance: number;
}

export function evaluateMissions(
  missions: MissionState[],
  stats: RunMissionStats,
): { nextMissions: MissionState[]; completedRewards: Array<{ label: string; coins: number }> } {
  const completedRewards: Array<{ label: string; coins: number }> = [];
  const nextMissions = missions.map((m) => {
    const val =
      m.kind === 'gates'
        ? stats.gatesCleared
        : m.kind === 'kills'
          ? stats.kills
          : m.kind === 'coins'
            ? stats.coinsPicked
            : m.kind === 'perfect'
              ? stats.perfectGates
              : Math.floor(stats.distance);
    const clamped = Math.min(m.target, val);
    if (!m.completed && clamped >= m.target) {
      completedRewards.push({ label: m.label, coins: m.rewardCoins });
      return { ...m, current: clamped, completed: true };
    }
    return { ...m, current: clamped };
  });
  return { nextMissions, completedRewards };
}

export function loadProgress(): ProgressSave {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<ProgressSave>;
    const validIds = new Set<PlaneId>(PLANES.map((p) => p.id));
    const unlocked = Array.isArray(parsed.unlockedPlanes)
      ? parsed.unlockedPlanes.filter((id): id is PlaneId => validIds.has(id as PlaneId))
      : ['vanguard' as PlaneId];
    if (!unlocked.includes('vanguard')) unlocked.unshift('vanguard');
    const selected: PlaneId =
      parsed.selectedPlane && unlocked.includes(parsed.selectedPlane as PlaneId)
        ? (parsed.selectedPlane as PlaneId)
        : 'vanguard';
    return {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) && parsed.coins >= 0 ? Math.floor(parsed.coins) : 0,
      unlockedPlanes: unlocked,
      selectedPlane: selected,
      upgrades: {
        laser: Math.min(5, Math.max(1, Number(parsed.upgrades?.laser) || 1)),
        hull: Math.min(4, Math.max(1, Number(parsed.upgrades?.hull) || 1)),
        magnet: Math.min(4, Math.max(1, Number(parsed.upgrades?.magnet) || 1)),
      },
      highestLevel: Math.max(1, Number(parsed.highestLevel) || 1),
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(progress: ProgressSave): void {
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore quota errors
  }
}
