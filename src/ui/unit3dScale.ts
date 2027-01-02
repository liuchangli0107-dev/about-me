/**
 * Static 3D Chess Piece Prototype — Racial Size Scaling & Archetype Rules
 * (Pure TypeScript, zero DOM / Canvas / Three.js dependencies)
 */

import type { FactionPresetId, RaceId } from '../core/factions';
import { isUnitVisibleUnderFog, type FactionFogView } from '../core/fog';
import { hexToPixel } from '../core/hex';
import type { PlayableFactionId } from '../core/pathfinding';
import { isUnitVisibleToSides, type GameState, type GameUnit } from '../core/state';
import {
  applyCameraViewTransform,
  createFittedCamera,
  type CameraState,
} from '../renderer/camera';

export type Unit3DSizeTier = 'small' | 'medium' | 'large' | 'huge';

export type Unit3DArchetype = 'leader' | 'fast' | 'cavalry' | 'raider' | 'dragon';

export type DragonVisualTone =
  | 'playable'
  | 'red'
  | 'blue'
  | 'green'
  | 'bronze'
  | 'black';

export const UNIT_3D_PROTOTYPE_STORAGE_KEY = 'hex_tactics_unit_3d_prototype_v1';

export type Unit3DRaceColorMode = 'per-race' | 'tri-group';

export type Unit3DRaceColorGroup = 'warm' | 'cool' | 'earth';

export interface Unit3DRaceAccent {
  readonly group: Unit3DRaceColorGroup;
  /** 底座細內圈種族代表色（不覆蓋外環勢力色） */
  readonly innerRing: string;
  /** 棋身肩帶／飾帶主色 */
  readonly sash: string;
  /** 棋身肩帶高光邊 */
  readonly sashHighlight: string;
}

/** 預設啟用全 21 種族各自代表色；可透過 'tri-group' 退回暖／冷／大地三群組 */
export const DEFAULT_UNIT_3D_RACE_COLOR_MODE: Unit3DRaceColorMode = 'per-race';

/** 退回模式：暖／冷／大地三群組收斂色表 */
export const UNIT_3D_TRI_GROUP_ACCENTS: Readonly<
  Record<Unit3DRaceColorGroup, Unit3DRaceAccent>
> = {
  warm: {
    group: 'warm',
    innerRing: '#fb923c',
    sash: '#ea580c',
    sashHighlight: '#fed7aa',
  },
  cool: {
    group: 'cool',
    innerRing: '#38bdf8',
    sash: '#2563eb',
    sashHighlight: '#bae6fd',
  },
  earth: {
    group: 'earth',
    innerRing: '#84cc16',
    sash: '#65a30d',
    sashHighlight: '#d9f99d',
  },
};

/**
 * 全 21 可玩種族代表色表（每種族具獨立內圈色與肩帶色，並標註所屬暖／冷／大地群組以利退回）：
 * - Small  (3): gnome, goblin, bilgewater-goblin
 * - Medium (15): human, night-elf, blood-elf, void-elf, nightborne, undead, dwarf, earthen,
 *                troll, zandalari-troll, pandaren, orc, worgen, kul-tiran, draenei
 * - Large  (2): tauren, ogre
 * - Huge   (1): dragonkin
 */
export const RACE_3D_ACCENT_COLORS: Readonly<
  Record<FactionPresetId, Unit3DRaceAccent>
