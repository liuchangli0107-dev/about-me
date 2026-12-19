import { describe, expect, it } from 'vitest';
import {
  CAMPS,
  FACTION_PRESETS,
  FACTION_PRESET_IDS,
  getFactionsByCamp,
  getUnitMoveCost,
  getUnitTerrainDefense,
} from '../../src/core/factions';
import { getNeighbors, hexDistance, hexKey, isInBounds } from '../../src/core/hex';
import {
  MAP_PRESETS,
  MAP_PRESET_IDS,
  createMapFromAscii,
  getTerrainAt,
} from '../../src/core/map';
import { computeReachableHexes } from '../../src/core/pathfinding';
import { createFixedRng } from '../../src/core/rng';
import {
  BASE_TURN_INCOME,
  CURE_ABILITY_AMOUNT,
  DEFAULT_FACTION_MATCHUP,
  GOLD_PER_CASTLE_LEVEL,
  GOLD_PER_VILLAGE,
  HEALER_ABILITY_AMOUNT,
  HEALER_TIER2_ABILITY_AMOUNT,
  LEVEL_UP_DAMAGE_BONUS,
  LEVEL_UP_HP_BONUS,
  MAX_CASTLE_LEVEL,
  POISON_TICK_DAMAGE,
  SINGLE_HEAL_PERCENT,
  SINGLE_HEAL_PLUS_PERCENT,
  TOWN_TO_CASTLE_COST,
  UNIT_TEMPLATES,
  VILLAGE_HEAL_AMOUNT,
  VILLAGE_TO_TOWN_COST,
  advanceUnit,
  attackBuilding,
  attackUnit,
  buildDefaultCastleOwners,
  buildInitialBuildingHp,
  canUndo,
  commitState,
  createGameUnit,
  createGoldMap,
  createHistoryState,
  createInitialSkirmishState,
  endTurn,
  getAdvancementOptions,
  getBuildingHp,
  getBuildingUpgradeInfo,
  getCastleKeepAndLevel,
  getCastleUpgradeCost,
  getFactionIncome,
  getOwnedCastleCluster,
  getRecruitableCastleHexes,
  isSiegeableBuilding,
  moveUnit,
  recruitUnit,
  undoLastAction,
  upgradeBuilding,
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
    gold: createGoldMap(),
    nextUnitSeq: 1,
    winner: null,
    rngSeed: 100,
    log: [],
    ...overrides,
  };
}

