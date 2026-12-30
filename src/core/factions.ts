/**
 * Pure TypeScript World of Warcraft Factions & Races Core
 * Provides Alliance vs Horde camps, 6 playable races, and racial terrain overrides.
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

import rawFactionsData from '../data/factions.json';
import type { Alignment } from './combat';
import type { OffsetCoord } from './hex';
import { getTerrainAt, type GameMap, type TerrainId } from './map';

export type CampId = 'alliance' | 'horde' | 'neutral';

export type RaceId =
  | 'human'
  | 'night-elf'
  | 'dwarf'
  | 'draenei'
  | 'worgen'
  | 'gnome'
  | 'void-elf'
  | 'kul-tiran'
  | 'orc'
  | 'tauren'
  | 'undead'
  | 'blood-elf'
  | 'troll'
  | 'nightborne'
  | 'bilgewater-goblin'
  | 'zandalari-troll'
  | 'pandaren'
  | 'goblin'
  | 'earthen'
  | 'ogre'
  | 'dragonkin'
  | 'creep';

export type FactionPresetId = Exclude<RaceId, 'creep'>;

export interface CampDef {
  readonly id: CampId;
  readonly name: string;
  readonly englishName: string;
  readonly motto: string;
}

export interface TerrainModifier {
  readonly moveCost?: number;
  readonly defense?: number;
}

export interface RaceDef {
  readonly id: RaceId;
  readonly name: string;
  readonly camp: CampId;
  readonly traitSummary: string;
  readonly terrainOverrides: Readonly<Partial<Record<TerrainId, TerrainModifier>>>;
}

export interface FactionPresetDef {
  readonly id: FactionPresetId;
  readonly name: string;
  readonly camp: CampId;
  readonly raceId: RaceId;
  readonly alignment: Alignment;
  readonly description: string;
  readonly recruitIds: readonly string[];
  readonly starterIds: readonly string[];
  readonly heroId?: string;
  readonly heroIds?: readonly string[];
}

export function getFactionHeroIds(preset: FactionPresetDef): readonly string[] {
  if (preset.heroIds && preset.heroIds.length > 0) {
    return preset.heroIds;
  }
  return preset.heroId ? [preset.heroId] : [];
}

interface RawFactionsFile {
  readonly camps: Record<CampId, CampDef>;
  readonly races: Record<RaceId, RaceDef>;
  readonly factions: Record<FactionPresetId, FactionPresetDef>;
}

const DATA = rawFactionsData as RawFactionsFile;

export const CAMPS: Readonly<Record<CampId, CampDef>> = DATA.camps;
export const CAMP_IDS: readonly CampId[] = ['alliance', 'horde', 'neutral'] as const;
export const RACES: Readonly<Record<RaceId, RaceDef>> = DATA.races;
export const FACTION_PRESETS: Readonly<Record<FactionPresetId, FactionPresetDef>> =
  DATA.factions;

export const FACTION_PRESET_IDS: readonly FactionPresetId[] = [
  'human',
  'night-elf',
  'dwarf',
  'draenei',
  'worgen',
  'gnome',
  'void-elf',
  'kul-tiran',
  'orc',
  'tauren',
  'undead',
  'blood-elf',
  'troll',
  'nightborne',
  'bilgewater-goblin',
  'zandalari-troll',
  'pandaren',
  'goblin',
  'earthen',
  'ogre',
  'dragonkin',
] as const;

export function getCampDef(campId: CampId): CampDef {
  return CAMPS[campId];
}

export function getRaceDef(raceId: RaceId): RaceDef {
  return RACES[raceId];
}

export function getFactionPreset(id: FactionPresetId): FactionPresetDef {
  return FACTION_PRESETS[id];
}

export function getFactionsByCamp(camp: CampId): readonly FactionPresetDef[] {
  return FACTION_PRESET_IDS.map((id) => FACTION_PRESETS[id]).filter(
    (preset) => preset.camp === camp,
  );
}

export type HomelandTerrainId = 'grassland' | 'forest' | 'hills';

/**
 * 依種族地形天賦回傳最有利於該種族的城堡周邊地貌（內環主地形與外環副地形）。
 * 僅使用可通行自然地形（草地／森林／丘陵），不覆蓋建築與河流要衝。
 */
