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
    gold: { player: INITIAL_GOLD, enemy: INITIAL_GOLD, side3: INITIAL_GOLD, side4: INITIAL_GOLD },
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
    expect(state.gold).toEqual({
      player: INITIAL_GOLD,
      enemy: INITIAL_GOLD,
      side3: INITIAL_GOLD,
      side4: INITIAL_GOLD,
    });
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
      gold: { player: 10, enemy: 10, side3: 10, side4: 10 },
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
      gold: { player: 20, enemy: 20, side3: 20, side4: 20 },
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

  it('supports all 4 battlefield map presets with valid dimensions, non-overlapping starters, and castles', () => {
    const expectedDims: Record<string, [number, number]> = {
      'classic-river': [26, 16],
      'bridge-crossing': [32, 20],
      'forest-ambush': [24, 16],
      'twin-castles': [34, 22],
    };

    expect(MAP_PRESET_IDS).toHaveLength(4);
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
      'classic-river',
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
      'forest-ambush',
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

  it('enforces exact building cluster sizes on all 4 maps: village=1 hex, town=2 hexes, castle=3 hexes', () => {
    const getClusterSizes = (
      map: GameState['map'],
      targetId: 'village' | 'town' | 'castle',
    ): number[] => {
      const visited = new Set<string>();
      const sizes: number[] = [];
      for (let col = 0; col < map.cols; col++) {
        for (let row = 0; row < map.rows; row++) {
          const start = { col, row };
          const startKey = hexKey(start);
          if (visited.has(startKey) || getTerrainAt(map, start)?.id !== targetId) {
            continue;
          }
          let size = 0;
          const queue = [start];
          visited.add(startKey);
          while (queue.length > 0) {
            const cur = queue.shift()!;
            size++;
            for (const nb of getNeighbors(cur, map)) {
              const nbKey = hexKey(nb);
              if (!visited.has(nbKey) && getTerrainAt(map, nb)?.id === targetId) {
                visited.add(nbKey);
                queue.push(nb);
              }
            }
          }
          sizes.push(size);
        }
      }
      return sizes;
    };

    for (const mapId of MAP_PRESET_IDS) {
      const state = createInitialSkirmishState(88, mapId);
      const villageSizes = getClusterSizes(state.map, 'village');
      const townSizes = getClusterSizes(state.map, 'town');
      const castleSizes = getClusterSizes(state.map, 'castle');

      expect(villageSizes.length).toBeGreaterThan(0);
      expect(townSizes.length).toBeGreaterThan(0);
      expect(castleSizes.length).toBe(4);
      expect(villageSizes.every((s) => s === 1)).toBe(true);
      expect(townSizes.every((s) => s === 2)).toBe(true);
      expect(castleSizes.every((s) => s === 3)).toBe(true);
    }
  });
});