describe('Initial 1v1 skirmish setup (WoW Alliance vs Horde)', () => {
  it('spawns 3 units per side (Human Alliance vs Orc Horde) with initial gold and castle ownership', () => {
    const state = createInitialSkirmishState(42);
    expect(state.map.cols).toBe(26);
    expect(state.map.rows).toBe(16);
    expect(state.turn).toBe(1);
    expect(state.activeFaction).toBe('player');
    expect(state.timeOfDay).toBe('dawn');
    expect(state.winner).toBeNull();
    expect(state.gold).toEqual(createGoldMap());
    expect(getRecruitableCastleHexes(state, 'player').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state, 'enemy').length).toBeGreaterThan(0);

    const playerUnits = state.units.filter((u) => u.faction === 'player');
    const enemyUnits = state.units.filter((u) => u.faction === 'enemy');
    expect(playerUnits).toHaveLength(3);
    expect(enemyUnits).toHaveLength(3);
    expect(playerUnits.every((u) => u.race === 'human' && u.alignment === 'lawful')).toBe(true);
    expect(enemyUnits.every((u) => u.race === 'orc' && u.alignment === 'chaotic')).toBe(true);
    expect(playerUnits.map((u) => u.typeId).sort()).toEqual([
      'hunter',
      'paladin',
      'warrior',
    ]);
    expect(enemyUnits.map((u) => u.typeId).sort()).toEqual([
      'hunter',
      'shaman',
      'warrior',
    ]);
  });

  it('supports custom WoW faction matchups (Night Elf vs Tauren / Undead) and racial terrain affinity', () => {
    expect(Object.keys(CAMPS)).toEqual(['alliance', 'horde', 'neutral']);
    expect(getFactionsByCamp('alliance').map((f) => f.id)).toEqual([
      'human',
      'night-elf',
      'dwarf',
      'draenei',
      'worgen',
      'gnome',
    ]);
    expect(getFactionsByCamp('horde').map((f) => f.id)).toEqual([
      'orc',
      'tauren',
      'undead',
      'blood-elf',
      'troll',
      'nightborne',
    ]);
    expect(getFactionsByCamp('neutral').map((f) => f.id)).toEqual([
      'pandaren',
      'goblin',
      'earthen',
      'ogre',
    ]);

    const state = createInitialSkirmishState(99, undefined, {
      player: 'night-elf',
      enemy: 'tauren',
    });

    const nightElves = state.units.filter((u) => u.faction === 'player');
    const taurens = state.units.filter((u) => u.faction === 'enemy');
    expect(nightElves.every((u) => u.race === 'night-elf')).toBe(true);
    expect(taurens.every((u) => u.race === 'tauren')).toBe(true);
    expect(nightElves.map((u) => u.typeId).sort()).toEqual([
      'druid',
      'hunter',
      'warrior',
    ]);
    expect(taurens.map((u) => u.typeId).sort()).toEqual([
      'druid',
      'shaman',
      'warrior',
    ]);

    // Racial terrain overrides across Alliance, Horde, and Neutral races
    const terrainMap = createMapFromAscii(['GFHRCV']);
    expect(getUnitMoveCost(terrainMap, { col: 1, row: 0 }, 'night-elf')).toBe(1);
    expect(getUnitTerrainDefense(terrainMap, { col: 1, row: 0 }, 'night-elf')).toBe(70);
    expect(getUnitMoveCost(terrainMap, { col: 2, row: 0 }, 'dwarf')).toBe(1);
    expect(getUnitTerrainDefense(terrainMap, { col: 2, row: 0 }, 'dwarf')).toBe(70);
    expect(getUnitTerrainDefense(terrainMap, { col: 0, row: 0 }, 'tauren')).toBe(50);
    expect(getUnitMoveCost(terrainMap, { col: 3, row: 0 }, 'undead')).toBe(2);
    expect(getUnitTerrainDefense(terrainMap, { col: 3, row: 0 }, 'undead')).toBe(50);
    expect(getUnitTerrainDefense(terrainMap, { col: 4, row: 0 }, 'human')).toBe(70);
    expect(getUnitTerrainDefense(terrainMap, { col: 5, row: 0 }, 'pandaren')).toBe(70);
    expect(getUnitMoveCost(terrainMap, { col: 1, row: 0 }, 'pandaren')).toBe(1);
    expect(getUnitMoveCost(terrainMap, { col: 3, row: 0 }, 'goblin')).toBe(2);
    expect(getUnitTerrainDefense(terrainMap, { col: 2, row: 0 }, 'earthen')).toBe(70);
    expect(getUnitTerrainDefense(terrainMap, { col: 4, row: 0 }, 'earthen')).toBe(70);
    expect(getUnitMoveCost(terrainMap, { col: 3, row: 0 }, 'draenei')).toBe(2);
    expect(getUnitTerrainDefense(terrainMap, { col: 1, row: 0 }, 'worgen')).toBe(60);
    expect(getUnitTerrainDefense(terrainMap, { col: 0, row: 0 }, 'gnome')).toBe(50);
    expect(getUnitTerrainDefense(terrainMap, { col: 4, row: 0 }, 'blood-elf')).toBe(70);
    expect(getUnitTerrainDefense(terrainMap, { col: 1, row: 0 }, 'troll')).toBe(70);
    expect(getUnitMoveCost(terrainMap, { col: 1, row: 0 }, 'nightborne')).toBe(1);

    // Pathfinding uses racial move cost: Night Elf with 2 MP crosses 2 forests, Human only crosses 1
    const forestStrip = createMapFromAscii(['GFFG']);
    const elf = createGameUnit('elf-1', 'warrior', 'player', { col: 0, row: 0 }, {
      race: 'night-elf',
      movesLeft: 2,
    });
    const human = createGameUnit('hum-1', 'warrior', 'player', { col: 0, row: 0 }, {
      race: 'human',
      movesLeft: 2,
    });
    expect(
      computeReachableHexes(forestStrip, elf, [elf]).reachable.has(hexKey({ col: 2, row: 0 })),
    ).toBe(true);
    expect(
      computeReachableHexes(forestStrip, human, [human]).reachable.has(hexKey({ col: 2, row: 0 })),
    ).toBe(false);

    // Faction recruit pool enforcement: Night Elf cannot recruit paladin, can recruit druid
    const emptyBlueCastle = getRecruitableCastleHexes(state, 'player')[0];
    expect(recruitUnit(state, 'paladin', emptyBlueCastle).recruitedUnit).toBeNull();
    const druidRecruit = recruitUnit(state, 'druid', emptyBlueCastle);
    expect(druidRecruit.recruitedUnit).not.toBeNull();
    expect(druidRecruit.recruitedUnit?.race).toBe('night-elf');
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
    const injured = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }, {
      hp: 20,
    });
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 1 });

    let state = makeTestState({
      map,
      units: [injured, enemy],
      gold: createGoldMap({ player: 10, enemy: 10 }, 10),
    });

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

    state = endTurn(state);
    expect(state.gold.enemy).toBe(10 + BASE_TURN_INCOME);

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
    const injuredOnCastle = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }, {
      hp: 34,
    });
    const enemyOnCastle = createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 1 }, {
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
    expect(state.units.find((u) => u.id === 'p1')?.hp).toBe(38);
  });
});

describe('Castle recruiting and gold deduction', () => {
  it('recruits a unit on an empty friendly castle hex, deducts gold, and supports undo refund', () => {
    const map = createMapFromAscii([
      'CGGG',
      'GGGC',
    ]);
    const p1 = createGameUnit('p1', 'warrior', 'player', { col: 1, row: 0 });
    const e1 = createGameUnit('e1', 'warrior', 'enemy', { col: 2, row: 1 });

    const initial = makeTestState({
      map,
      units: [p1, e1],
      gold: createGoldMap(),
    });

    // Cannot recruit on enemy castle (3,1)
    const wrongCastle = recruitUnit(initial, 'hunter', { col: 3, row: 1 });
    expect(wrongCastle.recruitedUnit).toBeNull();

    // Recruit hunter (16G) on friendly castle (0,0)
    let history = createHistoryState(initial);
    const recruited = recruitUnit(history.present, 'hunter', { col: 0, row: 0 });
    expect(recruited.recruitedUnit).not.toBeNull();
    expect(recruited.recruitedUnit?.position).toEqual({ col: 0, row: 0 });
    expect(recruited.recruitedUnit?.race).toBe('human');
    expect(recruited.recruitedUnit?.movesLeft).toBe(0);
    expect(recruited.recruitedUnit?.hasAttacked).toBe(true);
    expect(recruited.state.gold.player).toBe(20 - UNIT_TEMPLATES.hunter.cost);

    // Insufficient gold (4G left) cannot recruit another unit
    const tooExpensive = recruitUnit(recruited.state, 'warrior', { col: 0, row: 0 });
    expect(tooExpensive.recruitedUnit).toBeNull();

    // Undo refunds gold and removes recruited unit
    history = commitState(history, recruited.state);
    history = undoLastAction(history);
    expect(history.present.gold.player).toBe(20);
    expect(history.present.units).toHaveLength(2);
  });
});