export function getRaceFavoredTerrains(raceId: RaceId): {
  readonly primary: HomelandTerrainId;
  readonly secondary: HomelandTerrainId;
} {
  switch (raceId) {
    case 'night-elf':
    case 'troll':
      return { primary: 'forest', secondary: 'forest' };
    case 'worgen':
    case 'blood-elf':
    case 'nightborne':
    case 'void-elf':
    case 'zandalari-troll':
    case 'pandaren':
      return { primary: 'forest', secondary: 'grassland' };
    case 'undead':
      return { primary: 'forest', secondary: 'hills' };
    case 'dwarf':
    case 'earthen':
    case 'orc':
      return { primary: 'hills', secondary: 'hills' };
    case 'gnome':
    case 'goblin':
    case 'bilgewater-goblin':
    case 'ogre':
    case 'dragonkin':
      return { primary: 'hills', secondary: 'grassland' };
    case 'tauren':
      return { primary: 'grassland', secondary: 'hills' };
    case 'human':
    case 'draenei':
    case 'kul-tiran':
    default:
      return { primary: 'grassland', secondary: 'grassland' };
  }
}

/**
 * 種族友好度（外交關係）映射表：key 格式為 `${raceA}->${raceB}`，數值範圍 -100..+100。
 * - +100 .. +51：崇拜／至交盟友（AI 嚴格不互攻）
 * - +50  .. +1 ：友善盟友（聯盟內／部落內預設位於 50..0，AI 不主動攻擊）
 * - 0          ：中立休戰（AI 不主動攻擊）
 * - -1   .. -49：戒備敵意（AI 可交戰，可透過商隊貿易改善）
 * - -50  .. -99：深仇敵對（聯盟 ↔ 部落預設位於 -50 以下，AI 優先集火）
 * - -100       ：不可調和世仇（Irreconcilable Blood Feud：鎖死 -100，商隊不可貿易且無法調解）
 */
export type RacialHatredMap = Readonly<Record<string, number>>;
export type RacialFriendlinessMap = RacialHatredMap;

export const MAX_FRIENDLINESS = 100;
export const MIN_FRIENDLINESS = -100;
export const IRRECONCILABLE_FEUD = -100;

export function hatredKey(attackerRace: RaceId, targetRace: RaceId): string {
  return `${attackerRace}->${targetRace}`;
}

export function friendlinessKey(raceA: RaceId, raceB: RaceId): string {
  return `${raceA}->${raceB}`;
}

export function isIrreconcilableFeud(friendliness: number): boolean {
  return friendliness <= IRRECONCILABLE_FEUD;
}

/**
 * 查詢指定種族的「世仇／最深宿敵」種族列表（用於外交協調後「擊殺對方的世仇單位」任務）：
 * 1. 優先回傳所有與 targetRace 友好度為 -100（不可調和世仇）的種族；
 * 2. 若無 -100 世仇，則挑選所有與 targetRace 友好度 < 0（優先 <= -50）中最敵對的前 2 個種族；
 * 3. 自動排除協調發起方自身種族（excludeRace），避免任務要求擊殺自己人。
 */
export function getSwornEnemyRaces(
  targetRace: RaceId,
  customMap?: RacialFriendlinessMap,
  excludeRace?: RaceId,
): readonly RaceId[] {
  const candidates = FACTION_PRESET_IDS.filter(
    (r) => r !== targetRace && r !== excludeRace,
  );
  const scored = candidates.map((r) => ({
    race: r,
    rel: getRacialFriendliness(targetRace, r, customMap),
  }));

  const exactFeuds = scored
    .filter((item) => item.rel <= IRRECONCILABLE_FEUD)
    .map((item) => item.race);
  if (exactFeuds.length > 0) {
    return exactFeuds;
  }

  const deepEnemies = scored
    .filter((item) => item.rel < 0)
    .sort((a, b) => a.rel - b.rel);
  if (deepEnemies.length === 0) {
    return [];
  }
  const worstRel = deepEnemies[0].rel;
  // 回傳所有與最深敵意相差 <= 15 的宿敵種族（最多 3 個）
  return deepEnemies
    .filter((item) => item.rel <= Math.min(-1, worstRel + 15))
    .slice(0, 3)
    .map((item) => item.race);
}

export function getFriendlinessStatusLabel(friendliness: number): string {
  if (friendliness <= IRRECONCILABLE_FEUD) return '不可調和世仇';
  if (friendliness <= -50) return '深仇敵對';
  if (friendliness < 0) return '敵對戒備';
  if (friendliness === 0) return '中立休戰';
  if (friendliness <= 50) return '友善盟邦';
  return '至交崇拜';
}

