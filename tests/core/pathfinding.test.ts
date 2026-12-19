import { describe, expect, it } from 'vitest';
import { hexDistance, hexKey, type OffsetCoord } from '../../src/core/hex';
import {
  TERRAINS,
  createMapFromAscii,
  createStage2TestMap,
  createUniformMap,
  getHitChanceFromDefense,
  getMoveCost,
  getTerrainAt,
  getTerrainDefense,
  type TerrainId,
} from '../../src/core/map';
import {
  computeReachableHexes,
  findShortestPath,
  getEnemyZocHexes,
  type PathUnit,
} from '../../src/core/pathfinding';

function makeUnit(overrides: Partial<PathUnit> = {}): PathUnit {
  return {
    id: 'p1',
    name: '步兵',
    faction: 'player',
    level: 1,
    position: { col: 2, row: 2 },
    maxMoves: 5,
    movesLeft: 5,
    ...overrides,
  };
}

describe('Terrain definitions and map helpers', () => {
  it('defines all 6 required terrains with evasion-based defense values', () => {
    const required: TerrainId[] = [
      'grassland',
      'forest',
      'hills',
      'river',
      'castle',
      'village',
    ];
    for (const id of required) {
      expect(TERRAINS[id]).toBeDefined();
      expect(TERRAINS[id].moveCost).toBeGreaterThanOrEqual(1);
      expect(TERRAINS[id].defense).toBeGreaterThanOrEqual(0);
      expect(TERRAINS[id].defense).toBeLessThanOrEqual(100);
    }

    // Iron rule check: Defense 60% = 40% enemy hit chance
    expect(TERRAINS.forest.defense).toBe(60);
    expect(getHitChanceFromDefense(TERRAINS.forest.defense)).toBe(40);
    expect(getHitChanceFromDefense(TERRAINS.river.defense)).toBe(80);
  });

  it('builds a 26x16 Stage 2 test map containing all 11 classic-river terrains', () => {
    const map = createStage2TestMap();
    expect(map.cols).toBe(26);
    expect(map.rows).toBe(16);

    const seen = new Set<TerrainId>();
    for (let col = 0; col < map.cols; col++) {
      for (let row = 0; row < map.rows; row++) {
        const def = getTerrainAt(map, { col, row });
        expect(def).not.toBeNull();
        if (def) {
          seen.add(def.id);
        }
      }
    }
    expect(seen.size).toBe(11);
    expect(getMoveCost(map, { col: -1, row: 0 })).toBe(Number.POSITIVE_INFINITY);
    expect(getTerrainDefense(map, { col: 99, row: 99 })).toBe(0);
  });

  it('blocks ground units on mountain (X) while flying and dragonkin pass at cost 1, and bridge (B) crosses rivers at cost 1', () => {
    const map = createMapFromAscii([
      'GXGG',
      'GRBG',
    ]);
    const groundUnit = makeUnit({ position: { col: 0, row: 0 }, maxMoves: 4, movesLeft: 4 });
    const flyingUnit = makeUnit({
      id: 'fly1',
      position: { col: 0, row: 0 },
      maxMoves: 4,
      movesLeft: 4,
      flying: true,
    });
    const dragonUnit = makeUnit({
      id: 'drg1',
      position: { col: 0, row: 0 },
      maxMoves: 4,
      movesLeft: 4,
      race: 'dragonkin',
    });

    const groundRes = computeReachableHexes(map, groundUnit, [groundUnit]);
    expect(groundRes.reachable.has(hexKey({ col: 1, row: 0 }))).toBe(false);

    const flyingRes = computeReachableHexes(map, flyingUnit, [flyingUnit]);
    expect(flyingRes.reachable.get(hexKey({ col: 1, row: 0 }))?.costSpent).toBe(1);

    const dragonRes = computeReachableHexes(map, dragonUnit, [dragonUnit]);
    expect(dragonRes.reachable.get(hexKey({ col: 1, row: 0 }))?.costSpent).toBe(1);

    // Bridge (2,1) costs 1 MP even across water
    expect(TERRAINS.bridge.moveCost).toBe(1);
    expect(TERRAINS.mountain.moveCost).toBe(99);
    expect(TERRAINS.shrine.healAmount).toBe(4);
  });
});

