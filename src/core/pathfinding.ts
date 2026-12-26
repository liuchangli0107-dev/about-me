/**
 * Pure TypeScript Dijkstra Pathfinding & Zone of Control (ZoC) Core
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

import { getUnitMoveCost, type RaceId } from './factions';
import {
  getNeighbors,
  hexEquals,
  hexKey,
  isInBounds,
  type MapBounds,
  type OffsetCoord,
} from './hex';
import type { GameMap } from './map';

export type PlayableFactionId =
  | 'player'
  | 'enemy'
  | 'side3'
  | 'side4'
  | 'side5'
  | 'side6'
  | 'side7'
  | 'side8'
  | 'side9'
  | 'side10'
  | 'side11'
  | 'side12'
  | 'side13'
  | 'side14'
  | 'side15'
  | 'side16'
  | 'side17'
  | 'side18'
  | 'side19'
  | 'side20'
  | 'side21';

export type FactionId = PlayableFactionId | 'creep';

export const ALL_FACTION_IDS: readonly PlayableFactionId[] = [
  'player',
  'enemy',
  'side3',
  'side4',
  'side5',
  'side6',
  'side7',
  'side8',
  'side9',
  'side10',
  'side11',
  'side12',
  'side13',
  'side14',
  'side15',
  'side16',
  'side17',
  'side18',
  'side19',
  'side20',
  'side21',
] as const;

export const MAX_PLAYER_COUNT = 21;

export type PlayerCount =
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 21;

export interface PathUnit {
  readonly id: string;
  readonly name: string;
  readonly faction: FactionId;
  readonly race?: RaceId;
  /** Parent races for independent Hybrid Heroes (used for combined terrain affinity). */
  readonly affinityRaces?: readonly RaceId[];
  /** Flying units ignore all passable terrain movement penalties (cost 1). */
  readonly flying?: boolean;
  /** Summoned companions (e.g. Rexxar's beasts) do NOT exert Zone of Control regardless of level. */
  readonly summonerId?: string;
  /** Level 0 units do NOT exert Zone of Control (Wesnoth rule). */
  readonly level: number;
  readonly position: OffsetCoord;
  readonly maxMoves: number;
  readonly movesLeft: number;
  readonly abilities?: readonly string[];
}

export interface ReachableNode {
  readonly coord: OffsetCoord;
  readonly remainingMoves: number;
  readonly costSpent: number;
  readonly steps: number;
  readonly stoppedByZoc: boolean;
}

export interface PathResult {
  readonly path: readonly OffsetCoord[];
  readonly costSpent: number;
  readonly remainingMoves: number;
  readonly stoppedByZoc: boolean;
}

export interface ReachableResult {
  /** Valid destination hexes where the unit may stop (keyed by hexKey). */
  readonly reachable: ReadonlyMap<string, ReachableNode>;
  /** All hex keys currently under enemy Zone of Control (from level > 0 enemies). */
  readonly enemyZocHexes: ReadonlySet<string>;
  /** Reconstruct shortest valid path `[start, ..., target]` or null if unreachable. */
  getPathTo(target: OffsetCoord): PathResult | null;
}

interface FrontierItem {
  readonly coord: OffsetCoord;
  readonly remainingMoves: number;
  readonly costSpent: number;
  readonly steps: number;
  readonly stoppedByZoc: boolean;
}

/**
 * Compute all hex keys within enemy Zone of Control.
 * Only enemy units with `level > 0` exert ZoC on their 6 adjacent hexes.
 */
export function getEnemyZocHexes(
  allUnits: readonly PathUnit[],
  movingFaction: FactionId,
  bounds: MapBounds,
): Set<string> {
  const zoc = new Set<string>();
  for (const other of allUnits) {
    if (other.faction === movingFaction || other.level <= 0 || Boolean(other.summonerId)) {
      continue;
    }
    for (const adj of getNeighbors(other.position, bounds)) {
      zoc.add(hexKey(adj));
    }
  }
  return zoc;
}

/**
 * Compute all reachable hexes and shortest paths using Dijkstra's algorithm
 * with terrain movement costs, ally pass-through, enemy blocking, and Wesnoth ZoC rules.
 */
