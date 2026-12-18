import { describe, expect, it } from 'vitest';
import { getUnitMoveCost, getUnitTerrainDefense } from '../../src/core/factions';
import { hexKey } from '../../src/core/hex';
import { createMapFromAscii } from '../../src/core/map';
import { computeReachableHexes } from '../../src/core/pathfinding';
import { createFixedRng } from '../../src/core/rng';
import {
  BASE_TURN_INCOME,
  DEFAULT_FACTION_MATCHUP,
  GOLD_PER_VILLAGE,
  HEALER_ABILITY_AMOUNT,
  INITIAL_GOLD,
  LEVEL_UP_DAMAGE_BONUS,
  LEVEL_UP_HP_BONUS,
  POISON_TICK_DAMAGE,
  UNIT_TEMPLATES,
  VILLAGE_HEAL_AMOUNT,
  attackUnit,
  buildDefaultCastleOwners,
  canUndo,
  commitState,
  createGameUnit,
  createHistoryState,
  createInitialSkirmishState,
  endTurn,
  getFactionIncome,
  getRecruitableCastleHexes,
  moveUnit,
  recruitUnit,
  undoLastAction,
  type GameState,
} from '../../src/core/state';

function makeTestState(overrides: Partial<GameState> & Pick<GameState, 'map' | 'units'>): GameState {
  return {
    turn: 1,
    activeFaction: 'player',
    factions: DEFAULT_FACTION_MATCHUP,
    timeOfDay: 'day',
    villageOwners: {},
    castleOwners: buildDefaultCastleOwners(overrides.map),
    gold: { player: INITIAL_GOLD, enemy: INITIAL_GOLD },
    nextUnitSeq: 1,
    winner: null,
    rngSeed: 100,
    log: [],
    ...overrides,
  };
}

describe('Initial 1v1 skirmish setup', () => {
  it('spawns 3 units per side (infantry, archer, cavalry) with initial gold and castle ownership', () => {
    const state = createInitialSkirmishState(42);
    expect(state.map.cols).toBe(12);
    expect(state.map.rows).toBe(10);
    expect(state.turn).toBe(1);
    expect(state.activeFaction).toBe('player');
    expect(state.timeOfDay).toBe('dawn');
    expect(state.winner).toBeNull();
    expect(state.gold).toEqual({ player: INITIAL_GOLD, enemy: INITIAL_GOLD });
    expect(getRecruitableCastleHexes(state, 'player').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state, 'enemy').length).toBeGreaterThan(0);

    const playerUnits = state.units.filter((u) => u.faction === 'player');
    const enemyUnits = state.units.filter((u) => u.faction === 'enemy');
    expect(playerUnits).toHaveLength(3);
    expect(enemyUnits).toHaveLength(3);
    expect(playerUnits.map((u) => u.typeId).sort()).toEqual([
      'bowman',
      'cavalryman',
      'spearman',
    ]);
    expect(enemyUnits.map((u) => u.typeId).sort()).toEqual([
      'orc-archer',
      'orc-grunt',
      'wolf-rider',
    ]);
  });

  it('supports custom Wesnoth faction matchups (Rebels vs Knalgans) and racial terrain affinity', () => {
    const state = createInitialSkirmishState(99, undefined, {
      player: 'rebels',
      enemy: 'knalgans',
    });

    const elves = state.units.filter((u) => u.faction === 'player');
    const dwarves = state.units.filter((u) => u.faction === 'enemy');
    expect(elves.every((u) => u.race === 'elf')).toBe(true);
    expect(dwarves.every((u) => u.race === 'dwarf')).toBe(true);
    expect(elves.map((u) => u.typeId).sort()).toEqual([
      'elvish-archer',
      'elvish-fighter',
      'elvish-scout',
    ]);
    expect(dwarves.map((u) => u.typeId).sort()).toEqual([
      'dwarvish-fighter',
      'dwarvish-guardsman',
      'dwarvish-thunderer',
    ]);

    // Racial terrain overrides: Elf moves through forest at cost 1 with 70% defense;
    // Dwarf moves over hills at cost 1 with 70% defense; Human pays standard cost 2.
    const terrainMap = createMapFromAscii(['GFHG']);
    expect(getUnitMoveCost(terrainMap, { col: 1, row: 0 }, 'elf')).toBe(1);
    expect(getUnitMoveCost(terrainMap, { col: 1, row: 0 }, 'human')).toBe(2);
    expect(getUnitTerrainDefense(terrainMap, { col: 1, row: 0 }, 'elf')).toBe(70);

    expect(getUnitMoveCost(terrainMap, { col: 2, row: 0 }, 'dwarf')).toBe(1);
    expect(getUnitMoveCost(terrainMap, { col: 2, row: 0 }, 'human')).toBe(2);
    expect(getUnitTerrainDefense(terrainMap, { col: 2, row: 0 }, 'dwarf')).toBe(70);

    // Pathfinding uses racial move cost: Elf with 2 MP crosses 2 forests, Human only crosses 1
    const forestStrip = createMapFromAscii(['GFFG']);
    const elf = createGameUnit('elf-1', 'elvish-fighter', 'player', { col: 0, row: 0 }, {
      movesLeft: 2,
    });
    const human = createGameUnit('hum-1', 'spearman', 'player', { col: 0, row: 0 }, {
      movesLeft: 2,
    });
    expect(
      computeReachableHexes(forestStrip, elf, [elf]).reachable.has(hexKey({ col: 2, row: 0 })),
    ).toBe(true);
    expect(
      computeReachableHexes(forestStrip, human, [human]).reachable.has(hexKey({ col: 2, row: 0 })),
    ).toBe(false);

    // Faction recruit pool enforcement: Rebels cannot recruit human spearman, can recruit elvish-fighter
    const emptyBlueCastle = getRecruitableCastleHexes(state, 'player')[0];
    expect(recruitUnit(state, 'spearman', emptyBlueCastle).recruitedUnit).toBeNull();
    expect(recruitUnit(state, 'elvish-fighter', emptyBlueCastle).recruitedUnit).not.toBeNull();
  });
});