describe('Normal movement on flat grassland', () => {
  it('reaches every hex within exact movement points and finds shortest paths', () => {
    const map = createUniformMap(10, 10, 'grassland');
    const unit = makeUnit({ position: { col: 4, row: 4 }, maxMoves: 3, movesLeft: 3 });
    const result = computeReachableHexes(map, unit, [unit]);

    for (let col = 0; col < map.cols; col++) {
      for (let row = 0; row < map.rows; row++) {
        const target: OffsetCoord = { col, row };
        const dist = hexDistance(unit.position, target);
        const node = result.reachable.get(hexKey(target));
        if (dist === 0 || dist > 3) {
          expect(node).toBeUndefined();
        } else {
          expect(node).toBeDefined();
          expect(node?.costSpent).toBe(dist);
          expect(node?.remainingMoves).toBe(3 - dist);
          expect(node?.stoppedByZoc).toBe(false);
        }
      }
    }

    const pathRes = result.getPathTo({ col: 7, row: 5 });
    expect(pathRes).not.toBeNull();
    expect(pathRes?.costSpent).toBe(3);
    expect(pathRes?.path[0]).toEqual(unit.position);
    expect(pathRes?.path[pathRes.path.length - 1]).toEqual({ col: 7, row: 5 });
  });
});

describe('Terrain movement costs and Dijkstra detour', () => {
  it('deducts forest (2) and river (3) costs accurately and blocks unaffordable entry', () => {
    // Row 0: G F R G
    const map = createMapFromAscii([
      'GFRG',
      'GGGG',
    ]);
    const unit = makeUnit({ position: { col: 0, row: 0 }, maxMoves: 2, movesLeft: 2 });
    const res = computeReachableHexes(map, unit, [unit]);

    // Entering forest (1,0) costs 2 -> reachable with 0 remaining
    const forestNode = res.reachable.get(hexKey({ col: 1, row: 0 }));
    expect(forestNode).toBeDefined();
    expect(forestNode?.costSpent).toBe(2);
    expect(forestNode?.remainingMoves).toBe(0);

    // River (2,0) cannot be reached with only 2 MP
    expect(res.reachable.get(hexKey({ col: 2, row: 0 }))).toBeUndefined();
  });

  it('chooses lower-cost grassland detour over high-cost river', () => {
    const map = createMapFromAscii([
      'GGGGG',
      'GRRRG',
      'GGRGG',
      'GGGGG',
    ]);
    // Start at (1, 2) [grassland], target at (3, 2) [grassland]
    // Direct through river (2, 2) costs 3 + 1 = 4 MP;
    // Going south around via (2, 3) costs 1 + 1 = 2 MP!
    const unit = makeUnit({ position: { col: 1, row: 2 }, maxMoves: 4, movesLeft: 4 });
    const pathRes = findShortestPath(map, unit, { col: 3, row: 2 }, [unit]);

    expect(pathRes).not.toBeNull();
    expect(pathRes?.costSpent).toBe(2);
    expect(pathRes?.remainingMoves).toBe(2);
    expect(pathRes?.path).toEqual([
      { col: 1, row: 2 },
      { col: 2, row: 3 },
      { col: 3, row: 2 },
    ]);
  });
});

