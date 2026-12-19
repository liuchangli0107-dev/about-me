import { describe, expect, it } from 'vitest';
import {
  SWARM_BONUS_PER_ALLY,
  SWARM_MAX_BONUS,
  getSwarmBonus,
  predictCombat,
} from '../../src/core/combat';
import { getUnitMoveCost } from '../../src/core/factions';
import {
  MAP_PRESET_IDS,
  createMapFromAscii,
  createMapFromPreset,
  getMercCampCoords,
} from '../../src/core/map';
import {
  analyzeCustomMap,
  parseCustomMap,
  serializeCustomMap,
} from '../../src/core/mapEditor';
import { createFixedRng } from '../../src/core/rng';
import { parseGameSave, serializeGameSave } from '../../src/core/save';
import {
  DEFAULT_FACTION_MATCHUP,
  MERCENARY_BRANCH_IDS,
  MERCENARY_TEMPLATE_IDS,
  UNIT_TEMPLATES,
  attackUnit,
  createGameUnit,
  createGoldMap,
  endTurn,
  getAccessibleMercCamps,
  getFactionIncome,
  getMercCampSpawnHexes,
  hireMercenary,
  type GameState,
} from '../../src/core/state';

function makeMercState(overrides: Partial<GameState>): GameState {
  const map = overrides.map ?? createMapFromAscii(['GGGGGG', 'GGMGGG', 'GGGGGG']);
  return {
    map,
    activeSides: ['player', 'enemy'],
    units: [],
    fallenUnits: [],
    pendingAdvancement: null,
    turn: 1,
    activeFaction: 'player',
    factions: DEFAULT_FACTION_MATCHUP,
    timeOfDay: 'dawn',
    villageOwners: {},
    castleOwners: {},
    gold: createGoldMap({ player: 100, enemy: 100 }),
    nextUnitSeq: 1,
    winner: null,
    rngSeed: 1,
    log: [],
    ...overrides,
  };
}

