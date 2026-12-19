/**
 * Pure TypeScript Fog of War (戰爭迷霧) & Vision Core
 * (Strictly no DOM / window / document / Canvas dependencies)
 *
 * Three classic Wesnoth visibility tiers per hex for each viewer faction:
 * - `visible`: Currently illuminated by a friendly unit or owned building (shows everything)
 * - `shroud`: Previously explored, not currently illuminated (shows dimmed terrain, hides non-friendly units)
 * - `unexplored`: Never seen by this faction (black shroud, hides terrain & units)
 */

import { hexDistance, hexKey, type OffsetCoord } from './hex';
import { getTerrainAt, type GameMap, type TerrainId } from './map';
import type { PlayableFactionId } from './pathfinding';
import type { GameState, GameUnit } from './state';

export type HexVisibility = 'unexplored' | 'shroud' | 'visible';

export interface FactionFogView {
  readonly enabled: boolean;
  readonly viewerFaction: PlayableFactionId;
  readonly visibleHexes: ReadonlySet<string>;
  readonly exploredHexes: ReadonlySet<string>;
}

export const BUILDING_VISION_RADIUS: Readonly<Partial<Record<TerrainId, number>>> = {
  castle: 3,
  town: 2,
  village: 2,
  'merc-camp': 2,
};

/**
 * Compute vision radius (in hexes) for a unit.
 * - Base radius scales with mobility (`maxMoves - 2`, clamped 3..6)
 * - Heroes and `skirmisher` scouts gain +1 vision radius (max 7)
 */
export function getUnitVisionRadius(
  unit: Pick<GameUnit, 'maxMoves' | 'isHero' | 'abilities'>,
): number {
  const base = Math.max(3, Math.min(6, unit.maxMoves - 2));
  const heroBonus = unit.isHero ? 1 : 0;
  const scoutBonus = unit.abilities?.includes('skirmisher') ? 1 : 0;
  return Math.min(7, base + heroBonus + scoutBonus);
}

/**
 * Collect all hex keys within `radius` (inclusive) of `center` on `map`.
 */
export function addHexesInRadius(
  map: GameMap,
  center: OffsetCoord,
  radius: number,
  target: Set<string>,
): void {
  const minCol = Math.max(0, center.col - radius);
  const maxCol = Math.min(map.cols - 1, center.col + radius);
  const minRow = Math.max(0, center.row - radius);
  const maxRow = Math.min(map.rows - 1, center.row + radius);

  for (let col = minCol; col <= maxCol; col++) {
    for (let row = minRow; row <= maxRow; row++) {
      const coord: OffsetCoord = { col, row };
      if (hexDistance(center, coord) <= radius) {
        target.add(hexKey(coord));
      }
    }
  }
}

/**
 * Compute all currently visible hex keys for `viewerFaction` from its living units
 * and owned buildings (castles, towns, villages).
 */
export function computeFactionVisibleHexes(
  state: Pick<GameState, 'map' | 'units' | 'castleOwners' | 'villageOwners' | 'mercCampOwners'>,
  viewerFaction: PlayableFactionId,
): Set<string> {
  const visible = new Set<string>();

  for (const unit of state.units) {
    if (unit.faction !== viewerFaction || unit.hp <= 0) {
      continue;
    }
    addHexesInRadius(state.map, unit.position, getUnitVisionRadius(unit), visible);
  }

  for (const [key, owner] of Object.entries(state.castleOwners)) {
    if (owner !== viewerFaction) continue;
    const [colStr, rowStr] = key.split(',');
    const coord: OffsetCoord = { col: Number(colStr), row: Number(rowStr) };
    if (getTerrainAt(state.map, coord)?.id === 'castle') {
      addHexesInRadius(state.map, coord, BUILDING_VISION_RADIUS.castle ?? 3, visible);
    }
  }

  for (const [key, owner] of Object.entries(state.villageOwners)) {
    if (owner !== viewerFaction) continue;
    const [colStr, rowStr] = key.split(',');
    const coord: OffsetCoord = { col: Number(colStr), row: Number(rowStr) };
    const terrainId = getTerrainAt(state.map, coord)?.id;
    if (terrainId === 'town' || terrainId === 'village') {
      addHexesInRadius(state.map, coord, BUILDING_VISION_RADIUS[terrainId] ?? 2, visible);
    }
  }

  if (state.mercCampOwners) {
    for (const [key, owner] of Object.entries(state.mercCampOwners)) {
      if (owner !== viewerFaction) continue;
      const [colStr, rowStr] = key.split(',');
      const coord: OffsetCoord = { col: Number(colStr), row: Number(rowStr) };
      if (getTerrainAt(state.map, coord)?.id === 'merc-camp') {
        addHexesInRadius(state.map, coord, BUILDING_VISION_RADIUS['merc-camp'] ?? 2, visible);
      }
    }
  }

  return visible;
}

