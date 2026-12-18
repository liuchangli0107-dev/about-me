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
  | 'ogre';

export type FactionPresetId = RaceId;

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

/**
 * Compute effective movement cost for entering `coord` considering racial terrain affinity.
 */
export function getUnitMoveCost(
  map: GameMap,
  coord: OffsetCoord,
  raceId?: RaceId,
): number {
  const terrain = getTerrainAt(map, coord);
  if (!terrain) {
    return Number.POSITIVE_INFINITY;
  }
  if (!raceId) {
    return terrain.moveCost;
  }
  const override = RACES[raceId]?.terrainOverrides[terrain.id];
  return override?.moveCost ?? terrain.moveCost;
}

/**
 * Compute effective terrain defense (evasion %) on `coord` considering racial terrain affinity.
 * Higher defense = lower enemy hit chance (100 - defense).
 */
export function getUnitTerrainDefense(
  map: GameMap,
  coord: OffsetCoord,
  raceId?: RaceId,
): number {
  const terrain = getTerrainAt(map, coord);
  if (!terrain) {
    return 0;
  }
  if (!raceId) {
    return terrain.defense;
  }
  const override = RACES[raceId]?.terrainOverrides[terrain.id];
  return override?.defense ?? terrain.defense;
}
