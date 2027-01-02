/**
 * Static 3D Chess Piece Prototype — Racial Size Scaling & Archetype Rules
 * (Pure TypeScript, zero DOM / Canvas / Three.js dependencies)
 */

import type { FactionPresetId, RaceId } from '../core/factions';
import type { GameUnit } from '../core/state';

export type Unit3DSizeTier = 'small' | 'medium' | 'large' | 'huge';

export type Unit3DArchetype = 'leader' | 'fast' | 'cavalry' | 'dragon';

export type DragonVisualTone =
  | 'playable'
  | 'red'
  | 'blue'
  | 'green'
  | 'bronze'
  | 'black';

export const UNIT_3D_PROTOTYPE_STORAGE_KEY = 'hex_tactics_unit_3d_prototype_v1';

export const UNIT_3D_SIZE_TIER_SCALES: Readonly<Record<Unit3DSizeTier, number>> = {
  small: 0.82,
  medium: 1.0,
  large: 1.2,
  huge: 1.35,
};

/**
 * 全 21 可玩種族體型縮放對照表：
 * - Small  (0.82): gnome, goblin, bilgewater-goblin
 * - Medium (1.00): human, night-elf, blood-elf, void-elf, nightborne, undead,
 *                  dwarf, earthen, troll, zandalari-troll, pandaren, orc,
 *                  worgen, kul-tiran, draenei
 * - Large  (1.20): tauren, ogre
 * - Huge   (1.35): dragonkin（龍族野怪亦套用 1.35 級距）
 */
export const RACE_3D_SIZE_TIER: Readonly<Record<FactionPresetId, Unit3DSizeTier>> = {
  gnome: 'small',
  goblin: 'small',
  'bilgewater-goblin': 'small',
  human: 'medium',
  'night-elf': 'medium',
  'blood-elf': 'medium',
  'void-elf': 'medium',
  nightborne: 'medium',
  undead: 'medium',
  dwarf: 'medium',
  earthen: 'medium',
  troll: 'medium',
  'zandalari-troll': 'medium',
  pandaren: 'medium',
  orc: 'medium',
  worgen: 'medium',
  'kul-tiran': 'medium',
  draenei: 'medium',
  tauren: 'large',
  ogre: 'large',
  dragonkin: 'huge',
};

export const RACE_3D_SCALE: Readonly<Record<FactionPresetId, number>> = {
  gnome: UNIT_3D_SIZE_TIER_SCALES.small,
  goblin: UNIT_3D_SIZE_TIER_SCALES.small,
  'bilgewater-goblin': UNIT_3D_SIZE_TIER_SCALES.small,
  human: UNIT_3D_SIZE_TIER_SCALES.medium,
  'night-elf': UNIT_3D_SIZE_TIER_SCALES.medium,
  'blood-elf': UNIT_3D_SIZE_TIER_SCALES.medium,
  'void-elf': UNIT_3D_SIZE_TIER_SCALES.medium,
  nightborne: UNIT_3D_SIZE_TIER_SCALES.medium,
  undead: UNIT_3D_SIZE_TIER_SCALES.medium,
  dwarf: UNIT_3D_SIZE_TIER_SCALES.medium,
  earthen: UNIT_3D_SIZE_TIER_SCALES.medium,
  troll: UNIT_3D_SIZE_TIER_SCALES.medium,
  'zandalari-troll': UNIT_3D_SIZE_TIER_SCALES.medium,
  pandaren: UNIT_3D_SIZE_TIER_SCALES.medium,
  orc: UNIT_3D_SIZE_TIER_SCALES.medium,
  worgen: UNIT_3D_SIZE_TIER_SCALES.medium,
  'kul-tiran': UNIT_3D_SIZE_TIER_SCALES.medium,
  draenei: UNIT_3D_SIZE_TIER_SCALES.medium,
  tauren: UNIT_3D_SIZE_TIER_SCALES.large,
  ogre: UNIT_3D_SIZE_TIER_SCALES.large,
  dragonkin: UNIT_3D_SIZE_TIER_SCALES.huge,
};