> = {
  gnome: {
    group: 'cool',
    innerRing: '#60a5fa',
    sash: '#3b82f6',
    sashHighlight: '#dbeafe',
  },
  goblin: {
    group: 'warm',
    innerRing: '#fbbf24',
    sash: '#d97706',
    sashHighlight: '#fef3c7',
  },
  'bilgewater-goblin': {
    group: 'warm',
    innerRing: '#fb923c',
    sash: '#ea580c',
    sashHighlight: '#ffedd5',
  },
  human: {
    group: 'cool',
    innerRing: '#38bdf8',
    sash: '#1d4ed8',
    sashHighlight: '#bfdbfe',
  },
  'night-elf': {
    group: 'cool',
    innerRing: '#a78bfa',
    sash: '#6d28d9',
    sashHighlight: '#ede9fe',
  },
  'blood-elf': {
    group: 'warm',
    innerRing: '#f43f5e',
    sash: '#be123c',
    sashHighlight: '#ffe4e6',
  },
  'void-elf': {
    group: 'cool',
    innerRing: '#c084fc',
    sash: '#581c87',
    sashHighlight: '#f3e8ff',
  },
  nightborne: {
    group: 'cool',
    innerRing: '#818cf8',
    sash: '#4338ca',
    sashHighlight: '#e0e7ff',
  },
  undead: {
    group: 'cool',
    innerRing: '#2dd4bf',
    sash: '#0f766e',
    sashHighlight: '#ccfbf1',
  },
  dwarf: {
    group: 'earth',
    innerRing: '#f59e0b',
    sash: '#b45309',
    sashHighlight: '#fde68a',
  },
  earthen: {
    group: 'earth',
    innerRing: '#cbd5e1',
    sash: '#64748b',
    sashHighlight: '#f1f5f9',
  },
  troll: {
    group: 'earth',
    innerRing: '#34d399',
    sash: '#059669',
    sashHighlight: '#d1fae5',
  },
  'zandalari-troll': {
    group: 'warm',
    innerRing: '#facc15',
    sash: '#a16207',
    sashHighlight: '#fef9c3',
  },
  pandaren: {
    group: 'earth',
    innerRing: '#4ade80',
    sash: '#15803d',
    sashHighlight: '#dcfce7',
  },
  orc: {
    group: 'earth',
    innerRing: '#84cc16',
    sash: '#4d7c0f',
    sashHighlight: '#ecfccb',
  },
  worgen: {
    group: 'cool',
    innerRing: '#94a3b8',
    sash: '#334155',
    sashHighlight: '#e2e8f0',
  },
  'kul-tiran': {
    group: 'cool',
    innerRing: '#22d3ee',
    sash: '#0e7490',
    sashHighlight: '#cffafe',
  },
  draenei: {
    group: 'cool',
    innerRing: '#e879f9',
    sash: '#a21caf',
    sashHighlight: '#fae8ff',
  },
  tauren: {
    group: 'earth',
    innerRing: '#d97706',
    sash: '#9a3412',
    sashHighlight: '#fed7aa',
  },
  ogre: {
    group: 'earth',
    innerRing: '#a8a29e',
    sash: '#78716c',
    sashHighlight: '#e7e5e4',
  },
  dragonkin: {
    group: 'warm',
    innerRing: '#ef4444',
    sash: '#b91c1c',
    sashHighlight: '#fecaca',
  },
};

/**
 * 依色組模式解析種族代表色（細內圈與肩帶色）；
 * 野怪（`creep`）回傳 null 以尊重既有的野怪／中立視覺區分。
 */
export function resolveRace3DAccent(
  raceId: RaceId,
  mode: Unit3DRaceColorMode = DEFAULT_UNIT_3D_RACE_COLOR_MODE,
): Unit3DRaceAccent | null {
  if (raceId === 'creep') {
    return null;
  }
  const perRace = RACE_3D_ACCENT_COLORS[raceId];
  if (!perRace) {
    return null;
  }
  if (mode === 'tri-group') {
    return UNIT_3D_TRI_GROUP_ACCENTS[perRace.group];
  }
  return perRace;
}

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
 * - raider:  1.06（重裝掠奪者厚實肩甲與重兵器輪廓，不遮擋後方 HP 條）
 * - fast:    1.00（緊湊流線棋身）
 * - dragon:  1.00（高度不額外疊加，避免遮擋相鄰六角格與後方 HP 條）
 */
export const ARCHETYPE_HEIGHT_MULT: Readonly<Record<Unit3DArchetype, number>> = {
  leader: 1.1,
  cavalry: 1.08,
  raider: 1.06,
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
  'ogre-cavalry',
  'centaur-outrider',
  'centaur-khan',
  'merc-centaur-raider',
  'kodo-caravan',
  'human-wagon-caravan',
  'death-knight',
  'blood-death-knight',
  'frost-death-knight',
]);

/** 非騎乘型重裝掠奪者（如食人魔掠奪者：雙足重裝巨斧＋重型投槍，非坐騎單位） */
const HEAVY_RAIDER_EXACT_IDS = new Set<string>([
  'ogre-raider',
]);

const CAVALRY_KEYWORDS: readonly string[] = [
  'cavalry',
  'rider',
  'centaur',
  'charger',
  'lancer',
  'mounted',
  '騎兵',
  '騎手',
  '半人馬',
  '坐騎',
];

export interface Unit3DMetadataFields {
  readonly id?: string;
  readonly unitId?: string;
  readonly lordBaseTypeId?: string;
  readonly name?: string;
  readonly role?: string;
  readonly tag?: string;
  readonly tags?: readonly string[];
}

function collectNormalizedUnitTokens(
  unit: Partial<Pick<GameUnit, 'id' | 'typeId' | 'lordBaseTypeId' | 'name' | 'wildRole'>> &
    Unit3DMetadataFields,
): string[] {
  const rawValues: Array<string | undefined> = [
    unit.typeId,
    unit.unitId,
    unit.lordBaseTypeId,
    unit.id,
    unit.name,
    unit.role,
    unit.wildRole,
    unit.tag,
    ...(unit.tags ?? []),
  ];
  const tokens: string[] = [];
  for (const val of rawValues) {
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized.length > 0) {
        tokens.push(normalized);
      }
    }
  }
  return tokens;
}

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