describe('Turn switching, time-of-day cycling, village income, and healing', () => {
  it('advances faction, turn count, and dawn -> day -> dusk -> night -> dawn cycle', () => {
    let state = createInitialSkirmishState(1);
    expect(state.turn).toBe(1);
    expect(state.activeFaction).toBe('player');
    expect(state.timeOfDay).toBe('dawn');

    state = endTurn(state);
    expect(state.turn).toBe(1);
    expect(state.activeFaction).toBe('enemy');
    expect(state.timeOfDay).toBe('dawn');

    state = endTurn(state);
    expect(state.turn).toBe(2);
    expect(state.activeFaction).toBe('player');
    expect(state.timeOfDay).toBe('day');

    state = endTurn(endTurn(state));
    expect(state.turn).toBe(3);
    expect(state.timeOfDay).toBe('dusk');

    state = endTurn(endTurn(state));
    expect(state.turn).toBe(4);
    expect(state.timeOfDay).toBe('night');

    state = endTurn(endTurn(state));
    expect(state.turn).toBe(5);
    expect(state.timeOfDay).toBe('dawn');
  });

  it('captures villages, awards per-turn village gold income, and heals +8 HP at start of next turn', () => {
    const map = createMapFromAscii([
      'GVGG',
      'GGGG',
    ]);
    const injured = createGameUnit('p1', 'spearman', 'player', { col: 0, row: 0 }, {
      hp: 20,
    });
    const enemy = createGameUnit('e1', 'spearman', 'enemy', { col: 3, row: 1 });

    let state = makeTestState({
      map,
      units: [injured, enemy],
      gold: { player: 10, enemy: 10 },
    });

    // Move onto village (1,0) -> captures & remaining MP becomes 0
    const moveRes = moveUnit(state, 'p1', { col: 1, row: 0 });
    expect(moveRes.moved).toBe(true);
    expect(moveRes.capturedVillage).toBe(true);
    state = moveRes.state;

    const income = getFactionIncome(state, 'player');
    expect(income.villageCount).toBe(1);
    expect(income.totalIncome).toBe(BASE_TURN_INCOME + GOLD_PER_VILLAGE);

    const movedUnit = state.units.find((u) => u.id === 'p1');
    expect(movedUnit?.movesLeft).toBe(0);
    expect(movedUnit?.hasMoved).toBe(true);
    expect(state.villageOwners[hexKey({ col: 1, row: 0 })]).toBe('player');

    // End player turn -> enemy turn (enemy gets base income only: 10 + 2 = 12)
    state = endTurn(state);
    expect(state.gold.enemy).toBe(10 + BASE_TURN_INCOME);

    // End enemy turn -> player turn (player gets base + 1 village: 10 + 2 + 2 = 14, and heals +8 HP)
    state = endTurn(state);
    expect(state.gold.player).toBe(10 + BASE_TURN_INCOME + GOLD_PER_VILLAGE);
    const healedUnit = state.units.find((u) => u.id === 'p1');
    expect(healedUnit?.hp).toBe(20 + VILLAGE_HEAL_AMOUNT);
    expect(healedUnit?.movesLeft).toBe(healedUnit?.maxMoves);
    expect(healedUnit?.hasMoved).toBe(false);
    expect(healedUnit?.hasAttacked).toBe(false);
  });

  it('heals injured units standing on castle terrain at start of turn (clamped to maxHp)', () => {
    const map = createMapFromAscii([
      'CGGG',
      'GGGC',
    ]);
    const injuredOnCastle = createGameUnit('p1', 'spearman', 'player', { col: 0, row: 0 }, {
      hp: 32,
    });
    const enemyOnCastle = createGameUnit('e1', 'spearman', 'enemy', { col: 3, row: 1 }, {
      hp: 20,
    });

    let state = makeTestState({
      map,
      units: [injuredOnCastle, enemyOnCastle],
      rngSeed: 101,
    });

    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'e1')?.hp).toBe(28);

    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'p1')?.hp).toBe(36);
  });
});