/**
 * 原型高度微調倍率（疊加在種族體型倍率之上）：
 * - leader:  1.10（介於 1.08 ~ 1.12，呈現領主辨識度且不遮擋後方格子）
 * - cavalry: 1.08（介於 1.05 ~ 1.12，保留坐騎與騎士高度且不遮擋後方 HP 條）
 * - fast:    1.00（緊湊流線棋身）
 * - dragon:  1.00（高度不額外疊加，避免遮擋相鄰六角格與後方 HP 條）
 */
export const ARCHETYPE_HEIGHT_MULT: Readonly<Record<Unit3DArchetype, number>> = {
  leader: 1.1,
  cavalry: 1.08,
  fast: 1.0,
  dragon: 1.0,
};

/** 龍族橫向寬度上限（相對單一六角格直徑 2 * hexRadiusPx，嚴格控制在 0.85 ~ 0.95 之間） */
export const DRAGON_MAX_WIDTH_HEX_RATIO = 0.9;

const CAVALRY_EXACT_IDS = new Set<string>([
  'human-cavalry',
  'dragon-rider',
  'orc-wolf-rider',
  'orc-kodo-rider',
  'centaur-outrider',
  'centaur-khan',
  'kodo-caravan',
  'human-wagon-caravan',
  'death-knight',
  'blood-death-knight',
  'frost-death-knight',
]);

export function isDragon3DUnit(unit: Pick<GameUnit, 'typeId' | 'race'>): boolean {
  if (unit.race === 'dragonkin') {
    return true;
  }
  const id = unit.typeId;
  return (
    id === 'hero-creep-dragon' ||
    id.startsWith('mini-dragon-') ||
    id.startsWith('whelp-') ||
    id.startsWith('merc-dragon-')
  );
}

export function isCavalry3DUnit(unit: Pick<GameUnit, 'typeId'>): boolean {
  const id = unit.typeId;
  if (CAVALRY_EXACT_IDS.has(id)) {
    return true;
  }
  return (
    id.includes('cavalry') ||
    id.includes('rider') ||
    id.includes('centaur') ||
    id.includes('charger')
  );
}

export function isLeader3DUnit(
  unit: Pick<GameUnit, 'isStartingLord' | 'isHero' | 'isNamedBoss'>,
): boolean {
  return Boolean(unit.isStartingLord || unit.isHero || unit.isNamedBoss);
}

export function isFast3DUnit(
  unit: Pick<GameUnit, 'isEnvoy' | 'maxMoves' | 'abilities'>,
): boolean {
  return Boolean(
    unit.isEnvoy ||
      unit.maxMoves >= 6 ||
      unit.abilities?.includes('skirmisher'),
  );
}

/**
 * 判斷單位是否屬於靜態 3D 棋子原型涵蓋對象；回傳 null 時維持原本 2.5D 顯示。
 * 優先序：dragon → cavalry → leader → fast
 */
export function classifyUnit3DArchetype(
  unit: Pick<
    GameUnit,
    | 'typeId'
    | 'race'
    | 'isStartingLord'
    | 'isHero'
    | 'isNamedBoss'
    | 'isEnvoy'
    | 'maxMoves'
    | 'abilities'
  >,
): Unit3DArchetype | null {
  if (isDragon3DUnit(unit)) {
    return 'dragon';
  }
  if (isCavalry3DUnit(unit)) {
    return 'cavalry';
  }
  if (isLeader3DUnit(unit)) {
    return 'leader';
  }
  if (isFast3DUnit(unit)) {
    return 'fast';
  }
  return null;
}

export function getRace3DScale(raceId: RaceId): number {
  if (raceId === 'creep') {
    return UNIT_3D_SIZE_TIER_SCALES.medium;
  }
  return RACE_3D_SCALE[raceId] ?? UNIT_3D_SIZE_TIER_SCALES.medium;
}