/**
 * 判斷兩個種族是否同屬聯盟或同屬部落。
 */
export function areSameCampAllies(raceA: RaceId, raceB: RaceId): boolean {
  const campA = RACES[raceA]?.camp;
  const campB = RACES[raceB]?.camp;
  if (!campA || !campB) return false;
  return campA === campB && (campA === 'alliance' || campA === 'horde');
}

function pairKeySorted(a: RaceId, b: RaceId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * 經典魔獸種族間預設友好度特例表（無方向性對稱）：
 * - 聯盟 ↔ 聯盟：一律介於 50 到 0
 * - 部落 ↔ 部落：一律介於 50 到 0
 * - 聯盟 ↔ 部落：一律介於 0 到 -50 以下（含 -100 不可調和世仇）
 */
const DEFAULT_PAIR_FRIENDLINESS: Readonly<Record<string, number>> = {
  // 聯盟內部（50 .. 0）
  [pairKeySorted('human', 'dwarf')]: 50,
  [pairKeySorted('human', 'kul-tiran')]: 50,
  [pairKeySorted('dwarf', 'gnome')]: 50,
  [pairKeySorted('human', 'gnome')]: 45,
  [pairKeySorted('human', 'draenei')]: 40,
  [pairKeySorted('dwarf', 'kul-tiran')]: 40,
  [pairKeySorted('night-elf', 'worgen')]: 40,
  [pairKeySorted('human', 'night-elf')]: 35,
  [pairKeySorted('dwarf', 'draenei')]: 35,
  [pairKeySorted('gnome', 'kul-tiran')]: 35,
  [pairKeySorted('human', 'worgen')]: 30,
  [pairKeySorted('human', 'void-elf')]: 30,
  [pairKeySorted('night-elf', 'draenei')]: 30,
  [pairKeySorted('night-elf', 'void-elf')]: 25,
  [pairKeySorted('worgen', 'gnome')]: 20,
  [pairKeySorted('night-elf', 'gnome')]: 15,
  [pairKeySorted('draenei', 'worgen')]: 25,
  // 部落內部（50 .. 0）
  [pairKeySorted('orc', 'tauren')]: 50,
  [pairKeySorted('orc', 'troll')]: 50,
  [pairKeySorted('troll', 'zandalari-troll')]: 50,
  [pairKeySorted('blood-elf', 'nightborne')]: 50,
  [pairKeySorted('tauren', 'troll')]: 45,
  [pairKeySorted('orc', 'bilgewater-goblin')]: 40,
  [pairKeySorted('orc', 'zandalari-troll')]: 40,
  [pairKeySorted('tauren', 'zandalari-troll')]: 40,
  [pairKeySorted('blood-elf', 'zandalari-troll')]: 35,
  [pairKeySorted('blood-elf', 'undead')]: 30,
  [pairKeySorted('bilgewater-goblin', 'zandalari-troll')]: 30,
  [pairKeySorted('orc', 'blood-elf')]: 25,
  [pairKeySorted('undead', 'bilgewater-goblin')]: 25,
  [pairKeySorted('troll', 'undead')]: 20,
  [pairKeySorted('orc', 'undead')]: 15,
  [pairKeySorted('nightborne', 'undead')]: 15,
  [pairKeySorted('tauren', 'undead')]: 10,
  // 聯盟 ↔ 部落（-50 以下至 -100 不可調和世仇）
  [pairKeySorted('worgen', 'undead')]: -100, // 吉爾尼斯滅國血仇：不可調和世仇
  [pairKeySorted('draenei', 'orc')]: -100, // 德拉諾血仇：不可調和世仇
  [pairKeySorted('human', 'undead')]: -85,
  [pairKeySorted('kul-tiran', 'zandalari-troll')]: -85,
  [pairKeySorted('night-elf', 'undead')]: -80,
  [pairKeySorted('void-elf', 'blood-elf')]: -80,
  [pairKeySorted('human', 'orc')]: -75,
  [pairKeySorted('dwarf', 'undead')]: -75,
  [pairKeySorted('gnome', 'bilgewater-goblin')]: -75,
  [pairKeySorted('night-elf', 'orc')]: -70,
  [pairKeySorted('dwarf', 'bilgewater-goblin')]: -70,
  [pairKeySorted('dwarf', 'orc')]: -65,
  [pairKeySorted('night-elf', 'blood-elf')]: -60,
};

export function getDefaultRacialFriendliness(
  raceA: RaceId,
  raceB: RaceId,
): number {
  if (raceA === 'creep' && raceB === 'creep') {
    return 50;
  }
  if (raceA === 'creep' || raceB === 'creep') {
    return -75;
  }
  if (raceA === raceB) {
    return 50;
  }
  const campA = RACES[raceA]?.camp;
  const campB = RACES[raceB]?.camp;
  // 中立種族與其他所有可玩種族（聯盟／部落／其他中立）之間預設友好度一律為 0
  if (campA === 'neutral' || campB === 'neutral') {
    return 0;
  }
  const preset = DEFAULT_PAIR_FRIENDLINESS[pairKeySorted(raceA, raceB)];
  if (preset !== undefined) {
    return preset;
  }
  if (campA === 'alliance' && campB === 'alliance') {
    return 30;
  }
  if (campA === 'horde' && campB === 'horde') {
    return 25;
  }
  if (
    (campA === 'alliance' && campB === 'horde') ||
    (campA === 'horde' && campB === 'alliance')
  ) {
    return -55;
  }
  return 0;
}

export function getRacialFriendliness(
  raceA: RaceId,
  raceB: RaceId,
  customMap?: RacialFriendlinessMap,
): number {
  const raw = customMap?.[friendlinessKey(raceA, raceB)];
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(MIN_FRIENDLINESS, Math.min(MAX_FRIENDLINESS, Math.round(raw)));
  }
  return getDefaultRacialFriendliness(raceA, raceB);
}