describe('Castle recruiting and gold deduction', () => {
  it('recruits a unit on an empty friendly castle hex, deducts gold, and supports undo refund', () => {
    const map = createMapFromAscii([
      'CGGG',
      'GGGC',
    ]);
    const p1 = createGameUnit('p1', 'spearman', 'player', { col: 1, row: 0 });
    const e1 = createGameUnit('e1', 'spearman', 'enemy', { col: 2, row: 1 });

    const initial = makeTestState({
      map,
      units: [p1, e1],
      gold: { player: 20, enemy: 20 },
    });

    // Cannot recruit on enemy castle (3,1)
    const wrongCastle = recruitUnit(initial, 'bowman', { col: 3, row: 1 });
    expect(wrongCastle.recruitedUnit).toBeNull();

    // Recruit bowman (15G) on friendly castle (0,0)
    let history = createHistoryState(initial);
    const recruited = recruitUnit(history.present, 'bowman', { col: 0, row: 0 });
    expect(recruited.recruitedUnit).not.toBeNull();
    expect(recruited.recruitedUnit?.position).toEqual({ col: 0, row: 0 });
    expect(recruited.recruitedUnit?.movesLeft).toBe(0);
    expect(recruited.recruitedUnit?.hasAttacked).toBe(true);
    expect(recruited.state.gold.player).toBe(20 - UNIT_TEMPLATES.bowman.cost);

    // Insufficient gold (5G left) cannot recruit another unit
    const tooExpensive = recruitUnit(recruited.state, 'spearman', { col: 0, row: 0 });
    expect(tooExpensive.recruitedUnit).toBeNull();

    // Undo refunds gold and removes recruited unit
    history = commitState(history, recruited.state);
    history = undoLastAction(history);
    expect(history.present.gold.player).toBe(20);
    expect(history.present.units).toHaveLength(2);
  });
});

describe('Combat resolution, XP, level-up, and victory detection', () => {
  it('awards kill XP, triggers level-up (full heal + damage boost), and sets winner when last enemy falls', () => {
    const map = createMapFromAscii([
      'GGGG',
      'GGGG',
    ]);
    const attacker = createGameUnit('p1', 'spearman', 'player', { col: 1, row: 0 }, {
      hp: 22,
      xp: 10,
      maxXp: 16,
    });
    const defender = createGameUnit('e1', 'spearman', 'enemy', { col: 2, row: 0 }, {
      hp: 5,
      alignment: 'chaotic',
    });

    const initialBaseDamage = attacker.weapons[0].damage;
    const state = makeTestState({
      map,
      units: [attacker, defender],
      rngSeed: 777,
    });

    const res = attackUnit(state, 'p1', 'e1', 'spear', createFixedRng([0.01]));
    expect(res.resolution?.defenderKilled).toBe(true);
    expect(res.leveledUpUnitIds).toEqual(['p1']);
    expect(res.state.winner).toBe('player');
    expect(res.state.units).toHaveLength(1);

    const survivor = res.state.units[0];
    expect(survivor.level).toBe(2);
    expect(survivor.xp).toBe(2);
    expect(survivor.maxHp).toBe(attacker.maxHp + LEVEL_UP_HP_BONUS);
    expect(survivor.hp).toBe(survivor.maxHp);
    expect(survivor.weapons[0].damage).toBe(initialBaseDamage + LEVEL_UP_DAMAGE_BONUS);
    expect(survivor.hasAttacked).toBe(true);
    expect(survivor.movesLeft).toBe(0);
  });
});