describe('Neutral Mercenary Camp (地圖傭兵營地) system', () => {
  it('places neutral merc-camp hexes on all 11 built-in maps and defines all 9 branches / 23 units', () => {
    for (const id of MAP_PRESET_IDS) {
      const map = createMapFromPreset(id);
      const camps = getMercCampCoords(map);
      expect(camps.length).toBeGreaterThanOrEqual(2);
    }

    expect(MERCENARY_BRANCH_IDS).toEqual([
      'goblin',
      'ethereal',
      'tuskarr',
      'nomad',
      'furbolg',
      'swarm',
      'tolvir',
      'insectoid',
      'dragonflight',
    ]);
    expect(MERCENARY_TEMPLATE_IDS.length).toBe(23);

    for (const tplId of MERCENARY_TEMPLATE_IDS) {
      const tpl = UNIT_TEMPLATES[tplId];
      expect(tpl.isMercenary).toBe(true);
      expect(tpl.upkeepPerTurn).toBeGreaterThanOrEqual(1);
      expect(tpl.weapons.length).toBeGreaterThanOrEqual(1);
    }

    // Map Editor JSON round-trip preserves merc-camp ('M')
    const customMap = createMapFromAscii([
      'CCGGGGGGGGGGCC',
      'CGGGGGMGGGGGGC',
      'GGGGGGGGGGGGGG',
      'GGGGGGGGGGGGGG',
      'GGGGGGGGGGGGGG',
      'GGGGGGGGGGGGGG',
      'GGGGGGGGGGGGGG',
      'GGGGGGGGGGGGGG',
    ]);
    expect(analyzeCustomMap(customMap).mercCampHexes).toBe(1);
    const parsed = parseCustomMap(serializeCustomMap(customMap, '營地測試'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(getMercCampCoords(parsed.map).length).toBe(1);
    }
  });

  it('allows hiring only when a friendly unit is adjacent to a camp, deducts per-turn upkeep, and handles unpaid morale', () => {
    const map = createMapFromAscii(['GGGGGG', 'GGMGGG', 'GGGGGG']);
    const camp = { col: 2, row: 1 };

    // Far away unit cannot access camp
    const farState = makeMercState({
      map,
      units: [
        createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }),
        createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 2 }),
      ],
    });
    expect(getAccessibleMercCamps(farState, 'player')).toEqual([]);
    const blocked = hireMercenary(farState, 'merc-goblin-sapper', camp);
    expect(blocked.recruitedUnit).toBeNull();
    expect(blocked.error).toContain('傭兵營地旁');

    // Adjacent unit can access camp and hire a mercenary
    const nearState = makeMercState({
      map,
      units: [
        createGameUnit('p1', 'warrior', 'player', { col: 1, row: 1 }),
        createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 2 }),
      ],
      gold: createGoldMap({ player: 60, enemy: 60 }),
    });
    expect(getAccessibleMercCamps(nearState, 'player')).toEqual([camp]);
    const spawns = getMercCampSpawnHexes(nearState, camp);
    expect(spawns.length).toBeGreaterThan(0);

    const hired = hireMercenary(nearState, 'merc-dragon-red', camp, spawns[0]);
    expect(hired.recruitedUnit?.typeId).toBe('merc-dragon-red');
    expect(hired.recruitedUnit?.isMercenary).toBe(true);
    expect(hired.recruitedUnit?.flying).toBe(true);
    expect(hired.recruitedUnit?.upkeepPerTurn).toBe(6);
    expect(hired.state.gold.player).toBe(60 - UNIT_TEMPLATES['merc-dragon-red'].cost);

    // Income summary reflects upkeep (-6G)
    const income = getFactionIncome(hired.state, 'player');
    expect(income.mercCount).toBe(1);
    expect(income.mercUpkeep).toBe(6);
    expect(income.netIncome).toBe(income.totalIncome - 6);

    // Save/Load preserves mercenary fields
    const saved = parseGameSave(serializeGameSave(hired.state, true));
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      const restoredDragon = saved.payload.state.units.find(
        (u) => u.typeId === 'merc-dragon-red',
      );
      expect(restoredDragon?.isMercenary).toBe(true);
      expect(restoredDragon?.upkeepPerTurn).toBe(6);
      expect(restoredDragon?.flying).toBe(true);
    }

    // Normal turn upkeep deduction: base income +2G minus upkeep 6G => net -4G
    const afterEnemy = endTurn(hired.state); // -> enemy turn
    const backToPlayer = endTurn(afterEnemy); // -> player turn
    expect(backToPlayer.gold.player).toBe(hired.state.gold.player + 2 - 6);

    // Unpaid upkeep scenario: 0G + 2G income - 6G upkeep => clamped to 0G and mercenary slowed
    const brokeState: GameState = {
      ...afterEnemy,
      gold: createGoldMap({ player: 0, enemy: 50 }),
    };
    const unpaidTurn = endTurn(brokeState);
    expect(unpaidTurn.gold.player).toBe(0);
    const unpaidDragon = unpaidTurn.units.find((u) => u.typeId === 'merc-dragon-red');
    expect(unpaidDragon?.slowed).toBe(true);
    expect(unpaidTurn.log.some((l) => l.includes('金幣不足支付傭兵維持費'))).toBe(true);
  });

  it('applies flying terrain cost=1, swarm adjacent ally bonus, and Dragon breath 40% AoE splash', () => {
    // 1. Flying units ignore river / forest / hills penalties (cost = 1)
    const terrainMap = createMapFromAscii(['RFHML']);
    const zeppelin = UNIT_TEMPLATES['merc-goblin-zeppelin'];
    const mantid = UNIT_TEMPLATES['merc-mantid-flier'];
    const blueDragon = UNIT_TEMPLATES['merc-dragon-blue'];
    for (const flyer of [zeppelin, mantid, blueDragon]) {
      expect(flyer.flying).toBe(true);
      expect(getUnitMoveCost(terrainMap, { col: 0, row: 0 }, flyer.race, undefined, flyer.flying)).toBe(1);
      expect(getUnitMoveCost(terrainMap, { col: 1, row: 0 }, flyer.race, undefined, flyer.flying)).toBe(1);
      expect(getUnitMoveCost(terrainMap, { col: 2, row: 0 }, flyer.race, undefined, flyer.flying)).toBe(1);
      expect(getUnitMoveCost(terrainMap, { col: 3, row: 0 }, flyer.race, undefined, flyer.flying)).toBe(1);
      expect(getUnitMoveCost(terrainMap, { col: 4, row: 0 }, flyer.race, undefined, flyer.flying)).toBe(99);
    }

    // 2. Swarm bonus scales +10% per adjacent friendly unit up to +40%
    const murloc = createGameUnit('m0', 'merc-murloc-swarm', 'player', { col: 2, row: 2 });
    const allies = [
      createGameUnit('a1', 'merc-gnoll-pack', 'player', { col: 2, row: 1 }),
      createGameUnit('a2', 'merc-gnoll-pack', 'player', { col: 3, row: 1 }),
      createGameUnit('a3', 'merc-gnoll-pack', 'player', { col: 3, row: 2 }),
      createGameUnit('a4', 'merc-gnoll-pack', 'player', { col: 2, row: 3 }),
      createGameUnit('a5', 'merc-gnoll-pack', 'player', { col: 1, row: 2 }),
    ];
    expect(getSwarmBonus(murloc, murloc.position, [murloc])).toBe(0);
    expect(getSwarmBonus(murloc, murloc.position, [murloc, allies[0], allies[1]])).toBe(
      2 * SWARM_BONUS_PER_ALLY,
    );
    expect(getSwarmBonus(murloc, murloc.position, [murloc, ...allies])).toBe(
      SWARM_MAX_BONUS,
    );

    const dummyEnemy = createGameUnit('e0', 'warrior', 'enemy', { col: 1, row: 1 });
    const pred0 = predictCombat({
      attacker: murloc,
      defender: dummyEnemy,
      attackerWeapon: murloc.weapons[0],
      attackerDefense: 40,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerSwarmBonus: 0,
    });
    const pred40 = predictCombat({
      attacker: murloc,
      defender: dummyEnemy,
      attackerWeapon: murloc.weapons[0],
      attackerDefense: 40,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerSwarmBonus: 40,
    });
    expect(pred40.attacker.swarmBonus).toBe(40);
    expect(pred40.attacker.damagePerStrike).toBeGreaterThan(pred0.attacker.damagePerStrike);

    // 3. Dragon breath weapon splashes 40% actual damage onto enemies adjacent to primary defender
    const battleMap = createMapFromAscii(['GGGGGG', 'GGGGGG', 'GGGGGG']);
    const redDragon = createGameUnit('p-red', 'merc-dragon-red', 'player', { col: 1, row: 1 });
    const primaryTarget = createGameUnit('e-main', 'warrior', 'enemy', { col: 2, row: 1 }, { hp: 50 });
    const splashVictim = createGameUnit('e-side', 'warrior', 'enemy', { col: 3, row: 1 }, { hp: 30 });
    const farEnemy = createGameUnit('e-far', 'warrior', 'enemy', { col: 5, row: 2 }, { hp: 30 });
    const breathState = makeMercState({
      map: battleMap,
      units: [redDragon, primaryTarget, splashVictim, farEnemy],
    });
    const breathWeapon = redDragon.weapons.find((w) => w.specials?.includes('breath'))!;
    // Fixed RNG always hits (roll = 0.01 -> 1% <= 70%)
    const res = attackUnit(
      breathState,
      'p-red',
      'e-main',
      breathWeapon.id,
      createFixedRng([0.01]),
    );
    expect(res.resolution?.totalDamageToDefender).toBeGreaterThan(0);
    expect(res.splashHits?.length).toBe(1);
    expect(res.splashHits?.[0].unitId).toBe('e-side');
    expect(res.splashHits?.[0].damage).toBeGreaterThan(0);
    // Splash victim took damage while far enemy stayed at full 30 HP
    expect(res.state.units.find((u) => u.id === 'e-side')?.hp).toBeLessThan(30);
    expect(res.state.units.find((u) => u.id === 'e-far')?.hp).toBe(30);
    expect(res.state.log.some((l) => l.includes('吐息濺射'))).toBe(true);
  });
});