describe('Zone of Control (ZoC) interception', () => {
  it('halts unit with 0 remaining MP upon entering a Level >= 1 enemy ZoC hex', () => {
    const map = createUniformMap(8, 5, 'grassland');
    const player = makeUnit({
      id: 'p1',
      position: { col: 1, row: 2 },
      maxMoves: 5,
      movesLeft: 5,
    });
    const enemyLv1 = makeUnit({
      id: 'e1',
      name: '敵軍衛兵',
      faction: 'enemy',
      level: 1,
      position: { col: 3, row: 2 },
      maxMoves: 5,
      movesLeft: 5,
    });

    const res = computeReachableHexes(map, player, [player, enemyLv1]);

    // Enemy hex itself is blocked
    expect(res.reachable.get(hexKey(enemyLv1.position))).toBeUndefined();

    // Adjacent hex (2,2) is in enemy Lv1 ZoC: reachable, but remainingMoves === 0 & stoppedByZoc === true
    const zocTile = res.reachable.get(hexKey({ col: 2, row: 2 }));
    expect(zocTile).toBeDefined();
    expect(zocTile?.stoppedByZoc).toBe(true);
    expect(zocTile?.remainingMoves).toBe(0);
    expect(zocTile?.costSpent).toBe(5);

    // Direct 2-step pass through (2,2) into (4,2) behind enemy is prevented;
    // any path reaching (4,2) would require going around outside ZoC (distance > 5 MP or blocked)
    // Verify a narrow corridor where the ONLY path passes through enemy ZoC:
    const corridorMap = createUniformMap(6, 2, 'grassland');
    const runner = makeUnit({
      id: 'p2',
      position: { col: 0, row: 0 },
      maxMoves: 5,
      movesLeft: 5,
    });
    const blocker = makeUnit({
      id: 'e2',
      faction: 'enemy',
      level: 1,
      position: { col: 2, row: 1 },
      maxMoves: 5,
      movesLeft: 5,
    });
    const corridorRes = computeReachableHexes(corridorMap, runner, [runner, blocker]);

    // (1,0) is NW neighbor of (2,1) -> runner is already halted by ZoC at (1,0) and cannot reach (2,0) or (4,0)
    expect(corridorRes.reachable.get(hexKey({ col: 1, row: 0 }))?.stoppedByZoc).toBe(true);
    expect(corridorRes.reachable.get(hexKey({ col: 1, row: 0 }))?.remainingMoves).toBe(0);
    expect(corridorRes.reachable.get(hexKey({ col: 2, row: 0 }))).toBeUndefined();
    expect(corridorRes.reachable.get(hexKey({ col: 4, row: 0 }))).toBeUndefined();
  });

  it('does NOT trigger ZoC for Level 0 enemies, allowing movement right past them', () => {
    const corridorMap = createUniformMap(6, 2, 'grassland');
    const runner = makeUnit({
      id: 'p1',
      position: { col: 0, row: 0 },
      maxMoves: 5,
      movesLeft: 5,
    });
    const enemyLv0 = makeUnit({
      id: 'e0',
      name: '敵軍農夫',
      faction: 'enemy',
      level: 0,
      position: { col: 2, row: 1 },
      maxMoves: 4,
      movesLeft: 4,
    });

    const zoc = getEnemyZocHexes([runner, enemyLv0], 'player', corridorMap);
    expect(zoc.size).toBe(0);

    const res = computeReachableHexes(corridorMap, runner, [runner, enemyLv0]);
    const adj = res.reachable.get(hexKey({ col: 2, row: 0 }));
    expect(adj?.stoppedByZoc).toBe(false);
    expect(adj?.remainingMoves).toBe(3);

    // Can freely pass behind the Level 0 enemy to (4,0)
    const beyond = res.reachable.get(hexKey({ col: 4, row: 0 }));
    expect(beyond).toBeDefined();
    expect(beyond?.remainingMoves).toBe(1);
    expect(beyond?.stoppedByZoc).toBe(false);
  });

  it('allows stepping out of ZoC when starting adjacent to an enemy, and allows ally pass-through without stopping', () => {
    const map = createUniformMap(7, 5, 'grassland');
    const player = makeUnit({
      id: 'p1',
      position: { col: 2, row: 2 },
      maxMoves: 4,
      movesLeft: 4,
    });
    const ally = makeUnit({
      id: 'p2',
      faction: 'player',
      position: { col: 1, row: 2 },
      maxMoves: 4,
      movesLeft: 4,
    });
    const enemyLv1 = makeUnit({
      id: 'e1',
      faction: 'enemy',
      level: 1,
      position: { col: 3, row: 2 },
      maxMoves: 4,
      movesLeft: 4,
    });

    const res = computeReachableHexes(map, player, [player, ally, enemyLv1]);

    // Cannot stop on ally's hex (1,2)
    expect(res.reachable.get(hexKey(ally.position))).toBeUndefined();

    // CAN pass through ally (1,2) to retreat further west to (0,2)
    const retreat = res.reachable.get(hexKey({ col: 0, row: 2 }));
    expect(retreat).toBeDefined();
    expect(retreat?.stoppedByZoc).toBe(false);
    expect(retreat?.costSpent).toBe(2);

    // Stepping into another ZoC hex (3,1) halts immediately
    const flank = res.reachable.get(hexKey({ col: 3, row: 1 }));
    expect(flank).toBeDefined();
    expect(flank?.stoppedByZoc).toBe(true);
    expect(flank?.remainingMoves).toBe(0);
  });

  it('allows skirmisher units to ignore enemy Zone of Control and move past enemy hexes', () => {
    const map = createMapFromAscii([
      'GGGGG',
      'GGGGG',
      'GGGGG',
    ]);
    const skirmisher = makeUnit({
      id: 'p-skirm',
      position: { col: 0, row: 1 },
      maxMoves: 5,
      movesLeft: 5,
      abilities: ['skirmisher'],
    });
    const enemyLv1 = makeUnit({
      id: 'e1',
      faction: 'enemy',
      level: 1,
      position: { col: 2, row: 1 },
    });

    const res = computeReachableHexes(map, skirmisher, [skirmisher, enemyLv1]);

    // Enemy tile itself is still blocked
    expect(res.reachable.get(hexKey(enemyLv1.position))).toBeUndefined();

    // Skirmisher can step adjacent to enemy without stopping, and reach behind enemy at (4,1)!
    const adjacent = res.reachable.get(hexKey({ col: 1, row: 1 }));
    expect(adjacent?.stoppedByZoc).toBe(false);
    expect(adjacent?.remainingMoves).toBe(4);

    const behindEnemy = res.reachable.get(hexKey({ col: 4, row: 1 }));
    expect(behindEnemy).toBeDefined();
    expect(behindEnemy?.stoppedByZoc).toBe(false);
  });
});
