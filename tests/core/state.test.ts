import { describe, expect, it } from 'vitest';
import {
  FACTION_PRESETS,
  FACTION_PRESET_IDS,
  getUnitMoveCost,
  getUnitTerrainDefense,
} from '../../src/core/factions';
import { hexKey } from '../../src/core/hex';
import { createMapFromAscii } from '../../src/core/map';
import { computeReachableHexes } from '../../src/core/pathfinding';
import { createFixedRng } from '../../src/core/rng';
import {
  BASE_TURN_INCOME,
  CURE_ABILITY_AMOUNT,
  DEFAULT_FACTION_MATCHUP,
  GOLD_PER_VILLAGE,
  HEALER_ABILITY_AMOUNT,
  HEALER_TIER2_ABILITY_AMOUNT,
  INITIAL_GOLD,
  LEVEL_UP_DAMAGE_BONUS,
  LEVEL_UP_HP_BONUS,
  POISON_TICK_DAMAGE,
  SINGLE_HEAL_PERCENT,
  SINGLE_HEAL_PLUS_PERCENT,
  UNIT_TEMPLATES,
  VILLAGE_HEAL_AMOUNT,
  advanceUnit,
  attackUnit,
  buildDefaultCastleOwners,
  canUndo,
  commitState,
  createGameUnit,
  createHistoryState,
  createInitialSkirmishState,
  endTurn,
  getAdvancementOptions,
  getFactionIncome,
  getRecruitableCastleHexes,
  moveUnit,
  recruitUnit,
  undoLastAction,
  type GameState,
} from '../../src/core/state';