describe('Combat resolution, XP, branching advancement, AMLA, slow/drain, and victory detection', () => {
  it('triggers Lv2 branching pendingAdvancement on kill, preserves race/alignment via advanceUnit, and supports AMLA', () => {
    const map = createMapFromAscii([
      'GGGG',
      'GGGG',
    ]);
    const attacker = createGameUnit('p1', 'warrior', 'player', { col: 1, row: 0 }, {
      race: 'tauren',
      alignment: 'neutral',
      hp: 22,
      xp: 10,
      maxXp: 16,
      poisoned: true,
      slowed: true,
    });
    const defender = createGameUnit('e1', 'warrior', 'enemy', { col: 2, row: 0 }, {
      hp: 3,
      alignment: 'chaotic',
    });
    const spareEnemy = createGameUnit('e2', 'warrior', 'enemy', { col: 3, row: 1 });

    const state = makeTestState({
      map,
      units: [attacker, defender, spareEnemy],
      rngSeed: 777,
    });

    // Kill e1 -> p1 reaches 18/16 XP with 2 branching options ['arms-warrior', 'fury-warrior']
    const res = attackUnit(state, 'p1', 'e1', 'greatsword', createFixedRng([0.01]));
    expect(res.resolution?.defenderKilled).toBe(true);
    expect(res.state.winner).toBeNull();
    expect(res.state.fallenUnits).toHaveLength(1);
    expect(res.state.pendingAdvancement).toEqual({
      unitId: 'p1',
      faction: 'player',
      fromTypeId: 'warrior',
      options: ['arms-warrior', 'fury-warrior'],
    });

    // Promote p1 -> arms-warrior: level 2, full HP 54, poison & slow cured, race & alignment preserved!
    const promotedState = advanceUnit(res.state, 'p1', 'arms-warrior');
    expect(promotedState.pendingAdvancement).toBeNull();
    const armsWarrior = promotedState.units.find((u) => u.id === 'p1');
    expect(armsWarrior?.typeId).toBe('arms-warrior');
    expect(armsWarrior?.name).toBe('武器戰士');
    expect(armsWarrior?.race).toBe('tauren');
    expect(armsWarrior?.alignment).toBe('neutral');
    expect(armsWarrior?.level).toBe(2);
    expect(armsWarrior?.hp).toBe(54);
    expect(armsWarrior?.maxHp).toBe(54);
    expect(armsWarrior?.poisoned).toBe(false);
    expect(armsWarrior?.slowed).toBe(false);
    expect(armsWarrior?.xp).toBe(2);
    expect(armsWarrior?.maxXp).toBe(24);

    // Lv2 AMLA test + victory when last enemy falls
    const lv2Attacker = createGameUnit('p-lv2', 'arms-warrior', 'player', { col: 1, row: 0 }, {
      hp: 30,
      xp: 20,
      maxXp: 24,
    });
    const lastEnemy = createGameUnit('e-last', 'warrior', 'enemy', { col: 2, row: 0 }, {
      hp: 5,
      alignment: 'chaotic',
    });
    const baseDmg = lv2Attacker.weapons[0].damage;
    const amlaState = makeTestState({
      map,
      units: [lv2Attacker, lastEnemy],
      rngSeed: 778,
    });
    const amlaRes = attackUnit(amlaState, 'p-lv2', 'e-last', 'mortal-strike', createFixedRng([0.01]));
    expect(amlaRes.state.winner).toBe('player');
    expect(amlaRes.leveledUpUnitIds).toEqual(['p-lv2']);
    const survivor = amlaRes.state.units[0];
    expect(survivor.maxHp).toBe(lv2Attacker.maxHp + LEVEL_UP_HP_BONUS);
    expect(survivor.hp).toBe(survivor.maxHp);
    expect(survivor.weapons[0].damage).toBe(baseDmg + LEVEL_UP_DAMAGE_BONUS);
    expect(survivor.hasAttacked).toBe(true);
    expect(survivor.movesLeft).toBe(0);
  });

  it('applies slow (halves next-turn moves and clears after slowed unit turn ends) and drain (heals attacker)', () => {
    const map = createMapFromAscii([
      'GGGG',
      'GGGG',
    ]);
    const mage = createGameUnit('p-mage', 'mage', 'player', { col: 0, row: 0 }, {
      alignment: 'neutral',
    });
    const warlock = createGameUnit('p-lock', 'warlock', 'player', { col: 1, row: 1 }, {
      alignment: 'neutral',
      hp: 15,
    });
    const enemy = createGameUnit('e-war', 'warrior', 'enemy', { col: 1, row: 0 }, {
      alignment: 'neutral',
      hp: 38,
    });

    let state = makeTestState({
      map,
      units: [mage, warlock, enemy],
      timeOfDay: 'dawn',
    });

    // Mage frostbolts enemy -> enemy is slowed
    const frostRes = attackUnit(state, 'p-mage', 'e-war', 'frostbolt', createFixedRng([0.05]));
    expect(frostRes.state.units.find((u) => u.id === 'e-war')?.slowed).toBe(true);
    state = frostRes.state;

    // Warlock drains life from enemy -> warlock heals HP
    const drainRes = attackUnit(state, 'p-lock', 'e-war', 'drain-life', createFixedRng([0.05]));
    expect(drainRes.resolution?.attackerDrainedHp).toBeGreaterThan(0);
    expect(drainRes.state.units.find((u) => u.id === 'p-lock')?.hp).toBeGreaterThan(15);
    state = drainRes.state;

    // End player turn -> enemy turn begins: slowed enemy has halved movesLeft (floor(5 / 2) = 2)
    state = endTurn(state);
    const enemyAtTurnStart = state.units.find((u) => u.id === 'e-war');
    expect(enemyAtTurnStart?.slowed).toBe(true);
    expect(enemyAtTurnStart?.movesLeft).toBe(Math.floor(enemy.maxMoves / 2));

    // End enemy turn -> slow expires on enemy!
    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'e-war')?.slowed).toBe(false);
  });
});

