import { describe, expect, it } from 'vitest';
import {
  SWARM_BONUS_PER_ALLY,
  SWARM_MAX_BONUS,
  getSwarmBonus,
  predictCombat,
} from '../../src/core/combat';
import { getUnitMoveCost } from '../../src/core/factions';
import { hexDistance, hexEquals, hexKey } from '../../src/core/hex';
import {
  MAP_PRESETS,
  MAP_PRESET_IDS,
  createMapFromAscii,
  createMapFromPreset,
  getBuildingMaxHp,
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
  MERC_CAMP_PATROL_RADIUS,
  MERC_HATRED_PER_CAMP_BREACH,
  MERC_HATRED_PER_CAMP_CAPTURE,
  MERC_HATRED_PER_CAMP_SIEGE,
  MERC_HATRED_PER_UNIT_ATTACK,
  MERC_HATRED_PER_UNIT_KILL,
  UNIT_TEMPLATES,
  attackBuilding,
  attackUnit,
  buildInitialBuildingHp,
  createGameUnit,
  createGoldMap,
  createInitialSkirmishState,
  endTurn,
  getAccessibleMercCamps,
  getBuildingHp,
  getEffectiveMercenaryCost,
  getFactionIncome,
  getMercCampBranch,
  getMercCampHireableTemplateIds,
  getMercCampOwner,
  getMercCampSpawnHexes,
  getMercHatred,
  getMercenaryUnitCombatHatredBonus,
  hireMercenary,
  isSiegeableBuilding,
  moveUnit,
  runCreepPhase,
  type GameState,
} from '../../src/core/state';
import { loadSoundEnabled } from '../../src/utils/soundEffects';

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
  it('places neutral merc-camp hexes on all 12 built-in maps and defines all 8 branches / 20 units (Steamwheedle moved to Neutral faction)', () => {
    for (const id of MAP_PRESET_IDS) {
      const map = createMapFromPreset(id);
      const camps = getMercCampCoords(map);
      if (MAP_PRESETS[id].beastTide) {
        expect(camps.length).toBe(0);
      } else {
        expect(camps.length).toBeGreaterThanOrEqual(2);
      }
    }

    expect(MERCENARY_BRANCH_IDS).toEqual([
      'ethereal',
      'tuskarr',
      'nomad',
      'furbolg',
      'swarm',
      'tolvir',
      'insectoid',
      'dragonflight',
    ]);
    expect(MERCENARY_TEMPLATE_IDS.length).toBe(20);
    expect(UNIT_TEMPLATES['goblin-zeppelin']?.isMercenary).toBeUndefined();
    expect(UNIT_TEMPLATES['goblin-zeppelin']?.flying).toBe(true);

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
    const blocked = hireMercenary(farState, 'merc-ethereal-arcanist', camp);
    expect(blocked.recruitedUnit).toBeNull();
    expect(blocked.error).toContain('傭兵營地旁');

    // Adjacent unit can access camp and hire a mercenary matching that camp's branch
    const nearState = makeMercState({
      map,
      castleOwners: { '0,0': 'player' },
      mercCampBranches: { [hexKey(camp)]: 'dragonflight' },
      units: [
        createGameUnit('p1', 'warrior', 'player', { col: 1, row: 1 }),
        createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 2 }),
      ],
      gold: createGoldMap({ player: 60, enemy: 60 }),
    });
    expect(getAccessibleMercCamps(nearState, 'player')).toEqual([camp]);
    const spawns = getMercCampSpawnHexes(nearState, camp);
    expect(spawns.length).toBeGreaterThan(0);

    // Hiring a mercenary from a DIFFERENT race/branch is rejected
    const wrongBranch = hireMercenary(nearState, 'merc-furbolg-berserker', camp, spawns[0]);
    expect(wrongBranch.recruitedUnit).toBeNull();
    expect(wrongBranch.error).toContain('專屬營地');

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
    const zeppelin = UNIT_TEMPLATES['goblin-zeppelin'];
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

  it('gives merc-camps 45 HP to siege/capture for a 25% hire discount, raises Mercenary Hatred on attacks, and defaults sound to OFF', () => {
    // 0. Sound effects strictly default to OFF
    expect(loadSoundEnabled()).toBe(false);

    // 1. Unowned merc-camp initializes with 45 HP and blocks entry until breached
    const map = createMapFromAscii([
      'GGGGGG',
      'GPMGMG',
      'GGGGGG',
    ].map((r) => r.replace('P', 'G')));
    const camp1 = { col: 2, row: 1 };
    const camp2 = { col: 4, row: 1 };
    const warrior = {
      ...createGameUnit('p1', 'warrior', 'player', { col: 1, row: 1 }, {
        alignment: 'neutral',
      }),
      weapons: [
        {
          id: 'heavy-axe',
          name: '重斧',
          damage: 25,
          strikes: 2,
          range: 'melee' as const,
          type: 'blade' as const,
        },
      ],
    };
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 2 }, {
      alignment: 'neutral',
    });

    let state = makeMercState({
      map,
      units: [warrior, enemy],
      buildingHp: buildInitialBuildingHp(map),
      mercCampOwners: {},
      mercCampBranches: { [hexKey(camp1)]: 'dragonflight', [hexKey(camp2)]: 'furbolg' },
      mercHatred: {},
      gold: createGoldMap({ player: 100, enemy: 100 }),
    });

    expect(getBuildingMaxHp('merc-camp')).toBe(45);
    expect(getBuildingHp(state, camp1)).toBe(45);
    expect(isSiegeableBuilding(state, camp1)).toBe(true);
    expect(moveUnit(state, 'p1', camp1).moved).toBe(false);

    // 2. Siege & breach camp1 -> HP drops to 0 and Mercenary Guild hatred rises (+12 siege + 8 breach = +20)
    const siegeRes = attackBuilding(state, 'p1', camp1, 'heavy-axe', createFixedRng([0.1]));
    expect(siegeRes.attacked).toBe(true);
    expect(siegeRes.breached).toBe(true);
    expect(siegeRes.remainingHp).toBe(0);
    expect(getMercHatred(siegeRes.state, 'player')).toBe(
      MERC_HATRED_PER_CAMP_SIEGE + MERC_HATRED_PER_CAMP_BREACH,
    );

    // Next turn: march onto breached camp1 to capture it -> starts recovering at 6 HP (+6/turn), raises hatred +10 (total 30)
    state = endTurn(endTurn(siegeRes.state));
    const capRes = moveUnit(state, 'p1', camp1);
    expect(capRes.moved).toBe(true);
    expect(capRes.capturedMercCamp).toBe(true);
    expect(getMercCampOwner(capRes.state, camp1)).toBe('player');
    expect(getBuildingHp(capRes.state, camp1)).toBe(6);
    expect(getMercHatred(capRes.state, 'player')).toBe(
      MERC_HATRED_PER_CAMP_SIEGE + MERC_HATRED_PER_CAMP_BREACH + MERC_HATRED_PER_CAMP_CAPTURE,
    );
    state = capRes.state;

    // 3. Owned camp1 grants 25% discount (75折) even without adjacent unit; enemy cannot hire from player's camp1
    const baseDragonCost = UNIT_TEMPLATES['merc-dragon-red'].cost;
    const ownedDragonCost = getEffectiveMercenaryCost('merc-dragon-red', true, getMercHatred(state, 'player'));
    const neutralDragonCost = getEffectiveMercenaryCost('merc-dragon-red', false, 0);
    const hatedNeutralCost = getEffectiveMercenaryCost(
      'merc-dragon-red',
      false,
      getMercHatred(state, 'player'),
    );
    expect(ownedDragonCost).toBeLessThan(neutralDragonCost);
    expect(ownedDragonCost).toBe(Math.round(baseDragonCost * 0.75));
    expect(hatedNeutralCost).toBeGreaterThan(neutralDragonCost);

    // Move warrior away from camp1; player can STILL hire from owned camp1 at discounted price!
    state = endTurn(endTurn(state));
    const movedAway = moveUnit(state, 'p1', { col: 0, row: 0 });
    expect(movedAway.moved).toBe(true);
    expect(getAccessibleMercCamps(movedAway.state, 'player')).toContainEqual(camp1);
    expect(getAccessibleMercCamps(movedAway.state, 'enemy')).not.toContainEqual(camp1);

    const goldBeforeHire = movedAway.state.gold.player;
    const hiredDiscount = hireMercenary(movedAway.state, 'merc-dragon-red', camp1);
    expect(hiredDiscount.recruitedUnit).not.toBeNull();
    expect(hiredDiscount.state.gold.player).toBe(goldBeforeHire - ownedDragonCost);

    // Save/Load preserves mercCampOwners & mercHatred
    const saved = parseGameSave(serializeGameSave(hiredDiscount.state, true));
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(getMercCampOwner(saved.payload.state, camp1)).toBe('player');
      expect(getMercHatred(saved.payload.state, 'player')).toBe(30);
    }

    // 4. Attacking & killing an enemy mercenary raises Mercenary Hatred (+8 attack + 7 kill = +15)
    //    and mercenaries gain vengeance combat bonus against high-hatred factions (+5% per 20 hatred)
    const enemyMerc = createGameUnit('e-merc', 'merc-murloc-swarm', 'enemy', { col: 3, row: 1 }, {
      hp: 5,
    });
    const attackerNearMerc = createGameUnit('p-atk', 'warrior', 'player', { col: 2, row: 1 });
    const hatredState: GameState = {
      ...hiredDiscount.state,
      units: [attackerNearMerc, enemyMerc, enemy],
      mercHatred: { player: 60 },
      activeFaction: 'player',
      winner: null,
    };

    // At 60 hatred, enemyMerc gets +15% vengeance bonus fighting player!
    expect(getMercenaryUnitCombatHatredBonus(hatredState, enemyMerc, attackerNearMerc)).toBe(15);
    const predWithHatred = predictCombat({
      attacker: enemyMerc,
      defender: attackerNearMerc,
      attackerWeapon: enemyMerc.weapons[0],
      attackerDefense: 40,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerMercHatredBonus: getMercenaryUnitCombatHatredBonus(
        hatredState,
        enemyMerc,
        attackerNearMerc,
      ),
    });
    expect(predWithHatred.attacker.mercHatredBonus).toBe(15);

    const killMercRes = attackUnit(
      hatredState,
      'p-atk',
      'e-merc',
      attackerNearMerc.weapons[0].id,
      createFixedRng([0.01]),
    );
    expect(killMercRes.resolution?.defenderKilled).toBe(true);
    expect(getMercHatred(killMercRes.state, 'player')).toBe(
      60 + MERC_HATRED_PER_UNIT_ATTACK + MERC_HATRED_PER_UNIT_KILL,
    );
    expect(getMercCampOwner(killMercRes.state, camp2)).toBeUndefined();
  });

  it('assigns distinct mercenary races per camp, spawns garrison guards outside camps, and patrols/attacks intruders', () => {
    // 1. All 8 camps on mercenary-citadel cover all 8 distinct mercenary branches,
    //    and each camp spawns a Turn-1 garrison guard of its own branch right outside the camp
    const citadel = createInitialSkirmishState(42, 'mercenary-citadel', undefined, 2);
    const camps = getMercCampCoords(citadel.map);
    expect(camps).toHaveLength(8);
    const assignedBranches = new Set(camps.map((c) => getMercCampBranch(citadel, c)));
    expect(assignedBranches.size).toBe(8);

    const guards = citadel.units.filter(
      (u) => u.faction === 'creep' && Boolean(u.homeMercCamp),
    );
    expect(guards).toHaveLength(camps.length);
    for (const guard of guards) {
      const camp = guard.homeMercCamp!;
      const campBranch = getMercCampBranch(citadel, camp);
      expect(guard.isMercenary).toBe(true);
      expect(guard.mercBranch).toBe(campBranch);
      expect(hexDistance(guard.position, camp)).toBe(1);
      const hireables = getMercCampHireableTemplateIds(citadel, camp);
      expect(hireables.every((id) => UNIT_TEMPLATES[id].mercBranch === campBranch)).toBe(true);
    }

    // Save/Load preserves mercCampBranches & guard homeMercCamp
    const saved = parseGameSave(serializeGameSave(citadel, true));
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.payload.state.mercCampBranches).toEqual(citadel.mercCampBranches);
      const restoredGuard = saved.payload.state.units.find(
        (u) => u.faction === 'creep' && Boolean(u.homeMercCamp),
      );
      expect(restoredGuard?.homeMercCamp).toBeDefined();
    }

    // 2. Camp guard patrols outside the camp when no intruders are nearby
    const patrolMap = createMapFromAscii([
      'GGGGGGG',
      'GGGGGGG',
      'GGGMGGG',
      'GGGGGGG',
      'GGGGGGG',
    ]);
    const campCoord = { col: 3, row: 2 };
    const guardStart = { col: 2, row: 2 };
    const furbolgGuard = createGameUnit('g1', 'merc-furbolg-berserker', 'creep', guardStart, {
      homeMercCamp: campCoord,
    });
    const farPlayer = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 });
    const farEnemy = createGameUnit('e1', 'warrior', 'enemy', { col: 6, row: 4 });
    const patrolState = makeMercState({
      map: patrolMap,
      mercCampBranches: { [hexKey(campCoord)]: 'furbolg' },
      units: [furbolgGuard, farPlayer, farEnemy],
    });

    const afterPatrol = runCreepPhase(patrolState);
    const movedGuard = afterPatrol.units.find((u) => u.id === 'g1')!;
    expect(movedGuard).toBeDefined();
    expect(hexEquals(movedGuard.position, guardStart)).toBe(false);
    expect(hexDistance(movedGuard.position, campCoord)).toBeGreaterThanOrEqual(1);
    expect(hexDistance(movedGuard.position, campCoord)).toBeLessThanOrEqual(MERC_CAMP_PATROL_RADIUS);

    // 3. Camp guard attacks an intruder stepping inside its guard radius (<= 2)
    const intruder = createGameUnit('p-intruder', 'warrior', 'player', { col: 4, row: 2 }, {
      hp: 38,
    });
    const intruderState = makeMercState({
      map: patrolMap,
      mercCampBranches: { [hexKey(campCoord)]: 'furbolg' },
      units: [furbolgGuard, intruder, farEnemy],
    });
    const afterAttack = runCreepPhase(intruderState);
    expect(afterAttack.log.some((l) => l.includes('營地駐守傭兵') && l.includes('入侵警戒區'))).toBe(true);
    const survivingIntruder = afterAttack.units.find((u) => u.id === 'p-intruder');
    expect(!survivingIntruder || survivingIntruder.hp < 38).toBe(true);

    // 4. Attacking a camp guard raises Mercenary Guild Hatred!
    const adjacentPlayer = createGameUnit('p-atk', 'warrior', 'player', { col: 1, row: 2 });
    const atkGuardState = makeMercState({
      map: patrolMap,
      mercCampBranches: { [hexKey(campCoord)]: 'furbolg' },
      units: [furbolgGuard, adjacentPlayer, farEnemy],
      mercHatred: {},
    });
    const atkRes = attackUnit(
      atkGuardState,
      'p-atk',
      'g1',
      adjacentPlayer.weapons[0].id,
      createFixedRng([0.05]),
    );
    expect(getMercHatred(atkRes.state, 'player')).toBeGreaterThanOrEqual(
      MERC_HATRED_PER_UNIT_ATTACK,
    );
  });

  it('rotates mercenary camp branches across seeds on non-Beast-Tide maps while strictly preserving 0 camps on all Beast Tide maps', () => {
    // 1. Non-Beast-Tide map (twin-castles) rotates mercenary branch combos across different seeds without duplicates
    const branchSignatures = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const st = createInitialSkirmishState(seed, 'twin-castles', undefined, 4);
      const camps = getMercCampCoords(st.map);
      expect(camps.length).toBeGreaterThanOrEqual(2);
      const branches = camps.map((c) => getMercCampBranch(st, c));
      if (camps.length <= MERCENARY_BRANCH_IDS.length) {
        expect(new Set(branches).size).toBe(camps.length);
      }
      branchSignatures.add(branches.join(','));
    }
    expect(branchSignatures.size).toBeGreaterThanOrEqual(3);

    // 2. All-Race Grand Brawl (azeroth-grand-war, 12 camps) rotates camp order across seeds while still covering all 8 branches
    const brawl1 = createInitialSkirmishState(101, 'azeroth-grand-war', undefined, 4);
    const brawl2 = createInitialSkirmishState(202, 'azeroth-grand-war', undefined, 4);
    const brawlCamps = getMercCampCoords(brawl1.map);
    expect(brawlCamps).toHaveLength(12);
    const branches1 = brawlCamps.map((c) => getMercCampBranch(brawl1, c));
    const branches2 = brawlCamps.map((c) => getMercCampBranch(brawl2, c));
    expect(new Set(branches1)).toEqual(new Set(MERCENARY_BRANCH_IDS));
    expect(new Set(branches2)).toEqual(new Set(MERCENARY_BRANCH_IDS));
    expect(branches1.join(',')).not.toBe(branches2.join(','));

    // 3. Pure Beast Tide maps (4p / 6p / 8p / 12p) strictly keep 0 merc camps & 0 merc guards across seeds
    for (const btMap of ['beast-tide-pass', 'beast-tide-pass-6p', 'beast-tide-pass-8p', 'beast-tide-pass-12p'] as const) {
      const bt = createInitialSkirmishState(777, btMap, undefined, 4);
      expect(getMercCampCoords(bt.map)).toHaveLength(0);
      expect(Object.keys(bt.mercCampBranches ?? {})).toHaveLength(0);
      expect(bt.units.filter((u) => Boolean(u.homeMercCamp))).toHaveLength(0);
    }
  });
});