function makeTestState(overrides: Partial<GameState> & Pick<GameState, 'map' | 'units'>): GameState {
  return {
    fallenUnits: [],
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

describe('Combat resolution, XP, branching advancement, AMLA, and victory detection', () => {
  it('triggers Lv2 branching pendingAdvancement on kill, promotes cleanly via advanceUnit, and supports AMLA on Lv2 units', () => {
    const map = createMapFromAscii([
      'GGGG',
      'GGGG',
    ]);
    const attacker = createGameUnit('p1', 'spearman', 'player', { col: 1, row: 0 }, {
      hp: 22,
      xp: 10,
      maxXp: 16,
      poisoned: true,
    });
    const defender = createGameUnit('e1', 'spearman', 'enemy', { col: 2, row: 0 }, {
      hp: 5,
      alignment: 'chaotic',
    });
    const spareEnemy = createGameUnit('e2', 'orc-grunt', 'enemy', { col: 3, row: 1 });

    const state = makeTestState({
      map,
      units: [attacker, defender, spareEnemy],
      rngSeed: 777,
    });

    // Kill e1 -> p1 reaches 18/16 XP with 2 branching options ['swordsman', 'pikeman']
    const res = attackUnit(state, 'p1', 'e1', 'spear', createFixedRng([0.01]));
    expect(res.resolution?.defenderKilled).toBe(true);
    expect(res.state.winner).toBeNull();
    expect(res.state.fallenUnits).toHaveLength(1);
    expect(res.state.fallenUnits[0]).toMatchObject({
      id: 'e1',
      name: defender.name,
      faction: 'enemy',
      turnFallen: 1,
      killerName: attacker.name,
    });
    expect(res.state.pendingAdvancement).toEqual({
      unitId: 'p1',
      faction: 'player',
      fromTypeId: 'spearman',
      options: ['swordsman', 'pikeman'],
    });

    // Promote p1 -> pikeman: level 2, full HP 55, poison cured, overflow XP = 2, maxXp = 24
    const promotedState = advanceUnit(res.state, 'p1', 'pikeman');
    expect(promotedState.pendingAdvancement).toBeNull();
    const pikeman = promotedState.units.find((u) => u.id === 'p1');
    expect(pikeman?.typeId).toBe('pikeman');
    expect(pikeman?.name).toBe('長戟兵');
    expect(pikeman?.level).toBe(2);
    expect(pikeman?.hp).toBe(55);
    expect(pikeman?.maxHp).toBe(55);
    expect(pikeman?.poisoned).toBe(false);
    expect(pikeman?.xp).toBe(2);
    expect(pikeman?.maxXp).toBe(24);

    // Lv2 AMLA test + victory when last enemy falls
    const lv2Attacker = createGameUnit('p-lv2', 'swordsman', 'player', { col: 1, row: 0 }, {
      hp: 30,
      xp: 20,
      maxXp: 24,
    });
    const lastEnemy = createGameUnit('e-last', 'spearman', 'enemy', { col: 2, row: 0 }, {
      hp: 5,
      alignment: 'chaotic',
    });
    const baseDmg = lv2Attacker.weapons[0].damage;
    const amlaState = makeTestState({
      map,
      units: [lv2Attacker, lastEnemy],
      rngSeed: 778,
    });
    const amlaRes = attackUnit(amlaState, 'p-lv2', 'e-last', 'broadsword', createFixedRng([0.01]));
    expect(amlaRes.state.winner).toBe('player');
    expect(amlaRes.leveledUpUnitIds).toEqual(['p-lv2']);
    const survivor = amlaRes.state.units[0];
    expect(survivor.maxHp).toBe(lv2Attacker.maxHp + LEVEL_UP_HP_BONUS);
    expect(survivor.hp).toBe(survivor.maxHp);
    expect(survivor.weapons[0].damage).toBe(baseDmg + LEVEL_UP_DAMAGE_BONUS);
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
    expect(history.present.fallenUnits).toHaveLength(1);

    history = undoLastAction(history);
    expect(history.present.winner).toBeNull();
    expect(history.present.units).toHaveLength(2);
    expect(history.present.fallenUnits).toHaveLength(0);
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

describe('Balanced 4x5 faction rosters and unique healing/cleansing abilities', () => {
  it('defines 5 recruitable Lv1 units per faction, each with 2 valid Lv2 advancement branches', () => {
    let totalBranches = 0;
    for (const factionId of FACTION_PRESET_IDS) {
      const preset = FACTION_PRESETS[factionId];
      expect(preset.recruitIds).toHaveLength(5);
      for (const unitId of preset.recruitIds) {
        const tpl = UNIT_TEMPLATES[unitId];
        expect(tpl).toBeDefined();
        expect(tpl.race).toBe(preset.raceId);
        expect(tpl.alignment).toBe(preset.alignment);

        const options = getAdvancementOptions(unitId);
        expect(options).toHaveLength(2);
        for (const lv2Id of options) {
          const lv2Tpl = UNIT_TEMPLATES[lv2Id];
          expect(lv2Tpl).toBeDefined();
          expect(lv2Tpl.level).toBe(2);
          expect(lv2Tpl.race).toBe(preset.raceId);
          expect(lv2Tpl.alignment).toBe(preset.alignment);
          totalBranches++;
        }
      }
    }
    expect(totalBranches).toBe(40);
  });

  it('applies Lv2 upgraded healing tiers (heals-8 +8 HP AoE and heal-single-plus 35% MaxHP)', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const druid = createGameUnit('p-druid', 'elvish-druid', 'player', { col: 1, row: 0 });
    const elfAlly = createGameUnit('p-elf', 'elvish-fighter', 'player', { col: 0, row: 0 }, { hp: 15 });
    const bishop = createGameUnit('p-bishop', 'white-bishop', 'player', { col: 4, row: 0 });
    const tankAlly = createGameUnit('p-tank', 'pikeman', 'player', { col: 5, row: 0 }, { hp: 20 }); // 35% of 55 = 19
    const enemy = createGameUnit('e1', 'orc-grunt', 'enemy', { col: 5, row: 1 });

    let state = makeTestState({
      map,
      units: [druid, elfAlly, bishop, tankAlly, enemy],
      activeFaction: 'enemy',
    });

    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'p-elf')?.hp).toBe(15 + HEALER_TIER2_ABILITY_AMOUNT);
    expect(state.units.find((u) => u.id === 'p-tank')?.hp).toBe(
      20 + Math.round(tankAlly.maxHp * SINGLE_HEAL_PLUS_PERCENT),
    );
  });

  it('applies -8 HP poison tick (min 1 HP), cures poison via Orc Shaman, and heals all adjacent allies +6 HP', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const poisonedAlly = createGameUnit('p-hurt', 'orc-grunt', 'player', { col: 0, row: 0 }, {
      hp: 20,
      poisoned: true,
    });
    const injuredAlly2 = createGameUnit('p-hurt2', 'orc-archer', 'player', { col: 2, row: 0 }, {
      hp: 20,
    });
    const farPoisoned = createGameUnit('p-far', 'orc-grunt', 'player', { col: 4, row: 0 }, {
      hp: 6, // 6 - 8 clamps at 1 HP (poison never kills directly)
      poisoned: true,
    });
    const shaman = createGameUnit('p-shaman', 'orc-shaman', 'player', { col: 1, row: 0 });
    const enemy = createGameUnit('e1', 'spearman', 'enemy', { col: 5, row: 1 });

    let state = makeTestState({
      map,
      units: [poisonedAlly, injuredAlly2, farPoisoned, shaman, enemy],
      activeFaction: 'enemy',
      factions: { player: 'northerners', enemy: 'loyalists' },
    });

    // Enemy ends turn -> Player turn begins:
    // - poisonedAlly adjacent to Orc Shaman: poison cured (HP stays 20, poisoned becomes false)
    // - injuredAlly2 adjacent to Orc Shaman: heals +6 HP -> 26 HP
    // - farPoisoned with no cure: drops from 6 to 1 HP (stays poisoned)
    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'p-hurt')?.poisoned).toBe(false);
    expect(state.units.find((u) => u.id === 'p-hurt')?.hp).toBe(20);
    expect(state.units.find((u) => u.id === 'p-hurt2')?.hp).toBe(20 + HEALER_ABILITY_AMOUNT);
    expect(state.units.find((u) => u.id === 'p-far')?.hp).toBe(1);
    expect(state.units.find((u) => u.id === 'p-far')?.poisoned).toBe(true);
    expect(POISON_TICK_DAMAGE).toBe(8);
    expect(HEALER_ABILITY_AMOUNT).toBe(6);

    // Next full turn: p-hurt (now cured, adjacent to Orc Shaman) heals +6 HP -> 26 HP!
    state = endTurn(endTurn(state));
    expect(state.units.find((u) => u.id === 'p-hurt')?.hp).toBe(20 + HEALER_ABILITY_AMOUNT);
  });

  it('heals ONLY the single most-injured adjacent ally for 25% MaxHP via heal-single cleric, and cures/+3 HP via runesmith', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    // Royal Cleric at (1,0) adjacent to heavily wounded spearman at (0,0) and lightly wounded bowman at (2,0)
    const heavyWounded = createGameUnit('p-heavy', 'spearman', 'player', { col: 0, row: 0 }, {
      hp: 10, // 10/36 (~28%), 25% of 36 = +9 HP -> 19
    });
    const lightWounded = createGameUnit('p-light', 'bowman', 'player', { col: 2, row: 0 }, {
      hp: 28, // 28/33 (~85%), should NOT be healed by the same single-target cleric
    });
    const cleric = createGameUnit('p-cleric', 'royal-cleric', 'player', { col: 1, row: 0 });

    // Dwarvish Runesmith at (4,1) adjacent to injured fighter at (5,1)
    const dwarfAlly = createGameUnit('p-dwarf', 'dwarvish-fighter', 'player', { col: 5, row: 1 }, {
      hp: 25,
    });
    const runesmith = createGameUnit('p-rune', 'dwarvish-runesmith', 'player', { col: 4, row: 1 });
    const enemy = createGameUnit('e1', 'orc-grunt', 'enemy', { col: 5, row: 0 });

    let state = makeTestState({
      map,
      units: [heavyWounded, lightWounded, cleric, dwarfAlly, runesmith, enemy],
      activeFaction: 'enemy',
      factions: { player: 'loyalists', enemy: 'northerners' },
    });

    state = endTurn(state);
    const expectedSingleHeal = Math.round(heavyWounded.maxHp * SINGLE_HEAL_PERCENT);
    expect(expectedSingleHeal).toBe(9);
    expect(state.units.find((u) => u.id === 'p-heavy')?.hp).toBe(10 + expectedSingleHeal);
    expect(state.units.find((u) => u.id === 'p-light')?.hp).toBe(28); // Untouched!
    expect(state.units.find((u) => u.id === 'p-dwarf')?.hp).toBe(25 + CURE_ABILITY_AMOUNT);
    expect(CURE_ABILITY_AMOUNT).toBe(3);
  });
});