describe('Undo history stack', () => {
  it('reverts move, village capture, and lethal combat step-by-step', () => {
    const map = createMapFromAscii([
      'GVGG',
      'GGGG',
    ]);
    const attacker = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }, {
      hp: 25,
      xp: 10,
      maxXp: 16,
    });
    const defender = createGameUnit('e1', 'warrior', 'enemy', { col: 2, row: 0 }, {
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

    const attacked = attackUnit(history.present, 'p1', 'e1', 'greatsword', createFixedRng([0.01]));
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

describe('WoW 9-class roster, 18 Lv2 specializations, and healing/cleansing abilities', () => {
  it('defines 16 WoW races (Alliance 6, Horde 6, Neutral 4) covering all 9 classes, each with 2 valid Lv2 specializations', () => {
    const allRecruitableClasses = new Set<string>();
    const allLv2Specs = new Set<string>();

    expect(FACTION_PRESET_IDS).toHaveLength(16);
    for (const factionId of FACTION_PRESET_IDS) {
      const preset = FACTION_PRESETS[factionId];
      if (factionId === 'ogre') {
        expect(preset.recruitIds).toEqual(['warrior', 'mage', 'priest']);
      } else {
        expect(preset.recruitIds.length).toBeGreaterThanOrEqual(6);
        expect(preset.recruitIds.length).toBeLessThanOrEqual(8);
      }
      for (const unitId of preset.recruitIds) {
        allRecruitableClasses.add(unitId);
        const tpl = UNIT_TEMPLATES[unitId];
        expect(tpl).toBeDefined();
        expect(tpl.level).toBe(1);

        const options = getAdvancementOptions(unitId);
        expect(options).toHaveLength(2);
        for (const lv2Id of options) {
          allLv2Specs.add(lv2Id);
          const lv2Tpl = UNIT_TEMPLATES[lv2Id];
          expect(lv2Tpl).toBeDefined();
          expect(lv2Tpl.level).toBe(2);
        }
      }
    }
    expect(allRecruitableClasses.size).toBe(9);
    expect(allLv2Specs.size).toBe(18);
  });

  it('applies Lv2 upgraded healing tiers (heals-8 +8 HP AoE and heal-single-plus 35% MaxHP)', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const restDruid = createGameUnit('p-druid', 'restoration-druid', 'player', { col: 1, row: 0 });
    const ally1 = createGameUnit('p-ally1', 'warrior', 'player', { col: 0, row: 0 }, { hp: 15 });
    const holyPriest = createGameUnit('p-priest', 'holy-priest', 'player', { col: 4, row: 0 });
    const tankAlly = createGameUnit('p-tank', 'protection-paladin', 'player', { col: 5, row: 0 }, { hp: 20 });
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 1 });

    let state = makeTestState({
      map,
      units: [restDruid, ally1, holyPriest, tankAlly, enemy],
      activeFaction: 'enemy',
    });

    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'p-ally1')?.hp).toBe(15 + HEALER_TIER2_ABILITY_AMOUNT);
    expect(state.units.find((u) => u.id === 'p-tank')?.hp).toBe(
      20 + Math.round(tankAlly.maxHp * SINGLE_HEAL_PLUS_PERCENT),
    );
  });

  it('applies -8 HP poison tick (min 1 HP), cures poison via Shaman, and heals all adjacent allies +6 HP', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const poisonedAlly = createGameUnit('p-hurt', 'warrior', 'player', { col: 0, row: 0 }, {
      hp: 20,
      poisoned: true,
    });
    const injuredAlly2 = createGameUnit('p-hurt2', 'hunter', 'player', { col: 2, row: 0 }, {
      hp: 20,
    });
    const farPoisoned = createGameUnit('p-far', 'warrior', 'player', { col: 4, row: 0 }, {
      hp: 6,
      poisoned: true,
    });
    const shaman = createGameUnit('p-shaman', 'shaman', 'player', { col: 1, row: 0 });
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 1 });

    let state = makeTestState({
      map,
      units: [poisonedAlly, injuredAlly2, farPoisoned, shaman, enemy],
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'orc', enemy: 'human' },
    });

    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'p-hurt')?.poisoned).toBe(false);
    expect(state.units.find((u) => u.id === 'p-hurt')?.hp).toBe(20);
    expect(state.units.find((u) => u.id === 'p-hurt2')?.hp).toBe(20 + HEALER_ABILITY_AMOUNT);
    expect(state.units.find((u) => u.id === 'p-far')?.hp).toBe(1);
    expect(state.units.find((u) => u.id === 'p-far')?.poisoned).toBe(true);
    expect(POISON_TICK_DAMAGE).toBe(8);
    expect(HEALER_ABILITY_AMOUNT).toBe(6);

    state = endTurn(endTurn(state));
    expect(state.units.find((u) => u.id === 'p-hurt')?.hp).toBe(20 + HEALER_ABILITY_AMOUNT);
  });

  it('heals ONLY the single most-injured adjacent ally for 25% MaxHP via Priest, and cures/+3 HP via Paladin', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const heavyWounded = createGameUnit('p-heavy', 'warrior', 'player', { col: 0, row: 0 }, {
      hp: 10,
    });
    const lightWounded = createGameUnit('p-light', 'hunter', 'player', { col: 2, row: 0 }, {
      hp: 28,
    });
    const priest = createGameUnit('p-priest', 'priest', 'player', { col: 1, row: 0 });

    const dwarfAlly = createGameUnit('p-dwarf', 'warrior', 'player', { col: 5, row: 1 }, {
      race: 'dwarf',
      hp: 25,
    });
    const paladin = createGameUnit('p-pala', 'paladin', 'player', { col: 4, row: 1 });
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 0 });

    let state = makeTestState({
      map,
      units: [heavyWounded, lightWounded, priest, dwarfAlly, paladin, enemy],
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
    });

    state = endTurn(state);
    const expectedSingleHeal = Math.round(heavyWounded.maxHp * SINGLE_HEAL_PERCENT);
    expect(state.units.find((u) => u.id === 'p-heavy')?.hp).toBe(10 + expectedSingleHeal);
    expect(state.units.find((u) => u.id === 'p-light')?.hp).toBe(28);
    expect(state.units.find((u) => u.id === 'p-dwarf')?.hp).toBe(25 + CURE_ABILITY_AMOUNT);
    expect(CURE_ABILITY_AMOUNT).toBe(3);
  });

  it('auto-evolves Ogre Lv1 Warrior/Mage/Priest into Lv2 Two-Headed Ogre with 3 randomly stacked cross-class skills', () => {
    const map = createMapFromAscii([
      'GGGG',
      'GGGG',
    ]);
    const ogreWarrior = createGameUnit('p-ogre', 'warrior', 'player', { col: 1, row: 0 }, {
      race: 'ogre',
      alignment: 'neutral',
      hp: 25,
      xp: 12,
      maxXp: 16,
    });
    const weakEnemy = createGameUnit('e1', 'warrior', 'enemy', { col: 2, row: 0 }, {
      hp: 4,
      alignment: 'neutral',
    });
    const spareEnemy = createGameUnit('e2', 'warrior', 'enemy', { col: 3, row: 1 });

    const state = makeTestState({
      map,
      units: [ogreWarrior, weakEnemy, spareEnemy],
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'ogre', enemy: 'orc' },
      timeOfDay: 'dawn',
    });

    // Kill e1 -> ogreWarrior gains +8 XP (20/16) -> auto-transforms into Lv2 Two-Headed Ogre with 3 distinct skills!
    const res = attackUnit(state, 'p-ogre', 'e1', 'greatsword', createFixedRng([0.05, 0.2, 0.6, 0.9]));
    expect(res.resolution?.defenderKilled).toBe(true);
    expect(res.state.pendingAdvancement).toBeNull();
    expect(res.leveledUpUnitIds).toEqual(['p-ogre']);

    const evolved = res.state.units.find((u) => u.id === 'p-ogre');
    expect(evolved?.typeId).toBe('two-headed-ogre');
    expect(evolved?.name).toBe('雙頭食人魔');
    expect(evolved?.race).toBe('ogre');
    expect(evolved?.level).toBe(2);
    expect(evolved?.stackedSkills).toHaveLength(3);
    expect(new Set(evolved?.stackedSkills).size).toBe(3);
    expect(evolved?.hp).toBe(evolved?.maxHp);
    expect(res.state.log.some((entry) => entry.includes('雙頭食人魔') && entry.includes('隨機疊加 3 項職業技能'))).toBe(true);
  });

  it('supports all 5 battlefield map presets with valid dimensions, non-overlapping starters, and castles', () => {
    const expectedDims: Record<string, [number, number]> = {
      'classic-river': [26, 16],
      'bridge-crossing': [32, 20],
      'forest-ambush': [24, 16],
      'twin-castles': [34, 22],
      'sixteen-castles': [48, 32],
    };

    expect(MAP_PRESET_IDS).toHaveLength(5);
    for (const mapId of MAP_PRESET_IDS) {
      const state = createInitialSkirmishState(77, mapId);
      const [cols, rows] = expectedDims[mapId];
      expect(state.mapId).toBe(mapId);
      expect(state.map.cols).toBe(cols);
      expect(state.map.rows).toBe(rows);
      expect(state.units).toHaveLength(6);

      const occupied = new Set<string>();
      for (const u of state.units) {
        expect(isInBounds(u.position, state.map)).toBe(true);
        const key = hexKey(u.position);
        expect(occupied.has(key)).toBe(false);
        occupied.add(key);
        expect(getTerrainAt(state.map, u.position)?.id).not.toBe('river');
      }

      expect(getRecruitableCastleHexes(state, 'player').length).toBeGreaterThan(0);
      expect(getRecruitableCastleHexes(state, 'enemy').length).toBeGreaterThan(0);

      // Each player starts with exactly 1 castle (3 castle hexes) and grouped starter units (distance <= 2)
      const playerCastleCount = Object.values(state.castleOwners).filter((o) => o === 'player').length;
      const enemyCastleCount = Object.values(state.castleOwners).filter((o) => o === 'enemy').length;
      expect(playerCastleCount).toBe(3);
      expect(enemyCastleCount).toBe(3);

      const pUnits = state.units.filter((u) => u.faction === 'player');
      const eUnits = state.units.filter((u) => u.faction === 'enemy');
      for (const a of pUnits) {
        for (const b of pUnits) {
          expect(hexDistance(a.position, b.position)).toBeLessThanOrEqual(2);
        }
      }
      for (const a of eUnits) {
        for (const b of eUnits) {
          expect(hexDistance(a.position, b.position)).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it('supports 3-player and 4-player free-for-all setup, turn rotation, and eliminated-side skipping', () => {
    const state4 = createInitialSkirmishState(
      2026,
      'twin-castles',
      { player: 'human', enemy: 'orc', side3: 'night-elf', side4: 'ogre' },
      4,
    );
    expect(state4.activeSides).toEqual(['player', 'enemy', 'side3', 'side4']);
    expect(state4.units).toHaveLength(12); // 3 units * 4 players
    expect(getRecruitableCastleHexes(state4, 'player').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state4, 'enemy').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state4, 'side3').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state4, 'side4').length).toBeGreaterThan(0);

    // Full 4-player turn cycle: player -> enemy -> side3 -> side4 -> player (Turn 2)
    let cur = endTurn(state4);
    expect(cur.activeFaction).toBe('enemy');
    expect(cur.turn).toBe(1);
    cur = endTurn(cur);
    expect(cur.activeFaction).toBe('side3');
    expect(cur.turn).toBe(1);
    cur = endTurn(cur);
    expect(cur.activeFaction).toBe('side4');
    expect(cur.turn).toBe(1);
    cur = endTurn(cur);
    expect(cur.activeFaction).toBe('player');
    expect(cur.turn).toBe(2);

    // 3-player match with side3 eliminated skips directly from enemy -> player (Turn 2)
    const state3 = createInitialSkirmishState(
      2027,
      'twin-castles',
      { player: 'human', enemy: 'orc', side3: 'pandaren' },
      3,
    );
    expect(state3.activeSides).toEqual(['player', 'enemy', 'side3']);
    expect(state3.units).toHaveLength(9);

    const withoutSide3: GameState = {
      ...state3,
      activeFaction: 'enemy',
      units: state3.units.filter((u) => u.faction !== 'side3'),
    };
    const skipped = endTurn(withoutSide3);
    expect(skipped.activeFaction).toBe('player');
    expect(skipped.turn).toBe(2);
  });

  it('enforces exact building clusters on all 4 maps: village=1, town=2, castle=3-hex equilateral triangle', () => {
    const getClusters = (
      map: GameState['map'],
      targetId: 'village' | 'town' | 'castle',
    ): Array<Array<{ col: number; row: number }>> => {
      const visited = new Set<string>();
      const clusters: Array<Array<{ col: number; row: number }>> = [];
      for (let col = 0; col < map.cols; col++) {
        for (let row = 0; row < map.rows; row++) {
          const start = { col, row };
          const startKey = hexKey(start);
          if (visited.has(startKey) || getTerrainAt(map, start)?.id !== targetId) {
            continue;
          }
          const members: Array<{ col: number; row: number }> = [];
          const queue = [start];
          visited.add(startKey);
          while (queue.length > 0) {
            const cur = queue.shift()!;
            members.push(cur);
            for (const nb of getNeighbors(cur, map)) {
              const nbKey = hexKey(nb);
              if (!visited.has(nbKey) && getTerrainAt(map, nb)?.id === targetId) {
                visited.add(nbKey);
                queue.push(nb);
              }
            }
          }
          clusters.push(members);
        }
      }
      return clusters;
    };

    for (const mapId of MAP_PRESET_IDS) {
      const state = createInitialSkirmishState(88, mapId);
      const villageClusters = getClusters(state.map, 'village');
      const townClusters = getClusters(state.map, 'town');
      const castleClusters = getClusters(state.map, 'castle');

      expect(villageClusters.length).toBeGreaterThan(0);
      expect(townClusters.length).toBeGreaterThan(0);
      expect(castleClusters.length).toBe(MAP_PRESETS[mapId].castleCount);
      expect(villageClusters.every((c) => c.length === 1)).toBe(true);
      expect(townClusters.every((c) => c.length === 2)).toBe(true);
      for (const castle of castleClusters) {
        expect(castle).toHaveLength(3);
        // Every pair inside a 3-hex equilateral triangle must have hexDistance === 1
        expect(hexDistance(castle[0], castle[1])).toBe(1);
        expect(hexDistance(castle[1], castle[2])).toBe(1);
        expect(hexDistance(castle[0], castle[2])).toBe(1);
      }
    }
  });

  it('blocks capturing unowned buildings until their building HP is depleted to 0 via attackBuilding', () => {
    const map = createMapFromAscii([
      'GVGG',
      'GGGG',
    ]);
    const warrior = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }, {
      alignment: 'neutral',
    });
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 1 });
    const villageCoord = { col: 1, row: 0 };

    let state = makeTestState({
      map,
      units: [warrior, enemy],
      buildingHp: buildInitialBuildingHp(map),
      timeOfDay: 'dawn',
    });

    // Unowned village starts at 30 HP and blocks entry
    expect(getBuildingHp(state, villageCoord)).toBe(30);
    expect(isSiegeableBuilding(state, villageCoord)).toBe(true);
    expect(moveUnit(state, 'p1', villageCoord).moved).toBe(false);

    // Siege attack 1: warrior (7x3 = 21 dmg with guaranteed hits) lowers village HP from 30 -> 9
    const siege1 = attackBuilding(state, 'p1', villageCoord, 'greatsword', createFixedRng([0.1]));
    expect(siege1.attacked).toBe(true);
    expect(siege1.damageDealt).toBe(21);
    expect(siege1.remainingHp).toBe(9);
    expect(siege1.breached).toBe(false);
    state = endTurn(endTurn(siege1.state));

    // Still 9 HP -> still cannot enter
    expect(moveUnit(state, 'p1', villageCoord).moved).toBe(false);

    // Siege attack 2: breaches remaining 9 HP -> 0 HP!
    const siege2 = attackBuilding(state, 'p1', villageCoord, 'greatsword', createFixedRng([0.1]));
    expect(siege2.attacked).toBe(true);
    expect(siege2.remainingHp).toBe(0);
    expect(siege2.breached).toBe(true);
    expect(isSiegeableBuilding(siege2.state, villageCoord)).toBe(false);
    state = endTurn(endTurn(siege2.state));

    // Now warrior can march onto the breached village, capture it, and restore HP to 30!
    const capture = moveUnit(state, 'p1', villageCoord);
    expect(capture.moved).toBe(true);
    expect(capture.capturedVillage).toBe(true);
    expect(capture.state.villageOwners[hexKey(villageCoord)]).toBe('player');
    expect(getBuildingHp(capture.state, villageCoord)).toBe(30);
  });

  it('upgrades Village -> Town -> Castle with gold, and expands Castle up to Lv7 (+1 hex per level around keep)', () => {
    // 1. Village -> Town (12G) -> Castle (20G)
    const map = createMapFromAscii([
      'GGGGGGG',
      'GCVGGGG',
      'GCCGGGG',
      'GGGGGGG',
      'GGGGGGG',
    ]);
    const p1 = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 });
    const e1 = createGameUnit('e1', 'warrior', 'enemy', { col: 6, row: 4 });
    const villageCoord = { col: 2, row: 1 };
    const keepStart = { col: 1, row: 2 };

    let state = makeTestState({
      map,
      units: [p1, e1],
      villageOwners: { [hexKey(villageCoord)]: 'player' },
      castleOwners: {
        [hexKey({ col: 1, row: 1 })]: 'player',
        [hexKey({ col: 1, row: 2 })]: 'player',
        [hexKey({ col: 2, row: 2 })]: 'player',
      },
      buildingHp: buildInitialBuildingHp(map),
      gold: createGoldMap({ player: 500 }),
    });

    // Upgrade village -> town
    const upg1 = upgradeBuilding(state, villageCoord);
    expect(upg1.upgraded).toBe(true);
    expect(getTerrainAt(upg1.state.map, villageCoord)?.id).toBe('town');
    expect(getBuildingHp(upg1.state, villageCoord)).toBe(50);
    expect(upg1.state.gold.player).toBe(500 - VILLAGE_TO_TOWN_COST);
    expect(getFactionIncome(upg1.state, 'player').townCount).toBe(1);
    state = upg1.state;

    // Upgrade town -> castle
    const upg2 = upgradeBuilding(state, villageCoord);
    expect(upg2.upgraded).toBe(true);
    expect(getTerrainAt(upg2.state.map, villageCoord)?.id).toBe('castle');
    expect(upg2.state.castleOwners[hexKey(villageCoord)]).toBe('player');
    expect(upg2.state.villageOwners[hexKey(villageCoord)]).toBeUndefined();
    expect(upg2.state.gold.player).toBe(500 - VILLAGE_TO_TOWN_COST - TOWN_TO_CASTLE_COST);

    // 2. Castle Lv1 (3 hexes) -> Lv7 (9 hexes), +1 hex per level around keep!
    let castleState = createInitialSkirmishState(303, 'classic-river');
    castleState = {
      ...castleState,
      gold: createGoldMap({ player: 500 }),
    };

    const initialCluster = getOwnedCastleCluster(castleState, keepStart, 'player');
    expect(initialCluster).toHaveLength(3);

    for (let lv = 1; lv < MAX_CASTLE_LEVEL; lv++) {
      const goldBefore = castleState.gold.player;
      const expectedCost = getCastleUpgradeCost(lv);
      const res = upgradeBuilding(castleState, keepStart);
      expect(res.upgraded).toBe(true);
      expect(res.nextLevel).toBe(lv + 1);
      expect(res.expandedCoord).toBeDefined();
      expect(res.state.gold.player).toBe(goldBefore - expectedCost);
      castleState = res.state;
      expect(getOwnedCastleCluster(castleState, keepStart, 'player')).toHaveLength(3 + lv);
    }

    // Reached Lv7 (9 hexes total): cannot upgrade further!
    const keepInfo = getCastleKeepAndLevel(castleState, keepStart, 'player');
    expect(keepInfo?.level).toBe(7);
    expect(getBuildingUpgradeInfo(castleState, keepStart, 'player')).toBeNull();
    expect(upgradeBuilding(castleState, keepStart).upgraded).toBe(false);
  });

  it('scales castle turn income by castle level (+2G per level) and awards it on endTurn', () => {
    let state = createInitialSkirmishState(404, 'classic-river');
    state = {
      ...state,
      gold: createGoldMap({ player: 200 }),
    };
    const keepCoord = { col: 1, row: 2 };

    // Initial Lv1 castle -> +2G/turn
    const lv1Income = getFactionIncome(state, 'player');
    expect(lv1Income.castleCount).toBe(1);
    expect(lv1Income.castleIncome).toBe(1 * GOLD_PER_CASTLE_LEVEL);
    expect(lv1Income.totalIncome).toBe(
      lv1Income.baseIncome +
        lv1Income.villageIncome +
        lv1Income.townIncome +
        lv1Income.castleIncome,
    );

    // Upgrade castle Lv1 -> Lv2 -> Lv3 (+6G/turn)
    const upg2 = upgradeBuilding(state, keepCoord);
    expect(upg2.upgraded).toBe(true);
    expect(getFactionIncome(upg2.state, 'player').castleIncome).toBe(
      2 * GOLD_PER_CASTLE_LEVEL,
    );

    const upg3 = upgradeBuilding(upg2.state, keepCoord);
    expect(upg3.upgraded).toBe(true);
    const lv3Income = getFactionIncome(upg3.state, 'player');
    expect(lv3Income.castleCount).toBe(1);
    expect(lv3Income.castleIncome).toBe(3 * GOLD_PER_CASTLE_LEVEL);

    // Cycle turns back to player and confirm gold increases by full lv3 totalIncome
    const goldBeforeTurn = upg3.state.gold.player;
    const enemyTurn = endTurn(upg3.state);
    const backToPlayer = endTurn(enemyTurn);
    expect(backToPlayer.activeFaction).toBe('player');
    expect(backToPlayer.gold.player).toBe(goldBeforeTurn + lv3Income.totalIncome);
  });

  it('provides the 48x32 sixteen-castles grand map with 16 equilateral 3-hex castles and 1 starter castle per player', () => {
    const state2p = createInitialSkirmishState(505, 'sixteen-castles', undefined, 2);
    expect(state2p.map.cols).toBe(48);
    expect(state2p.map.rows).toBe(32);

    // Count all connected castle clusters and verify each is an equilateral 3-hex triangle
    const visited = new Set<string>();
    const clusters: { col: number; row: number }[][] = [];
    for (let col = 0; col < state2p.map.cols; col++) {
      for (let row = 0; row < state2p.map.rows; row++) {
        const key = hexKey({ col, row });
        if (visited.has(key) || getTerrainAt(state2p.map, { col, row })?.id !== 'castle') {
          continue;
        }
        const queue = [{ col, row }];
        visited.add(key);
        const cluster: { col: number; row: number }[] = [];
        while (queue.length > 0) {
          const curr = queue.shift()!;
          cluster.push(curr);
          for (const n of getNeighbors(curr, state2p.map)) {
            const nk = hexKey(n);
            if (!visited.has(nk) && getTerrainAt(state2p.map, n)?.id === 'castle') {
              visited.add(nk);
              queue.push(n);
            }
          }
        }
        clusters.push(cluster);
      }
    }

    expect(clusters).toHaveLength(16);
    for (const cluster of clusters) {
      expect(cluster).toHaveLength(3);
      expect(hexDistance(cluster[0], cluster[1])).toBe(1);
      expect(hexDistance(cluster[1], cluster[2])).toBe(1);
      expect(hexDistance(cluster[0], cluster[2])).toBe(1);
    }

    // 2P: each player starts with 1 castle (3 hexes), remaining 14 castles (42 hexes) are neutral
    expect(getFactionIncome(state2p, 'player').castleCount).toBe(1);
    expect(getFactionIncome(state2p, 'enemy').castleCount).toBe(1);
    expect(Object.keys(state2p.castleOwners)).toHaveLength(6);

    // 4P: each of the 4 players starts with 1 corner castle (12 owned hexes), 12 castles neutral
    const state4p = createInitialSkirmishState(506, 'sixteen-castles', undefined, 4);
    expect(getFactionIncome(state4p, 'player').castleCount).toBe(1);
    expect(getFactionIncome(state4p, 'enemy').castleCount).toBe(1);
    expect(getFactionIncome(state4p, 'side3').castleCount).toBe(1);
    expect(getFactionIncome(state4p, 'side4').castleCount).toBe(1);
    expect(Object.keys(state4p.castleOwners)).toHaveLength(12);

    // 16P: all 16 players start with 1 distinct castle (48 owned hexes), 48 non-overlapping units, and full 16-player turn cycle
    const state16p = createInitialSkirmishState(507, 'sixteen-castles', undefined, 16);
    expect(state16p.activeSides).toHaveLength(16);
    expect(state16p.units).toHaveLength(48);
    expect(Object.keys(state16p.castleOwners)).toHaveLength(48);

    const occupied16 = new Set<string>();
    for (const u of state16p.units) {
      const k = hexKey(u.position);
      expect(occupied16.has(k)).toBe(false);
      occupied16.add(k);
    }
    for (const side of state16p.activeSides!) {
      expect(getFactionIncome(state16p, side).castleCount).toBe(1);
      expect(getRecruitableCastleHexes(state16p, side).length).toBeGreaterThan(0);
    }

    let cur = state16p;
    for (let i = 0; i < 16; i++) {
      cur = endTurn(cur);
    }
    expect(cur.activeFaction).toBe('player');
    expect(cur.turn).toBe(2);

    // Clamping rule: requesting 16 players on a 2-castle map clamps strictly to 2, and on a 4-castle map clamps to 4
    const clamped2 = createInitialSkirmishState(508, 'classic-river', undefined, 16);
    expect(clamped2.activeSides).toHaveLength(2);
    expect(clamped2.units).toHaveLength(6);

    const clamped4 = createInitialSkirmishState(509, 'twin-castles', undefined, 16);
    expect(clamped4.activeSides).toHaveLength(4);
    expect(clamped4.units).toHaveLength(12);
  });

  it('adapts natural terrain around each player initial castle to favor their chosen race without overwriting buildings', () => {
    const state = createInitialSkirmishState(
      601,
      'classic-river',
      { player: 'night-elf', enemy: 'dwarf' },
      2,
    );

    const getCastleNeighbors = (side: 'player' | 'enemy') => {
      const castleCoords = Object.entries(state.castleOwners)
        .filter(([, owner]) => owner === side)
        .map(([k]) => {
          const [c, r] = k.split(',');
          return { col: Number(c), row: Number(r) };
        });
      const seen = new Set<string>(castleCoords.map(hexKey));
      const ring1: { col: number; row: number }[] = [];
      for (const c of castleCoords) {
        for (const nb of getNeighbors(c, state.map)) {
          const k = hexKey(nb);
          if (!seen.has(k)) {
            seen.add(k);
            ring1.push(nb);
          }
        }
      }
      return ring1;
    };

    const nightElfRing = getCastleNeighbors('player');
    const dwarfRing = getCastleNeighbors('enemy');
    expect(nightElfRing.length).toBeGreaterThan(0);
    expect(dwarfRing.length).toBeGreaterThan(0);

    // Night Elf castle perimeter -> forest (preserving nearby village at (2,1))
    expect(getTerrainAt(state.map, { col: 2, row: 1 })?.id).toBe('village');
    for (const coord of nightElfRing) {
      const id = getTerrainAt(state.map, coord)?.id;
      if (id !== 'village' && id !== 'town' && id !== 'castle' && id !== 'river') {
        expect(id).toBe('forest');
      }
    }

    // Dwarf castle perimeter -> hills (preserving nearby village at (22,14))
    expect(getTerrainAt(state.map, { col: 22, row: 14 })?.id).toBe('village');
    for (const coord of dwarfRing) {
      const id = getTerrainAt(state.map, coord)?.id;
      if (id !== 'village' && id !== 'town' && id !== 'castle' && id !== 'river') {
        expect(id).toBe('hills');
      }
    }
  });
});