export function getUnit3DScale(
  unit: Pick<GameUnit, 'typeId' | 'race'>,
): number {
  if (isDragon3DUnit(unit)) {
    return UNIT_3D_SIZE_TIER_SCALES.huge;
  }
  if (unit.race === 'creep') {
    if (
      unit.typeId.includes('ogre') ||
      unit.typeId.includes('giant') ||
      unit.typeId.includes('devilsaur')
    ) {
      return UNIT_3D_SIZE_TIER_SCALES.large;
    }
    if (unit.typeId.includes('kobold')) {
      return UNIT_3D_SIZE_TIER_SCALES.small;
    }
    return UNIT_3D_SIZE_TIER_SCALES.medium;
  }
  return getRace3DScale(unit.race);
}

export function resolveDragonVisualTone(
  unit: Pick<GameUnit, 'typeId' | 'faction' | 'race'>,
): DragonVisualTone {
  if (unit.faction !== 'creep' && unit.race === 'dragonkin') {
    return 'playable';
  }
  const id = unit.typeId;
  if (id.includes('red')) return 'red';
  if (id.includes('blue')) return 'blue';
  if (id.includes('green')) return 'green';
  if (id.includes('bronze')) return 'bronze';
  return 'black';
}

export interface Unit3DMetrics {
  readonly archetype: Unit3DArchetype;
  readonly raceScale: number;
  readonly heightMult: number;
  readonly baseRingRatio: number;
  readonly pieceWidthPx: number;
  readonly pieceHeightPx: number;
  readonly isWildDragon: boolean;
  readonly isLeaderCrown: boolean;
  readonly dragonTone: DragonVisualTone;
}

/**
 * 計算單一靜態 3D 棋子於目前鏡頭倍率下的像素尺寸：
 * - 確保騎兵底座維持標準外徑以利點擊，垂直高度微調在種族體型倍率之上的 1.08x 內。
 * - 確保龍族橫向寬度嚴格落於單格直徑（2 * hexRadiusPx）之 0.85 ~ 0.95 內，且不額外疊高。
 */
export function computeUnit3DMetrics(
  unit: GameUnit,
  hexRadiusPx: number,
): Unit3DMetrics | null {
  const archetype = classifyUnit3DArchetype(unit);
  if (!archetype) {
    return null;
  }

  const hexDiameterPx = hexRadiusPx * 2;
  const raceScale = getUnit3DScale(unit);
  const heightMult = ARCHETYPE_HEIGHT_MULT[archetype];
  const isWildDragon = archetype === 'dragon' && unit.faction === 'creep';
  const isLeaderCrown = isLeader3DUnit(unit);
  const dragonTone = resolveDragonVisualTone(unit);

  // 基礎棋子寬高以單格半徑為基準，依種族體型倍率等比縮放並保留相鄰格餘裕
  const rawWidthPx =
    archetype === 'dragon'
      ? Math.min(hexDiameterPx * DRAGON_MAX_WIDTH_HEX_RATIO, hexRadiusPx * 1.24 * raceScale)
      : Math.min(hexDiameterPx * 0.86, hexRadiusPx * 1.12 * raceScale);

  const maxHeightPx =
    archetype === 'dragon'
      ? hexDiameterPx * 0.88
      : hexDiameterPx * 0.94;
  const rawHeightPx = Math.min(
    maxHeightPx,
    hexRadiusPx * 1.18 * raceScale * heightMult,
  );

  // 底座視覺環比例：騎兵維持標準外徑以利點擊，其餘依體型等比微調
  const baseRingRatio =
    archetype === 'cavalry'
      ? 1.0
      : Math.max(0.82, Math.min(1.16, raceScale));

  return {
    archetype,
    raceScale,
    heightMult,
    baseRingRatio,
    pieceWidthPx: Math.round(rawWidthPx * 10) / 10,
    pieceHeightPx: Math.round(rawHeightPx * 10) / 10,
    isWildDragon,
    isLeaderCrown,
    dragonTone,
  };
}

export function loadUnit3DPrototypeEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    return window.localStorage.getItem(UNIT_3D_PROTOTYPE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveUnit3DPrototypeEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(UNIT_3D_PROTOTYPE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota errors
  }
}