export function isCavalry3DUnit(
  unit: Pick<GameUnit, 'typeId'> &
    Partial<Pick<GameUnit, 'id' | 'lordBaseTypeId' | 'name' | 'race' | 'wildRole'>> &
    Unit3DMetadataFields,
): boolean {
  const typeId = unit.typeId.trim().toLowerCase();
  const unitId = unit.unitId?.trim().toLowerCase() ?? '';
  const lordBaseTypeId = unit.lordBaseTypeId?.trim().toLowerCase() ?? '';
  if (
    CAVALRY_EXACT_IDS.has(typeId) ||
    (unitId.length > 0 && CAVALRY_EXACT_IDS.has(unitId)) ||
    (lordBaseTypeId.length > 0 && CAVALRY_EXACT_IDS.has(lordBaseTypeId))
  ) {
    return true;
  }

  const tokens = collectNormalizedUnitTokens(unit);
  const combined = tokens.join(' ');
  if (CAVALRY_KEYWORDS.some((kw) => combined.includes(kw))) {
    return true;
  }

  // 食人魔騎兵（含「騎」字樣但非一般掠奪者）歸類為騎兵坐騎群組
  const isOgre =
    unit.race === 'ogre' ||
    combined.includes('ogre') ||
    combined.includes('食人魔');
  if (isOgre && combined.includes('騎')) {
    return true;
  }

  return false;
}

/**
 * 判斷是否為重裝／掠奪者原型（如食人魔掠奪者 `ogre-raider` 與 `食人魔領主·食人魔掠奪者`）。
 * 明確區分非騎乘重裝掠奪者與真正的騎兵單位，避免誤套馬匹坐騎或落入輕裝 fast 輪廓。
 */
