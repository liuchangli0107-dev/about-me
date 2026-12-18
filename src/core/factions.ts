/**
 * Pure TypeScript Wesnoth Factions & Races Core
 * Provides racial terrain movement & defense (evasion) overrides.
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

import rawFactionsData from '../data/factions.json';
import type { Alignment } from './combat';
import type { OffsetCoord } from './hex';
import { getTerrainAt, type GameMap, type TerrainId } from './map';

export type RaceId = 'human' | 'elf' | 'orc' | 'dwarf';

export type FactionPresetId =
  | 'loyalists'
  | 'rebels'
  | 'northerners'
  | 'knalgans';

export interface TerrainModifier {
  readonly moveCost?: number;
  readonly defense?: number;
}

export interface RaceDef {
  readonly id: RaceId;
  readonly name: string;
  readonly traitSummary: string;
  readonly terrainOverrides: Readonly<Partial<Record<TerrainId, TerrainModifier>>>;
}

export interface FactionPresetDef {
  readonly id: FactionPresetId;
  readonly name: string;
  readonly raceId: RaceId;
  readonly alignment: Alignment;
  readonly description: string;
  readonly recruitIds: readonly string[];
  readonly starterIds: readonly string[];
}

interface RawFactionsFile {
  readonly races: Record<RaceId, RaceDef>;
  readonly factions: Record<FactionPresetId, FactionPresetDef>;
}

const DATA = rawFactionsData as RawFactionsFile;

export const RACES: Readonly<Record<RaceId, RaceDef>> = DATA.races;
export const FACTION_PRESETS: Readonly<Record<FactionPresetId, FactionPresetDef>> =
  DATA.factions;

export const FACTION_PRESET_IDS: readonly FactionPresetId[] = [
  'loyalists',
  'rebels',
  'northerners',
  'knalgans',
] as const;

export function getRaceDef(raceId: RaceId): RaceDef {
  return RACES[raceId];
}

export function getFactionPreset(id: FactionPresetId): FactionPresetDef {
  return FACTION_PRESETS[id];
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