/**
 * Build initial explored hex records for all active playable sides.
 */
export function buildInitialExploredHexes(
  state: Pick<GameState, 'map' | 'units' | 'castleOwners' | 'villageOwners' | 'activeSides'>,
): Readonly<Partial<Record<PlayableFactionId, readonly string[]>>> {
  const sides: readonly PlayableFactionId[] =
    state.activeSides && state.activeSides.length >= 2
      ? state.activeSides
      : ['player', 'enemy'];
  const explored: Partial<Record<PlayableFactionId, readonly string[]>> = {};
  for (const side of sides) {
    explored[side] = Array.from(computeFactionVisibleHexes(state, side));
  }
  return explored;
}

/**
 * Merge all currently visible hexes for every active side into `state.exploredHexes`.
 * Returns `state` unchanged when `state.fogOfWar` is falsy.
 */
export function refreshFogForState(state: GameState): GameState {
  if (!state.fogOfWar) {
    return state;
  }
  const sides: readonly PlayableFactionId[] =
    state.activeSides && state.activeSides.length >= 2
      ? state.activeSides
      : ['player', 'enemy'];

  const nextExplored: Partial<Record<PlayableFactionId, readonly string[]>> = {
    ...(state.exploredHexes ?? {}),
  };
  let changed = !state.exploredHexes;

  for (const side of sides) {
    const prevList = nextExplored[side] ?? [];
    const merged = new Set<string>(prevList);
    const prevSize = merged.size;
    const visible = computeFactionVisibleHexes(state, side);
    for (const k of visible) {
      merged.add(k);
    }
    if (merged.size !== prevSize || !state.exploredHexes?.[side]) {
      nextExplored[side] = Array.from(merged);
      changed = true;
    }
  }

  if (!changed) {
    return state;
  }

  return {
    ...state,
    exploredHexes: nextExplored,
  };
}

/**
 * Compute full Fog of War view object for rendering & UI queries for `viewerFaction`.
 */
export function getFactionFogView(
  state: GameState,
  viewerFaction: PlayableFactionId,
): FactionFogView {
  if (!state.fogOfWar) {
    return {
      enabled: false,
      viewerFaction,
      visibleHexes: new Set<string>(),
      exploredHexes: new Set<string>(),
    };
  }
  const visibleHexes = computeFactionVisibleHexes(state, viewerFaction);
  const exploredHexes = new Set<string>(state.exploredHexes?.[viewerFaction] ?? []);
  for (const k of visibleHexes) {
    exploredHexes.add(k);
  }
  return {
    enabled: true,
    viewerFaction,
    visibleHexes,
    exploredHexes,
  };
}

/**
 * Determine visibility state (`unexplored` / `shroud` / `visible`) of a single hex.
 */
export function getHexVisibility(
  fog: FactionFogView,
  coord: OffsetCoord,
): HexVisibility {
  if (!fog.enabled) {
    return 'visible';
  }
  const key = hexKey(coord);
  if (fog.visibleHexes.has(key)) {
    return 'visible';
  }
  if (fog.exploredHexes.has(key)) {
    return 'shroud';
  }
  return 'unexplored';
}

/**
 * Check whether a unit is visible to the viewer under the given Fog of War view.
 */
export function isUnitVisibleUnderFog(
  fog: FactionFogView,
  unit: Pick<GameUnit, 'faction' | 'position'>,
): boolean {
  if (!fog.enabled || unit.faction === fog.viewerFaction) {
    return true;
  }
  return fog.visibleHexes.has(hexKey(unit.position));
}