describe('Undo history stack', () => {
  it('reverts move, village capture, and lethal combat step-by-step', () => {
    const map = createMapFromAscii([
      'GVGG',
      'GGGG',
    ]);
    const attacker = createGameUnit('p1', 'spearman', 'player', { col: 0, row: 0 }, {
      hp: 25,
      xp: 10,
      maxXp: 16,
    });
    const defender = createGameUnit('e1', 'spearman', 'enemy', { col: 2, row: 0 }, {
      hp: 5,
      alignment: 'chaotic',
    });

    const initial = makeTestState({
      map,
      units: [attacker, defender],
      rngSeed: 55,
    });

    let history = createHistoryState(initial);
    expect(canUndo(history)).toBe(false);

    const moved = moveUnit(history.present, 'p1', { col: 1, row: 0 });
    expect(moved.moved).toBe(true);
    history = commitState(history, moved.state);
    expect(canUndo(history)).toBe(true);
    expect(history.present.villageOwners[hexKey({ col: 1, row: 0 })]).toBe('player');

    const attacked = attackUnit(history.present, 'p1', 'e1', 'spear', createFixedRng([0.01]));
    history = commitState(history, attacked.state);
    expect(history.present.winner).toBe('player');
    expect(history.present.units).toHaveLength(1);

    history = undoLastAction(history);
    expect(history.present.winner).toBeNull();
    expect(history.present.units).toHaveLength(2);
    expect(history.present.units.find((u) => u.id === 'p1')?.position).toEqual({ col: 1, row: 0 });
    expect(history.present.units.find((u) => u.id === 'p1')?.hasAttacked).toBe(false);
    expect(history.present.units.find((u) => u.id === 'e1')?.hp).toBe(5);

    history = undoLastAction(history);
    expect(canUndo(history)).toBe(false);
    expect(history.present.units.find((u) => u.id === 'p1')?.position).toEqual({ col: 0, row: 0 });
    expect(history.present.units.find((u) => u.id === 'p1')?.movesLeft).toBe(attacker.maxMoves);
    expect(history.present.villageOwners[hexKey({ col: 1, row: 0 })]).toBeUndefined();

    expect(undoLastAction(history)).toEqual(history);
  });
});

describe('Unique unit abilities (Elvish Shaman heals & Orc Assassin poison)', () => {
  it('applies -8 HP poison tick (min 1 HP), cures poison via adjacent Elvish Shaman, and heals +4 HP', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const poisonedAlly = createGameUnit('p-hurt', 'spearman', 'player', { col: 0, row: 0 }, {
      hp: 20,
      poisoned: true,
    });
    const farPoisoned = createGameUnit('p-far', 'spearman', 'player', { col: 4, row: 0 }, {
      hp: 6, // 6 - 8 clamps at 1 HP (poison never kills directly)
      poisoned: true,
    });
    const shaman = createGameUnit('p-shaman', 'elvish-shaman', 'player', { col: 1, row: 0 });
    const enemy = createGameUnit('e1', 'orc-grunt', 'enemy', { col: 5, row: 1 });

    let state = makeTestState({
      map,
      units: [poisonedAlly, farPoisoned, shaman, enemy],
      activeFaction: 'enemy',
      factions: { player: 'rebels', enemy: 'northerners' },
    });

    // Enemy ends turn -> Player turn begins:
    // - poisonedAlly adjacent to Shaman: poison cured (HP stays 20, poisoned becomes false)
    // - farPoisoned with no cure: drops from 6 to 1 HP (stays poisoned)
    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'p-hurt')?.poisoned).toBe(false);
    expect(state.units.find((u) => u.id === 'p-hurt')?.hp).toBe(20);
    expect(state.units.find((u) => u.id === 'p-far')?.hp).toBe(1);
    expect(state.units.find((u) => u.id === 'p-far')?.poisoned).toBe(true);
    expect(POISON_TICK_DAMAGE).toBe(8);

    // Next full turn: p-hurt (now cured, adjacent to Shaman) heals +4 HP -> 24 HP!
    state = endTurn(endTurn(state));
    expect(state.units.find((u) => u.id === 'p-hurt')?.hp).toBe(20 + HEALER_ABILITY_AMOUNT);
  });
});