/**
 * 依指定增量調整雙方種族的雙向友好度（-100..+100）。
 * 若目前為 -100「不可調和世仇」且試圖提升（delta > 0），則維持 -100 不變！
 */
export function adjustRacialFriendliness(
  existing: RacialFriendlinessMap | undefined,
  raceA: RaceId,
  raceB: RaceId,
  delta: number,
  symmetric = true,
): {
  readonly map: RacialFriendlinessMap;
  readonly nextValue: number;
  readonly blockedByFeud: boolean;
} {
  const currentAB = getRacialFriendliness(raceA, raceB, existing);
  if (delta > 0 && isIrreconcilableFeud(currentAB)) {
    return {
      map: existing ?? {},
      nextValue: IRRECONCILABLE_FEUD,
      blockedByFeud: true,
    };
  }
  const nextAB = Math.max(
    MIN_FRIENDLINESS,
    Math.min(MAX_FRIENDLINESS, Math.round(currentAB + delta)),
  );
  const nextMap: Record<string, number> = {
    ...(existing ?? {}),
    [friendlinessKey(raceA, raceB)]: nextAB,
  };
  if (symmetric && raceA !== raceB) {
    const currentBA = getRacialFriendliness(raceB, raceA, existing);
    if (!(delta > 0 && isIrreconcilableFeud(currentBA))) {
      nextMap[friendlinessKey(raceB, raceA)] = Math.max(
        MIN_FRIENDLINESS,
        Math.min(MAX_FRIENDLINESS, Math.round(currentBA + delta)),
      );
    }
  }
  return {
    map: nextMap,
    nextValue: nextAB,
    blockedByFeud: false,
  };
}

/**
 * 相容舊版函式別名：回傳種族友好度（+100 最友好 ～ -100 不可調和世仇）。
 */
export function getDefaultRacialHatred(
  attackerRace: RaceId,
  targetRace: RaceId,
): number {
  return getDefaultRacialFriendliness(attackerRace, targetRace);
}

export function getRacialHatred(
  attackerRace: RaceId,
  targetRace: RaceId,
  customHatred?: RacialHatredMap,
): number {
  return getRacialFriendliness(attackerRace, targetRace, customHatred);
}

/**
 * 判斷 AI 單位是否允許對目標種族發動攻擊（或奪取其建築）：
 * - 友好度 >= 0（中立休戰／友善／至交）：AI 不主動攻擊
 * - 友好度 < 0（敵對戒備／深仇敵對／不可調和世仇 -100）：AI 可交戰
 */
export function canAiAttackTarget(
  attackerRace: RaceId,
  targetRace: RaceId,
  customMap?: RacialFriendlinessMap,
): boolean {
  if (attackerRace === 'creep' && targetRace === 'creep') {
    return false;
  }
  return getRacialFriendliness(attackerRace, targetRace, customMap) < 0;
}

/**
 * 判斷兩個單位之間是否存在混血血脈親和關係（其中一方為混血英雄且其原混血種族包含對方種族）。
 */