export function computeReachableHexes(
  map: GameMap,
  unit: PathUnit,
  allUnits: readonly PathUnit[],
  blockedHexKeys?: ReadonlySet<string>,
): ReachableResult {
  const isSkirmisher = Boolean(unit.abilities?.includes('skirmisher'));
  const enemyZocHexes = isSkirmisher
    ? new Set<string>()
    : getEnemyZocHexes(allUnits, unit.faction, map);
  const startKey = hexKey(unit.position);

  const enemyOccupied = new Set<string>();
  const allyOccupied = new Set<string>();
  for (const other of allUnits) {
    if (other.id === unit.id) {
      continue;
    }
    const key = hexKey(other.position);
    if (other.faction === unit.faction) {
      allyOccupied.add(key);
    } else {
      enemyOccupied.add(key);
    }
  }

  const bestNode = new Map<string, FrontierItem>();
  const parents = new Map<string, OffsetCoord | null>();

  if (unit.movesLeft <= 0 || !isInBounds(unit.position, map)) {
    return {
      reachable: new Map(),
      enemyZocHexes,
      getPathTo: () => null,
    };
  }

  const startItem: FrontierItem = {
    coord: unit.position,
    remainingMoves: unit.movesLeft,
    costSpent: 0,
    steps: 0,
    stoppedByZoc: false,
  };

  bestNode.set(startKey, startItem);
  parents.set(startKey, null);

  // Small hex maps (<= hundreds of reachable nodes): array pop of max remainingMoves
  const queue: FrontierItem[] = [startItem];

  while (queue.length > 0) {
    // Select frontier item with highest remainingMoves (tie-break: fewest steps)
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      const candidate = queue[i];
      const currentBest = queue[bestIdx];
      if (
        candidate.remainingMoves > currentBest.remainingMoves ||
        (candidate.remainingMoves === currentBest.remainingMoves &&
          candidate.steps < currentBest.steps)
      ) {
        bestIdx = i;
      }
    }
    const current = queue.splice(bestIdx, 1)[0];
    const currentKey = hexKey(current.coord);

    const recorded = bestNode.get(currentKey);
    if (
      recorded &&
      (current.remainingMoves < recorded.remainingMoves ||
        (current.remainingMoves === recorded.remainingMoves &&
          current.steps > recorded.steps))
    ) {
      continue;
    }

    // Cannot expand further if out of movement or halted by entering ZoC
    if (current.remainingMoves <= 0 || current.stoppedByZoc) {
      continue;
    }

    for (const next of getNeighbors(current.coord, map)) {
      const nextKey = hexKey(next);

      // Enemy units and fortified unowned buildings block entry
      if (enemyOccupied.has(nextKey) || blockedHexKeys?.has(nextKey)) {
        continue;
      }

      const terrainCost = getUnitMoveCost(
        map,
        next,
        unit.race,
        unit.affinityRaces,
        unit.flying,
      );
      if (!Number.isFinite(terrainCost) || current.remainingMoves < terrainCost) {
        continue;
      }

      const entersEnemyZoc = enemyZocHexes.has(nextKey);
      const nextRemaining = entersEnemyZoc
        ? 0
        : current.remainingMoves - terrainCost;
      const nextCostSpent = unit.movesLeft - nextRemaining;
      const nextSteps = current.steps + 1;

      const prev = bestNode.get(nextKey);
      const isBetter =
        !prev ||
        nextRemaining > prev.remainingMoves ||
        (nextRemaining === prev.remainingMoves && nextSteps < prev.steps);

      if (!isBetter) {
        continue;
      }

      const nextItem: FrontierItem = {
        coord: next,
        remainingMoves: nextRemaining,
        costSpent: nextCostSpent,
        steps: nextSteps,
        stoppedByZoc: entersEnemyZoc,
      };

      bestNode.set(nextKey, nextItem);
      parents.set(nextKey, current.coord);
      queue.push(nextItem);
    }
  }

  // Filter valid stop destinations: exclude start hex and hexes occupied by other allies
  const reachable = new Map<string, ReachableNode>();
  for (const [key, item] of bestNode.entries()) {
    if (key === startKey || allyOccupied.has(key)) {
      continue;
    }
    reachable.set(key, {
      coord: item.coord,
      remainingMoves: item.remainingMoves,
      costSpent: item.costSpent,
      steps: item.steps,
      stoppedByZoc: item.stoppedByZoc,
    });
  }

  const getPathTo = (target: OffsetCoord): PathResult | null => {
    const targetKey = hexKey(target);
    const dest = reachable.get(targetKey);
    if (!dest) {
      return null;
    }

    const reversed: OffsetCoord[] = [];
    let cursor: OffsetCoord | null = target;
    while (cursor) {
      reversed.push(cursor);
      if (hexEquals(cursor, unit.position)) {
        break;
      }
      cursor = parents.get(hexKey(cursor)) ?? null;
    }
    reversed.reverse();

    return {
      path: reversed,
      costSpent: dest.costSpent,
      remainingMoves: dest.remainingMoves,
      stoppedByZoc: dest.stoppedByZoc,
    };
  };

  return {
    reachable,
    enemyZocHexes,
    getPathTo,
  };
}

/**
 * Convenience helper to directly find the shortest legal path to a target hex.
 */
export function findShortestPath(
  map: GameMap,
  unit: PathUnit,
  target: OffsetCoord,
  allUnits: readonly PathUnit[],
): PathResult | null {
  return computeReachableHexes(map, unit, allUnits).getPathTo(target);
}
