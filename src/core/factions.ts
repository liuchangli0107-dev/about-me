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
  | 'orc'
  | 'tauren'
  | 'undead'
  | 'blood-elf'
  | 'troll'
  | 'nightborne'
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
  'orc',
  'tauren',
  'undead',
  'blood-elf',
  'troll',
  'nightborne',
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
    case 'ogre':
    case 'dragonkin':
      return { primary: 'hills', secondary: 'grassland' };
    case 'tauren':
      return { primary: 'grassland', secondary: 'hills' };
    case 'human':
    case 'draenei':
    default:
      return { primary: 'grassland', secondary: 'grassland' };
  }
}

/**
 * 種族仇恨值映射表：key 格式為 `${attackerRace}->${targetRace}`，數值範圍 0..100。
 * - 0：停戰／不主動攻擊
 * - 1..100：數值越高，AI 越優先鎖定並攻擊該種族
 */
export type RacialHatredMap = Readonly<Record<string, number>>;

export function hatredKey(attackerRace: RaceId, targetRace: RaceId): string {
  return `${attackerRace}->${targetRace}`;
}

/**
 * 判斷兩個種族是否同屬聯盟或同屬部落（同陣營同盟，AI 嚴格不互相攻擊）。
 * 中立種族彼此獨立，不自動結盟（可透過種族仇恨值設為 0 達成休戰）。
 */
export function areSameCampAllies(raceA: RaceId, raceB: RaceId): boolean {
  const campA = RACES[raceA]?.camp;
  const campB = RACES[raceB]?.camp;
  if (!campA || !campB) return false;
  return campA === campB && (campA === 'alliance' || campA === 'horde');
}

export function getDefaultRacialHatred(
  attackerRace: RaceId,
  targetRace: RaceId,
): number {
  if (attackerRace === 'creep' && targetRace === 'creep') {
    return 0;
  }
  if (attackerRace === 'creep' || targetRace === 'creep') {
    return 75;
  }
  if (areSameCampAllies(attackerRace, targetRace)) {
    return 0;
  }
  const campA = RACES[attackerRace]?.camp;
  const campB = RACES[targetRace]?.camp;
  if (
    (campA === 'alliance' && campB === 'horde') ||
    (campA === 'horde' && campB === 'alliance')
  ) {
    return 100;
  }
  return 50;
}

export function getRacialHatred(
  attackerRace: RaceId,
  targetRace: RaceId,
  customHatred?: RacialHatredMap,
): number {
  // 規則保障：聯盟內種族、部落內種族 AI 永遠不互相攻擊（仇恨值鎖定為 0）
  if (areSameCampAllies(attackerRace, targetRace)) {
    return 0;
  }
  const raw = customHatred?.[hatredKey(attackerRace, targetRace)];
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(100, Math.round(raw)));
  }
  return getDefaultRacialHatred(attackerRace, targetRace);
}

/**
 * 判斷 AI 單位是否允許對目標種族發動攻擊（或奪取其建築）。
 */
export function canAiAttackTarget(
  attackerRace: RaceId,
  targetRace: RaceId,
  customHatred?: RacialHatredMap,
): boolean {
  if (attackerRace === 'creep' && targetRace === 'creep') {
    return false;
  }
  if (areSameCampAllies(attackerRace, targetRace)) {
    return false;
  }
  return getRacialHatred(attackerRace, targetRace, customHatred) > 0;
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
 * 計算兩個具體單位間的有效仇恨值：若雙方具備混血種族親和性，仇恨值減半（體現血脈親和，不優先集火原血脈同胞）。
 */
export function getEffectiveUnitHatred(
  attacker: { readonly race: RaceId; readonly affinityRaces?: readonly RaceId[] },
  defender: { readonly race: RaceId; readonly affinityRaces?: readonly RaceId[] },
  customHatred?: RacialHatredMap,
): number {
  const baseHatred = getRacialHatred(attacker.race, defender.race, customHatred);
  if (baseHatred <= 0) {
    return 0;
  }
  if (hasUnitRaceAffinity(attacker, defender)) {
    return Math.floor(baseHatred * 0.5);
  }
  return baseHatred;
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