export function hasUnitRaceAffinity(
  unitA: { readonly race?: RaceId; readonly affinityRaces?: readonly RaceId[] },
  unitB: { readonly race?: RaceId; readonly affinityRaces?: readonly RaceId[] },
): boolean {
  if (
    unitA.affinityRaces?.length &&
    unitB.race &&
    unitA.affinityRaces.includes(unitB.race)
  ) {
    return true;
  }
  if (
    unitB.affinityRaces?.length &&
    unitA.race &&
    unitB.affinityRaces.includes(unitA.race)
  ) {
    return true;
  }
  if (unitA.affinityRaces?.length && unitB.affinityRaces?.length) {
    return unitA.affinityRaces.some((r) => unitB.affinityRaces?.includes(r));
  }
  return false;
}

/**
 * 計算兩個具體單位間的有效友好度（-100..+100）：
 * 若雙方具備混血種族親和性且原本為負友好度（敵對），敵意減半（數值向 0 趨近一半）。
 */
export function getEffectiveUnitFriendliness(
  attacker: { readonly race: RaceId; readonly affinityRaces?: readonly RaceId[] },
  defender: { readonly race: RaceId; readonly affinityRaces?: readonly RaceId[] },
  customMap?: RacialFriendlinessMap,
): number {
  const base = getRacialFriendliness(attacker.race, defender.race, customMap);
  if (base < 0 && hasUnitRaceAffinity(attacker, defender)) {
    return Math.ceil(base * 0.5);
  }
  return base;
}

export function getEffectiveUnitHatred(
  attacker: { readonly race: RaceId; readonly affinityRaces?: readonly RaceId[] },
  defender: { readonly race: RaceId; readonly affinityRaces?: readonly RaceId[] },
  customHatred?: RacialHatredMap,
): number {
  return getEffectiveUnitFriendliness(attacker, defender, customHatred);
}

/**
 * Compute effective movement cost for entering `coord` considering racial terrain affinity.
 * Flying units ignore all passable terrain penalties (cost 1, including rivers/forests/hills).
 * Hybrid heroes inherit the lowest (best) movement cost among their parent affinity races.
 */
export function getUnitMoveCost(
  map: GameMap,
  coord: OffsetCoord,
  raceId?: RaceId,
  affinityRaces?: readonly RaceId[],
  isFlying?: boolean,
): number {
  const terrain = getTerrainAt(map, coord);
  if (!terrain) {
    return Number.POSITIVE_INFINITY;
  }
  if (isFlying && terrain.id !== 'lair') {
    return 1;
  }
  const racesToCheck: RaceId[] = [];
  if (raceId) {
    racesToCheck.push(raceId);
  }
  if (affinityRaces) {
    for (const r of affinityRaces) {
      if (!racesToCheck.includes(r)) {
        racesToCheck.push(r);
      }
    }
  }
  if (racesToCheck.length === 0) {
    return terrain.moveCost;
  }
  let bestCost = terrain.moveCost;
  for (const r of racesToCheck) {
    const cost = RACES[r]?.terrainOverrides[terrain.id]?.moveCost ?? terrain.moveCost;
    if (cost < bestCost) {
      bestCost = cost;
    }
  }
  return bestCost;
}

/**
 * Compute effective terrain defense (evasion %) on `coord` considering racial terrain affinity.
 * Hybrid heroes inherit the highest (best) defense among their parent affinity races.
 * Higher defense = lower enemy hit chance (100 - defense).
 */
export function getUnitTerrainDefense(
  map: GameMap,
  coord: OffsetCoord,
  raceId?: RaceId,
  affinityRaces?: readonly RaceId[],
): number {
  const terrain = getTerrainAt(map, coord);
  if (!terrain) {
    return 0;
  }
  const racesToCheck: RaceId[] = [];
  if (raceId) {
    racesToCheck.push(raceId);
  }
  if (affinityRaces) {
    for (const r of affinityRaces) {
      if (!racesToCheck.includes(r)) {
        racesToCheck.push(r);
      }
    }
  }
  if (racesToCheck.length === 0) {
    return terrain.defense;
  }
  let bestDef = terrain.defense;
  for (const r of racesToCheck) {
    const def = RACES[r]?.terrainOverrides[terrain.id]?.defense ?? terrain.defense;
    if (def > bestDef) {
      bestDef = def;
    }
  }
  return bestDef;
}