export function isHeavyRaider3DUnit(
  unit: Pick<GameUnit, 'typeId'> &
    Partial<Pick<GameUnit, 'id' | 'lordBaseTypeId' | 'name' | 'race' | 'wildRole'>> &
    Unit3DMetadataFields,
): boolean {
  const typeId = unit.typeId.trim().toLowerCase();
  const unitId = unit.unitId?.trim().toLowerCase() ?? '';
  const lordBaseTypeId = unit.lordBaseTypeId?.trim().toLowerCase() ?? '';
  if (
    HEAVY_RAIDER_EXACT_IDS.has(typeId) ||
    (unitId.length > 0 && HEAVY_RAIDER_EXACT_IDS.has(unitId)) ||
    (lordBaseTypeId.length > 0 && HEAVY_RAIDER_EXACT_IDS.has(lordBaseTypeId))
  ) {
    return true;
  }

  const combined = collectNormalizedUnitTokens(unit).join(' ');
  const isOgre =
    unit.race === 'ogre' ||
    combined.includes('ogre') ||
    combined.includes('食人魔');
  return isOgre && (combined.includes('raider') || combined.includes('掠奪'));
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
 * 優先序：dragon → cavalry → raider → leader → fast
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
  > &
    Partial<Pick<GameUnit, 'id' | 'lordBaseTypeId' | 'name' | 'wildRole'>> &
    Unit3DMetadataFields,
): Unit3DArchetype | null {
  if (isDragon3DUnit(unit)) {
    return 'dragon';
  }
  if (isCavalry3DUnit(unit)) {
    return 'cavalry';
  }
  if (isHeavyRaider3DUnit(unit)) {
    return 'raider';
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
  unit: Pick<GameUnit, 'typeId' | 'race'> &
    Partial<Pick<GameUnit, 'id' | 'name'>> &
    Pick<Unit3DMetadataFields, 'unitId' | 'tag' | 'tags'>,
): number {
  if (isDragon3DUnit(unit)) {
    return UNIT_3D_SIZE_TIER_SCALES.huge;
  }
  if (unit.race === 'creep') {
    const combined = collectNormalizedUnitTokens(unit).join(' ');
    if (
      combined.includes('ogre') ||
      combined.includes('食人魔') ||
      combined.includes('giant') ||
      combined.includes('devilsaur')
    ) {
      return UNIT_3D_SIZE_TIER_SCALES.large;
    }
    if (combined.includes('kobold')) {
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
      : archetype === 'cavalry'
        ? Math.min(hexDiameterPx * 0.9, hexRadiusPx * 1.48 * raceScale)
        : Math.min(hexDiameterPx * 0.86, hexRadiusPx * 1.12 * raceScale);

  const maxHeightPx =
    archetype === 'dragon'
      ? hexDiameterPx * 0.88
      : archetype === 'cavalry'
        ? hexDiameterPx * 0.96
        : hexDiameterPx * 0.94;
  const rawHeightPx = Math.min(
    maxHeightPx,
    archetype === 'cavalry'
      ? hexRadiusPx * 1.38 * raceScale * heightMult
      : hexRadiusPx * 1.18 * raceScale * heightMult,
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

/**
 * Unit3DOverlay 螢幕投影顯示放大倍率（可調常數）：
 * 在保留單格邏輯縮放與四階種族倍率（0.82 / 1.0 / 1.2 / 1.35）的前提下，
 * 放大 1.6x 讓領主冠冕、無武器純人型＋坐騎剪影與食人魔體型在 100% 與 280% 縮放皆清晰可辨。
 */
export const UNIT_3D_OVERLAY_DISPLAY_SCALE = 1.6;

/**
 * 3D 棋子垂直錨點比例（相對於 viewBox 0..116）：
 * 底座中心位於 y≈92.8（0.80），貼合六角格心並讓下方血條留在格內、不遮擋相鄰六角格。
 */
export const UNIT_3D_OVERLAY_ANCHOR_Y_RATIO = 0.8;

export interface ProjectedUnit3DItem {
  readonly unit: GameUnit;
  readonly metrics: Unit3DMetrics;
  readonly displayWidthPx: number;
  readonly displayHeightPx: number;
  readonly x: number;
  readonly y: number;
  readonly left: number;
  readonly top: number;
}

export interface ProjectUnitsFor3DOverlayInput {
  readonly state: GameState;
  readonly hexSize: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly zoomScale: number;
  readonly panX: number;
  readonly panY: number;
  readonly camera?: CameraState;
  readonly displayScale?: number;
  readonly fogView: FactionFogView | null;
  readonly viewerSides: readonly PlayableFactionId[];
}

/**
 * 開啟 3D 棋子模式時，過濾掉已由 Unit3DOverlay 接手繪製的單位，
 * 避免底層 2.5D Canvas 重複繪製並與 3D 棋子疊影遮擋；未涵蓋的一般步兵仍保留 2.5D 繪製。
 */
export function filterCanvasUnitsFor3DMode(
  units: readonly GameUnit[],
  showUnit3DPrototype: boolean,
): readonly GameUnit[] {
  if (!showUnit3DPrototype) {
    return units;
  }
  return units.filter((unit) => classifyUnit3DArchetype(unit) === null);
}

/**
 * 計算 Unit3DOverlay 應渲染的所有靜態 3D 棋子清單與螢幕投影座標（純函式，供 UI 與單元測試共用）。
 */
export function projectUnitsFor3DOverlay(
  input: ProjectUnitsFor3DOverlayInput,
): readonly ProjectedUnit3DItem[] {
  const {
    state,
    hexSize,
    viewportWidth,
    viewportHeight,
    zoomScale,
    panX,
    panY,
    camera,
    displayScale = UNIT_3D_OVERLAY_DISPLAY_SCALE,
    fogView,
    viewerSides,
  } = input;

  const cam =
    camera ??
    applyCameraViewTransform(
      createFittedCamera(
        state.map,
        hexSize,
        viewportWidth,
        viewportHeight,
        1,
        20,
      ),
      zoomScale,
      panX,
      panY,
    );
  const effectiveDisplayScale = Math.max(0.5, displayScale);
  const hexRadiusPx = hexSize * cam.zoom;
  const cullPad = hexRadiusPx * 2.4 * Math.max(1, effectiveDisplayScale);

  const items: ProjectedUnit3DItem[] = [];

  for (const unit of state.units) {
    if (unit.hp <= 0) continue;
    if (fogView && !isUnitVisibleUnderFog(fogView, unit)) continue;
    if (!isUnitVisibleToSides(state, unit, viewerSides)) continue;

    const metrics = computeUnit3DMetrics(unit, hexRadiusPx);
    if (!metrics) continue;

    const worldPt = hexToPixel(unit.position, hexSize);
    const x = worldPt.x * cam.zoom + cam.offsetX;
    const y = worldPt.y * cam.zoom + cam.offsetY;

    if (
      x < -cullPad ||
      x > viewportWidth + cullPad ||
      y < -cullPad ||
      y > viewportHeight + cullPad
    ) {
      continue;
    }

    const displayWidthPx =
      Math.round(metrics.pieceWidthPx * effectiveDisplayScale * 10) / 10;
    const displayHeightPx =
      Math.round(metrics.pieceHeightPx * effectiveDisplayScale * 10) / 10;
    const left = x - displayWidthPx / 2;
    const top = y - displayHeightPx * UNIT_3D_OVERLAY_ANCHOR_Y_RATIO;
    items.push({
      unit,
      metrics,
      displayWidthPx,
      displayHeightPx,
      x,
      y,
      left,
      top,
    });
  }

  // Painter's order: draw upper rows first so foreground chess pedestals sit cleanly in front
  items.sort((a, b) => a.y - b.y || a.x - b.x);
  return items;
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
