import { describe, expect, it } from 'vitest';
import { chooseBestUnitAction, runAiTurn, stepAiPromote } from '../../src/core/ai';
import {
  HYBRID_AFFINITY_DAMAGE_BONUS,
  SHRINE_COMBAT_BONUS,
  getHybridAffinityBonus,
  predictCombat,
} from '../../src/core/combat';
import {
  CAMPS,
  FACTION_PRESETS,
  FACTION_PRESET_IDS,
  IRRECONCILABLE_FEUD,
  RACES,
  adjustRacialFriendliness,
  getDefaultRacialFriendliness,
  getEffectiveUnitHatred,
  getFactionHeroIds,
  getFactionsByCamp,
  getRacialFriendliness,
  getRacialHatred,
  getUnitMoveCost,
  getUnitTerrainDefense,
  isIrreconcilableFeud,
} from '../../src/core/factions';
import { getNeighbors, hexDistance, hexEquals, hexKey, isInBounds, type OffsetCoord } from '../../src/core/hex';
import {
  MAP_PRESETS,
  MAP_PRESET_IDS,
  MIN_BUILDING_SPACING,
  createMapFromAscii,
  createMapFromPreset,
  getBeastTideWaveInfo,
  getMapMaxPlayers,
  getMercCampCoords,
  getMinBuildingDistance,
  getTerrainAt,
} from '../../src/core/map';
import { computeReachableHexes, getEnemyZocHexes } from '../../src/core/pathfinding';
import { createFixedRng } from '../../src/core/rng';
import { parseGameSave, serializeGameSave } from '../../src/core/save';
import {
  AIRSHIP_CRASH_SEARCH_RADIUS,
  AIRSHIP_EMERGENCY_REPAIR_BASE_HEAL,
  AIRSHIP_EMERGENCY_REPAIR_COOLDOWN,
  AIRSHIP_EMERGENCY_REPAIR_EXTRA_PER_ENGINEER,
  AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN,
  BASE_TURN_INCOME,
  ALL_WILD_FAMILY_IDS,
  CARAVAN_MEDIATION_COST,
  BEAST_TIDE_WAVE_LEADER_MAX_ALIVE,
  BEAST_TIDE_WAVE_LEADER_MIN_WAVE,
  BEAST_TIDE_WAVE_LEADER_ROTATION,
  CARAVAN_MEDIATION_PARTNER_GOLD,
  CLASSIC_ELITE_DEFS,
  CLASSIC_ELITE_IDS,
  CREEP_DRAGON_HERO_TEMPLATE_ID,
  CREEP_HERO_TEMPLATE_ID,
  DRAGON_FLIGHT_DEFS,
  CURE_ABILITY_AMOUNT,
  CARAVAN_TRADE_FRIENDLINESS_GAIN,
  CARAVAN_TRADE_FRIENDLINESS_MAX_PER_TARGET_PER_TURN,
  DEFAULT_FACTION_MATCHUP,
  DIPLOMATIC_GIFT_TIERS,
  ENVOY_DISPATCH_COST,
  ENVOY_TEMPLATE_ID,
  MAX_ACTIVE_ENVOYS_PER_SIDE,
  GOBLIN_BLAST_T3_MAX_GOLD_PER_DEATH,
  GOBLIN_CASTLE_CARAVAN_COMMISSION,
  GOLD_PER_VILLAGE,
  HEALER_ABILITY_AMOUNT,
  HEALER_TIER2_ABILITY_AMOUNT,
  HOGGER_KILL_GOLD,
  HORDE_GOBLIN_CASTLE_CARAVAN_COST,
  HYBRID_AFFINITY_COST_DISCOUNT,
  HYBRID_HERO_TEMPLATE_IDS,
  INITIAL_CASTLE_ANNEX_COUNT,
  INITIAL_GOLD,
  LAIR_INITIAL_TERRITORY_RADIUS,
  LAIR_SPAWN_INTERVAL,
  LEVEL_UP_DAMAGE_BONUS,
  LEVEL_UP_HP_BONUS,
  MAJOR_RAID_CLEAR_GOLD,
  MAJOR_RAID_PARTICIPATION_GOLD,
  MAX_CASTLE_ANNEX_COUNT,
  MAX_CASTLE_LEVEL,
  MAX_CREEPS_PER_LAIR,
  MAX_HERO_LEVEL,
  MAX_UNIT_LEVEL,
  MAX_CARAVAN_ESCORTS,
  MERCENARY_BRANCH_IDS,
  MINI_RAID_CLEAR_GOLD,
  MINI_RAID_PARTICIPATION_GOLD,
  MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN,
  OGRE_UPGRADE_SKILL_POOL,
  POISON_TICK_DAMAGE,
  PROMOTION_GOLD_COST,
  PROMOTION_LEVEL,
  RACIAL_TECH_TREE,
  REGULAR_UNIT_REVIVE_COST_MULTIPLIER,
  REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL,
  REXXAR_COMPANION_COOLDOWN_TURNS,
  SAPIENT_WILD_FAMILY_IDS,
  SINGLE_HEAL_PERCENT,
  SINGLE_HEAL_PLUS_PERCENT,
  TOWN_TO_CASTLE_COST,
  UNIT_TEMPLATES,
  VILLAGE_HEAL_AMOUNT,
  VILLAGE_TO_TOWN_COST,
  WILD_FAMILY_ALLOWED_TEMPLATES,
  WILD_FAMILY_DEFS,
  WILD_FAMILY_POOL_DEFS,
  WILD_FAMILY_TERRITORY_TERRAIN,
  WILD_GLOBAL_MAX_CAP,
  WILD_NEST_CLEAR_BOUNTY,
  WILD_NEST_EARLY_GUARD_TURNS,
  WILD_NEST_MIGRATED_PROMOTION_DELAY,
  WILD_NEST_MIN_CASTLE_DIST,
  WILD_NEST_MIN_NEST_DIST,
  WILD_NEST_PATROL_CAPS,
  WILD_NEST_RESPAWN_MAX_DELAY,
  WILD_NEST_RESPAWN_MIN_DELAY,
  WILD_NEST_RESPAWN_RETRY_DELAY,
  WILD_NEST_WANDERING_CAP_PER_NEST,
  TERRITORY_INCOME_CAP,
  TERRITORY_TILES_PER_GOLD,
  assignCaravanEscort,
  buildVillageWithTownCore,
  calcWildKillReward,
  canAssignCaravanEscort,
  canAttackerReachTargetAltitude,
  canResearchRacialTech,
  canReviveRegularUnitsAtStartingCastle,
  castUnitRacialActiveSkill,
  chooseTwoHeadedAwakeningSkills,
  clearWildNest,
  computeBuildingTerritoryMap,
  computeWildNestRespawnDelay,
  getAiDifficulty,
  getAvailableTwoHeadedAwakeningSkills,
  getBuildingTerritoryHexes,
  getBuildingTerritoryRadius,
  getCastlePopulationCap,
  getSideCastleCount,
  getTerritoryGoldIncome,
  getTerritoryIncomeCap,
  getGlobalWildCap,
  getMaxWildNestsForMap,
  getMercCampBranch,
  getNestKinAffinity,
  getNestPactCooldownRemaining,
  getNestPactCost,
  getNestTerritory,
  getNestWildFamilyId,
  getRaceTerritoryTerrain,
  hasNestKinPact,
  isTemplateAllowedForWildFamily,
  sanitizeWildNestGuardians,
  isMajorRaidEligibleMap,
  isMiniRaidEligibleMap,
  signNestKinPact,
  type WildNest,
  advanceUnit,
  applyXpAndLevelUp,
  attackBuilding,
  attackUnit,
  buildDefaultCastleOwners,
  buildInitialBuildingHp,
  calculatePrisonerRansomCost,
  canCompleteEnvoyMission,
  canHostileAttackFaction,
  canNestAttackFaction,
  canPromoteUnit,
  canRecruitHero,
  canRecruitUnitByPopulation,
  canSignNestKinPact,
  canSubjugateCreep,
  completeEnvoyMission,
  dispatchEnvoy,
  getRacialTechGroupForRace,
  getRacialTechTreeForRace,
  getRegularUnitReviveCost,
  getResearchedRacialTechs,
  getRevivableFallenUnits,
  getSideHeroCounts,
  boardAirship,
  castAirshipEmergencyRepair,
  castAirshipHighAltitudeBombard,
  getAirshipAltitude,
  getAirshipEmpowerments,
  addCaravanTradeRouteStop,
  advanceCaravanAlongRoute,
  getAirshipHighAltitudeBombardTargets,
  getDiplomaticGiftCooldownRemaining,
  isAirshipRangedPassenger,
  isMechanicalUnit,
  removeCaravanTradeRouteStop,
  repairMechanicalUnit,
  sendDiplomaticGift,
  toggleCaravanTradeRouteLoop,
  unloadAirshipPassenger,
  getSidePopulationCap,
  getSidePopulationUsed,
  getStartingLordClassCandidates,
  getUnitAvailableRacialActiveSkills,
  getUnitMaxLevel,
  getUnitPopulationCost,
  getUnitPromotionOptions,
  getUnitRacialCombatModifiers,
  getUnitRacialPassiveBadges,
  hasDragonBloodline,
  isDetectorUnit,
  isDragonBloodlineAlliedPair,
  isDragonFeudHostilePair,
  isDragonRiderFeudActive,
  isEnvoyAdjacentToFactionCastle,
  isEnvoyProtectedFromAttacker,
  isHighAltitudeAirship,
  isSapientWildFamily,
  isUnitVisibleToSides,
  recalculateStealthDetection,
  researchRacialTech,
  reviveFallenUnit,
  unloadCaravanEscort,
  type PrisonerRecord,
  canUndo,
  commitState,
  createGameUnit,
  createGoldMap,
  createHistoryState,
  createInitialSkirmishState,
  endTurn,
  isRexxarPackInCombat,
  recallRexxarCompanions,
  splitRexxarCompanions,
  waitUnit,
  CARAVAN_TRADE_XP_GAIN,
  clearCaravanTradeRoute,
  getAccessibleGoblinCaravanCastles,
  getAdvancementOptions,
  getBuildingHp,
  getBuildingMaxHpAt,
  getBuildingRegenAt,
  getBuildingUpgradeInfo,
  getCaravanRouteTargets,
  getCaravanTradeOptions,
  getCastleGoldIncome,
  getCastleKeepAndLevel,
  getCastleUpgradeCost,
  getEffectiveRecruitCost,
  getEnvoyTreatyOptions,
  getHeroReviveCost,
  getHybridHeroesForRace,
  getFactionIncome,
  getLairCoords,
  getLairSpecies,
  getMaxGuardsForMercCamp,
  getMercCampPatrolRadius,
  getMercHatred,
  getOwnedCastleCluster,
  hireMercenary,
  getRecruitableCastleHexes,
  getTurnOrder,
  getRecruitableUnitIds,
  getRevivableHeroes,
  getShrineBonus,
  getUnitMaxLevel,
  getUnitPromotionOptions,
  hasMercMutualDefenseTreaty,
  hasMercNonAggressionTreaty,
  hasMutualDefenseTreaty,
  hasNonAggressionTreaty,
  isSiegeableBuilding,
  mediateWithCastle,
  moveUnit,
  recruitCaravanAtGoblinCastle,
  recruitUnit,
  reviveHero,
  runCreepPhase,
  setCaravanTradeRoute,
  signOrCancelMercTreaty,
  signOrCancelTreaty,
  subjugateCreep,
  tradeWithCastle,
  undoLastAction,
  upgradeBuilding,
  waitUnit,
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
  it('spawns 1 racial hero per side (Human Alliance vs Orc Horde) with fixed initial gold and castle ownership', () => {
    const state = createInitialSkirmishState(42);
    expect(state.map.cols).toBe(52);
    expect(state.map.rows).toBe(34);
    expect(state.turn).toBe(1);
    expect(state.turnOrder).toHaveLength(2);
    expect(state.activeFaction).toBe(state.turnOrder![0]);
    expect(state.timeOfDay).toBe('dawn');
    expect(state.winner).toBeNull();
    expect(state.gold).toEqual(createGoldMap());
    expect(state.gold.player).toBe(INITIAL_GOLD);
    expect(state.gold.enemy).toBe(INITIAL_GOLD);
    expect(getRecruitableCastleHexes(state, 'player').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state, 'enemy').length).toBeGreaterThan(0);

    const playerUnits = state.units.filter((u) => u.faction === 'player');
    const enemyUnits = state.units.filter((u) => u.faction === 'enemy');
    expect(playerUnits).toHaveLength(1);
    expect(enemyUnits).toHaveLength(1);
    expect(playerUnits.every((u) => u.isHero && u.isStartingLord && u.race === 'human' && u.alignment === 'lawful')).toBe(true);
    expect(enemyUnits.every((u) => u.isHero && u.isStartingLord && u.race === 'orc' && u.alignment === 'chaotic')).toBe(true);
    expect(getStartingLordClassCandidates(FACTION_PRESETS.human)).toContain(playerUnits[0].typeId);
    expect(getStartingLordClassCandidates(FACTION_PRESETS.orc)).toContain(enemyUnits[0].typeId);
  });

  it('supports custom WoW faction matchups (Night Elf vs Tauren / Undead) and racial terrain affinity', () => {
    expect(Object.keys(CAMPS)).toEqual(['alliance', 'horde', 'neutral']);
    expect(getFactionsByCamp('alliance').map((f) => f.id)).toEqual([
      'human',
      'night-elf',
      'dwarf',
      'draenei',
      'worgen',
      'void-elf',
      'kul-tiran',
    ]);
    expect(getFactionsByCamp('horde').map((f) => f.id)).toEqual([
      'orc',
      'tauren',
      'undead',
      'blood-elf',
      'troll',
      'nightborne',
      'bilgewater-goblin',
    ]);
    expect(getFactionsByCamp('neutral').map((f) => f.id)).toEqual([
      'pandaren',
      'goblin',
      'earthen',
      'ogre',
      'dragonkin',
      'gnome',
      'zandalari-troll',
    ]);
    // Alliance, Horde, and Neutral race counts are strictly balanced (7 / 7 / 7)
    expect(getFactionsByCamp('alliance')).toHaveLength(7);
    expect(getFactionsByCamp('horde')).toHaveLength(7);
    expect(getFactionsByCamp('neutral')).toHaveLength(7);
    expect(RACES.gnome.camp).toBe('neutral');
    expect(FACTION_PRESETS.gnome.camp).toBe('neutral');
    expect(RACES['zandalari-troll'].camp).toBe('neutral');
    expect(FACTION_PRESETS['zandalari-troll'].camp).toBe('neutral');
    expect(RACES.pandaren.camp).toBe('neutral');
    expect(getDefaultRacialFriendliness('gnome', 'dwarf')).toBe(0);
    expect(getDefaultRacialFriendliness('zandalari-troll', 'troll')).toBe(0);
    expect(getDefaultRacialFriendliness('gnome', 'zandalari-troll')).toBe(0);

    // Gnome & Zandalari Troll start with strictly 1 starting lord each and 0 extra units
    const neutralMatch = createInitialSkirmishState(108, undefined, {
      player: 'gnome',
      enemy: 'zandalari-troll',
    });
    const gnomeUnits = neutralMatch.units.filter((u) => u.faction === 'player');
    const zandalariUnits = neutralMatch.units.filter((u) => u.faction === 'enemy');
    expect(gnomeUnits).toHaveLength(1);
    expect(zandalariUnits).toHaveLength(1);
    expect(gnomeUnits[0].isHero && gnomeUnits[0].isStartingLord && gnomeUnits[0].race === 'gnome').toBe(true);
    expect(zandalariUnits[0].isHero && zandalariUnits[0].isStartingLord && zandalariUnits[0].race === 'zandalari-troll').toBe(true);

    const state = createInitialSkirmishState(99, undefined, {
      player: 'night-elf',
      enemy: 'tauren',
    });

    const nightElves = state.units.filter((u) => u.faction === 'player');
    const taurens = state.units.filter((u) => u.faction === 'enemy');
    expect(nightElves.every((u) => u.isHero && u.isStartingLord && u.race === 'night-elf')).toBe(true);
    expect(taurens.every((u) => u.isHero && u.isStartingLord && u.race === 'tauren')).toBe(true);
    expect(getStartingLordClassCandidates(FACTION_PRESETS['night-elf'])).toContain(nightElves[0].typeId);
    expect(getStartingLordClassCandidates(FACTION_PRESETS.tauren)).toContain(taurens[0].typeId);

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
    const playerTurnState = { ...state, activeFaction: 'player' as const };
    const emptyBlueCastle = getRecruitableCastleHexes(playerTurnState, 'player')[0];
    expect(recruitUnit(playerTurnState, 'paladin', emptyBlueCastle).recruitedUnit).toBeNull();
    const druidRecruit = recruitUnit(playerTurnState, 'druid', emptyBlueCastle);
    expect(druidRecruit.recruitedUnit).not.toBeNull();
    expect(druidRecruit.recruitedUnit?.race).toBe('night-elf');
  });
});

describe('Turn switching, time-of-day cycling, village income, and healing', () => {
  it('advances faction, turn count, and dawn -> day -> dusk -> night -> dawn cycle', () => {
    let state = createInitialSkirmishState(1);
    const order = getTurnOrder(state);
    expect(order).toHaveLength(2);
    expect(state.turn).toBe(1);
    expect(state.activeFaction).toBe(order[0]);
    expect(state.timeOfDay).toBe('dawn');

    state = endTurn(state);
    expect(state.turn).toBe(1);
    expect(state.activeFaction).toBe(order[1]);
    expect(state.timeOfDay).toBe('dawn');

    state = endTurn(state);
    expect(state.turn).toBe(2);
    expect(state.activeFaction).toBe(order[0]);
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
      turn: 2,
      gold: createGoldMap({ player: 20, enemy: 20 }),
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

    // Kill e1 -> p1 levels up Lv1 -> Lv2 directly (max level 9), no forced modal at Lv2!
    const res = attackUnit(state, 'p1', 'e1', 'greatsword', createFixedRng([0.01]));
    expect(res.resolution?.defenderKilled).toBe(true);
    expect(res.state.winner).toBeNull();
    expect(res.state.fallenUnits).toHaveLength(1);
    expect(res.state.pendingAdvancement).toBeNull();
    const lv2Unit = res.state.units.find((u) => u.id === 'p1')!;
    expect(lv2Unit.level).toBe(2);
    expect(lv2Unit.maxHp).toBe(attacker.maxHp + LEVEL_UP_HP_BONUS);
    expect(lv2Unit.hp).toBe(lv2Unit.maxHp);
    expect(lv2Unit.poisoned).toBe(false);
    expect(lv2Unit.slowed).toBe(false);
    // Cannot promote yet at Lv2 (must reach Lv5!)
    expect(canPromoteUnit(res.state, lv2Unit)).toBe(false);
    expect(advanceUnit(res.state, 'p1', 'arms-warrior')).toBe(res.state);

    // At Lv5 with enough gold (20G): can spend gold to promote to arms-warrior!
    const lv5Unit = createGameUnit('p-lv5', 'warrior', 'player', { col: 1, row: 0 }, {
      race: 'tauren',
      alignment: 'neutral',
      level: PROMOTION_LEVEL,
      hp: 30,
    });
    const lv5State = makeTestState({
      map,
      units: [lv5Unit, spareEnemy],
      gold: createGoldMap({ player: PROMOTION_GOLD_COST + 5 }),
    });
    expect(canPromoteUnit(lv5State, lv5Unit)).toBe(true);
    const promotedState = advanceUnit(lv5State, 'p-lv5', 'arms-warrior');
    expect(promotedState.gold.player).toBe(5);
    const armsWarrior = promotedState.units.find((u) => u.id === 'p-lv5');
    expect(armsWarrior?.typeId).toBe('arms-warrior');
    expect(armsWarrior?.name).toBe('武器戰士');
    expect(armsWarrior?.race).toBe('tauren');
    expect(armsWarrior?.alignment).toBe('neutral');
    expect(armsWarrior?.level).toBe(PROMOTION_LEVEL);
    expect(armsWarrior?.hp).toBe(armsWarrior?.maxHp);

    // Max level cap = 9: leveling up stops at Lv9!
    let cappedUnit = armsWarrior!;
    for (let i = 0; i < 10; i++) {
      cappedUnit = applyXpAndLevelUp(cappedUnit, 100).unit;
    }
    expect(cappedUnit.level).toBe(MAX_UNIT_LEVEL);
    expect(cappedUnit.xp).toBe(cappedUnit.maxXp);

    // Victory when last enemy falls
    const lv5Attacker = createGameUnit('p-fin', 'arms-warrior', 'player', { col: 1, row: 0 }, {
      level: 5,
      hp: 30,
      xp: 20,
      maxXp: 24,
    });
    const lastEnemy = createGameUnit('e-last', 'warrior', 'enemy', { col: 2, row: 0 }, {
      hp: 5,
      alignment: 'chaotic',
    });
    const baseDmg = lv5Attacker.weapons[0].damage;
    const finState = makeTestState({
      map,
      units: [lv5Attacker, lastEnemy],
      rngSeed: 778,
    });
    const finRes = attackUnit(finState, 'p-fin', 'e-last', 'mortal-strike', createFixedRng([0.01]));
    expect(finRes.state.winner).toBe('player');
    expect(finRes.leveledUpUnitIds).toEqual(['p-fin']);
    const survivor = finRes.state.units[0];
    expect(survivor.level).toBe(6);
    expect(survivor.maxHp).toBe(lv5Attacker.maxHp + LEVEL_UP_HP_BONUS);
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
  it('defines 21 WoW races (Alliance 7, Horde 7, Neutral 7) covering all classes and Lv2 specializations', () => {
    const allRecruitableClasses = new Set<string>();
    const allLv2Specs = new Set<string>();

    expect(FACTION_PRESET_IDS).toHaveLength(21);
    for (const factionId of FACTION_PRESET_IDS) {
      const preset = FACTION_PRESETS[factionId];
      if (factionId === 'ogre') {
        expect(preset.recruitIds).toEqual(['warrior', 'mage', 'priest', 'ogre-raider']);
      } else if (factionId === 'dragonkin') {
        expect(preset.recruitIds).toEqual([
          'dragonkin-vanguard',
          'dragonkin-skystalker',
          'dragonkin-flamecaster',
        ]);
      } else {
        expect(preset.recruitIds.length).toBeGreaterThanOrEqual(6);
        expect(preset.recruitIds.length).toBeLessThanOrEqual(9);
      }
      for (const unitId of preset.recruitIds) {
        allRecruitableClasses.add(unitId);
        const tpl = UNIT_TEMPLATES[unitId];
        expect(tpl).toBeDefined();
        expect(tpl.level).toBeGreaterThanOrEqual(1);

        const options = getAdvancementOptions(unitId);
        const isSpecialistWithoutAdvancement =
          Boolean(tpl.isCaravan) ||
          unitId === 'goblin-sapper' ||
          unitId === 'goblin-engineer' ||
          unitId === 'goblin-zeppelin' ||
          unitId === 'armored-apc' ||
          unitId === 'artisan';
        if (unitId === 'ogre-raider') {
          expect(options).toEqual(['two-headed-ogre']);
        } else if (unitId === 'human-cavalry') {
          expect(options).toEqual(['dragon-rider']);
        } else if (unitId === 'orc-wolf-rider') {
          expect(options).toEqual(['orc-kodo-rider']);
        } else if (!isSpecialistWithoutAdvancement) {
          expect(options).toHaveLength(2);
        }
        for (const lv2Id of options) {
          allLv2Specs.add(lv2Id);
          const lv2Tpl = UNIT_TEMPLATES[lv2Id];
          expect(lv2Tpl).toBeDefined();
          expect(lv2Tpl.level).toBe(2);
        }
      }
    }
    expect(allRecruitableClasses.size).toBe(23); // +1 armored-apc, +1 artisan
    expect(allLv2Specs.size).toBe(30);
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

  it('awakens Ogre Lv5 Warrior/Mage/Priest into Two-Headed Ogre and enqueues full-pool 3-skill player selection', () => {
    const map = createMapFromAscii([
      'GGGG',
      'GGGG',
    ]);
    const ogreWarrior = createGameUnit('p-ogre', 'warrior', 'player', { col: 1, row: 0 }, {
      race: 'ogre',
      alignment: 'neutral',
      level: PROMOTION_LEVEL,
      hp: 25,
    });
    const spareEnemy = createGameUnit('e2', 'warrior', 'enemy', { col: 3, row: 1 });

    const state = makeTestState({
      map,
      units: [ogreWarrior, spareEnemy],
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'ogre', enemy: 'orc' },
      gold: createGoldMap({ player: PROMOTION_GOLD_COST }),
      timeOfDay: 'dawn',
    });

    const promoted = advanceUnit(state, 'p-ogre', 'two-headed-ogre');
    expect(promoted.gold.player).toBe(0);

    const evolved = promoted.units.find((u) => u.id === 'p-ogre');
    expect(evolved?.typeId).toBe('two-headed-ogre');
    expect(evolved?.name).toBe('雙頭食人魔');
    expect(evolved?.race).toBe('ogre');
    expect(evolved?.level).toBe(PROMOTION_LEVEL);
    expect(evolved?.hp).toBe(evolved?.maxHp);
    // Human player promotion queues manual selection without randomly pre-applying skills
    expect(evolved?.stackedSkills ?? []).toHaveLength(0);
    expect(promoted.pendingAwakenings).toEqual([
      { unitId: 'p-ogre', faction: 'player', picksRequired: 3 },
    ]);

    const chosenRes = chooseTwoHeadedAwakeningSkills(promoted, 'p-ogre', [
      'warrior-berserk',
      'mage-pyroblast',
      'priest-holy-heal',
    ]);
    expect(chosenRes.applied).toBe(true);
    expect(chosenRes.state.pendingAwakenings).toEqual([]);
    const finalUnit = chosenRes.state.units.find((u) => u.id === 'p-ogre');
    expect(finalUnit?.stackedSkills).toHaveLength(3);
    expect(finalUnit?.abilities).toContain('heal-single-plus');
    expect(chosenRes.state.log.some((entry) => entry.includes('完成雙頭覺醒自選技能'))).toBe(true);
  });

  it('supports all 12 battlefield map presets with valid dimensions, >=12 hex building spacing, non-overlapping starters, and castles', () => {
    const expectedDims: Record<string, [number, number]> = {
      'classic-river': [52, 34],
      'bridge-crossing': [54, 34],
      'forest-ambush': [52, 34],
      'twin-castles': [54, 38],
      'beast-tide-pass': [54, 38],
      'beast-tide-pass-6p': [68, 50],
      'beast-tide-pass-8p': [72, 52],
      'beast-tide-pass-12p': [88, 64],
      'six-kingdoms': [66, 44],
      'eight-realms': [76, 52],
      'sixteen-castles': [96, 66],
      'northrend-tundra': [60, 46],
      'uldum-canyon': [56, 38],
      'maelstrom-islands': [66, 44],
      'mercenary-citadel': [76, 52],
      'azeroth-grand-war': [124, 82],
    };

    expect(MAP_PRESET_IDS).toHaveLength(16);
    // 地圖清單嚴格依玩家人數上限（castleCount）升冪排序，同人數維持既有順序
    const maxPlayersSeq = MAP_PRESET_IDS.map((id) => getMapMaxPlayers(id));
    for (let i = 1; i < maxPlayersSeq.length; i++) {
      expect(maxPlayersSeq[i]).toBeGreaterThanOrEqual(maxPlayersSeq[i - 1]);
    }
    expect(MAP_PRESET_IDS.filter((id) => getMapMaxPlayers(id) === 2)).toEqual([
      'classic-river',
      'bridge-crossing',
      'forest-ambush',
    ]);
    expect(MAP_PRESET_IDS.filter((id) => getMapMaxPlayers(id) === 4)).toEqual([
      'twin-castles',
      'beast-tide-pass',
      'northrend-tundra',
      'uldum-canyon',
    ]);
    expect(MAP_PRESET_IDS.filter((id) => getMapMaxPlayers(id) === 6)).toEqual([
      'beast-tide-pass-6p',
      'maelstrom-islands',
      'six-kingdoms',
    ]);
    expect(MAP_PRESET_IDS.filter((id) => getMapMaxPlayers(id) === 8)).toEqual([
      'beast-tide-pass-8p',
      'mercenary-citadel',
      'eight-realms',
    ]);
    expect(MAP_PRESET_IDS.filter((id) => getMapMaxPlayers(id) === 12)).toEqual([
      'beast-tide-pass-12p',
    ]);
    expect(MAP_PRESET_IDS.filter((id) => getMapMaxPlayers(id) === 16)).toEqual([
      'sixteen-castles',
    ]);
    expect(MAP_PRESET_IDS.filter((id) => getMapMaxPlayers(id) === 21)).toEqual([
      'azeroth-grand-war',
    ]);
    for (const mapId of MAP_PRESET_IDS) {
      const presetMap = createMapFromPreset(mapId);
      expect(getMinBuildingDistance(presetMap)).toBeGreaterThanOrEqual(MIN_BUILDING_SPACING);
      const state = createInitialSkirmishState(77, mapId);
      const [cols, rows] = expectedDims[mapId];
      expect(state.mapId).toBe(mapId);
      expect(state.map.cols).toBe(cols);
      expect(state.map.rows).toBe(rows);
      expect(state.units.filter((u) => u.faction !== 'creep')).toHaveLength(2);
      const mercGuards = state.units.filter((u) => u.faction === 'creep' && Boolean(u.homeMercCamp));
      if (MAP_PRESETS[mapId].beastTide) {
        expect(mercGuards).toHaveLength(0);
      } else {
        expect(mercGuards.length).toBeGreaterThanOrEqual(2);
      }

      const occupied = new Set<string>();
      for (const u of state.units) {
        expect(isInBounds(u.position, state.map)).toBe(true);
        const key = hexKey(u.position);
        expect(occupied.has(key)).toBe(false);
        occupied.add(key);
        const tid = getTerrainAt(state.map, u.position)?.id;
        expect(tid).not.toBe('river');
        expect(tid).not.toBe('mountain');
        expect(tid).not.toBe('lair');
        expect(tid).not.toBe('merc-camp');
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
    expect(state4.units.filter((u) => u.faction !== 'creep')).toHaveLength(4); // 1 hero * 4 players
    expect(getRecruitableCastleHexes(state4, 'player').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state4, 'enemy').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state4, 'side3').length).toBeGreaterThan(0);
    expect(getRecruitableCastleHexes(state4, 'side4').length).toBeGreaterThan(0);

    // Full 4-player turn cycle strictly follows turnOrder: order[0] -> [1] -> [2] -> [3] -> [0] (Turn 2)
    const order4 = getTurnOrder(state4);
    expect(order4).toHaveLength(4);
    expect(state4.activeFaction).toBe(order4[0]);
    let cur = endTurn(state4);
    expect(cur.activeFaction).toBe(order4[1]);
    expect(cur.turn).toBe(1);
    cur = endTurn(cur);
    expect(cur.activeFaction).toBe(order4[2]);
    expect(cur.turn).toBe(1);
    cur = endTurn(cur);
    expect(cur.activeFaction).toBe(order4[3]);
    expect(cur.turn).toBe(1);
    cur = endTurn(cur);
    expect(cur.activeFaction).toBe(order4[0]);
    expect(cur.turn).toBe(2);

    // 3-player match with side3 eliminated skips directly from enemy -> player (Turn 2)
    const state3 = createInitialSkirmishState(
      2027,
      'twin-castles',
      { player: 'human', enemy: 'orc', side3: 'pandaren' },
      3,
      undefined,
      { randomizeStart: false },
    );
    expect(state3.activeSides).toEqual(['player', 'enemy', 'side3']);
    expect(state3.units.filter((u) => u.faction !== 'creep')).toHaveLength(3);

    const withoutSide3: GameState = {
      ...state3,
      activeFaction: 'enemy',
      units: state3.units.filter((u) => u.faction !== 'side3'),
    };
    const skipped = endTurn(withoutSide3);
    expect(skipped.activeFaction).toBe('player');
    expect(skipped.turn).toBe(2);
  });

  it('supports a full 21-player all-races grand war on azeroth-grand-war (124x82, 21 castles)', () => {
    const state21 = createInitialSkirmishState(2026, 'azeroth-grand-war', undefined, 21);
    expect(state21.mapId).toBe('azeroth-grand-war');
    expect(state21.map.cols).toBe(124);
    expect(state21.map.rows).toBe(82);
    expect(state21.activeSides).toHaveLength(21);
    // All 21 races (including dragonkin) start with strictly 1 starting lord and 0 extra starter units
    expect(state21.units.filter((u) => u.faction !== 'creep')).toHaveLength(21);
    for (const side of state21.activeSides!) {
      const sideUnits = state21.units.filter((u) => u.faction === side);
      expect(sideUnits).toHaveLength(1);
      expect(sideUnits[0].isStartingLord).toBe(true);
    }
    expect(state21.units.filter((u) => u.faction === 'creep' && Boolean(u.homeMercCamp))).toHaveLength(12);

    // All 21 playable races are uniquely represented
    const activeRaces = new Set(state21.activeSides!.map((side) => state21.factions[side]));
    expect(activeRaces.size).toBe(21);
    for (const raceId of FACTION_PRESET_IDS) {
      expect(activeRaces.has(raceId)).toBe(true);
    }

    // Every starter unit is in-bounds, non-overlapping, and on walkable terrain
    const occupied = new Set<string>();
    for (const u of state21.units) {
      expect(isInBounds(u.position, state21.map)).toBe(true);
      const key = hexKey(u.position);
      expect(occupied.has(key)).toBe(false);
      occupied.add(key);
      const tid = getTerrainAt(state21.map, u.position)?.id;
      expect(tid).not.toBe('river');
      expect(tid).not.toBe('mountain');
      expect(tid).not.toBe('lair');
      expect(tid).not.toBe('merc-camp');
    }

    // Every one of the 21 sides owns exactly 1 castle (3 hexes) and has >= 1 empty recruitable castle hex
    for (const side of state21.activeSides!) {
      const ownedCastleHexes = Object.values(state21.castleOwners).filter((o) => o === side).length;
      expect(ownedCastleHexes).toBe(3);
      expect(getRecruitableCastleHexes(state21, side).length).toBeGreaterThan(0);
    }

    // Full 21-side turn cycle wraps back to turnOrder[0] on Turn 2
    const firstSide21 = state21.activeFaction;
    let cur = state21;
    for (let i = 0; i < 21; i++) {
      cur = endTurn(cur);
    }
    expect(cur.activeFaction).toBe(firstSide21);
    expect(cur.turn).toBe(2);
  });

  it('enforces exact building clusters on all 12 maps: village=1, town=1, castle=3-hex equilateral triangle', () => {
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
      expect(townClusters.every((c) => c.length === 1)).toBe(true);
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

    const state = makeTestState({
      map,
      units: [warrior, enemy],
      buildingHp: buildInitialBuildingHp(map),
      timeOfDay: 'dawn',
    });

    // Unowned village can be directly captured without siege (keeps full 30 HP)
    expect(getBuildingHp(state, villageCoord)).toBe(30);
    expect(isSiegeableBuilding(state, villageCoord)).toBe(false);
    const directCapture = moveUnit(state, 'p1', villageCoord);
    expect(directCapture.moved).toBe(true);
    expect(directCapture.capturedVillage).toBe(true);
    expect(directCapture.state.villageOwners[hexKey(villageCoord)]).toBe('player');
    expect(getBuildingHp(directCapture.state, villageCoord)).toBe(30);

    // Enemy-owned village still blocks entry until building HP is depleted to 0 via attackBuilding
    let enemyVillageState = makeTestState({
      map,
      units: [warrior, enemy],
      villageOwners: { [hexKey(villageCoord)]: 'enemy' },
      buildingHp: buildInitialBuildingHp(map),
      timeOfDay: 'dawn',
    });
    expect(isSiegeableBuilding(enemyVillageState, villageCoord)).toBe(true);
    expect(moveUnit(enemyVillageState, 'p1', villageCoord).moved).toBe(false);

    // Siege attack 1: warrior (7x3 = 21 dmg with guaranteed hits) lowers enemy village HP from 30 -> 9
    const siege1 = attackBuilding(enemyVillageState, 'p1', villageCoord, 'greatsword', createFixedRng([0.1]));
    expect(siege1.attacked).toBe(true);
    expect(siege1.damageDealt).toBe(21);
    expect(siege1.remainingHp).toBe(9);
    expect(siege1.breached).toBe(false);
    enemyVillageState = endTurn(endTurn(siege1.state));

    // Still 9 HP -> still cannot enter
    expect(moveUnit(enemyVillageState, 'p1', villageCoord).moved).toBe(false);

    // Siege attack 2: breaches remaining 9 HP -> 0 HP!
    const siege2 = attackBuilding(enemyVillageState, 'p1', villageCoord, 'greatsword', createFixedRng([0.1]));
    expect(siege2.attacked).toBe(true);
    expect(siege2.remainingHp).toBe(0);
    expect(siege2.breached).toBe(true);
    expect(isSiegeableBuilding(siege2.state, villageCoord)).toBe(false);
    // Reset p1's action on the same turn (before enemy's turn regenerates the breached village) and march in
    const readyToCapture: GameState = {
      ...siege2.state,
      units: siege2.state.units.map((u) =>
        u.id === 'p1' ? { ...u, hasAttacked: false, hasMoved: false, movesLeft: u.maxMoves } : u,
      ),
    };

    // Now warrior can march onto the breached enemy village, capture it, and start gradual HP recovery (+4/turn)
    const capture = moveUnit(readyToCapture, 'p1', villageCoord);
    expect(capture.moved).toBe(true);
    expect(capture.capturedVillage).toBe(true);
    expect(capture.state.villageOwners[hexKey(villageCoord)]).toBe('player');
    expect(getBuildingHp(capture.state, villageCoord)).toBe(4);

    // Next player turn regenerates village HP by +4 (4 -> 8)
    const afterOneCycle = endTurn(endTurn(capture.state));
    expect(getBuildingHp(afterOneCycle, villageCoord)).toBe(8);
  });

  it('upgrades Village -> Town -> Castle in place (1 hex) and levels Castle up to Lv7 without expanding tiles', () => {
    // 1. Village (1 hex) -> Town (1 hex, 12G) -> Castle (1 hex, 20G)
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

    // Upgrade village -> town (stays 1 hex, higher regen & gold)
    const upg1 = upgradeBuilding(state, villageCoord);
    expect(upg1.upgraded).toBe(true);
    expect(getTerrainAt(upg1.state.map, villageCoord)?.id).toBe('town');
    expect(getBuildingHp(upg1.state, villageCoord)).toBe(50);
    expect(getBuildingRegenAt(upg1.state, villageCoord)).toBe(8);
    expect(upg1.state.gold.player).toBe(500 - VILLAGE_TO_TOWN_COST);
    expect(getFactionIncome(upg1.state, 'player').townCount).toBe(1);
    state = upg1.state;

    // Upgrade town -> castle (stays 1 hex, Lv1)
    const upg2 = upgradeBuilding(state, villageCoord);
    expect(upg2.upgraded).toBe(true);
    expect(getTerrainAt(upg2.state.map, villageCoord)?.id).toBe('castle');
    expect(upg2.state.castleOwners[hexKey(villageCoord)]).toBe('player');
    expect(upg2.state.villageOwners[hexKey(villageCoord)]).toBeUndefined();
    expect(upg2.state.gold.player).toBe(500 - VILLAGE_TO_TOWN_COST - TOWN_TO_CASTLE_COST);

    // 2. Castle Lv1 (1 keep + 2 annexes = 3 hexes) -> Lv5 (1 keep + 6 annexes = 7 hexes) -> Lv7 (capped at 7 hexes)
    let castleState = createInitialSkirmishState(303, 'classic-river');
    castleState = {
      ...castleState,
      activeFaction: 'player',
      gold: createGoldMap({ player: 500 }),
    };
    const playerKeepKey = Object.entries(castleState.castleOwners).find(([, o]) => o === 'player')![0];
    const [pCol, pRow] = playerKeepKey.split(',').map(Number);
    const classicKeepStart = { col: pCol, row: pRow };

    const initialCluster = getOwnedCastleCluster(castleState, classicKeepStart, 'player');
    expect(initialCluster).toHaveLength(1 + INITIAL_CASTLE_ANNEX_COUNT);

    for (let lv = 1; lv < MAX_CASTLE_LEVEL; lv++) {
      const goldBefore = castleState.gold.player;
      const regenBefore = getBuildingRegenAt(castleState, classicKeepStart);
      const maxHpBefore = getBuildingMaxHpAt(castleState, classicKeepStart);
      const expectedCost = getCastleUpgradeCost(lv);
      const res = upgradeBuilding(castleState, classicKeepStart);
      expect(res.upgraded).toBe(true);
      expect(res.nextLevel).toBe(lv + 1);
      expect(res.state.gold.player).toBe(goldBefore - expectedCost);
      castleState = res.state;
      const expectedTotalHexes = 1 + Math.min(MAX_CASTLE_ANNEX_COUNT, INITIAL_CASTLE_ANNEX_COUNT + lv);
      if (lv + 1 <= 5) {
        expect(res.expandedCoord).toBeDefined();
      } else {
        expect(res.expandedCoord).toBeUndefined();
      }
      expect(getOwnedCastleCluster(castleState, classicKeepStart, 'player')).toHaveLength(expectedTotalHexes);
      expect(getBuildingMaxHpAt(castleState, classicKeepStart)).toBeGreaterThan(maxHpBefore);
      expect(getBuildingRegenAt(castleState, classicKeepStart)).toBeGreaterThan(regenBefore);
    }

    // Reached Lv7 (still 3 hexes): cannot upgrade further!
    const keepInfo = getCastleKeepAndLevel(castleState, classicKeepStart, 'player');
    expect(keepInfo?.level).toBe(7);
    expect(getBuildingUpgradeInfo(castleState, classicKeepStart, 'player')).toBeNull();
    expect(upgradeBuilding(castleState, classicKeepStart).upgraded).toBe(false);
  });

  it('scales castle turn income by castle level (Lv1=6G, +2G per level) and awards it on endTurn', () => {
    let state = createInitialSkirmishState(404, 'classic-river');
    state = {
      ...state,
      activeFaction: 'player',
      gold: createGoldMap({ player: 200 }),
    };
    const [kCol, kRow] = Object.entries(state.castleOwners)
      .find(([, o]) => o === 'player')![0]
      .split(',')
      .map(Number);
    const keepCoord = { col: kCol, row: kRow };

    // Initial Lv1 castle -> +6G/turn (+ territory income capped by max castle level)
    const lv1Income = getFactionIncome(state, 'player');
    expect(lv1Income.castleCount).toBe(1);
    expect(lv1Income.castleIncome).toBe(getCastleGoldIncome(1));
    expect(lv1Income.territoryTileCount).toBeGreaterThan(0);
    expect(lv1Income.territoryIncomeCap).toBe(getTerritoryIncomeCap(1));
    expect(lv1Income.territoryIncome).toBe(
      getTerritoryGoldIncome(lv1Income.territoryTileCount, 1),
    );
    expect(lv1Income.totalIncome).toBe(
      lv1Income.baseIncome +
        lv1Income.villageIncome +
        lv1Income.townIncome +
        lv1Income.castleIncome +
        lv1Income.territoryIncome,
    );

    // Upgrade castle Lv1 -> Lv2 (+8G/turn) -> Lv3 (+10G/turn)
    const upg2 = upgradeBuilding(state, keepCoord);
    expect(upg2.upgraded).toBe(true);
    expect(getFactionIncome(upg2.state, 'player').castleIncome).toBe(
      getCastleGoldIncome(2),
    );

    const upg3 = upgradeBuilding(upg2.state, keepCoord);
    expect(upg3.upgraded).toBe(true);
    const lv3Income = getFactionIncome(upg3.state, 'player');
    expect(lv3Income.castleCount).toBe(1);
    expect(lv3Income.castleIncome).toBe(getCastleGoldIncome(3));

    // Cycle turns back to player and confirm gold increases by full lv3 totalIncome
    const goldBeforeTurn = upg3.state.gold.player;
    const enemyTurn = endTurn(upg3.state);
    const backToPlayer = endTurn(enemyTurn);
    expect(backToPlayer.activeFaction).toBe('player');
    expect(backToPlayer.gold.player).toBe(goldBeforeTurn + lv3Income.totalIncome);
  });

  it('supports setting/clearing Kodo Caravan auto trade routes and awards XP on each trade', () => {
    const map = createMapFromAscii([
      'CGGGGGGGC',
      'GGGGGGGGG',
    ]);
    const homeCastle = { col: 0, row: 0 };
    const destCastle = { col: 8, row: 0 };
    const caravan = createGameUnit('p-caravan', 'kodo-caravan', 'player', { col: 1, row: 0 }, {
      caravanOrigin: homeCastle,
      caravanTradesCompleted: 0,
    });
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 8, row: 1 });

    let state = makeTestState({
      map,
      units: [caravan, enemy],
      castleOwners: {
        [hexKey(homeCastle)]: 'player',
        [hexKey(destCastle)]: 'player',
      },
      gold: createGoldMap({ player: 10 }),
    });

    const targets = getCaravanRouteTargets(state, caravan);
    expect(targets.length).toBe(1);
    expect(targets[0].castleCoord).toEqual(destCastle);

    // Setting route immediately advances caravan toward destCastle
    state = setCaravanTradeRoute(state, 'p-caravan', destCastle);
    let updatedCaravan = state.units.find((u) => u.id === 'p-caravan')!;
    expect(updatedCaravan.caravanRoute?.toCastle).toEqual(destCastle);
    expect(updatedCaravan.position.col).toBeGreaterThan(1);

    // Advance turn cycles until caravan reaches destCastle and auto-trades (+XP & heading flips to 'from')
    for (let i = 0; i < 3; i++) {
      state = endTurn(endTurn(state));
    }
    updatedCaravan = state.units.find((u) => u.id === 'p-caravan')!;
    expect(updatedCaravan.caravanTradesCompleted).toBeGreaterThanOrEqual(1);
    expect(updatedCaravan.xp).toBeGreaterThanOrEqual(CARAVAN_TRADE_XP_GAIN);
    expect(state.gold.player).toBeGreaterThan(10);

    // Clearing route removes caravanRoute cleanly
    const cleared = clearCaravanTradeRoute(state, 'p-caravan');
    expect(cleared.units.find((u) => u.id === 'p-caravan')?.caravanRoute).toBeUndefined();
  });

  it('provides the 96x66 sixteen-castles grand map with 16 equilateral 3-hex castles and 1 starter castle per player', () => {
    const state2p = createInitialSkirmishState(505, 'sixteen-castles', undefined, 2);
    expect(state2p.map.cols).toBe(96);
    expect(state2p.map.rows).toBe(66);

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

    // 16P: all 16 players start with 1 distinct castle (48 owned hexes), 16 non-overlapping racial heroes, and full 16-player turn cycle
    const state16p = createInitialSkirmishState(507, 'sixteen-castles', undefined, 16);
    expect(state16p.activeSides).toHaveLength(16);
    expect(state16p.units.filter((u) => u.faction !== 'creep')).toHaveLength(16);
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

    const firstSide16 = state16p.activeFaction;
    let cur = state16p;
    for (let i = 0; i < 16; i++) {
      cur = endTurn(cur);
    }
    expect(cur.activeFaction).toBe(firstSide16);
    expect(cur.turn).toBe(2);

    // Clamping rule: requesting 16 players on a 2-castle map clamps strictly to 2, and on a 4-castle map clamps to 4
    const clamped2 = createInitialSkirmishState(508, 'classic-river', undefined, 16);
    expect(clamped2.activeSides).toHaveLength(2);
    expect(clamped2.units.filter((u) => u.faction !== 'creep')).toHaveLength(2);

    const clamped4 = createInitialSkirmishState(509, 'twin-castles', undefined, 16);
    expect(clamped4.activeSides).toHaveLength(4);
    expect(clamped4.units.filter((u) => u.faction !== 'creep')).toHaveLength(4);

    // 6-player and 8-player maps support up to 6 and 8 players respectively (and clamp excess)
    const state6p = createInitialSkirmishState(510, 'six-kingdoms', undefined, 16);
    expect(state6p.activeSides).toHaveLength(6);
    expect(state6p.units.filter((u) => u.faction !== 'creep')).toHaveLength(6);
    expect(Object.keys(state6p.castleOwners)).toHaveLength(18);
    for (const side of state6p.activeSides!) {
      expect(getFactionIncome(state6p, side).castleCount).toBe(1);
      expect(getRecruitableCastleHexes(state6p, side).length).toBeGreaterThan(0);
    }

    const state8p = createInitialSkirmishState(511, 'eight-realms', undefined, 16);
    expect(state8p.activeSides).toHaveLength(8);
    expect(state8p.units.filter((u) => u.faction !== 'creep')).toHaveLength(8);
    expect(Object.keys(state8p.castleOwners)).toHaveLength(24);
    for (const side of state8p.activeSides!) {
      expect(getFactionIncome(state8p, side).castleCount).toBe(1);
      expect(getRecruitableCastleHexes(state8p, side).length).toBeGreaterThan(0);
    }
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

    // Night Elf castle perimeter -> forest (preserving buildings & river)
    for (const coord of nightElfRing) {
      const id = getTerrainAt(state.map, coord)?.id;
      if (id !== 'village' && id !== 'town' && id !== 'castle' && id !== 'river') {
        expect(id).toBe('forest');
      }
    }

    // Dwarf castle perimeter -> hills (preserving buildings & river)
    for (const coord of dwarfRing) {
      const id = getTerrainAt(state.map, coord)?.id;
      if (id !== 'village' && id !== 'town' && id !== 'castle' && id !== 'river') {
        expect(id).toBe('hills');
      }
    }
  });

  it('places uncapturable monster lairs that periodically spawn territorial creeps and expand outward', () => {
    // 1. Legacy map presets have monster lairs that cannot be captured, entered, or sieged
    // (beast-tide-pass uses pure dynamic state.nests with 7 wild families instead of legacy lairs)
    for (const mapId of MAP_PRESET_IDS) {
      if (MAP_PRESETS[mapId].beastTide) continue;
      const st = createInitialSkirmishState(700, mapId);
      const lairs = getLairCoords(st.map);
      expect(lairs.length).toBeGreaterThanOrEqual(2);
      for (const lair of lairs) {
        expect(isSiegeableBuilding(st, lair)).toBe(false);
        expect(st.lairTerritories?.[hexKey(lair)]).toBe(LAIR_INITIAL_TERRITORY_RADIUS);
      }
    }

    // 2. Player cannot march onto or capture a lair
    const lairMap = createMapFromAscii([
      'GGGGGGGGG',
      'GGGGGGGGG',
      'GGGGLGGGG',
      'GGGGGGGGG',
      'GGGGGGGGG',
    ]);
    const lairCoord = { col: 4, row: 2 };
    const warrior = createGameUnit('p1', 'warrior', 'player', { col: 3, row: 2 });
    const enemyFar = createGameUnit('e1', 'warrior', 'enemy', { col: 8, row: 4 }, { race: 'orc' });
    const lairState = makeTestState({
      map: lairMap,
      units: [warrior, enemyFar],
      lairTerritories: { [hexKey(lairCoord)]: LAIR_INITIAL_TERRITORY_RADIUS },
    });
    expect(moveUnit(lairState, 'p1', lairCoord).moved).toBe(false);
    expect(isSiegeableBuilding(lairState, lairCoord)).toBe(false);

    // 3. Round rollover to Turn 2 spawns 1 creep at lair; advancing to Turn 5 expands territory radius 2 -> 3 & spawns more (capped at MAX_CREEPS_PER_LAIR)
    let cur = endTurn(endTurn(lairState)); // Turn 2
    expect(cur.turn).toBe(2);
    const turn2Creeps = cur.units.filter((u) => u.faction === 'creep');
    expect(turn2Creeps).toHaveLength(1);
    expect(turn2Creeps[0].homeLair).toEqual(lairCoord);
    expect(cur.lairTerritories?.[hexKey(lairCoord)]).toBe(LAIR_INITIAL_TERRITORY_RADIUS);

    // Advance LAIR_SPAWN_INTERVAL (3) full rounds -> Turn 5: radius expands to 3 and spawns again
    for (let r = 0; r < LAIR_SPAWN_INTERVAL; r++) {
      cur = endTurn(endTurn(cur));
    }
    expect(cur.turn).toBe(2 + LAIR_SPAWN_INTERVAL);
    expect(cur.lairTerritories?.[hexKey(lairCoord)]).toBe(LAIR_INITIAL_TERRITORY_RADIUS + 1);
    const turn5Creeps = cur.units.filter((u) => u.faction === 'creep');
    expect(turn5Creeps.length).toBeGreaterThanOrEqual(1);
    expect(turn5Creeps.length).toBeLessThanOrEqual(MAX_CREEPS_PER_LAIR);

    // 4. Territorial constraint: creeps stay within their lair's territory radius when patrolling
    const patrolRadius = cur.lairTerritories?.[hexKey(lairCoord)] ?? 3;
    for (const c of turn5Creeps) {
      expect(hexDistance(c.position, lairCoord)).toBeLessThanOrEqual(patrolRadius);
    }

    // 5. Territorial aggression: intruder inside lair radius gets attacked by creep; creeps do not block player victory
    const intruder = createGameUnit('p-intruder', 'warrior', 'player', { col: 3, row: 2 }, { hp: 38 });
    const guardCreep = createGameUnit('creep-99', 'gnoll-raider', 'creep', { col: 5, row: 2 }, {
      race: 'creep',
      homeLair: lairCoord,
    });
    const territorialState = makeTestState({
      map: lairMap,
      units: [intruder, enemyFar, guardCreep],
      turn: 3, // non-spawn turn
      lairTerritories: { [hexKey(lairCoord)]: 2 },
    });
    const afterCreep = runCreepPhase(territorialState);
    const intruderAfter = afterCreep.units.find((u) => u.id === 'p-intruder');
    expect(afterCreep.log.some((l) => l.includes('襲擊入侵領域'))).toBe(true);
    expect(intruderAfter === undefined || intruderAfter.hp <= 38).toBe(true);

    // Victory check ignores creeps: if only player + creep remain, player wins!
    const onlyPlayerAndCreep = makeTestState({
      map: lairMap,
      units: [intruder, guardCreep],
      turn: 3,
      lairTerritories: { [hexKey(lairCoord)]: 2 },
    });
    expect(runCreepPhase(onlyPlayerAndCreep).winner).toBe('player');
  });

  it('allows Troll to subjugate Forest Troll Berserker and Ogre/Rexxar to subjugate Wild Ogre, plus Neutral Dragonkin', () => {
    // 1. Troll subjugates forest-troll-berserker; Ogre & Rexxar subjugate wild-ogre-bruiser
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const trollWarrior = createGameUnit('p-troll', 'warrior', 'player', { col: 1, row: 0 }, {
      race: 'troll',
    });
    const ogreWarrior = createGameUnit('p-ogre', 'warrior', 'player', { col: 3, row: 0 }, {
      race: 'ogre',
    });
    const humanWarrior = createGameUnit('p-human', 'warrior', 'player', { col: 2, row: 1 }, {
      race: 'human',
    });
    const berserker = createGameUnit('creep-1', 'forest-troll-berserker', 'creep', { col: 2, row: 0 }, {
      race: 'creep',
      hp: 8,
      nestId: 'nest-troll-1',
      wildRole: 'patrol',
    });
    const wildOgre = createGameUnit('creep-ogre', 'wild-ogre-bruiser', 'creep', { col: 4, row: 0 }, {
      race: 'creep',
      hp: 8,
      nestId: 'nest-ogre-1',
      wildRole: 'patrol',
    });
    const gnoll = createGameUnit('creep-2', 'gnoll-raider', 'creep', { col: 0, row: 0 }, {
      race: 'creep',
      nestId: 'nest-gnoll-1',
      wildRole: 'patrol',
    });
    const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 0 }, { race: 'orc' });

    const state = makeTestState({
      map,
      units: [trollWarrior, ogreWarrior, humanWarrior, berserker, wildOgre, gnoll, enemy],
      castleOwners: { '0,1': 'player', '5,1': 'enemy' },
      nests: [
        { id: 'nest-troll-1', family: 'troll', center: { col: 2, row: 1 }, level: 1, nextUpgradeTurn: 10, nextSpawnTurn: 10, alive: true, nestKind: 'wild' },
        { id: 'nest-ogre-1', family: 'ogre', center: { col: 4, row: 1 }, level: 1, nextUpgradeTurn: 10, nextSpawnTurn: 10, alive: true, nestKind: 'wild' },
        { id: 'nest-gnoll-1', family: 'gnoll', center: { col: 0, row: 1 }, level: 1, nextUpgradeTurn: 10, nextSpawnTurn: 10, alive: true, nestKind: 'wild' },
      ],
    });

    // Strict species matching:
    // - Forest Troll Berserker: Troll ONLY (Ogre & Human CANNOT)
    expect(canSubjugateCreep(state, humanWarrior, berserker)).toBe(false);
    expect(canSubjugateCreep(state, ogreWarrior, berserker)).toBe(false);
    expect(canSubjugateCreep(state, trollWarrior, gnoll)).toBe(false);
    expect(canSubjugateCreep(state, trollWarrior, berserker)).toBe(true);

    // - Wild Ogre: Ogre / Rexxar ONLY (Troll & Human CANNOT)
    expect(canSubjugateCreep(state, trollWarrior, wildOgre)).toBe(false);
    expect(canSubjugateCreep(state, humanWarrior, wildOgre)).toBe(false);
    expect(canSubjugateCreep(state, ogreWarrior, wildOgre)).toBe(true);

    const trollSub = subjugateCreep(state, 'p-troll', 'creep-1');
    expect(trollSub.subjugated).toBe(true);
    const recruitedTroll = trollSub.state.units.find((u) => u.id === 'creep-1');
    expect(recruitedTroll?.faction).toBe('player');
    expect(recruitedTroll?.race).toBe('troll');
    expect(recruitedTroll?.homeLair).toBeUndefined();
    expect(trollSub.state.log[0]).toContain('決鬥招降勝出');

    const ogreSub = subjugateCreep(trollSub.state, 'p-ogre', 'creep-ogre');
    expect(ogreSub.subjugated).toBe(true);
    const recruitedOgre = ogreSub.state.units.find((u) => u.id === 'creep-ogre');
    expect(recruitedOgre?.faction).toBe('player');
    expect(recruitedOgre?.race).toBe('ogre');
    expect(recruitedOgre?.homeLair).toBeUndefined();
    expect(ogreSub.state.log[0]).toContain('決鬥招降勝出');

    // 2. Neutral Dragonkin: ignores all passable terrains (moveCost = 1 even on river/forest/hills), neutral alignment, high stats & high cost
    const terrainMap = createMapFromAscii(['GFHRCTV']);
    for (let col = 0; col < 7; col++) {
      expect(getUnitMoveCost(terrainMap, { col, row: 0 }, 'dragonkin')).toBe(1);
    }
    const dragonPreset = FACTION_PRESETS.dragonkin;
    expect(dragonPreset.camp).toBe('neutral');
    expect(dragonPreset.alignment).toBe('neutral');
    // Balance check: Dragonkin starts with 2 elite units (~56G) instead of 3 to balance high unit power
    expect(dragonPreset.starterIds).toHaveLength(2);
    for (const uid of dragonPreset.recruitIds) {
      const tpl = UNIT_TEMPLATES[uid];
      expect(tpl.cost).toBeGreaterThanOrEqual(26);
      expect(tpl.maxHp).toBeGreaterThanOrEqual(38);
      expect(tpl.alignment).toBe('neutral');
    }
  });

  it('provides unique unpromotable Lv99 Hero units for all 17 races, creep hero, and special Dragon boss hero', () => {
    // 1. Every playable race has a valid hero with isHero=true, max level 99, and no promotion options
    for (const factionId of FACTION_PRESET_IDS) {
      const heroId = FACTION_PRESETS[factionId].heroId;
      expect(heroId).toBeDefined();
      const tpl = UNIT_TEMPLATES[heroId!];
      expect(tpl).toBeDefined();
      expect(tpl.isHero).toBe(true);
      const hero = createGameUnit(`test-${heroId}`, heroId!, 'player', { col: 0, row: 0 }, {
        level: PROMOTION_LEVEL,
      });
      expect(getUnitMaxLevel(hero)).toBe(MAX_HERO_LEVEL);
      expect(getUnitPromotionOptions(hero)).toEqual([]);
    }

    // 2. Hero can level past Lv9 all the way to Lv99 and caps cleanly at Lv99
    let heroUnit = createGameUnit('h1', 'hero-human', 'player', { col: 0, row: 0 });
    expect(getUnitMaxLevel(heroUnit)).toBe(99);
    for (let i = 0; i < 120; i++) {
      heroUnit = applyXpAndLevelUp(heroUnit, 150).unit;
    }
    expect(heroUnit.level).toBe(99);
    expect(heroUnit.xp).toBe(heroUnit.maxXp);

    // 3. Recruiting hero succeeds once and blocks duplicate living hero on the same faction
    const castleMap = createMapFromAscii([
      'CCGG',
      'GGGG',
    ]);
    const baseState = makeTestState({
      map: castleMap,
      units: [
        createGameUnit('p1', 'warrior', 'player', { col: 2, row: 0 }),
        createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 1 }, { race: 'orc' }),
      ],
      castleOwners: { '0,0': 'player', '1,0': 'player' },
      gold: createGoldMap({ player: 100 }),
    });
    const rec1 = recruitUnit(baseState, 'hero-human', { col: 0, row: 0 });
    expect(rec1.recruitedUnit?.isHero).toBe(true);
    const rec2 = recruitUnit(rec1.state, 'hero-human', { col: 1, row: 0 });
    expect(rec2.recruitedUnit).toBeNull();
    expect(rec2.error).toContain('英雄');

    // 4. Wild creep hero & special Dragon hero exist (isHero=true, Lv99 cap) and awaken from lairs at radius >= 5 / Turn 11
    expect(UNIT_TEMPLATES[CREEP_HERO_TEMPLATE_ID]?.isHero).toBe(true);
    expect(UNIT_TEMPLATES[CREEP_DRAGON_HERO_TEMPLATE_ID]?.isHero).toBe(true);
    const dragonLairMap = createMapFromAscii([
      'GGGGGGG',
      'GGGLGGG',
      'GGGGGGG',
    ]);
    const dragonState = makeTestState({
      map: dragonLairMap,
      units: [
        createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }),
        createGameUnit('e1', 'warrior', 'enemy', { col: 6, row: 2 }, { race: 'orc' }),
      ],
      turn: 11,
      lairTerritories: { '3,1': 5 },
    });
    const afterAwaken = runCreepPhase(dragonState);
    const dragon = afterAwaken.units.find(
      (u) => u.typeId === CREEP_DRAGON_HERO_TEMPLATE_ID,
    );
    expect(dragon).toBeDefined();
    expect(dragon?.isHero).toBe(true);
    expect(dragon?.faction).toBe('creep');
    expect(getUnitMaxLevel(dragon!)).toBe(99);
    expect(afterAwaken.log.some((l) => l.includes('巨龍'))).toBe(true);

    // 5. Dragon kin-bond rule: wild Dragon does NOT attack Dragonkin units even when adjacent inside territory
    const dragonGuard = createGameUnit('creep-dragon-1', CREEP_DRAGON_HERO_TEMPLATE_ID, 'creep', { col: 3, row: 1 }, {
      race: 'creep',
      homeLair: { col: 3, row: 1 },
    });
    const dragonkinUnit = createGameUnit('p-dk', 'dragonkin-vanguard', 'player', { col: 4, row: 1 }, {
      race: 'dragonkin',
      hp: 48,
    });
    const farEnemy = createGameUnit('e-far', 'warrior', 'enemy', { col: 6, row: 2 }, { race: 'orc' });
    const dragonKinState = makeTestState({
      map: dragonLairMap,
      units: [dragonGuard, dragonkinUnit, farEnemy],
      turn: 3, // non-spawn turn
      lairTerritories: { '3,1': 5 },
    });
    const afterDragonPhase = runCreepPhase(dragonKinState);
    // Dragonkin stays completely unharmed while the Dragon flies past to attack the Orc instead!
    expect(afterDragonPhase.units.find((u) => u.id === 'p-dk')?.hp).toBe(48);
    expect(afterDragonPhase.log.some((l) => l.includes('半龍人龍衛'))).toBe(false);
    expect(afterDragonPhase.log.some((l) => l.includes('襲擊入侵領域的 戰士'))).toBe(true);

    // 6. Wild creeps (cap Lv9) and wild creep heroes (cap Lv99) gain XP & level up from active combat/kills
    const creepXpGnoll = createGameUnit('creep-xp', 'gnoll-raider', 'creep', { col: 3, row: 1 }, {
      race: 'creep',
      homeLair: { col: 3, row: 1 },
      xp: 12,
      maxXp: 16,
    });
    const weakVictim = createGameUnit('e-victim', 'warrior', 'enemy', { col: 4, row: 1 }, {
      race: 'orc',
      hp: 1,
    });
    const sparePlayer = createGameUnit('p-spare', 'warrior', 'player', { col: 0, row: 0 });
    const creepLevelState = makeTestState({
      map: dragonLairMap,
      units: [creepXpGnoll, weakVictim, sparePlayer],
      turn: 3,
      lairTerritories: { '3,1': 2 },
    });
    const afterCreepKill = runCreepPhase(creepLevelState);
    const leveledGnoll = afterCreepKill.units.find((u) => u.id === 'creep-xp')!;
    expect(leveledGnoll.level).toBe(2);
    expect(leveledGnoll.maxHp).toBe(creepXpGnoll.maxHp + LEVEL_UP_HP_BONUS);
    expect(getUnitMaxLevel(leveledGnoll)).toBe(MAX_UNIT_LEVEL);

    // Wild creep hero (Dragon) levels up to Lv99 cap, normal creep caps at Lv9
    let maxGnoll = leveledGnoll;
    let maxDragon = dragonGuard;
    for (let i = 0; i < 120; i++) {
      maxGnoll = applyXpAndLevelUp(maxGnoll, 150).unit;
      maxDragon = applyXpAndLevelUp(maxDragon, 150).unit;
    }
    expect(maxGnoll.level).toBe(MAX_UNIT_LEVEL);
    expect(maxDragon.level).toBe(MAX_HERO_LEVEL);
  });

  it('renames ogre to 食人魔（Ogre） and adds 4 independent hybrid heroes with parent-race affinity', () => {
    // 1. Ogre naming update
    expect(RACES.ogre.name).toBe('食人魔');
    expect(FACTION_PRESETS.ogre.name).toBe('食人魔（Ogre）');

    // 2. All 4 independent hybrid heroes exist with expected bloodlines, Lv99 cap, and unpromotable
    expect(HYBRID_HERO_TEMPLATE_IDS).toEqual([
      'hero-hybrid-rexxar',
      'hero-hybrid-garona',
      'hero-hybrid-arator',
      'hero-hybrid-medan',
    ]);
    const rexxarTpl = UNIT_TEMPLATES['hero-hybrid-rexxar'];
    const garonaTpl = UNIT_TEMPLATES['hero-hybrid-garona'];
    const aratorTpl = UNIT_TEMPLATES['hero-hybrid-arator'];
    const medanTpl = UNIT_TEMPLATES['hero-hybrid-medan'];
    expect(rexxarTpl.name).toBe('雷克薩');
    expect(rexxarTpl.affinityRaces).toEqual(['orc', 'ogre']);
    expect(garonaTpl.name).toBe('迦羅娜');
    expect(garonaTpl.affinityRaces).toEqual(['orc', 'draenei']);
    expect(aratorTpl.name).toBe('阿拉托爾');
    expect(aratorTpl.affinityRaces).toEqual(['human', 'blood-elf']);
    expect(medanTpl.name).toBe('麥德安');
    expect(medanTpl.affinityRaces).toEqual(['human', 'orc', 'draenei']);

    for (const id of HYBRID_HERO_TEMPLATE_IDS) {
      const tpl = UNIT_TEMPLATES[id];
      expect(tpl.isHero).toBe(true);
      expect(tpl.isHybridHero).toBe(true);
      const u = createGameUnit(`test-${id}`, id, 'player', { col: 0, row: 0 });
      expect(getUnitMaxLevel(u)).toBe(MAX_HERO_LEVEL);
      expect(getUnitPromotionOptions(u)).toEqual([]);
    }
    expect(getHybridHeroesForRace('ogre').map((h) => h.typeId)).toEqual(['hero-hybrid-rexxar']);
    expect(getHybridHeroesForRace('orc').map((h) => h.typeId)).toEqual([
      'hero-hybrid-rexxar',
      'hero-hybrid-garona',
      'hero-hybrid-medan',
    ]);

    // 3. Independent recruitment: coexists with racial hero, globally unique while alive, -4G discount for parent races
    expect(getEffectiveRecruitCost('hero-hybrid-rexxar', 'ogre')).toBe(
      rexxarTpl.cost - HYBRID_AFFINITY_COST_DISCOUNT,
    );
    expect(getEffectiveRecruitCost('hero-hybrid-rexxar', 'human')).toBe(rexxarTpl.cost);

    const castleMap = createMapFromAscii([
      'CCCG',
      'GGGG',
      'GGCC',
    ]);
    const baseState = makeTestState({
      map: castleMap,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'ogre', enemy: 'orc' },
      castleOwners: {
        '0,0': 'player',
        '1,0': 'player',
        '2,0': 'player',
        '2,2': 'enemy',
        '3,2': 'enemy',
      },
      gold: createGoldMap({ player: 120, enemy: 120 }),
      units: [
        createGameUnit('p-init', 'warrior', 'player', { col: 0, row: 1 }, { race: 'ogre' }),
        createGameUnit('e-init', 'warrior', 'enemy', { col: 1, row: 2 }, { race: 'orc' }),
      ],
    });

    // Ogre recruits its racial hero AND independent Rexxar on the same turn without conflict!
    const recRacial = recruitUnit(baseState, 'hero-ogre', { col: 0, row: 0 });
    expect(recRacial.recruitedUnit?.typeId).toBe('hero-ogre');
    const recRexxar = recruitUnit(recRacial.state, 'hero-hybrid-rexxar', { col: 1, row: 0 });
    expect(recRexxar.recruitedUnit?.typeId).toBe('hero-hybrid-rexxar');
    expect(recRexxar.recruitedUnit?.isHybridHero).toBe(true);
    expect(recRexxar.recruitedUnit?.affinityRaces).toEqual(['orc', 'ogre']);
    expect(recRexxar.recruitedUnit?.alignment).toBe('neutral');
    // Discounted cost applied (-4G)
    expect(recRexxar.state.gold.player).toBe(
      recRacial.state.gold.player - (rexxarTpl.cost - HYBRID_AFFINITY_COST_DISCOUNT),
    );
    // Global uniqueness: enemy cannot recruit a second living Rexxar
    const enemyTurnState: GameState = { ...recRexxar.state, activeFaction: 'enemy' };
    const dupRexxar = recruitUnit(enemyTurnState, 'hero-hybrid-rexxar', { col: 2, row: 2 });
    expect(dupRexxar.recruitedUnit).toBeNull();
    expect(dupRexxar.error).toContain('雷克薩');

    // 4. Combined parent-race terrain affinity (Med'an inherits Human grassland 50%, Orc hills cost 1 / def 65%, Draenei river cost 2)
    const multiTerrainMap = createMapFromAscii(['GHR']);
    expect(getUnitTerrainDefense(multiTerrainMap, { col: 0, row: 0 }, medanTpl.race, medanTpl.affinityRaces)).toBe(50);
    expect(getUnitMoveCost(multiTerrainMap, { col: 1, row: 0 }, medanTpl.race, medanTpl.affinityRaces)).toBe(1);
    expect(getUnitTerrainDefense(multiTerrainMap, { col: 1, row: 0 }, medanTpl.race, medanTpl.affinityRaces)).toBe(65);
    expect(getUnitMoveCost(multiTerrainMap, { col: 2, row: 0 }, medanTpl.race, medanTpl.affinityRaces)).toBe(2);

    // 5. Adjacent +15% bloodline affinity damage resonance in combat
    const arator = createGameUnit('p-arator', 'hero-hybrid-arator', 'player', { col: 1, row: 1 });
    const humanAlly = createGameUnit('p-human', 'warrior', 'player', { col: 1, row: 0 }, { race: 'human' });
    const gnomeAlly = createGameUnit('p-gnome', 'warrior', 'player', { col: 0, row: 1 }, { race: 'gnome' });
    const enemyOrc = createGameUnit('e-orc', 'warrior', 'enemy', { col: 2, row: 1 }, { race: 'orc' });
    const unitList = [arator, humanAlly, gnomeAlly, enemyOrc];

    expect(getHybridAffinityBonus(arator, arator.position, unitList)).toBe(HYBRID_AFFINITY_DAMAGE_BONUS);
    expect(getHybridAffinityBonus(humanAlly, humanAlly.position, unitList)).toBe(HYBRID_AFFINITY_DAMAGE_BONUS);
    expect(getHybridAffinityBonus(gnomeAlly, gnomeAlly.position, unitList)).toBe(0);

    const predNoAff = predictCombat({
      attacker: arator,
      defender: enemyOrc,
      attackerWeapon: arator.weapons[0],
      attackerDefense: 40,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerAffinityBonus: 0,
    });
    const predWithAff = predictCombat({
      attacker: arator,
      defender: enemyOrc,
      attackerWeapon: arator.weapons[0],
      attackerDefense: 40,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerAffinityBonus: HYBRID_AFFINITY_DAMAGE_BONUS,
    });
    expect(predWithAff.attacker.affinityBonus).toBe(15);
    expect(predWithAff.attacker.damagePerStrike).toBeGreaterThan(predNoAff.attacker.damagePerStrike);

    // 6. Parental bloodline affinity (halved negative hostility) & Rexxar ogre subjugation of wild forest-troll-berserker
    const garonaUnit = createGameUnit('p-garona', 'hero-hybrid-garona', 'player', { col: 0, row: 0 });
    const draeneiTarget = createGameUnit('e-draenei', 'warrior', 'enemy', { col: 1, row: 0 }, { race: 'draenei' });
    const baseHatred = getRacialHatred('orc', 'draenei');
    expect(baseHatred).toBe(-100);
    expect(getEffectiveUnitHatred(garonaUnit, draeneiTarget)).toBe(Math.ceil(baseHatred * 0.5));

    const rexxarReady = createGameUnit('p-rex', 'hero-hybrid-rexxar', 'player', { col: 1, row: 0 });
    const wildTroll = createGameUnit('creep-ft', 'forest-troll-berserker', 'creep', { col: 2, row: 0 }, {
      race: 'creep',
      hp: 8,
      nestId: 'nest-ft',
      wildRole: 'patrol',
    });
    const wildOgre = createGameUnit('creep-wo', 'wild-ogre-bruiser', 'creep', { col: 1, row: 1 }, {
      race: 'creep',
      hp: 8,
      nestId: 'nest-wo',
      wildRole: 'patrol',
    });
    const subState = makeTestState({
      map: castleMap,
      units: [rexxarReady, wildTroll, wildOgre, enemyOrc],
      nests: [
        { id: 'nest-ft', family: 'troll', center: { col: 2, row: 1 }, level: 1, nextUpgradeTurn: 10, nextSpawnTurn: 10, alive: true, nestKind: 'wild' },
        { id: 'nest-wo', family: 'ogre', center: { col: 0, row: 1 }, level: 1, nextUpgradeTurn: 10, nextSpawnTurn: 10, alive: true, nestKind: 'wild' },
      ],
    });
    // Rexxar has Ogre bloodline: CANNOT subjugate Forest Troll (Troll-only), CAN subjugate Wild Ogre!
    expect(canSubjugateCreep(subState, rexxarReady, wildTroll)).toBe(false);
    expect(canSubjugateCreep(subState, rexxarReady, wildOgre)).toBe(true);
    const subRes = subjugateCreep(subState, 'p-rex', 'creep-wo', createFixedRng([0.01, 0.01, 0.01]));
    expect(subRes.subjugated).toBe(true);
    expect(subRes.state.log[0]).toContain('決鬥招降勝出');
  });

  it('supports waitUnit skip action with Undo and cold damage resistance calculation', () => {
    const map = createMapFromAscii(['GGGG', 'GGGG']);
    const unit = createGameUnit('p1', 'dragonkin-wyrmguard', 'player', { col: 0, row: 0 });
    const coldTarget = createGameUnit('e1', 'hero-nightborne', 'enemy', { col: 1, row: 0 });
    const baseState = makeTestState({
      map,
      units: [unit, coldTarget],
    });

    // Cold damage respects cold resistance (hero-nightborne has 20% cold resistance)
    const frostBreath = unit.weapons.find((w) => w.type === 'cold')!;
    expect(frostBreath).toBeDefined();
    const coldPred = predictCombat({
      attacker: unit,
      defender: coldTarget,
      attackerWeapon: frostBreath,
      attackerDefense: 40,
      defenderDefense: 40,
      timeOfDay: 'dawn',
    });
    expect(coldPred.attacker.targetResistance).toBe(20);
    expect(coldPred.attacker.damagePerStrike).toBe(Math.round(frostBreath.damage * 0.8));

    // waitUnit marks active unit as finished and can be undone
    const history0 = createHistoryState(baseState);
    const waited = waitUnit(baseState, 'p1');
    expect(waited.units.find((u) => u.id === 'p1')?.hasAttacked).toBe(true);
    expect(waited.units.find((u) => u.id === 'p1')?.movesLeft).toBe(0);

    const history1 = commitState(history0, waited);
    const reverted = undoLastAction(history1);
    expect(reverted.present.units.find((u) => u.id === 'p1')?.hasAttacked).toBe(false);
    expect(reverted.present.units.find((u) => u.id === 'p1')?.movesLeft).toBe(unit.maxMoves);
  });

  it('applies Ancient Shrine (+4 HP turn heal and +15% combat damage) and Desert/Snow racial terrain affinities', () => {
    const map = createMapFromAscii([
      'AGDS',
      'GGGG',
    ]);
    const warriorOnShrine = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }, {
      hp: 20,
      alignment: 'neutral',
    });
    const enemyOnGrass = createGameUnit('e1', 'warrior', 'enemy', { col: 1, row: 0 }, {
      hp: 38,
      alignment: 'neutral',
    });

    // Shrine bonus detection & combat prediction
    expect(getShrineBonus(map, { col: 0, row: 0 })).toBe(SHRINE_COMBAT_BONUS);
    expect(getShrineBonus(map, { col: 1, row: 0 })).toBe(0);

    const predNoShrine = predictCombat({
      attacker: warriorOnShrine,
      defender: enemyOnGrass,
      attackerWeapon: warriorOnShrine.weapons[0],
      attackerDefense: 55,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerShrineBonus: 0,
    });
    const predOnShrine = predictCombat({
      attacker: warriorOnShrine,
      defender: enemyOnGrass,
      attackerWeapon: warriorOnShrine.weapons[0],
      attackerDefense: 55,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerShrineBonus: getShrineBonus(map, warriorOnShrine.position),
    });
    expect(predOnShrine.attacker.shrineBonus).toBe(15);
    expect(predOnShrine.attacker.damagePerStrike).toBeGreaterThan(predNoShrine.attacker.damagePerStrike);

    // Shrine turn heal (+4 HP) at start of player turn
    let state = makeTestState({
      map,
      units: [warriorOnShrine, enemyOnGrass],
      activeFaction: 'enemy',
      timeOfDay: 'dawn',
    });
    state = endTurn(state);
    expect(state.units.find((u) => u.id === 'p1')?.hp).toBe(24);

    // Racial affinities on Desert (D: col 2) and Snow (S: col 3)
    expect(getUnitMoveCost(map, { col: 2, row: 0 }, 'human')).toBe(2);
    expect(getUnitMoveCost(map, { col: 2, row: 0 }, 'goblin')).toBe(1);
    expect(getUnitMoveCost(map, { col: 2, row: 0 }, 'earthen')).toBe(1);
    expect(getUnitMoveCost(map, { col: 3, row: 0 }, 'human')).toBe(2);
    expect(getUnitMoveCost(map, { col: 3, row: 0 }, 'dwarf')).toBe(1);
    expect(getUnitMoveCost(map, { col: 3, row: 0 }, 'draenei')).toBe(1);
  });

  it('enforces friendliness diplomacy (-100..+100), irreconcilable feud (-100), and Goblin Kodo Caravan castle trading', () => {
    // 1. Default camp friendliness ranges:
    //    Alliance <-> Alliance: 0..50
    //    Horde <-> Horde: 0..50
    //    Alliance <-> Horde: <= -50 (down to -100 irreconcilable feud)
    //    Neutral <-> any other playable race: 0
    const allianceRaces = getFactionsByCamp('alliance').map((f) => f.raceId);
    const hordeRaces = getFactionsByCamp('horde').map((f) => f.raceId);
    const neutralRaces = getFactionsByCamp('neutral').map((f) => f.raceId);
    for (const a of allianceRaces) {
      for (const b of allianceRaces) {
        const rel = getDefaultRacialFriendliness(a, b);
        expect(rel).toBeGreaterThanOrEqual(0);
        expect(rel).toBeLessThanOrEqual(50);
      }
    }
    for (const a of hordeRaces) {
      for (const b of hordeRaces) {
        const rel = getDefaultRacialFriendliness(a, b);
        expect(rel).toBeGreaterThanOrEqual(0);
        expect(rel).toBeLessThanOrEqual(50);
      }
    }
    for (const a of allianceRaces) {
      for (const h of hordeRaces) {
        const rel = getDefaultRacialFriendliness(a, h);
        expect(rel).toBeLessThanOrEqual(-50);
        expect(rel).toBeGreaterThanOrEqual(-100);
      }
    }
    for (const n of neutralRaces) {
      for (const other of FACTION_PRESET_IDS) {
        if (n === other) continue;
        expect(getDefaultRacialFriendliness(n, other)).toBe(0);
      }
    }

    // 2. -100 is an irreconcilable feud: cannot be improved via adjustRacialFriendliness
    expect(isIrreconcilableFeud(getDefaultRacialFriendliness('worgen', 'undead'))).toBe(true);
    const feudAttempt = adjustRacialFriendliness({}, 'worgen', 'undead', 25, true);
    expect(feudAttempt.blockedByFeud).toBe(true);
    expect(feudAttempt.nextValue).toBe(IRRECONCILABLE_FEUD);

    // 3. Friendliness < 0 blocks direct trade -> Caravan pays gold to mediate -> killing target's sworn enemy raises friendliness -> unlocks trade!
    // BOTH Goblin enterprises (Neutral Steamwheedle `goblin` & Horde Bilgewater `bilgewater-goblin`) can produce `kodo-caravan` in their own castles;
    // Steamwheedle (`goblin`) now also owns goblin-sapper, goblin-engineer, goblin-zeppelin directly as a Neutral race!
    expect(FACTION_PRESETS.goblin.recruitIds).toContain('kodo-caravan');
    expect(FACTION_PRESETS.goblin.recruitIds).toContain('goblin-sapper');
    expect(FACTION_PRESETS.goblin.recruitIds).toContain('goblin-engineer');
    expect(FACTION_PRESETS.goblin.recruitIds).toContain('goblin-zeppelin');
    expect(FACTION_PRESETS['bilgewater-goblin'].recruitIds).toEqual(
      FACTION_PRESETS.goblin.recruitIds,
    );
    expect(FACTION_PRESETS['bilgewater-goblin'].starterIds).toEqual(
      FACTION_PRESETS.goblin.starterIds,
    );
    expect(FACTION_PRESETS.gnome.recruitIds).not.toContain('kodo-caravan');
    expect(FACTION_PRESETS.human.recruitIds).not.toContain('kodo-caravan');
    expect(FACTION_PRESETS.orc.recruitIds).not.toContain('kodo-caravan');

    const tradeMap = createMapFromAscii([
      'CGGGGGGC',
      'GGGGGGGG',
    ]);
    const homeCastle = { col: 0, row: 0 };
    const partnerCastle = { col: 7, row: 0 };
    const goblinCaravan = {
      ...createGameUnit('p-caravan', 'kodo-caravan', 'player', { col: 6, row: 0 }, {
        race: 'bilgewater-goblin',
      }),
      caravanOrigin: homeCastle,
    };
    const goblinFighter = createGameUnit('p-fighter', 'warrior', 'player', { col: 2, row: 1 }, {
      race: 'bilgewater-goblin',
    });
    const humanGuard = createGameUnit('e-guard', 'warrior', 'enemy', { col: 7, row: 1 }, {
      race: 'human',
    });
    const undeadSwornEnemy = createGameUnit('s3-undead', 'warrior', 'side3', { col: 3, row: 1 }, {
      race: 'undead',
      hp: 4,
    });

    const hostileTradeState = makeTestState({
      map: tradeMap,
      activeSides: ['player', 'enemy', 'side3'],
      units: [goblinCaravan, goblinFighter, humanGuard, undeadSwornEnemy],
      factions: {
        ...DEFAULT_FACTION_MATCHUP,
        player: 'bilgewater-goblin',
        enemy: 'human',
        side3: 'undead',
      },
      castleOwners: {
        [hexKey(homeCastle)]: 'player',
        [hexKey(partnerCastle)]: 'enemy',
      },
      gold: createGoldMap({ player: 30, enemy: 20, side3: 20 }),
      racialHatred: {
        'bilgewater-goblin->human': -15,
        'human->bilgewater-goblin': -15,
      },
    });

    // bilgewater-goblin <-> human set to -15 (< 0): direct trade MUST fail, mediation MUST be offered!
    const relBefore = getRacialFriendliness(
      'bilgewater-goblin',
      'human',
      hostileTradeState.racialHatred,
    );
    expect(relBefore).toBeLessThan(0);
    const hostileOpts = getCaravanTradeOptions(hostileTradeState, goblinCaravan);
    expect(hostileOpts).toHaveLength(1);
    expect(hostileOpts[0].canTrade).toBe(false);
    expect(hostileOpts[0].blockedByHostility).toBe(true);
    expect(hostileOpts[0].canMediate).toBe(true);
    expect(hostileOpts[0].mediationFeudRaces).toContain('undead');

    const blockedDirect = tradeWithCastle(hostileTradeState, 'p-caravan', partnerCastle);
    expect(blockedDirect.traded).toBe(false);
    expect(blockedDirect.error).toContain('友好度低於 0');

    // Pay 12G to mediate with Human (Human receives +6G goodwill gold)
    const medRes = mediateWithCastle(hostileTradeState, 'p-caravan', partnerCastle);
    expect(medRes.mediated).toBe(true);
    expect(medRes.pact?.feudRaces).toContain('undead');
    expect(medRes.state.gold.player).toBe(30 - CARAVAN_MEDIATION_COST);
    expect(medRes.state.gold.enemy).toBe(20 + CARAVAN_MEDIATION_PARTNER_GOLD);

    // Bilgewater kills Human's sworn enemy (undead) -> friendliness jumps +20 (-15 -> +5 >= 0) and pact completes!
    const killFeudRes = attackUnit(
      medRes.state,
      'p-fighter',
      's3-undead',
      goblinFighter.weapons[0].id,
      createFixedRng([0.01]),
    );
    expect(killFeudRes.resolution?.defenderKilled).toBe(true);
    const relAfterFeudKill = getRacialFriendliness(
      'bilgewater-goblin',
      'human',
      killFeudRes.state.racialHatred,
    );
    expect(relAfterFeudKill).toBe(relBefore + MEDIATION_FEUD_KILL_FRIENDLINESS_GAIN);
    expect(relAfterFeudKill).toBeGreaterThanOrEqual(0);
    expect(killFeudRes.state.mediationPacts ?? []).toHaveLength(0);

    // Next player turn: friendliness >= 0 now unlocks direct caravan trade!
    const nextTurnState = endTurn(endTurn(killFeudRes.state));
    const readyCaravan = nextTurnState.units.find((u) => u.id === 'p-caravan')!;
    const unlockedOpts = getCaravanTradeOptions(nextTurnState, readyCaravan);
    expect(unlockedOpts).toHaveLength(1);
    expect(unlockedOpts[0].canTrade).toBe(true);

    const goldBeforeTrade = nextTurnState.gold.player;
    const enemyGoldBeforeTrade = nextTurnState.gold.enemy;
    const traded = tradeWithCastle(nextTurnState, 'p-caravan', partnerCastle);
    expect(traded.traded).toBe(true);
    expect(traded.state.gold.player).toBe(goldBeforeTrade + traded.goldEarned);
    expect(traded.state.gold.enemy).toBe(enemyGoldBeforeTrade + traded.partnerGoldEarned);
    expect(
      getRacialFriendliness('bilgewater-goblin', 'human', traded.state.racialHatred),
    ).toBe(relAfterFeudKill + 15);

    // 4. Irreconcilable feud (-100) castle rejects BOTH trade AND mediation!
    const feudCaravan = {
      ...createGameUnit('p-feud-caravan', 'kodo-caravan', 'player', { col: 6, row: 0 }, {
        race: 'worgen',
      }),
      caravanOrigin: homeCastle,
    };
    const feudState = makeTestState({
      map: tradeMap,
      units: [feudCaravan, humanGuard],
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'worgen', enemy: 'undead' },
      castleOwners: {
        [hexKey(homeCastle)]: 'player',
        [hexKey(partnerCastle)]: 'enemy',
      },
      gold: createGoldMap({ player: 30, enemy: 20 }),
    });
    const feudOpts = getCaravanTradeOptions(feudState, feudCaravan);
    expect(feudOpts).toHaveLength(1);
    expect(feudOpts[0].blockedByFeud).toBe(true);
    expect(feudOpts[0].canMediate).toBe(false);
    expect(tradeWithCastle(feudState, 'p-feud-caravan', partnerCastle).traded).toBe(false);
    expect(mediateWithCastle(feudState, 'p-feud-caravan', partnerCastle).mediated).toBe(false);

    // 5. Peaceful factions (friendliness >= 0) adjacent to Neutral Steamwheedle (`goblin`) or Horde Bilgewater (`bilgewater-goblin`) castle can commission a Kodo Caravan (18G -> +8G commission):
    //    - Alliance (`human`) CAN commission at Neutral Steamwheedle (`goblin`, friendliness 0), CANNOT at Horde Bilgewater (`bilgewater-goblin`, hostile < 0)!
    //    - Horde (`orc`) & Neutral (`pandaren`) CAN commission at BOTH Steamwheedle and Bilgewater!
    const humanNearGoblin = createGameUnit('p-hum', 'warrior', 'player', { col: 6, row: 0 }, {
      race: 'human',
    });
    const steamwheedleKeeper = createGameUnit('e-gob', 'warrior', 'enemy', { col: 7, row: 1 }, {
      race: 'goblin',
    });
    const allianceAtSteamwheedle = makeTestState({
      map: tradeMap,
      units: [humanNearGoblin, steamwheedleKeeper],
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'goblin' },
      castleOwners: {
        [hexKey(homeCastle)]: 'player',
        [hexKey(partnerCastle)]: 'enemy',
      },
      gold: createGoldMap({ player: 30, enemy: 10 }),
    });

    expect(getAccessibleGoblinCaravanCastles(allianceAtSteamwheedle, 'player')).toHaveLength(1);
    const allyComm = recruitCaravanAtGoblinCastle(allianceAtSteamwheedle, partnerCastle);
    expect(allyComm.recruitedUnit?.isCaravan).toBe(true);
    expect(allyComm.state.gold.player).toBe(30 - HORDE_GOBLIN_CASTLE_CARAVAN_COST);
    expect(allyComm.state.gold.enemy).toBe(10 + GOBLIN_CASTLE_CARAVAN_COMMISSION);
    expect(getRacialFriendliness('human', 'goblin', allyComm.state.racialHatred)).toBe(5);

    // Alliance adjacent to Horde Bilgewater (`bilgewater-goblin`, friendliness < 0) is rejected!
    const allianceAtBilgewater: GameState = {
      ...allianceAtSteamwheedle,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'bilgewater-goblin' },
    };
    expect(getAccessibleGoblinCaravanCastles(allianceAtBilgewater, 'player')).toHaveLength(0);

    // Horde (`orc`) adjacent to Horde Bilgewater (`bilgewater-goblin`, friendly +40) CAN commission!
    const hordeAtBilgewater: GameState = {
      ...allianceAtBilgewater,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'orc', enemy: 'bilgewater-goblin' },
      units: [
        createGameUnit('p-orc', 'warrior', 'player', { col: 6, row: 0 }, { race: 'orc' }),
        steamwheedleKeeper,
      ],
    };
    expect(getAccessibleGoblinCaravanCastles(hordeAtBilgewater, 'player')).toHaveLength(1);
    const hordeComm = recruitCaravanAtGoblinCastle(hordeAtBilgewater, partnerCastle);
    expect(hordeComm.recruitedUnit?.isCaravan).toBe(true);
    expect(hordeComm.state.gold.enemy).toBe(10 + GOBLIN_CASTLE_CARAVAN_COMMISSION);
  });

  it('restricts hybrid heroes to bloodline races and supports Envoy Non-Aggression (>=50) & Mutual Defense (100) treaties', () => {
    const map = createMapFromAscii([
      'CGGG',
      'GGGG',
      'GGGC',
    ]);
    // 1. 混血英雄限有血緣種族召喚：人類不可召喚雷克薩（獸人×食人魔），但可召喚阿拉托爾（人類×高等精靈）與外交使者
    const humanState = makeTestState({
      map,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'dwarf', side3: 'orc' },
      activeSides: ['player', 'enemy', 'side3'],
      castleOwners: { '0,0': 'player', '3,2': 'enemy' },
      gold: createGoldMap({ player: 120, enemy: 120, side3: 120 }),
      units: [
        createGameUnit('p-w', 'warrior', 'player', { col: 1, row: 0 }, { race: 'human' }),
        createGameUnit('e-w', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'dwarf' }),
        createGameUnit('s3-w', 'warrior', 'side3', { col: 2, row: 1 }, { race: 'orc' }),
      ],
    });

    expect(getRecruitableUnitIds(humanState, 'player')).not.toContain('hero-hybrid-rexxar');
    expect(getRecruitableUnitIds(humanState, 'player')).toContain('hero-hybrid-arator');
    expect(getRecruitableUnitIds(humanState, 'player')).toContain(ENVOY_TEMPLATE_ID);

    const deniedRexxar = recruitUnit(humanState, 'hero-hybrid-rexxar', { col: 0, row: 0 });
    expect(deniedRexxar.recruitedUnit).toBeNull();
    expect(deniedRexxar.error).toContain('無法召喚');

    // 召喚通用「外交使者」
    const recEnvoy = recruitUnit(humanState, ENVOY_TEMPLATE_ID, { col: 0, row: 0 });
    expect(recEnvoy.recruitedUnit?.isEnvoy).toBe(true);
    expect(recEnvoy.recruitedUnit?.race).toBe('human');

    // 2. 使者條約測試：人類與矮人設為友好度 +60（>= 50，未滿 100）
    const state: GameState = {
      ...recEnvoy.state,
      units: recEnvoy.state.units.map((u) =>
        u.id === recEnvoy.recruitedUnit!.id ? { ...u, hasAttacked: false, movesLeft: u.maxMoves } : u,
      ),
      racialHatred: adjustRacialFriendliness(
        undefined,
        'human',
        'dwarf',
        60 - getRacialFriendliness('human', 'dwarf'),
      ).map,
    };
    const envoyId = recEnvoy.recruitedUnit!.id;

    const optsAt60 = getEnvoyTreatyOptions(state, envoyId);
    const dwarfOpt60 = optsAt60.find((o) => o.targetFaction === 'enemy')!;
    expect(dwarfOpt60.friendliness).toBe(60);
    expect(dwarfOpt60.canSignNonAggression).toBe(true);
    expect(dwarfOpt60.canSignMutualDefense).toBe(false);

    // 友好度 60 不可簽訂互相安保條約（需 100）
    const failMdp = signOrCancelTreaty(state, envoyId, 'enemy', 'mutual_defense', 'sign');
    expect(failMdp.ok).toBe(false);

    // 簽訂互不侵犯條約成功 -> 雙方無法互相攻擊
    const napRes = signOrCancelTreaty(state, envoyId, 'enemy', 'non_aggression', 'sign');
    expect(napRes.ok).toBe(true);
    expect(hasNonAggressionTreaty(napRes.state, 'player', 'enemy')).toBe(true);

    const blockedAttack = attackUnit(napRes.state, 'p-w', 'e-w', 'sword', createFixedRng([0.01]));
    expect(blockedAttack.resolution).toBeNull();

    // 取消互不侵犯條約 -> 恢復可攻擊
    const resetEnvoyNap: GameState = {
      ...napRes.state,
      units: napRes.state.units.map((u) => (u.id === envoyId ? { ...u, hasAttacked: false } : u)),
    };
    const cancelNap = signOrCancelTreaty(resetEnvoyNap, envoyId, 'enemy', 'non_aggression', 'cancel');
    expect(cancelNap.ok).toBe(true);
    expect(hasNonAggressionTreaty(cancelNap.state, 'player', 'enemy')).toBe(false);

    // 3. 友好度達 100 -> 可簽訂互相安保條約；當第三方 (side3) 攻擊盟友 (enemy) 時觸發安保宣戰
    const stateAt100: GameState = {
      ...cancelNap.state,
      units: cancelNap.state.units.map((u) => (u.id === envoyId ? { ...u, hasAttacked: false } : u)),
      racialHatred: adjustRacialFriendliness(
        adjustRacialFriendliness(cancelNap.state.racialHatred, 'human', 'dwarf', 40).map,
        'human',
        'orc',
        10 - getRacialFriendliness('human', 'orc', cancelNap.state.racialHatred),
      ).map,
    };
    const mdpRes = signOrCancelTreaty(stateAt100, envoyId, 'enemy', 'mutual_defense', 'sign');
    expect(mdpRes.ok).toBe(true);
    expect(hasMutualDefenseTreaty(mdpRes.state, 'player', 'enemy')).toBe(true);
    expect(hasNonAggressionTreaty(mdpRes.state, 'player', 'enemy')).toBe(true);

    // 第三方 side3（獸人）攻擊 enemy（矮人），原本與獸人友好度 +10 的 player（人類）觸發互相安保條約轉為敵對！
    const side3Turn: GameState = { ...mdpRes.state, activeFaction: 'side3' };
    const attackByThird = attackUnit(side3Turn, 's3-w', 'e-w', 'axe', createFixedRng([0.01]));
    expect(attackByThird.resolution).not.toBeNull();
    expect(getRacialFriendliness('human', 'orc', attackByThird.state.racialHatred)).toBeLessThan(0);

    // 可由使者取消互相安保條約
    const backToPlayer: GameState = {
      ...attackByThird.state,
      activeFaction: 'player',
      units: attackByThird.state.units.map((u) =>
        u.id === envoyId ? { ...u, hasAttacked: false } : u,
      ),
    };
    const cancelMdp = signOrCancelTreaty(backToPlayer, envoyId, 'enemy', 'mutual_defense', 'cancel');
    expect(cancelMdp.ok).toBe(true);
    expect(hasMutualDefenseTreaty(cancelMdp.state, 'player', 'enemy')).toBe(false);
  });

  it('removes hero Gobrou from templates, recruit pools, and hero quotas without affecting other heroes', () => {
    const map = createMapFromAscii([
      'CCGG',
      'GGGG',
      'GGCC',
    ]);
    expect(UNIT_TEMPLATES['hero-gobrou']).toBeUndefined();

    const goblinState = makeTestState({
      map,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'goblin', enemy: 'orc' },
      castleOwners: { '0,0': 'player', '1,0': 'player', '2,2': 'enemy', '3,2': 'enemy' },
      gold: createGoldMap({ player: 120, enemy: 120 }),
      units: [
        createGameUnit('p-init', 'goblin-sapper', 'player', { col: 0, row: 1 }),
        createGameUnit('e-o', 'warrior', 'enemy', { col: 2, row: 1 }),
      ],
    });
    expect(getRecruitableUnitIds(goblinState, 'player')).not.toContain('hero-gobrou');
    expect(canRecruitHero(goblinState, 'player', 'hero-gobrou').allowed).toBe(false);
    expect(recruitUnit(goblinState, 'hero-gobrou', { col: 0, row: 0 }).recruitedUnit).toBeNull();

    // Removing Gobrou does not affect recruiting faction heroes or other hero quotas
    const recGoblinHero = recruitUnit(goblinState, 'hero-goblin', { col: 0, row: 0 });
    expect(recGoblinHero.recruitedUnit?.typeId).toBe('hero-goblin');
    const counts = getSideHeroCounts(recGoblinHero.state, 'player');
    expect(counts.formalRacialHeroCount).toBe(1);
    expect(counts.extraHeroCount).toBe(0);
  });

  it('allows reviving fallen heroes at a friendly castle for gold while preserving level and skills', () => {
    const map = createMapFromAscii([
      'CGGG',
      'GGGG',
      'GGGC',
    ]);
    const fallenHeroBase = createGameUnit('p-hero', 'hero-goblin', 'player', { col: 1, row: 0 }, {
      level: 4,
      hp: 1,
    });
    const poweredHero = {
      ...fallenHeroBase,
      maxHp: 56,
      abilities: ['cures' as const],
      flying: true,
      stackedSkills: ['【專精】淨化 +3', '【專精】飛行'],
    };
    const state = makeTestState({
      map,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'goblin', enemy: 'orc' },
      castleOwners: { '0,0': 'player', '3,2': 'enemy' },
      gold: createGoldMap({ player: 100, enemy: 100 }),
      activeFaction: 'enemy',
      units: [
        createGameUnit('p-guard', 'warrior', 'player', { col: 0, row: 1 }),
        poweredHero,
        createGameUnit('e-killer', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc' }),
      ],
    });

    const killRes = attackUnit(state, 'e-killer', 'p-hero', 'greatsword', createFixedRng([0.01]));
    expect(killRes.resolution?.defenderKilled).toBe(true);

    const playerTurn: GameState = { ...killRes.state, activeFaction: 'player' };
    const revivable = getRevivableHeroes(playerTurn, 'player');
    expect(revivable).toHaveLength(1);
    expect(revivable[0].unit.typeId).toBe('hero-goblin');
    expect(revivable[0].unit.level).toBe(4);

    const expectedCost = getHeroReviveCost(revivable[0].unit, 'goblin');
    expect(expectedCost).toBeGreaterThan(0);

    const reviveRes = reviveHero(playerTurn, revivable[0].unit.id, { col: 0, row: 0 });
    expect(reviveRes.revivedUnit).not.toBeNull();
    expect(reviveRes.costPaid).toBe(expectedCost);
    expect(reviveRes.state.gold.player).toBe(100 - expectedCost);
    expect(reviveRes.revivedUnit?.hp).toBe(56);
    expect(reviveRes.revivedUnit?.level).toBe(4);
    expect(reviveRes.revivedUnit?.flying).toBe(true);
    expect(reviveRes.revivedUnit?.abilities).toContain('cures');
    expect(reviveRes.revivedUnit?.stackedSkills).toEqual(['【專精】淨化 +3', '【專精】飛行']);

    expect(getRevivableHeroes(reviveRes.state, 'player')).toHaveLength(0);
  });

  it('balances Northrend Tundra with 4 symmetric towns/villages/lairs (>=12 spacing) and assigns 1 basic + 1 elite creep per lair', () => {
    const map = createMapFromPreset('northrend-tundra');
    expect(getMinBuildingDistance(map)).toBeGreaterThanOrEqual(MIN_BUILDING_SPACING);

    let towns = 0;
    let villages = 0;
    let lairs = 0;
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const tid = map.tiles[r][c];
        if (tid === 'town') towns++;
        if (tid === 'village') villages++;
        if (tid === 'lair') lairs++;
      }
    }
    expect(towns).toBe(4);
    expect(villages).toBe(4);
    expect(lairs).toBe(4);

    // 4 座巢穴各自指派不同野怪種族，並僅孵化所屬種族之一般野怪與菁英野怪
    const state = createInitialSkirmishState(77, 'northrend-tundra', undefined, 4);
    const lairCoords = getLairCoords(state.map);
    expect(lairCoords).toHaveLength(4);
    const assignedIds = new Set(lairCoords.map((coord) => getLairSpecies(state, coord).id));
    expect(assignedIds.size).toBe(4);

    // 執行第 2 回合孵化：每座巢穴僅產出自身專屬的 Lv1 一般野怪
    const afterTurn2 = runCreepPhase({ ...state, turn: 2 });
    const spawnedCreeps = afterTurn2.units.filter(
      (u) => u.faction === 'creep' && u.homeLair !== undefined,
    );
    expect(spawnedCreeps.length).toBeGreaterThanOrEqual(4);
    for (const creep of spawnedCreeps) {
      const spec = getLairSpecies(afterTurn2, creep.homeLair!);
      expect([spec.basicTemplateId, spec.eliteTemplateId]).toContain(creep.typeId);
    }
  });

  it('gives Envoy the recruiting race/name, scales Mercenary Camp patrol & guard limits over turns, and supports Mercenary Camp trading & treaties', () => {
    const map = createMapFromAscii([
      'CGGGGGM',
      'GGGGGGG',
      'GGGGGGC',
    ]);
    // 1. 獸人召喚使者：種族為 orc、名稱為「獸人使者」、陣營傾向 chaotic（不固定為人類）
    const orcState = makeTestState({
      map,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'orc', enemy: 'human' },
      castleOwners: { '0,0': 'player', '6,2': 'enemy' },
      gold: createGoldMap({ player: 120, enemy: 120 }),
      mercHatred: { player: 30, enemy: 0 },
      units: [
        createGameUnit('p-caravan', 'kodo-caravan', 'player', { col: 5, row: 0 }, { race: 'orc' }),
        createGameUnit('e-w', 'warrior', 'enemy', { col: 5, row: 1 }, { race: 'human' }),
        createGameUnit('m-guard', 'merc-centaur-raider', 'creep', { col: 6, row: 1 }, {
          homeMercCamp: { col: 6, row: 0 },
        }),
      ],
    });
    const recOrcEnvoy = recruitUnit(orcState, ENVOY_TEMPLATE_ID, { col: 0, row: 0 });
    expect(recOrcEnvoy.recruitedUnit?.race).toBe('orc');
    expect(recOrcEnvoy.recruitedUnit?.name).toBe('獸人使者');
    expect(recOrcEnvoy.recruitedUnit?.alignment).toBe('chaotic');

    // 2. 傭兵營地隨回合增加巡邏範圍與巡邏隊人數
    expect(getMercCampPatrolRadius(1)).toBe(2);
    expect(getMercCampPatrolRadius(6)).toBe(3);
    expect(getMercCampPatrolRadius(16)).toBe(5);
    expect(getMaxGuardsForMercCamp('nomad', 1)).toBe(2);
    expect(getMaxGuardsForMercCamp('nomad', 6)).toBe(3);
    expect(getMaxGuardsForMercCamp('nomad', 16)).toBe(5);
    expect(getMaxGuardsForMercCamp('dragonflight', 1)).toBe(1);
    expect(getMaxGuardsForMercCamp('dragonflight', 11)).toBe(2);

    // 3. 科多獸商隊與中立傭兵營地 (6,0) 貿易：賺取金幣並降低傭兵仇恨（30 -> 15）
    const caravanAtOrigin: GameState = {
      ...recOrcEnvoy.state,
      units: recOrcEnvoy.state.units.map((u) =>
        u.id === 'p-caravan' ? { ...u, caravanOrigin: { col: 0, row: 0 } } : u,
      ),
    };
    const mercTrade = tradeWithCastle(caravanAtOrigin, 'p-caravan', { col: 6, row: 0 });
    expect(mercTrade.traded).toBe(true);
    expect(mercTrade.goldEarned).toBeGreaterThan(0);
    expect(getMercHatred(mercTrade.state, 'player')).toBe(15);

    // 4. 外交使者與中立傭兵營地簽訂互不侵犯條約（友好 85 >= 50）-> 不可互相攻擊營地守衛
    const envoyId = recOrcEnvoy.recruitedUnit!.id;
    const readyEnvoy: GameState = {
      ...mercTrade.state,
      units: mercTrade.state.units.map((u) =>
        u.id === envoyId ? { ...u, hasAttacked: false, movesLeft: 7 } : u,
      ),
    };
    const napMerc = signOrCancelMercTreaty(readyEnvoy, envoyId, 'non_aggression', 'sign');
    expect(napMerc.ok).toBe(true);
    expect(hasMercNonAggressionTreaty(napMerc.state, 'player')).toBe(true);
    expect(isSiegeableBuilding(napMerc.state, { col: 6, row: 0 }, 'player')).toBe(false);

    // 友好 100（仇恨 0）可簽訂互相安保條約；當 enemy 攻擊 player 時，傭兵集團對 enemy 仇恨增加！
    const atZeroHatred: GameState = {
      ...napMerc.state,
      mercHatred: { player: 0, enemy: 0 },
      units: napMerc.state.units.map((u) =>
        u.id === envoyId ? { ...u, hasAttacked: false } : u,
      ),
    };
    const mdpMerc = signOrCancelMercTreaty(atZeroHatred, envoyId, 'mutual_defense', 'sign');
    expect(mdpMerc.ok).toBe(true);
    expect(hasMercMutualDefenseTreaty(mdpMerc.state, 'player')).toBe(true);

    const enemyTurn: GameState = {
      ...mdpMerc.state,
      activeFaction: 'enemy',
      units: mdpMerc.state.units.map((u) =>
        u.id === 'p-caravan' ? { ...u, hp: 40 } : u,
      ),
    };
    const enemyAttack = attackUnit(enemyTurn, 'e-w', 'p-caravan', 'greatsword', createFixedRng([0.01]));
    expect(enemyAttack.resolution).not.toBeNull();
    expect(getMercHatred(enemyAttack.state, 'enemy')).toBeGreaterThanOrEqual(25);
  });

  describe('Rexxar Beastmaster Split & Auto-Merge (獸王分身)', () => {
    it('scales companions to Rexxar level with 0 upkeep and spawns only what fits in radius 1-2', () => {
      const map = createMapFromAscii([
        'GGGGGGG',
        'GGGGGGG',
        'GGGGGGG',
        'GGGGGGG',
        'GGGGGGG',
      ]);
      const rexxar = createGameUnit('p-rexxar', 'hero-hybrid-rexxar', 'player', { col: 3, row: 2 }, {
        level: 5,
      });
      const enemy = createGameUnit('e-1', 'warrior', 'enemy', { col: 6, row: 4 }, { race: 'orc' });
      const state = makeTestState({ map, units: [rexxar, enemy] });

      const splitRes = splitRexxarCompanions(state, 'p-rexxar');
      expect(splitRes.error).toBeUndefined();
      expect(splitRes.spawnedUnits).toHaveLength(3);

      const misha = splitRes.state.units.find((u) => u.companionKey === 'misha')!;
      const huffer = splitRes.state.units.find((u) => u.companionKey === 'huffer')!;
      const leokk = splitRes.state.units.find((u) => u.companionKey === 'leokk')!;

      // Lv5 => levelBonus = 4: maxHp + 4*6, weapon damage + 4*1
      expect(misha.level).toBe(5);
      expect(misha.maxHp).toBe(34 + 4 * LEVEL_UP_HP_BONUS);
      expect(misha.hp).toBe(58);
      expect(misha.weapons[0].damage).toBe(8 + 4 * LEVEL_UP_DAMAGE_BONUS);
      expect(misha.upkeepPerTurn).toBe(0);
      expect(misha.summonerId).toBe('p-rexxar');

      expect(huffer.level).toBe(5);
      expect(huffer.maxHp).toBe(24 + 4 * LEVEL_UP_HP_BONUS);
      expect(huffer.weapons[0].damage).toBe(9 + 4 * LEVEL_UP_DAMAGE_BONUS);
      expect(huffer.abilities).toContain('skirmisher');
      expect(huffer.upkeepPerTurn).toBe(0);

      expect(leokk.level).toBe(5);
      expect(leokk.maxHp).toBe(22 + 4 * LEVEL_UP_HP_BONUS);
      expect(leokk.weapons[0].damage).toBe(6 + 4 * LEVEL_UP_DAMAGE_BONUS);
      expect(leokk.flying).toBe(true);
      expect(leokk.abilities).toContain('leadership');
      expect(leokk.upkeepPerTurn).toBe(0);

      // All spawned within radius 1-2
      for (const comp of [misha, huffer, leokk]) {
        const dist = hexDistance(rexxar.position, comp.position);
        expect(dist).toBeGreaterThanOrEqual(1);
        expect(dist).toBeLessThanOrEqual(2);
      }

      // Tight map with only 1 passable empty hex within radius 1-2 => spawns only 1 companion
      const tightMap = createMapFromAscii([
        'MMMMM',
        'MGGMM',
        'MMMMM',
      ]);
      const tightRexxar = createGameUnit('p-rexxar', 'hero-hybrid-rexxar', 'player', { col: 1, row: 1 }, {
        level: 3,
      });
      const tightEnemy = createGameUnit('e-1', 'warrior', 'enemy', { col: 4, row: 2 }, { race: 'orc' });
      const tightState = makeTestState({ map: tightMap, units: [tightRexxar, tightEnemy] });
      const tightSplit = splitRexxarCompanions(tightState, 'p-rexxar');
      // Only (2,1) is non-mountain ground (Misha fits), plus Leokk is flying so Leokk can land on mountain!
      // Verify at least 1 spawned and no duplicate hexes
      expect(tightSplit.spawnedUnits.length).toBeGreaterThanOrEqual(1);
      const uniqueCoords = new Set(tightSplit.spawnedUnits.map((u) => hexKey(u.position)));
      expect(uniqueCoords.size).toBe(tightSplit.spawnedUnits.length);
    });

    it('exerts no ZoC and cannot capture villages, towns, or castles', () => {
      const map = createMapFromAscii([
        'GGGGGGG',
        'GVTCGGG',
        'GGGGGGG',
      ]);
      const rexxar = createGameUnit('p-rexxar', 'hero-hybrid-rexxar', 'player', { col: 0, row: 0 }, {
        level: 5,
      });
      const misha = createGameUnit('p-misha', 'rexxar-misha', 'player', { col: 3, row: 0 }, {
        level: 5,
        summonerId: 'p-rexxar',
        companionKey: 'misha',
        movesLeft: 5,
      });
      const enemy = createGameUnit('e-runner', 'warrior', 'enemy', { col: 2, row: 0 }, {
        race: 'orc',
        movesLeft: 5,
      });
      const state = makeTestState({
        map,
        units: [rexxar, misha, enemy],
        castleOwners: {},
        villageOwners: {},
        buildingHp: {},
      });

      // Even though Misha is Lv5, it has summonerId so it exerts NO ZoC
      const enemyZoc = getEnemyZocHexes(state.units, 'enemy', map);
      expect(enemyZoc.has(hexKey({ col: 2, row: 0 }))).toBe(false);
      expect(enemyZoc.has(hexKey({ col: 4, row: 0 }))).toBe(false);

      const reach = computeReachableHexes(map, enemy, state.units);
      // Enemy at (2,0) can move past Misha at (3,0) to (4,1) without being stopped by ZoC at (3,1)
      expect(reach.reachable.get(hexKey({ col: 3, row: 1 }))?.stoppedByZoc).toBe(false);
      expect(reach.reachable.has(hexKey({ col: 4, row: 1 }))).toBe(true);

      // Misha moves onto unowned village (1,1), town (2,1), castle (3,1) => none captured
      // Keep hostile enemy at (0,2) (R2 from Rexxar at (0,0), away from Misha's path) so pack stays in combat
      const clearState: GameState = {
        ...state,
        units: state.units.map((u) =>
          u.id === 'e-runner' ? { ...u, position: { col: 0, row: 2 } } : u,
        ),
      };
      const moveCastle = moveUnit(clearState, 'p-misha', { col: 3, row: 1 });
      expect(moveCastle.moved).toBe(true);
      expect(moveCastle.capturedVillage).toBe(false);
      expect(moveCastle.state.castleOwners[hexKey({ col: 3, row: 1 })]).toBeUndefined();

      const moveTown = moveUnit(moveCastle.state, 'p-misha', { col: 2, row: 1 });
      expect(moveTown.moved).toBe(true);
      expect(moveTown.capturedVillage).toBe(false);
      expect(moveTown.state.villageOwners[hexKey({ col: 2, row: 1 })]).toBeUndefined();

      const moveVillage = moveUnit(moveTown.state, 'p-misha', { col: 1, row: 1 });
      expect(moveVillage.moved).toBe(true);
      expect(moveVillage.capturedVillage).toBe(false);
      expect(moveVillage.state.villageOwners[hexKey({ col: 1, row: 1 })]).toBeUndefined();
    });

    it('routes companion combat XP to Rexxar, stays split across turns while enemies are within R2, and auto-merges once out of combat', () => {
      const map = createMapFromAscii([
        'GGGGGGGG',
        'GGGGGGGG',
        'GGGGGGGG',
        'GGGGGGGG',
      ]);
      const rexxar = createGameUnit('p-rexxar', 'hero-hybrid-rexxar', 'player', { col: 1, row: 1 }, {
        level: 1,
        xp: 12,
        maxXp: 16,
      });
      const enemyTarget = createGameUnit('e-target', 'warrior', 'enemy', { col: 3, row: 1 }, {
        race: 'orc',
        hp: 5,
      });
      const enemyFar = createGameUnit('e-far', 'warrior', 'enemy', { col: 7, row: 3 }, {
        race: 'orc',
      });
      const state = makeTestState({ map, units: [rexxar, enemyTarget, enemyFar] });

      const splitRes = splitRexxarCompanions(state, 'p-rexxar');
      const misha = splitRes.state.units.find((u) => u.companionKey === 'misha')!;
      // Place Misha adjacent to enemyTarget at (2,1) for deterministic combat test
      const positioned: GameState = {
        ...splitRes.state,
        units: splitRes.state.units.map((u) =>
          u.id === misha.id ? { ...u, position: { col: 2, row: 1 } } : u,
        ),
      };

      // 1. With enemyTarget within R2, pack IS in combat -> waiting all units & ending turn keeps companions on the field across turns!
      expect(isRexxarPackInCombat(positioned, 'p-rexxar', 2)).toBe(true);
      const huffer = positioned.units.find((u) => u.companionKey === 'huffer')!;
      const leokk = positioned.units.find((u) => u.companionKey === 'leokk')!;
      let cur = waitUnit(positioned, misha.id);
      cur = waitUnit(cur, huffer.id);
      cur = waitUnit(cur, leokk.id);
      cur = waitUnit(cur, 'p-rexxar');
      expect(cur.units.filter((u) => u.summonerId === 'p-rexxar')).toHaveLength(3);

      // End player turn -> enemy turn -> back to player turn: companions stay on board AND refresh moves/action!
      cur = endTurn(cur); // enemy turn
      expect(cur.units.filter((u) => u.summonerId === 'p-rexxar')).toHaveLength(3);
      cur = endTurn(cur); // player turn 2
      const survivingCompanions = cur.units.filter((u) => u.summonerId === 'p-rexxar');
      expect(survivingCompanions).toHaveLength(3);
      for (const comp of survivingCompanions) {
        expect(comp.hasAttacked).toBe(false);
        expect(comp.hasMoved).toBe(false);
        expect(comp.movesLeft).toBe(comp.maxMoves);
      }

      // Manual recall works at any time even while in combat
      const manualRecall = recallRexxarCompanions(cur, 'p-rexxar');
      expect(manualRecall.units.some((u) => u.summonerId === 'p-rexxar')).toBe(false);

      // 2. Killing the last enemy within R2 routes XP to Rexxar (levels up to Lv2) AND immediately auto-merges!
      const atk = attackUnit(cur, misha.id, 'e-target', 'bear-claw', createFixedRng([0.01, 0.01]));
      expect(atk.resolution?.defenderKilled).toBe(true);
      const rexxarAfter = atk.state.units.find((u) => u.id === 'p-rexxar')!;
      expect(rexxarAfter.level).toBe(2);
      expect(atk.leveledUpUnitIds).toContain('p-rexxar');
      expect(isRexxarPackInCombat(atk.state, 'p-rexxar', 2)).toBe(false);
      expect(atk.state.units.some((u) => u.summonerId === 'p-rexxar')).toBe(false);

      // 3. Pulling away to R3+ from enemy immediately triggers auto-merge on moveUnit
      const disengageBase = makeTestState({
        map,
        units: [
          createGameUnit('p-rexxar', 'hero-hybrid-rexxar', 'player', { col: 2, row: 1 }),
          createGameUnit('p-misha', 'rexxar-misha', 'player', { col: 3, row: 1 }, {
            summonerId: 'p-rexxar',
            companionKey: 'misha',
            movesLeft: 5,
          }),
          createGameUnit('e-guard', 'warrior', 'enemy', { col: 5, row: 1 }, { race: 'orc' }),
        ],
      });
      // Currently Misha at (3,1) is distance 2 from e-guard at (5,1) -> in combat
      expect(isRexxarPackInCombat(disengageBase, 'p-rexxar', 2)).toBe(true);
      // Move Misha left to (1,1) -> now Rexxar (2,1) is R3 and Misha (1,1) is R4 from e-guard (5,1) -> out of combat -> auto-merges!
      const movedOut = moveUnit(disengageBase, 'p-misha', { col: 1, row: 1 });
      expect(movedOut.moved).toBe(true);
      expect(isRexxarPackInCombat(movedOut.state, 'p-rexxar', 2)).toBe(false);
      expect(movedOut.state.units.some((u) => u.summonerId === 'p-rexxar')).toBe(false);
    });

    it('applies 2-turn cooldown on companion death, removes companions when Rexxar dies, and supports save/load', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const rexxar = createGameUnit('p-rexxar', 'hero-hybrid-rexxar', 'player', { col: 0, row: 0 });
      const huffer = createGameUnit('p-huffer', 'rexxar-huffer', 'player', { col: 2, row: 1 }, {
        summonerId: 'p-rexxar',
        companionKey: 'huffer',
        hp: 1,
      });
      const misha = createGameUnit('p-misha', 'rexxar-misha', 'player', { col: 1, row: 0 }, {
        summonerId: 'p-rexxar',
        companionKey: 'misha',
      });
      const strongEnemy = createGameUnit('e-boss', 'warrior', 'enemy', { col: 3, row: 1 }, {
        race: 'orc',
        hp: 80,
        maxHp: 80,
      });
      const state = makeTestState({ map, units: [rexxar, huffer, misha, strongEnemy] });

      // Huffer attacks strongEnemy and dies to counterattack (miss attacker strikes, hit defender strikes)
      const atkDeath = attackUnit(
        state,
        'p-huffer',
        'e-boss',
        'boar-tusk',
        createFixedRng([0.99, 0.01, 0.99, 0.01]),
      );
      expect(atkDeath.resolution?.attackerKilled).toBe(true);
      const rexxarAfterDeath = atkDeath.state.units.find((u) => u.id === 'p-rexxar')!;
      expect(rexxarAfterDeath.companionCooldowns?.huffer).toBe(REXXAR_COMPANION_COOLDOWN_TURNS);

      // Save & Load round-trip preserves summonerId, companionKey, companionCooldowns
      const serialized = serializeGameSave(atkDeath.state, false);
      const parsed = parseGameSave(serialized);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const loadedRexxar = parsed.payload.state.units.find((u) => u.id === 'p-rexxar')!;
        const loadedMisha = parsed.payload.state.units.find((u) => u.id === 'p-misha')!;
        expect(loadedRexxar.companionCooldowns?.huffer).toBe(2);
        expect(loadedMisha.summonerId).toBe('p-rexxar');
        expect(loadedMisha.companionKey).toBe('misha');
      }

      // Legacy v1 save without new companion fields still parses cleanly
      const legacyPayload = JSON.parse(
        serializeGameSave(
          {
            ...state,
            units: [
              createGameUnit('p-legacy', 'warrior', 'player', { col: 0, row: 0 }),
              strongEnemy,
            ],
          },
          false,
        ),
      );
      const legacyParsed = parseGameSave(JSON.stringify(legacyPayload));
      expect(legacyParsed.ok).toBe(true);

      // Recall remaining companions, end player turn + enemy turn -> cooldown decrements 2 -> 1
      let cycle = recallRexxarCompanions(atkDeath.state, 'p-rexxar');
      cycle = endTurn(cycle); // enemy turn
      cycle = endTurn(cycle); // player turn 2: cooldown 2 -> 1
      expect(cycle.units.find((u) => u.id === 'p-rexxar')?.companionCooldowns?.huffer).toBe(1);

      // Splitting while huffer is on cooldown spawns only misha & leokk (2 companions)
      const splitOnCd = splitRexxarCompanions(cycle, 'p-rexxar');
      expect(splitOnCd.spawnedUnits.map((u) => u.companionKey)).toEqual(['misha', 'leokk']);

      // Another full turn -> cooldown 1 -> cleared (undefined), all 3 can spawn again
      cycle = recallRexxarCompanions(splitOnCd.state, 'p-rexxar');
      cycle = endTurn(cycle); // enemy turn
      cycle = endTurn(cycle); // player turn 3: cooldown cleared
      expect(cycle.units.find((u) => u.id === 'p-rexxar')?.companionCooldowns).toBeUndefined();
      const splitUnlocked = splitRexxarCompanions(cycle, 'p-rexxar');
      expect(splitUnlocked.spawnedUnits).toHaveLength(3);

      // When Rexxar dies, all active companions are immediately removed
      const rexxarDoomedState: GameState = {
        ...state,
        activeFaction: 'enemy',
        units: [
          { ...rexxar, position: { col: 2, row: 1 }, hp: 1 },
          { ...misha, position: { col: 0, row: 0 } },
          { ...huffer, position: { col: 0, row: 1 }, hp: 24 },
          strongEnemy,
        ],
      };
      const killRexxar = attackUnit(
        rexxarDoomedState,
        'e-boss',
        'p-rexxar',
        'greatsword',
        createFixedRng([0.01, 0.01]),
      );
      expect(killRexxar.resolution?.defenderKilled).toBe(true);
      expect(killRexxar.state.units.some((u) => u.summonerId === 'p-rexxar')).toBe(false);
    });
  });

  describe('Prisoners, Defeated Takeover & Stealth Envoy Diplomacy (戰俘與潛行使者)', () => {
    const makePrisoner = (
      id: string,
      originalSide: 'player' | 'enemy' | 'side3',
      captorSide: 'player' | 'enemy' | 'side3',
      level = 2,
      baseCost = 20,
    ): PrisonerRecord => ({
      id,
      originalSide,
      captorSide,
      capturedTurn: 1,
      ransomCost: calculatePrisonerRansomCost(baseCost, level),
      unitSnapshot: {
        templateId: 'warrior',
        name: `戰俘-${id}`,
        race: originalSide === 'player' ? 'human' : originalSide === 'enemy' ? 'orc' : 'night-elf',
        level,
        xp: 5,
        maxXp: 24,
        maxHp: 40,
        maxMoves: 5,
        alignment: 'lawful',
        weapons: UNIT_TEMPLATES.warrior.weapons,
      },
    });

    it('dispatches stealth envoys at 0 population up to cap 2 and hides them from non-allies by default', () => {
      const map = createMapFromAscii([
        'CGGGGGG',
        'GGGGGGG',
        'GGGGGGC',
      ]);
      const p1 = makePrisoner('pr-1', 'enemy', 'player', 1, 15);
      const p2 = makePrisoner('pr-2', 'enemy', 'player', 2, 20);
      const p3 = makePrisoner('pr-3', 'enemy', 'player', 1, 15);
      const baseState = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        castleOwners: { '0,0': 'player', '6,2': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        prisoners: [p1, p2, p3],
        units: [
          createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 1 }),
          createGameUnit('e-w', 'warrior', 'enemy', { col: 5, row: 2 }, { race: 'orc' }),
        ],
      });

      expect(getSidePopulationUsed(baseState, 'player')).toBe(1);

      const d1 = dispatchEnvoy(baseState, 'player', {
        type: 'goodwill',
        targetSide: 'enemy',
        prisonerId: 'pr-1',
      });
      expect(d1.envoy).not.toBeNull();
      expect(d1.envoy?.isEnvoy).toBe(true);
      expect(d1.envoy?.stealth).toBe(true);
      expect(d1.envoy?.abilities).toContain('skirmisher');
      expect(d1.envoy?.maxMoves).toBe(6);
      expect(d1.state.gold.player).toBe(100 - ENVOY_DISPATCH_COST);
      expect(getSidePopulationUsed(d1.state, 'player')).toBe(1);

      // Visible to player, hidden from enemy
      expect(isUnitVisibleToSides(d1.state, d1.envoy!, ['player'])).toBe(true);
      expect(isUnitVisibleToSides(d1.state, d1.envoy!, ['enemy'])).toBe(false);

      const d2 = dispatchEnvoy(d1.state, 'player', {
        type: 'goodwill',
        targetSide: 'enemy',
        prisonerId: 'pr-2',
      });
      expect(d2.envoy).not.toBeNull();
      expect(getSidePopulationUsed(d2.state, 'player')).toBe(1);

      // 3rd envoy blocked by cap 2
      const d3 = dispatchEnvoy(d2.state, 'player', {
        type: 'goodwill',
        targetSide: 'enemy',
        prisonerId: 'pr-3',
      });
      expect(d3.envoy).toBeNull();
      expect(d3.error).toContain(String(MAX_ACTIVE_ENVOYS_PER_SIDE));

      // Save & load preserves prisoners, stealth, and envoyMission
      const parsed = parseGameSave(serializeGameSave(d2.state, false));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.payload.state.prisoners).toHaveLength(3);
        const loadedEnvoy = parsed.payload.state.units.find((u) => u.id === d1.envoy!.id)!;
        expect(loadedEnvoy.stealth).toBe(true);
        expect(loadedEnvoy.envoyMission?.type).toBe('goodwill');
      }
    });

    it('keeps stealth envoy hidden adjacent to normal enemies, reveals within 2 hexes of detectors, and re-stealths next turn after escaping', () => {
      const map = createMapFromAscii([
        'CGGGGGGG',
        'GGGGGGGG',
        'GGGGGGGC',
      ]);
      const p1 = makePrisoner('pr-1', 'enemy', 'player', 1, 15);
      const baseState = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        castleOwners: { '0,0': 'player', '7,2': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        prisoners: [p1],
        units: [
          createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 1 }),
          // Normal enemy warrior right next to envoy at (2,0)
          createGameUnit('e-grunt', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc' }),
          // Detector scout unit far away initially at (6,0)
          {
            ...createGameUnit('e-scout', 'warrior', 'enemy', { col: 6, row: 0 }, { race: 'orc', name: '狼騎斥候' }),
            maxMoves: 8,
            movesLeft: 8,
          },
        ],
      });

      const scout = baseState.units.find((u) => u.id === 'e-scout')!;
      const grunt = baseState.units.find((u) => u.id === 'e-grunt')!;
      expect(isDetectorUnit(scout)).toBe(true);
      expect(isDetectorUnit(grunt)).toBe(false);

      const dispatched = dispatchEnvoy(baseState, 'player', {
        type: 'goodwill',
        targetSide: 'enemy',
        prisonerId: 'pr-1',
      });
      const envoyId = dispatched.envoy!.id;

      // Move envoy to (1,0), adjacent (distance 1) to normal enemy e-grunt at (2,0)
      const placedNearGrunt: GameState = recalculateStealthDetection({
        ...dispatched.state,
        units: dispatched.state.units.map((u) =>
          u.id === envoyId ? { ...u, position: { col: 1, row: 0 } } : u,
        ),
      });
      const envoyNearGrunt = placedNearGrunt.units.find((u) => u.id === envoyId)!;
      expect(isUnitVisibleToSides(placedNearGrunt, envoyNearGrunt, ['enemy'])).toBe(false);

      // AI enemy cannot target hidden stealth envoy
      const enemyTurnHidden: GameState = { ...placedNearGrunt, activeFaction: 'enemy' };
      const gruntActHidden = chooseBestUnitAction(enemyTurnHidden, 'e-grunt');
      expect(
        gruntActHidden?.kind === 'move_and_attack' && gruntActHidden.targetId === envoyId,
      ).toBe(false);

      // Move detector scout within 2 hexes of envoy -> (3,0) is distance 2 from (1,0)
      const movedScout = moveUnit(enemyTurnHidden, 'e-scout', { col: 3, row: 0 });
      expect(movedScout.moved).toBe(true);
      const revealedEnvoy = movedScout.state.units.find((u) => u.id === envoyId)!;
      expect(revealedEnvoy.revealedToSides).toContain('enemy');
      expect(isUnitVisibleToSides(movedScout.state, revealedEnvoy, ['enemy'])).toBe(true);

      // Now AI e-grunt CAN see and target the revealed envoy!
      const gruntActRevealed = chooseBestUnitAction(movedScout.state, 'e-grunt');
      expect(gruntActRevealed?.kind).toBe('move_and_attack');
      if (gruntActRevealed?.kind === 'move_and_attack') {
        expect(gruntActRevealed.targetId).toBe(envoyId);
      }

      // Move detector away to (7,0) and advance to player's next turn -> envoy clears revealedToSides and re-stealths!
      const escapedState: GameState = {
        ...movedScout.state,
        units: movedScout.state.units.map((u) =>
          u.id === 'e-scout' ? { ...u, position: { col: 7, row: 0 } } : u,
        ),
      };
      const nextPlayerTurn = endTurn(escapedState);
      const reStealthed = nextPlayerTurn.units.find((u) => u.id === envoyId)!;
      expect(reStealthed.revealedToSides).toBeUndefined();
      expect(isUnitVisibleToSides(nextPlayerTurn, reStealthed, ['enemy'])).toBe(false);
    });

    it('transfers carried ransom gold and escorted prisoner when a stealth envoy is intercepted and killed', () => {
      const map = createMapFromAscii([
        'CGGGGGC',
        'GGGGGGG',
        'GGGCGGG',
      ]);
      // 1. Ransom envoy carrying gold is killed by enemy -> killer loots carried gold, prisoner stays in dungeon
      const myCaptive = makePrisoner('pr-mine', 'player', 'enemy', 2, 20);
      const baseRansom = makeTestState({
        map,
        activeSides: ['player', 'enemy', 'side3'],
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'night-elf' },
        castleOwners: { '0,0': 'player', '6,0': 'enemy', '3,2': 'side3' },
        gold: createGoldMap({ player: 100, enemy: 40, side3: 40 }),
        prisoners: [myCaptive],
        units: [
          createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 1 }),
          createGameUnit('e-killer', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc' }),
          createGameUnit('s3-killer', 'warrior', 'side3', { col: 2, row: 1 }, { race: 'night-elf' }),
        ],
      });

      const dRansom = dispatchEnvoy(baseRansom, 'player', {
        type: 'ransom',
        targetSide: 'enemy',
        prisonerId: 'pr-mine',
      });
      const ransomEnvoyId = dRansom.envoy!.id;
      const carriedGold = dRansom.envoy!.envoyMission!.goldAmount!;
      expect(carriedGold).toBe(myCaptive.ransomCost);

      const ambushRansom: GameState = {
        ...dRansom.state,
        activeFaction: 'enemy',
        units: dRansom.state.units.map((u) =>
          u.id === ransomEnvoyId ? { ...u, position: { col: 1, row: 0 }, hp: 1 } : u,
        ),
      };
      const killRansom = attackUnit(
        ambushRansom,
        'e-killer',
        ransomEnvoyId,
        'greatsword',
        createFixedRng([0.01]),
      );
      expect(killRansom.resolution?.defenderKilled).toBe(true);
      expect(killRansom.state.gold.enemy).toBe(40 + carriedGold);
      // Prisoner in enemy dungeon is unaffected and envoy is NOT captured as prisoner
      expect(killRansom.state.prisoners).toHaveLength(1);
      expect(killRansom.state.prisoners?.[0].id).toBe('pr-mine');

      // 2. Goodwill envoy escorting enemy prisoner:
      // 2a. Killed by hostile third party (side3 = undead) -> side3 hijacks prisoner (captorSide becomes side3)
      const enemyCaptive = makePrisoner('pr-orc', 'enemy', 'player', 2, 20);
      const baseEscort = makeTestState({
        map,
        activeSides: ['player', 'enemy', 'side3'],
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'undead' },
        castleOwners: { '0,0': 'player', '6,0': 'enemy', '3,2': 'side3' },
        gold: createGoldMap({ player: 100, enemy: 40, side3: 40 }),
        prisoners: [enemyCaptive],
        units: [
          createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 1 }),
          createGameUnit('e-killer', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc' }),
          createGameUnit('s3-killer', 'warrior', 'side3', { col: 2, row: 1 }, { race: 'undead' }),
        ],
      });
      const dEscort = dispatchEnvoy(baseEscort, 'player', {
        type: 'goodwill',
        targetSide: 'enemy',
        prisonerId: 'pr-orc',
      });
      const escortId = dEscort.envoy!.id;
      const ambushByThird: GameState = {
        ...dEscort.state,
        activeFaction: 'side3',
        units: dEscort.state.units.map((u) =>
          u.id === escortId ? { ...u, position: { col: 1, row: 1 }, hp: 1 } : u,
        ),
      };
      const hijackRes = attackUnit(
        ambushByThird,
        's3-killer',
        escortId,
        'greatsword',
        createFixedRng([0.01]),
      );
      expect(hijackRes.state.prisoners?.[0].captorSide).toBe('side3');
      expect(hijackRes.state.prisoners?.[0].escortedByEnvoyId).toBeUndefined();

      // 2b. Killed by originalSide (enemy) -> prisoner is immediately rescued at 50% HP!
      const ambushByOrig: GameState = {
        ...dEscort.state,
        activeFaction: 'enemy',
        units: dEscort.state.units.map((u) =>
          u.id === escortId ? { ...u, position: { col: 1, row: 0 }, hp: 1 } : u,
        ),
      };
      const rescueRes = attackUnit(
        ambushByOrig,
        'e-killer',
        escortId,
        'greatsword',
        createFixedRng([0.01]),
      );
      expect(rescueRes.state.prisoners).toHaveLength(0);
      const rescuedUnit = rescueRes.state.units.find(
        (u) => u.faction === 'enemy' && u.name === '戰俘-pr-orc',
      );
      expect(rescuedUnit).toBeDefined();
      expect(rescuedUnit?.hp).toBe(20);
    });

    it('completes all four envoy missions (ransom, goodwill, demand, exchange) at target castle', () => {
      const map = createMapFromAscii([
        'CGGGGC',
        'GGGGGG',
        'GGGGGG',
      ]);

      // Helper to place dispatched envoy adjacent to enemy castle (5,0) at (4,0)
      const moveAdjacentToEnemyCastle = (st: GameState, envoyId: string): GameState => ({
        ...st,
        units: st.units.map((u) =>
          u.id === envoyId ? { ...u, position: { col: 4, row: 0 } } : u,
        ),
      });

      // 1. Ransom
      const prMine = makePrisoner('pr-mine', 'player', 'enemy', 2, 20);
      const baseRansom = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        castleOwners: { '0,0': 'player', '5,0': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 50 }),
        prisoners: [prMine],
        units: [
          createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 1 }),
          createGameUnit('e-w', 'warrior', 'enemy', { col: 5, row: 1 }, { race: 'orc' }),
        ],
      });
      const dRansom = dispatchEnvoy(baseRansom, 'player', {
        type: 'ransom',
        targetSide: 'enemy',
        prisonerId: 'pr-mine',
      });
      const arrivedRansom = moveAdjacentToEnemyCastle(dRansom.state, dRansom.envoy!.id);
      expect(canCompleteEnvoyMission(arrivedRansom, arrivedRansom.units.find((u) => u.id === dRansom.envoy!.id)!)).toBe(true);
      const resRansom = completeEnvoyMission(arrivedRansom, dRansom.envoy!.id);
      expect(resRansom.ok).toBe(true);
      expect(resRansom.state.gold.enemy).toBe(50 + prMine.ransomCost);
      expect(resRansom.state.prisoners).toHaveLength(0);
      const ransomedUnit = resRansom.state.units.find((u) => u.name === '戰俘-pr-mine')!;
      expect(ransomedUnit.hp).toBe(20);
      expect(ransomedUnit.hasAttacked).toBe(true);

      // 2. Goodwill (returns enemy captive & increases friendliness by 15 + level * 3)
      const prEnemy = makePrisoner('pr-enemy', 'enemy', 'player', 2, 20);
      const baseGoodwill = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        castleOwners: { '0,0': 'player', '5,0': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 50 }),
        racialHatred: adjustRacialFriendliness(undefined, 'human', 'orc', -40 - getRacialFriendliness('human', 'orc')).map,
        prisoners: [prEnemy],
        units: [
          createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 1 }),
          createGameUnit('e-w', 'warrior', 'enemy', { col: 5, row: 1 }, { race: 'orc' }),
        ],
      });
      const beforeFriend = getRacialFriendliness('human', 'orc', baseGoodwill.racialHatred);
      const dGoodwill = dispatchEnvoy(baseGoodwill, 'player', {
        type: 'goodwill',
        targetSide: 'enemy',
        prisonerId: 'pr-enemy',
      });
      const resGoodwill = completeEnvoyMission(
        moveAdjacentToEnemyCastle(dGoodwill.state, dGoodwill.envoy!.id),
        dGoodwill.envoy!.id,
      );
      expect(resGoodwill.ok).toBe(true);
      expect(resGoodwill.state.prisoners).toHaveLength(0);
      expect(getRacialFriendliness('human', 'orc', resGoodwill.state.racialHatred)).toBe(
        beforeFriend + 15 + 2 * 3,
      );

      // 3. Demand (enemy pays ransomCost when gold sufficient & not irreconcilable feud)
      const dDemand = dispatchEnvoy(baseGoodwill, 'player', {
        type: 'demand',
        targetSide: 'enemy',
        prisonerId: 'pr-enemy',
      });
      const resDemand = completeEnvoyMission(
        moveAdjacentToEnemyCastle(dDemand.state, dDemand.envoy!.id),
        dDemand.envoy!.id,
      );
      expect(resDemand.ok).toBe(true);
      expect(resDemand.accepted).toBe(true);
      expect(resDemand.state.gold.player).toBe(100 - ENVOY_DISPATCH_COST + prEnemy.ransomCost);
      expect(resDemand.state.gold.enemy).toBe(50 - prEnemy.ransomCost);
      expect(resDemand.state.prisoners).toHaveLength(0);

      // 4. Exchange (succeeds when our captive ransomCost >= 0.8 * their captive ransomCost)
      const baseExchange = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        castleOwners: { '0,0': 'player', '5,0': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 50 }),
        prisoners: [prMine, prEnemy],
        units: [
          createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 1 }),
          createGameUnit('e-w', 'warrior', 'enemy', { col: 5, row: 1 }, { race: 'orc' }),
        ],
      });
      const dExchange = dispatchEnvoy(baseExchange, 'player', {
        type: 'exchange',
        targetSide: 'enemy',
        prisonerId: 'pr-enemy',
        requestedPrisonerId: 'pr-mine',
      });
      const resExchange = completeEnvoyMission(
        moveAdjacentToEnemyCastle(dExchange.state, dExchange.envoy!.id),
        dExchange.envoy!.id,
      );
      expect(resExchange.ok).toBe(true);
      expect(resExchange.accepted).toBe(true);
      expect(resExchange.state.prisoners).toHaveLength(0);
      expect(resExchange.state.units.some((u) => u.name === '戰俘-pr-mine' && u.faction === 'player')).toBe(true);
      expect(resExchange.state.units.some((u) => u.name === '戰俘-pr-enemy' && u.faction === 'enemy')).toBe(true);
    });

    it('captures defeated normal units at 25% chance and resolves defeated-faction prisoner takeover', () => {
      const map = createMapFromAscii([
        'CGGGGGC',
        'GGGGGGG',
        'GGGCGGG',
      ]);
      // 1. Combat capture: fixed rng [0.01 (hit), 0.10 (< 0.25 capture roll)] captures enemy warrior
      const captureState = makeTestState({
        map,
        activeSides: ['player', 'enemy', 'side3'],
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'night-elf' },
        castleOwners: { '0,0': 'player', '6,0': 'enemy', '3,2': 'side3' },
        units: [
          createGameUnit('p-atk', 'warrior', 'player', { col: 1, row: 0 }),
          createGameUnit('e-def', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc', hp: 1 }),
          createGameUnit('e-other', 'warrior', 'enemy', { col: 5, row: 0 }, { race: 'orc' }),
          createGameUnit('s3-alive', 'warrior', 'side3', { col: 3, row: 1 }, { race: 'night-elf' }),
        ],
      });
      const capRes = attackUnit(
        captureState,
        'p-atk',
        'e-def',
        'greatsword',
        createFixedRng([0.01, 0.1]),
      );
      expect(capRes.resolution?.defenderKilled).toBe(true);
      expect(capRes.state.prisoners).toHaveLength(1);
      expect(capRes.state.prisoners?.[0].originalSide).toBe('enemy');
      expect(capRes.state.prisoners?.[0].captorSide).toBe('player');

      // 2. Defeated faction takeover: player eliminates enemy's last unit
      //    - enemy holds a player prisoner -> rescued at 50% HP near player castle
      //    - enemy holds a side3 prisoner -> captorSide transfers to player
      //    - side3 holds an enemy prisoner -> removed since originalSide === defeatedSide
      const takeoverState = makeTestState({
        map,
        activeSides: ['player', 'enemy', 'side3'],
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'night-elf' },
        castleOwners: { '0,0': 'player', '6,0': 'enemy', '3,2': 'side3' },
        prisoners: [
          makePrisoner('p-held-by-e', 'player', 'enemy', 2, 20),
          makePrisoner('s3-held-by-e', 'side3', 'enemy', 2, 20),
          makePrisoner('e-held-by-s3', 'enemy', 'side3', 2, 20),
        ],
        units: [
          createGameUnit('p-atk', 'warrior', 'player', { col: 1, row: 0 }),
          createGameUnit('e-last', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc', hp: 1 }),
          createGameUnit('s3-alive', 'warrior', 'side3', { col: 3, row: 1 }, { race: 'night-elf' }),
        ],
      });
      const eliminateRes = attackUnit(
        takeoverState,
        'p-atk',
        'e-last',
        'greatsword',
        createFixedRng([0.01, 0.99]),
      );
      expect(eliminateRes.resolution?.defenderKilled).toBe(true);
      // Player's own captive was rescued!
      const rescuedMine = eliminateRes.state.units.find(
        (u) => u.faction === 'player' && u.name === '戰俘-p-held-by-e',
      );
      expect(rescuedMine).toBeDefined();
      expect(rescuedMine?.hp).toBe(20);
      // Only side3's captive remains, now transferred to player; enemy's captive held by side3 was removed
      expect(eliminateRes.state.prisoners).toHaveLength(1);
      expect(eliminateRes.state.prisoners?.[0].id).toBe('s3-held-by-e');
      expect(eliminateRes.state.prisoners?.[0].captorSide).toBe('player');
    });
  });

  describe('Building-Based Population Cap & Unit Level Population Cost (人口上限機制)', () => {
    it('sums population cap accurately by building type and level', () => {
      const map = createMapFromAscii([
        'CVTG',
        'GGGG',
        'GGGC',
      ]);
      const lv1State = makeTestState({
        map,
        castleOwners: { '0,0': 'player', '3,2': 'enemy' },
        villageOwners: { '1,0': 'player', '2,0': 'player' }, // (1,0)=village(Lv1:+2), (2,0)=town(Lv2:+4)
        castleLevels: { '0,0': 1, '3,2': 1 },
      });
      // Castle Lv1 (6) + Village Lv1 (2) + Town Lv2 (4) = 12
      expect(getSidePopulationCap(lv1State, 'player')).toBe(12);
      // Enemy Castle Lv1 (6)
      expect(getSidePopulationCap(lv1State, 'enemy')).toBe(6);

      // Castle Lv3 (6 + 2*4 = 14) + Village (2) + Town (4) = 20
      const lv3State: GameState = {
        ...lv1State,
        castleLevels: { '0,0': 3, '3,2': 2 },
      };
      expect(getSidePopulationCap(lv3State, 'player')).toBe(20);
      expect(getSidePopulationCap(lv3State, 'enemy')).toBe(10);
    });

    it('computes unit population cost: 1 for Lv1-3, 2 for Lv4-6, 3 for Lv7+ (heroes included), and 0 for Rexxar companions/envoys', () => {
      expect(getUnitPopulationCost({ level: 1 })).toBe(1);
      expect(getUnitPopulationCost({ level: 3 })).toBe(1);
      expect(getUnitPopulationCost({ level: 4 })).toBe(2);
      expect(getUnitPopulationCost({ level: 6 })).toBe(2);
      expect(getUnitPopulationCost({ level: 7 })).toBe(3);
      expect(getUnitPopulationCost({ level: 10 })).toBe(3);
      expect(getUnitPopulationCost({ level: 1, isHero: true })).toBe(1);
      expect(getUnitPopulationCost({ level: 10, isHero: true })).toBe(3);
      expect(getUnitPopulationCost({ level: 5, isHybridHero: true })).toBe(2);
      expect(getUnitPopulationCost({ level: 5, summonerId: 'p-rexxar' })).toBe(0);
      expect(getUnitPopulationCost({ level: 2, typeId: 'rexxar-misha' })).toBe(0);
      expect(getUnitPopulationCost({ level: 2, typeId: 'rexxar-huffer' })).toBe(0);
      expect(getUnitPopulationCost({ level: 2, typeId: 'rexxar-leokk' })).toBe(0);
      expect(getUnitPopulationCost({ level: 1, isEnvoy: true })).toBe(0);
    });

    it('allows Lv1-3 recruit with 1 pop left but blocks Lv4-6 and Lv7+ templates', () => {
      const map = createMapFromAscii([
        'CGGG',
        'GGGG',
        'GGGC',
      ]);
      // Castle Lv1 => cap 6. Place 5 Lv1 units => used 5, remaining 1
      const units = [
        createGameUnit('p-1', 'warrior', 'player', { col: 1, row: 0 }),
        createGameUnit('p-2', 'warrior', 'player', { col: 2, row: 0 }),
        createGameUnit('p-3', 'warrior', 'player', { col: 0, row: 1 }),
        createGameUnit('p-4', 'warrior', 'player', { col: 1, row: 1 }),
        createGameUnit('p-5', 'warrior', 'player', { col: 2, row: 1 }),
        createGameUnit('e-1', 'warrior', 'enemy', { col: 3, row: 1 }, { race: 'orc' }),
      ];
      const state = makeTestState({
        map,
        castleOwners: { '0,0': 'player', '3,2': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        units,
      });

      expect(getSidePopulationCap(state, 'player')).toBe(6);
      expect(getSidePopulationUsed(state, 'player')).toBe(5);

      expect(canRecruitUnitByPopulation(state, 'player', { level: 1 })).toBe(true);
      expect(canRecruitUnitByPopulation(state, 'player', { level: 3 })).toBe(true);
      expect(canRecruitUnitByPopulation(state, 'player', { level: 4 })).toBe(false);
      expect(canRecruitUnitByPopulation(state, 'player', { level: 6 })).toBe(false);
      expect(canRecruitUnitByPopulation(state, 'player', { level: 7 })).toBe(false);

      // Recruiting a Lv1 warrior succeeds (used 5 -> 6)
      const recOk = recruitUnit(state, 'warrior', { col: 0, row: 0 });
      expect(recOk.recruitedUnit).not.toBeNull();
      expect(getSidePopulationUsed(recOk.state, 'player')).toBe(6);

      // Clearing castle hex and attempting to recruit another Lv1 warrior fails due to population cap
      const fullState: GameState = {
        ...recOk.state,
        units: recOk.state.units.map((u) =>
          u.id === recOk.recruitedUnit!.id ? { ...u, position: { col: 3, row: 0 } } : u,
        ),
      };
      const recBlocked = recruitUnit(fullState, 'warrior', { col: 0, row: 0 });
      expect(recBlocked.recruitedUnit).toBeNull();
      expect(recBlocked.error).toContain('剩餘人口不足');
    });

    it('retains units and allows level-up when over cap, while blocking further recruitment', () => {
      const map = createMapFromAscii([
        'CVGG',
        'GGGG',
        'GGGC',
      ]);
      // Castle Lv1 (6) + Village (2) = 8 cap.
      // 4 Lv3 units (4 pop) + 2 Lv4 units (4 pop) = 8 pop (exact cap).
      const state = makeTestState({
        map,
        castleOwners: { '0,0': 'player', '3,2': 'enemy' },
        villageOwners: { '1,0': 'player' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        units: [
          createGameUnit('p-lv3', 'warrior', 'player', { col: 2, row: 0 }, { level: 3, xp: 15, maxXp: 16 }),
          createGameUnit('p-2', 'warrior', 'player', { col: 0, row: 1 }, { level: 3 }),
          createGameUnit('p-3', 'warrior', 'player', { col: 1, row: 1 }, { level: 3 }),
          createGameUnit('p-4', 'warrior', 'player', { col: 2, row: 1 }, { level: 3 }),
          createGameUnit('p-5', 'warrior', 'player', { col: 0, row: 2 }, { level: 4 }),
          createGameUnit('p-6', 'warrior', 'player', { col: 1, row: 2 }, { level: 4 }),
          createGameUnit('e-weak', 'warrior', 'enemy', { col: 3, row: 0 }, { race: 'orc', hp: 1 }),
          createGameUnit('e-other', 'warrior', 'enemy', { col: 3, row: 1 }, { race: 'orc' }),
        ],
      });
      expect(getSidePopulationCap(state, 'player')).toBe(8);
      expect(getSidePopulationUsed(state, 'player')).toBe(8);

      // 1. p-lv3 kills e-weak and levels up from Lv3 (1 pop) -> Lv4 (2 pop) => used becomes 9 > cap 8!
      const atk = attackUnit(state, 'p-lv3', 'e-weak', 'greatsword', createFixedRng([0.01, 0.99]));
      expect(atk.leveledUpUnitIds).toContain('p-lv3');
      expect(atk.state.units.filter((u) => u.faction === 'player')).toHaveLength(6);
      expect(getSidePopulationUsed(atk.state, 'player')).toBe(9);
      expect(getSidePopulationCap(atk.state, 'player')).toBe(8);

      // Recruitment is blocked while over cap
      const blockedRecruit = recruitUnit(atk.state, 'warrior', { col: 0, row: 0 });
      expect(blockedRecruit.recruitedUnit).toBeNull();
      expect(blockedRecruit.error).toContain('剩餘人口不足');

      // 2. Losing the village drops cap further to 6 while retaining all 6 existing units
      const lostVillageState: GameState = {
        ...atk.state,
        villageOwners: { '1,0': 'enemy' },
      };
      expect(getSidePopulationCap(lostVillageState, 'player')).toBe(6);
      expect(lostVillageState.units.filter((u) => u.faction === 'player')).toHaveLength(6);
      expect(canRecruitUnitByPopulation(lostVillageState, 'player', { level: 1 })).toBe(false);
    });
  });

  describe('Turn-1 Opening Rules (固定開局金幣、無初始一般兵種、首回合招募即行動)', () => {
    it('(a) gives every participating faction identical fixed gold, zero regular starters, and a living hero with recruitable castle hexes', () => {
      const state = createInitialSkirmishState(
        20261228,
        'twin-castles',
        { player: 'human', enemy: 'orc', side3: 'dragonkin', side4: 'goblin' },
        4,
      );
      expect(INITIAL_GOLD).toBe(100);
      expect(state.winner).toBeNull();
      expect(state.turn).toBe(1);

      for (const side of state.activeSides!) {
        expect(state.gold[side]).toBe(INITIAL_GOLD);
        const sideUnits = state.units.filter((u) => u.faction === side);
        // 全 21 種族（含半龍人）開局一律僅配置 1 名預設領主、0 支額外初始精銳，佔 1/6 人口且不佔正式英雄名額
        expect(sideUnits).toHaveLength(1);
        expect(sideUnits[0].isHero).toBe(true);
        expect(sideUnits[0].isStartingLord).toBe(true);
        expect(getStartingLordClassCandidates(FACTION_PRESETS[state.factions[side]])).toContain(sideUnits[0].typeId);
        expect(getSidePopulationUsed(state, side)).toBe(1);
        expect(getSideHeroCounts(state, side).formalRacialHeroCount).toBe(0);
        expect(getSidePopulationCap(state, side)).toBe(6);
        expect(getRecruitableCastleHexes(state, side).length).toBeGreaterThan(0);
      }

      // First side in turnOrder can recruit immediately at its castle
      const firstSide = state.activeFaction;
      const recruitId = FACTION_PRESETS[state.factions[firstSide]].recruitIds[0];
      const castle = getRecruitableCastleHexes(state, firstSide)[0];
      const rec = recruitUnit(state, recruitId, castle);
      expect(rec.recruitedUnit).not.toBeNull();
      expect(rec.state.gold[firstSide]).toBe(
        INITIAL_GOLD - UNIT_TEMPLATES[recruitId].cost,
      );

      // Dragonkin (side3) can recruit its 26G elite with gold on its turn, and its copy matches 1-lord-only opening
      const dragonkinTurnState: GameState = { ...state, activeFaction: 'side3' };
      const dkCastle = getRecruitableCastleHexes(dragonkinTurnState, 'side3')[0];
      const dkRec = recruitUnit(dragonkinTurnState, 'dragonkin-vanguard', dkCastle);
      expect(dkRec.recruitedUnit?.typeId).toBe('dragonkin-vanguard');
      expect(dkRec.state.gold.side3).toBe(INITIAL_GOLD - 26);
      expect(RACES.dragonkin.traitSummary).not.toContain('開局額外配 2 支精銳');
      expect(FACTION_PRESETS.dragonkin.description).not.toContain('另配置 2 支龍裔精銳');
      expect(UNIT_TEMPLATES['dragonkin-vanguard'].cost).toBe(26);
      expect(UNIT_TEMPLATES['dragonkin-skystalker'].cost).toBe(28);
      expect(UNIT_TEMPLATES['dragonkin-flamecaster'].cost).toBe(30);
    });

    it('(b) lets regular units and mercenaries recruited on turn 1 act immediately, while turn >= 2 recruits stay locked', () => {
      const map = createMapFromAscii([
        'CGGMG',
        'GGGGC',
      ]);
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 2, row: 0 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 4, row: 1 }, {
        race: 'orc',
        alignment: 'chaotic',
      });
      const baseTurn1 = makeTestState({
        map,
        turn: 1,
        activeFaction: 'player',
        units: [pHero, eHero],
        gold: createGoldMap({ player: 100, enemy: 100 }),
        castleOwners: { '0,0': 'player', '4,1': 'enemy' },
        mercCampBranches: { '3,0': 'dragonflight' },
      });

      // Turn 1 regular recruit: full moves & ready to attack/move immediately
      const recT1 = recruitUnit(baseTurn1, 'warrior', { col: 0, row: 0 });
      expect(recT1.recruitedUnit).not.toBeNull();
      expect(recT1.recruitedUnit!.movesLeft).toBe(UNIT_TEMPLATES.warrior.maxMoves);
      expect(recT1.recruitedUnit!.hasMoved).toBe(false);
      expect(recT1.recruitedUnit!.hasAttacked).toBe(false);
      const movedT1 = moveUnit(recT1.state, recT1.recruitedUnit!.id, { col: 1, row: 0 });
      expect(movedT1.moved).toBe(true);

      // Turn 1 mercenary hire: full moves & ready to act immediately
      const mercT1 = hireMercenary(baseTurn1, 'merc-dragon-red', { col: 3, row: 0 });
      expect(mercT1.recruitedUnit).not.toBeNull();
      expect(mercT1.recruitedUnit!.movesLeft).toBe(UNIT_TEMPLATES['merc-dragon-red'].maxMoves);
      expect(mercT1.recruitedUnit!.hasMoved).toBe(false);
      expect(mercT1.recruitedUnit!.hasAttacked).toBe(false);

      // Turn 2 regular recruit & mercenary hire: remain locked for the turn
      const baseTurn2: GameState = { ...baseTurn1, turn: 2 };
      const recT2 = recruitUnit(baseTurn2, 'warrior', { col: 0, row: 0 });
      expect(recT2.recruitedUnit).not.toBeNull();
      expect(recT2.recruitedUnit!.movesLeft).toBe(0);
      expect(recT2.recruitedUnit!.hasMoved).toBe(true);
      expect(recT2.recruitedUnit!.hasAttacked).toBe(true);

      const mercT2 = hireMercenary(baseTurn2, 'merc-dragon-red', { col: 3, row: 0 });
      expect(mercT2.recruitedUnit).not.toBeNull();
      expect(mercT2.recruitedUnit!.movesLeft).toBe(0);
      expect(mercT2.recruitedUnit!.hasMoved).toBe(true);
      expect(mercT2.recruitedUnit!.hasAttacked).toBe(true);
    });

    it('(c) makes turn-1 AI recruit first and move or capture villages with newly recruited units', () => {
      const map = createMapFromAscii([
        'CCGVGGGC',
        'CGGGGGGC',
      ]);
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 0, row: 0 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 7, row: 0 }, {
        race: 'orc',
        alignment: 'chaotic',
      });
      const state = makeTestState({
        map,
        turn: 1,
        activeFaction: 'player',
        units: [pHero, eHero],
        gold: createGoldMap({ player: 100, enemy: 100 }),
        castleOwners: {
          '0,0': 'player',
          '1,0': 'player',
          '0,1': 'player',
          '7,0': 'enemy',
          '7,1': 'enemy',
        },
      });

      const res = runAiTurn(state, createFixedRng([0.2]));
      const firstRecruitIdx = res.actions.findIndex((a) => a.kind === 'recruit');
      expect(firstRecruitIdx).toBe(0);

      const recruitedIds = new Set(
        res.actions.filter((a) => a.kind === 'recruit').map((a) => a.unitId),
      );
      expect(recruitedIds.size).toBeGreaterThanOrEqual(2);

      // At least one newly recruited unit actually moved or attacked on Turn 1
      const actedWithNewUnit = res.actions.some(
        (a) =>
          (a.kind === 'move' ||
            a.kind === 'move_and_attack' ||
            a.kind === 'move_and_siege') &&
          recruitedIds.has(a.unitId),
      );
      expect(actedWithNewUnit).toBe(true);
      expect(res.state.villageOwners[hexKey({ col: 3, row: 0 })]).toBe('player');
    });
  });

  describe('Dynamic Wild Ecosystem (動態野怪生態系統)', () => {
    it('places initial wild nests >= 5 hexes from all castles and keeps initial elites guarding within R1-2 for the first 6 turns', () => {
      const state = createInitialSkirmishState(20261228, 'classic-river');
      const nests = state.nests ?? [];
      expect(nests.length).toBeGreaterThanOrEqual(3);

      const castleCoords = Object.keys(state.castleOwners).map((k) => {
        const [c, r] = k.split(',');
        return { col: Number(c), row: Number(r) };
      });

      for (let i = 0; i < nests.length; i++) {
        const n = nests[i];
        expect(n.alive).toBe(true);
        expect(n.level).toBe(1);
        expect(n.guardianUnitId).toBeDefined();
        const guardian = state.units.find((u) => u.id === n.guardianUnitId);
        expect(guardian).toBeDefined();
        expect(guardian!.isElite).toBe(true);
        expect(guardian!.wildRole).toBe('guardian');
        for (const c of castleCoords) {
          expect(hexDistance(n.center, c)).toBeGreaterThanOrEqual(WILD_NEST_MIN_CASTLE_DIST);
        }
        for (let j = i + 1; j < nests.length; j++) {
          expect(hexDistance(n.center, nests[j].center)).toBeGreaterThanOrEqual(
            WILD_NEST_MIN_NEST_DIST,
          );
        }
      }

      // First 6 turns protection: guardian stays within 1-2 hexes of nest center and does not chase distant players
      let cur = state;
      for (let t = 1; t <= WILD_NEST_EARLY_GUARD_TURNS - 1; t++) {
        cur = endTurn(endTurn(cur));
        for (const n of cur.nests ?? []) {
          if (!n.alive || !n.guardianUnitId) continue;
          const g = cur.units.find((u) => u.id === n.guardianUnitId && u.hp > 0);
          if (g) {
            expect(hexDistance(g.position, n.center)).toBeLessThanOrEqual(2);
          }
        }
      }
    });

    it('isolates stealth detection (regular creeps never reveal; detector elites at R2 and nest cores at R1 reveal) and prevents creep prisoners', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGC',
        'GGGGGGGGGGGG',
        'GGGGGGGGGGGG',
      ]);
      const pEnvoy = createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', { col: 5, row: 1 }, {
        stealth: true,
        isEnvoy: true,
      });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 11, row: 0 }, {
        race: 'orc',
      });
      const regularLion = createGameUnit('wild-lion-1', 'savanna-lion', 'creep', { col: 6, row: 1 }, {
        nestId: 'n1',
        wildRole: 'patrol',
        isElite: false,
        isDetectorElite: false,
      });
      expect(isDetectorUnit(regularLion)).toBe(false);

      // 1. Regular creep adjacent to stealth envoy does NOT reveal
      const baseState = makeTestState({
        map,
        units: [pEnvoy, eHero, regularLion],
        castleOwners: { '0,0': 'player', '11,0': 'enemy' },
        nests: [],
      });
      const afterRegular = recalculateStealthDetection(baseState);
      expect(afterRegular.units.find((u) => u.id === 'p-envoy')?.revealedToSides ?? []).toHaveLength(0);

      // 2. Detector elite (lion king / gnoll warlord) within 2 hexes reveals stealth envoy
      const lionKing = createGameUnit('wild-lion-king', 'savanna-lion-king', 'creep', { col: 7, row: 1 }, {
        nestId: 'n1',
        wildRole: 'guardian',
        isElite: true,
        isDetectorElite: true,
      });
      expect(isDetectorUnit(lionKing)).toBe(true);
      const afterElite = recalculateStealthDetection({
        ...baseState,
        units: [pEnvoy, eHero, lionKing],
      });
      expect(afterElite.units.find((u) => u.id === 'p-envoy')?.revealedToSides).toContain('enemy');

      // 3. Alive nest core within 1 hex reveals stealth envoy even without detector elite
      const nearNest: WildNest = {
        id: 'n-kobold',
        family: 'kobold',
        center: { col: 6, row: 1 },
        level: 1,
        nextUpgradeTurn: 8,
        nextSpawnTurn: 4,
        alive: true,
      };
      const afterNestCore = recalculateStealthDetection({
        ...baseState,
        units: [pEnvoy, eHero],
        nests: [nearNest],
      });
      expect(afterNestCore.units.find((u) => u.id === 'p-envoy')?.revealedToSides).toContain('enemy');

      // 4. Killing a wild creep never creates a prisoner, and awards inverted XP/gold
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 5, row: 1 }, {
        level: 5,
      });
      const weakPatrol = createGameUnit('wild-patrol-weak', 'savanna-lion', 'creep', { col: 6, row: 1 }, {
        hp: 1,
        level: 1,
        nestId: 'n-kobold',
        wildRole: 'patrol',
        isElite: false,
      });
      const killState = makeTestState({
        map,
        units: [pHero, eHero, weakPatrol],
        castleOwners: { '0,0': 'player', '11,0': 'enemy' },
        nests: [nearNest],
        gold: createGoldMap({ player: 100, enemy: 100 }),
      });
      const expectedReward = calcWildKillReward(pHero, weakPatrol, [nearNest]);
      expect(expectedReward).not.toBeNull();
      // Lv1 base kill XP=8 -> 60% = 5 -> hero Lv5 >= 1+3 halves to 2
      expect(expectedReward!.xp).toBe(2);
      expect(expectedReward!.gold).toBe(WILD_FAMILY_DEFS.kobold.basicKillGold);

      const atk = attackUnit(killState, 'p-hero', 'wild-patrol-weak', pHero.weapons[0].id, createFixedRng([0.01, 0.01]));
      expect(atk.state.prisoners ?? []).toHaveLength(0);
      expect(atk.state.gold.player).toBe(100 + WILD_FAMILY_DEFS.kobold.basicKillGold);
    });

    it('excludes player/AI owned buildings from nest territory and enforces patrol/wandering/global 3-tier caps', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGG',
        'GGGGVGGGGGGG',
        'GGGGGGGGGGGC',
      ]);
      const nest: WildNest = {
        id: 'nest-cap-test',
        family: 'kobold',
        center: { col: 5, row: 1 },
        level: 2,
        guardianUnitId: 'g-1',
        nextUpgradeTurn: 20,
        nextSpawnTurn: 2,
        alive: true,
      };
      const guardian = createGameUnit('g-1', 'kobold-taskmaster', 'creep', { col: 5, row: 1 }, {
        nestId: nest.id,
        wildRole: 'guardian',
        isElite: true,
      });
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 0, row: 0 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 11, row: 2 }, { race: 'orc' });

      const state = makeTestState({
        map,
        turn: 1,
        units: [pHero, eHero, guardian],
        castleOwners: { '0,0': 'player', '11,2': 'enemy' },
        villageOwners: { '4,1': 'player' },
        nests: [nest],
      });

      // Territory excludes player-owned village (4,1)
      const territoryKeys = new Set(getNestTerritory(state, nest).map((c) => hexKey(c)));
      expect(territoryKeys.has('5,1')).toBe(true);
      expect(territoryKeys.has('4,1')).toBe(false);

      // Pre-fill patrol cap (Lv2 = 3) + wandering cap (2) => next spawn must pause
      const prefilledUnits: GameUnit[] = [
        pHero,
        eHero,
        guardian,
        ...Array.from({ length: WILD_NEST_PATROL_CAPS[2] }, (_, idx) =>
          createGameUnit(`pat-${idx}`, 'kobold-geomancer', 'creep', { col: 6 + (idx % 2), row: idx % 3 }, {
            nestId: nest.id,
            wildRole: 'patrol',
          }),
        ),
        ...Array.from({ length: WILD_NEST_WANDERING_CAP_PER_NEST }, (_, idx) =>
          createGameUnit(`wand-${idx}`, 'kobold-geomancer', 'creep', { col: 8 + idx, row: 0 }, {
            nestId: nest.id,
            wildRole: 'wandering',
          }),
        ),
      ];
      const cappedState: GameState = { ...state, units: prefilledUnits };
      const afterSpawnTurn = endTurn(endTurn(cappedState)); // rolls to Turn 2 (>= nextSpawnTurn)
      const wildFromNest = afterSpawnTurn.units.filter(
        (u) => u.faction === 'creep' && u.nestId === nest.id,
      );
      // 1 guardian + 3 patrol + 2 wandering = 6 cap -> no newly spawned wild-kobold-* unit
      expect(wildFromNest.length).toBeLessThanOrEqual(
        1 + WILD_NEST_PATROL_CAPS[2] + WILD_NEST_WANDERING_CAP_PER_NEST,
      );
      expect(wildFromNest.some((u) => u.id.startsWith('wild-kobold-'))).toBe(false);
      expect(getGlobalWildCap([nest])).toBe(12);
    });

    it('clears an unguarded nest for a Town Core + bounty and builds a Lv1 village (+2 pop cap)', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGC',
        'GGGGGGGGGGGG',
      ]);
      const nest: WildNest = {
        id: 'nest-clear-1',
        family: 'lion',
        center: { col: 5, row: 0 },
        level: 2,
        guardianUnitId: undefined,
        nextUpgradeTurn: 10,
        nextSpawnTurn: 10,
        alive: true,
      };
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 4, row: 0 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 11, row: 0 }, { race: 'orc' });
      const state = makeTestState({
        map,
        units: [pHero, eHero],
        castleOwners: { '0,0': 'player', '11,0': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        nests: [nest],
        townCores: {},
      });

      const popBefore = getSidePopulationCap(state, 'player');
      // Stepping onto unguarded nest center clears it automatically
      const moved = moveUnit(state, 'p-hero', { col: 5, row: 0 });
      expect(moved.moved).toBe(true);
      expect(moved.state.nests?.find((n) => n.id === nest.id)?.alive).toBe(false);
      expect(moved.state.townCores?.player).toBe(1);
      expect(moved.state.gold.player).toBe(100 + WILD_NEST_CLEAR_BOUNTY[2]);

      // Use Town Core to build Lv1 village at (5,0)
      const built = buildVillageWithTownCore(moved.state, 'player', 'p-hero');
      expect(built.built).toBe(true);
      expect(built.state.townCores?.player).toBe(0);
      expect(getTerrainAt(built.state.map, { col: 5, row: 0 })?.id).toBe('village');
      expect(built.state.villageOwners['5,0']).toBe('player');
      expect(getSidePopulationCap(built.state, 'player')).toBe(popBefore + 2);
    });

    it('migrates surviving patrols to rebuild exactly 1 new nest (anti-fission) and promotes the highest-XP patrol after countdown', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGGGGGGC',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
      ]);
      const oldNest: WildNest = {
        id: 'nest-mig-src',
        family: 'lion',
        center: { col: 8, row: 2 },
        level: 1,
        guardianUnitId: undefined,
        nextUpgradeTurn: 15,
        nextSpawnTurn: 15,
        alive: true,
      };
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 0, row: 0 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 16, row: 0 }, { race: 'orc' });
      const patLow = createGameUnit('lion-low', 'savanna-lion', 'creep', { col: 7, row: 2 }, {
        nestId: oldNest.id,
        wildRole: 'patrol',
        xp: 2,
      });
      const patHigh = createGameUnit('lion-high', 'savanna-lion', 'creep', { col: 9, row: 2 }, {
        nestId: oldNest.id,
        wildRole: 'patrol',
        xp: 12,
      });

      const base = makeTestState({
        map,
        turn: 1,
        units: [pHero, eHero, patLow, patHigh],
        castleOwners: { '0,0': 'player', '16,0': 'enemy' },
        nests: [oldNest],
      });

      // Clear old nest -> both patrols become migrating with shared migrationGroupId
      const cleared = clearWildNest(base, oldNest.id, 'player');
      const migUnits = cleared.units.filter((u) => u.wildRole === 'migrating');
      expect(migUnits).toHaveLength(2);
      expect(migUnits[0].migrationGroupId).toBeDefined();
      expect(migUnits[0].migrationGroupId).toBe(migUnits[1].migrationGroupId);

      // Advance 1 round -> first arriving unit rebuilds EXACTLY 1 new Lv1 nest (anti-fission)
      let cur = endTurn(endTurn(cleared)); // Turn 2
      const aliveNests = (cur.nests ?? []).filter((n) => n.alive);
      expect(aliveNests).toHaveLength(1);
      const rebuiltNest = aliveNests[0];
      expect(rebuiltNest.id).not.toBe(oldNest.id);
      expect(rebuiltNest.level).toBe(1);
      expect(rebuiltNest.promotionTurn).toBe(2 + WILD_NEST_MIGRATED_PROMOTION_DELAY);

      // Both surviving units are now reassigned to the new nest as patrol
      const reassigned = cur.units.filter((u) => u.nestId === rebuiltNest.id);
      expect(reassigned).toHaveLength(2);
      expect(reassigned.every((u) => u.wildRole === 'patrol')).toBe(true);

      // Advance turns until promotionTurn -> highest-XP patrol ('lion-high') promotes to new Lion King
      while (cur.turn < (rebuiltNest.promotionTurn ?? 6)) {
        cur = endTurn(endTurn(cur));
      }
      const promotedNest = cur.nests?.find((n) => n.id === rebuiltNest.id);
      expect(promotedNest?.guardianUnitId).toBe('lion-high');
      const newKing = cur.units.find((u) => u.id === 'lion-high');
      expect(newKing?.isElite).toBe(true);
      expect(newKing?.isDetectorElite).toBe(true);
      expect(newKing?.wildRole).toBe('guardian');
      expect(newKing?.name).toBe(WILD_FAMILY_DEFS.lion.eliteTitle);

      // Legacy save compatibility: missing nests & townCores deserialize safely to [] and {}
      const rawJson = serializeGameSave(base, { player: 'manual', enemy: 'ai' });
      const rawObj = JSON.parse(rawJson);
      delete rawObj.state.nests;
      delete rawObj.state.townCores;
      const parsedLegacy = parseGameSave(JSON.stringify(rawObj));
      expect(parsedLegacy.ok).toBe(true);
      if (parsedLegacy.ok) {
        expect(parsedLegacy.payload.state.nests).toEqual([]);
        expect(parsedLegacy.payload.state.townCores).toEqual({});
      }
    });

    it('spawns frost-wolf nest & alpha on snow maps, skips non-snow maps, isolates stealth detection, and promotes new Frost Wolf Alpha after migration', () => {
      // 1. Snow map (northrend-tundra) spawns a frost-wolf nest strictly on a 'snow' hex with Frost Wolf Alpha guardian
      const snowState = createInitialSkirmishState(20261228, 'northrend-tundra', undefined, 4);
      const snowNest = (snowState.nests ?? []).find((n) => n.family === 'frost-wolf');
      expect(snowNest).toBeDefined();
      expect(getTerrainAt(snowState.map, snowNest!.center)?.id).toBe('snow');
      const alpha = snowState.units.find((u) => u.id === snowNest!.guardianUnitId);
      expect(alpha).toBeDefined();
      expect(alpha!.typeId).toBe('frost-wolf-alpha');
      expect(alpha!.name).toBe(WILD_FAMILY_DEFS['frost-wolf'].eliteTitle);
      expect(alpha!.isElite).toBe(true);
      expect(alpha!.isDetectorElite).toBe(true);
      expect(alpha!.resistances?.cold).toBe(45);
      expect(alpha!.weapons[0].specials).toContain('slow');

      // 2. Non-snow map (classic-river) skips frost-wolf nest instead of forcing onto grassland
      const grassState = createInitialSkirmishState(20261228, 'classic-river');
      expect((grassState.nests ?? []).some((n) => n.family === 'frost-wolf')).toBe(false);

      // 3. Regular frost-wolf does NOT reveal stealth envoy; Frost Wolf Alpha (2 hexes) DOES
      const stealthMap = createMapFromAscii([
        'CSSSSSSSSSSSC',
        'SSSSSSSSSSSSS',
        'SSSSSSSSSSSSS',
      ]);
      const pEnvoy = createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', { col: 5, row: 1 }, {
        stealth: true,
        isEnvoy: true,
      });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 12, row: 0 }, {
        race: 'orc',
      });
      const regularWolf = createGameUnit('wolf-reg', 'frost-wolf', 'creep', { col: 6, row: 1 }, {
        nestId: 'nf-1',
        wildRole: 'patrol',
        isElite: false,
        isDetectorElite: false,
      });
      const alphaWolf = createGameUnit('wolf-alpha', 'frost-wolf-alpha', 'creep', { col: 7, row: 1 }, {
        nestId: 'nf-1',
        wildRole: 'guardian',
        isElite: true,
        isDetectorElite: true,
      });
      expect(isDetectorUnit(regularWolf)).toBe(false);
      expect(isDetectorUnit(alphaWolf)).toBe(true);

      const baseStealth = makeTestState({
        map: stealthMap,
        units: [pEnvoy, eHero, regularWolf],
        castleOwners: { '0,0': 'player', '12,0': 'enemy' },
        nests: [],
      });
      expect(
        recalculateStealthDetection(baseStealth).units.find((u) => u.id === 'p-envoy')
          ?.revealedToSides ?? [],
      ).toHaveLength(0);
      expect(
        recalculateStealthDetection({
          ...baseStealth,
          units: [pEnvoy, eHero, alphaWolf],
        }).units.find((u) => u.id === 'p-envoy')?.revealedToSides,
      ).toContain('enemy');

      // 4. Migrated frost-wolf patrols rebuild 1 nest and promote highest-XP patrol into new Frost Wolf Alpha
      const migMap = createMapFromAscii([
        'CSSSSSSSSSSSSSSSC',
        'SSSSSSSSSSSSSSSSS',
        'SSSSSSSSSSSSSSSSS',
        'SSSSSSSSSSSSSSSSS',
        'SSSSSSSSSSSSSSSSS',
      ]);
      const oldWolfNest: WildNest = {
        id: 'nest-wolf-old',
        family: 'frost-wolf',
        center: { col: 8, row: 2 },
        level: 1,
        guardianUnitId: undefined,
        nextUpgradeTurn: 20,
        nextSpawnTurn: 20,
        alive: true,
      };
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 0, row: 0 });
      const eHero2 = createGameUnit('e-hero-2', 'hero-orc', 'enemy', { col: 16, row: 0 }, {
        race: 'orc',
      });
      const wolfLow = createGameUnit('wolf-low', 'frost-wolf', 'creep', { col: 7, row: 2 }, {
        nestId: oldWolfNest.id,
        wildRole: 'patrol',
        xp: 3,
      });
      const wolfHigh = createGameUnit('wolf-high', 'frost-wolf', 'creep', { col: 9, row: 2 }, {
        nestId: oldWolfNest.id,
        wildRole: 'patrol',
        xp: 15,
      });
      const cleared = clearWildNest(
        makeTestState({
          map: migMap,
          turn: 1,
          units: [pHero, eHero2, wolfLow, wolfHigh],
          castleOwners: { '0,0': 'player', '16,0': 'enemy' },
          nests: [oldWolfNest],
        }),
        oldWolfNest.id,
        'player',
      );
      let cur = endTurn(endTurn(cleared)); // Turn 2 -> rebuilds 1 new frost-wolf nest
      const rebuilt = (cur.nests ?? []).filter((n) => n.alive);
      expect(rebuilt).toHaveLength(1);
      expect(rebuilt[0].family).toBe('frost-wolf');
      while (cur.turn < (rebuilt[0].promotionTurn ?? 6)) {
        cur = endTurn(endTurn(cur));
      }
      const promotedNest = cur.nests?.find((n) => n.id === rebuilt[0].id);
      expect(promotedNest?.guardianUnitId).toBe('wolf-high');
      const newAlpha = cur.units.find((u) => u.id === 'wolf-high');
      expect(newAlpha?.isElite).toBe(true);
      expect(newAlpha?.isDetectorElite).toBe(true);
      expect(newAlpha?.name).toBe(WILD_FAMILY_DEFS['frost-wolf'].eliteTitle);
    });

    it('generates mini 5-color dragon raid on medium maps, skips small maps, and keeps major Onyxia raid on large maps', () => {
      // Small map (classic-river 52x34 = 1768) -> no raid nest
      const small = createInitialSkirmishState(2026, 'classic-river');
      expect(isMiniRaidEligibleMap(small.map)).toBe(false);
      expect(isMajorRaidEligibleMap(small.map)).toBe(false);
      expect((small.nests ?? []).filter((n) => n.nestKind === 'raid')).toHaveLength(0);

      // Medium map (northrend-tundra 60x46 = 2760) -> 1 mini 5-color raid nest (1 adult + 2 whelps)
      const medium = createInitialSkirmishState(2026, 'northrend-tundra', undefined, 4);
      expect(isMiniRaidEligibleMap(medium.map)).toBe(true);
      const medRaids = (medium.nests ?? []).filter((n) => n.nestKind === 'raid');
      expect(medRaids).toHaveLength(1);
      const miniNest = medRaids[0];
      expect(miniNest.raidTier).toBe('mini');
      expect(miniNest.dragonColor).toBeDefined();
      const raidMembers = medium.units.filter((u) => u.nestId === miniNest.id);
      expect(raidMembers).toHaveLength(3);
      const adult = raidMembers.find((u) => u.wildRole === 'guardian');
      const whelps = raidMembers.filter((u) => u.wildRole === 'patrol');
      expect(adult?.isElite).toBe(true);
      expect(adult?.isDetectorElite).toBe(true);
      expect(whelps).toHaveLength(2);
      expect(whelps.every((w) => !w.isElite && !w.isDetectorElite)).toBe(true);
      // Raid nest does not inflate getGlobalWildCap
      const wildOnlyCount = (medium.nests ?? []).filter((n) => n.alive && n.nestKind !== 'raid').length;
      expect(getGlobalWildCap(medium.nests ?? [])).toBe(Math.max(12, wildOnlyCount * 5));

      // Large map (sixteen-castles 96x66 = 6336) -> 1 major Onyxia raid nest only
      const large = createInitialSkirmishState(2026, 'sixteen-castles', undefined, 4);
      expect(isMajorRaidEligibleMap(large.map)).toBe(true);
      expect(isMiniRaidEligibleMap(large.map)).toBe(false);
      const largeRaids = (large.nests ?? []).filter((n) => n.nestKind === 'raid');
      expect(largeRaids).toHaveLength(1);
      expect(largeRaids[0].raidTier).toBe('major');
      const boss = large.units.find((u) => u.id === largeRaids[0].guardianUnitId);
      expect(boss?.typeId).toBe(CREEP_DRAGON_HERO_TEMPLATE_ID);
    });

    it('handles mini raid group aggro, no phase-2 spawn, disengage, clear rewards (ally whelp + 100G + 1 core + 25G participation), stealth & prisoner isolation', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGGGGGGC',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
      ]);
      const color = 'blue' as const;
      const def = DRAGON_FLIGHT_DEFS[color];
      const raidNest: WildNest = {
        id: 'raid-mini-blue-test',
        family: 'lion',
        center: { col: 8, row: 1 },
        level: 2,
        guardianUnitId: 'r-adult',
        nextUpgradeTurn: 9999,
        nextSpawnTurn: 9999,
        alive: true,
        nestKind: 'raid',
        raidTier: 'mini',
        dragonColor: color,
        raidState: 'idle',
        raidDamageBySide: { enemy: 35 }, // >= 25% of 106 total HP
        raidTotalHp: 106,
      };
      const adult = createGameUnit('r-adult', def.adultTemplateId, 'creep', { col: 8, row: 1 }, {
        hp: 1,
        nestId: raidNest.id,
        wildRole: 'guardian',
        isElite: true,
        isDetectorElite: true,
      });
      const whelp1 = createGameUnit('r-whelp-1', def.whelpTemplateId, 'creep', { col: 9, row: 1 }, {
        hp: 1,
        nestId: raidNest.id,
        wildRole: 'patrol',
        isElite: false,
        isDetectorElite: false,
      });
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 7, row: 1 });
      const pEnvoy = createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', { col: 10, row: 1 }, {
        stealth: true,
        isEnvoy: true,
      });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 16, row: 0 }, { race: 'orc' });

      // 1. Stealth isolation: adult (distance 2 from envoy at col 10) reveals; whelp alone does not
      const stealthOnlyWhelp = recalculateStealthDetection(
        makeTestState({
          map,
          units: [pHero, pEnvoy, eHero, whelp1],
          castleOwners: { '0,0': 'player', '16,0': 'enemy' },
          nests: [],
        }),
      );
      expect(stealthOnlyWhelp.units.find((u) => u.id === 'p-envoy')?.revealedToSides ?? []).toHaveLength(0);

      const stealthWithAdult = recalculateStealthDetection(
        makeTestState({
          map,
          units: [pHero, pEnvoy, eHero, adult],
          castleOwners: { '0,0': 'player', '16,0': 'enemy' },
          nests: [],
        }),
      );
      expect(stealthWithAdult.units.find((u) => u.id === 'p-envoy')?.revealedToSides).toContain('enemy');

      // 2. Attacking adult engages the raid nest (group aggro) and does NOT spawn phase-2 whelps
      const base = makeTestState({
        map,
        turn: 1,
        units: [pHero, eHero, adult, whelp1],
        castleOwners: { '0,0': 'player', '16,0': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        nests: [raidNest],
        townCores: {},
      });
      const hitAdult = attackUnit(base, 'p-hero', 'r-adult', pHero.weapons[0].id, createFixedRng([0.01, 0.01]));
      const afterAdultNest = hitAdult.state.nests?.find((n) => n.id === raidNest.id);
      expect(afterAdultNest?.raidState).toBe('engaged');
      expect(afterAdultNest?.alive).toBe(true); // whelp1 still alive
      expect(hitAdult.state.units.filter((u) => u.nestId === raidNest.id)).toHaveLength(1);

      // 3. Clearing last whelp completes raid: +100G + 1 Town Core + controllable blue whelp ally + 25G participation to enemy
      const pHero2 = createGameUnit('p-hero-2', 'warrior', 'player', { col: 8, row: 1 });
      const beforeClear: GameState = {
        ...hitAdult.state,
        units: [...hitAdult.state.units, pHero2],
      };
      const clearedRes = attackUnit(
        beforeClear,
        'p-hero-2',
        'r-whelp-1',
        pHero2.weapons[0].id,
        createFixedRng([0.01, 0.01]),
      );
      const clearedNest = clearedRes.state.nests?.find((n) => n.id === raidNest.id);
      expect(clearedNest?.alive).toBe(false);
      expect(clearedNest?.raidState).toBe('cleared');
      expect(clearedRes.state.gold.player).toBe(100 + MINI_RAID_CLEAR_GOLD);
      expect(clearedRes.state.gold.enemy).toBe(100 + MINI_RAID_PARTICIPATION_GOLD);
      expect(clearedRes.state.townCores?.player).toBe(1);

      const ally = clearedRes.state.units.find((u) => u.isRaidAlly);
      expect(ally).toBeDefined();
      expect(ally!.faction).toBe('player');
      expect(ally!.typeId).toBe(def.whelpTemplateId);
      expect(ally!.nestId).toBeUndefined();
      expect(ally!.wildRole).toBeUndefined();
      expect(ally!.isElite).toBeUndefined();
      expect(ally!.movesLeft).toBe(0);
      expect(ally!.hasAttacked).toBe(true);
      expect(getUnitPopulationCost(ally!)).toBe(1);

      // 4. Raid ally is immune to prisoner capture when killed by enemy
      const weakAlly: GameUnit = { ...ally!, hp: 1, position: { col: 15, row: 0 } };
      const killAllyState = makeTestState({
        map,
        activeFaction: 'enemy',
        units: [pHero, eHero, weakAlly],
        castleOwners: { '0,0': 'player', '16,0': 'enemy' },
      });
      const allyKilled = attackUnit(
        killAllyState,
        'e-hero',
        weakAlly.id,
        eHero.weapons[0].id,
        createFixedRng([0.01, 0.01]),
      );
      expect(allyKilled.state.prisoners ?? []).toHaveLength(0);
    });

    it('triggers major Onyxia phase-2 whelp summoning once at <= 50% HP and requires clearing summoned whelps for 200G + 2 cores + 50G participation', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGGGGGGC',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
      ]);
      const majorNest: WildNest = {
        id: 'raid-major-onyxia-test',
        family: 'lion',
        center: { col: 8, row: 1 },
        level: 3,
        guardianUnitId: 'r-onyxia',
        nextUpgradeTurn: 9999,
        nextSpawnTurn: 9999,
        alive: true,
        nestKind: 'raid',
        raidTier: 'major',
        dragonColor: 'black',
        raidState: 'idle',
        raidDamageBySide: { enemy: 40 }, // >= 25% of 143 total HP
        raidTotalHp: 143,
      };
      // Start Onyxia slightly above 50% (maxHp 85, half = 42, set hp = 45 so 1 hit drops <= 42 without killing)
      const onyxia = createGameUnit('r-onyxia', CREEP_DRAGON_HERO_TEMPLATE_ID, 'creep', { col: 8, row: 1 }, {
        hp: 45,
        nestId: majorNest.id,
        wildRole: 'guardian',
        isElite: true,
        isDetectorElite: true,
      });
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 7, row: 1 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 16, row: 0 }, { race: 'orc' });
      const state = makeTestState({
        map,
        turn: 1,
        units: [pHero, eHero, onyxia],
        castleOwners: { '0,0': 'player', '16,0': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        nests: [majorNest],
        townCores: {},
      });

      // First hit drops Onyxia <= 50% HP -> triggers phase-2 once and summons 2 whelp-black reinforcements
      const hit1 = attackUnit(state, 'p-hero', 'r-onyxia', pHero.weapons[0].id, createFixedRng([0.01, 0.99, 0.99, 0.99, 0.99, 0.99]));
      const nestAfter1 = hit1.state.nests?.find((n) => n.id === majorNest.id);
      expect(nestAfter1?.phaseTriggered).toBe(true);
      const summoned = hit1.state.units.filter(
        (u) => u.nestId === majorNest.id && u.typeId === 'whelp-black',
      );
      expect(summoned).toHaveLength(2);
      expect(summoned.every((w) => w.wildRole === 'patrol' && !w.isDetectorElite)).toBe(true);

      // Second hit while still <= 50% does NOT trigger phase-2 again
      const pUnit2 = createGameUnit('p-u2', 'warrior', 'player', { col: 7, row: 0 });
      const hit2 = attackUnit(
        { ...hit1.state, units: [...hit1.state.units, pUnit2] },
        'p-u2',
        'r-onyxia',
        pUnit2.weapons[0].id,
        createFixedRng([0.01, 0.99, 0.99, 0.99, 0.99, 0.99]),
      );
      expect(
        hit2.state.units.filter((u) => u.nestId === majorNest.id && u.typeId === 'whelp-black'),
      ).toHaveLength(2);

      // Killing Onyxia while summoned whelps remain alive does NOT clear the raid yet
      const onyxia1HpState: GameState = {
        ...hit2.state,
        units: [
          ...hit2.state.units.map((u) =>
            u.id === 'r-onyxia' ? { ...u, hp: 1 } : u,
          ),
          createGameUnit('p-finisher-1', 'hero-human', 'player', { col: 7, row: 2 }),
        ],
      };
      const killBoss = attackUnit(
        onyxia1HpState,
        'p-finisher-1',
        'r-onyxia',
        pHero.weapons[0].id,
        createFixedRng([0.01, 0.01]),
      );
      expect(killBoss.state.nests?.find((n) => n.id === majorNest.id)?.alive).toBe(true);
      expect(killBoss.state.townCores?.player ?? 0).toBe(0);

      // Clearing the remaining summoned whelps completes the major raid -> 200G + 2 cores + whelp-black ally + 50G participation
      let cur = killBoss.state;
      const remainingWhelps = cur.units.filter((u) => u.nestId === majorNest.id && u.hp > 0);
      remainingWhelps.forEach((w, idx) => {
        const killerId = `p-whelp-killer-${idx}`;
        const killerPos = getNeighbors(w.position, map).find(
          (nb) => !cur.units.some((u) => u.hp > 0 && hexKey(u.position) === hexKey(nb)),
        )!;
        const prep: GameState = {
          ...cur,
          units: [
            ...cur.units.map((u) => (u.id === w.id ? { ...u, hp: 1 } : u)),
            createGameUnit(killerId, 'hero-human', 'player', killerPos),
          ],
        };
        cur = attackUnit(prep, killerId, w.id, pHero.weapons[0].id, createFixedRng([0.01, 0.01])).state;
      });

      const finalNest = cur.nests?.find((n) => n.id === majorNest.id);
      expect(finalNest?.alive).toBe(false);
      expect(finalNest?.raidState).toBe('cleared');
      expect(cur.gold.player).toBe(100 + MAJOR_RAID_CLEAR_GOLD);
      expect(cur.gold.enemy).toBe(100 + MAJOR_RAID_PARTICIPATION_GOLD);
      expect(cur.townCores?.player).toBe(2);
      const ally = cur.units.find((u) => u.isRaidAlly);
      expect(ally?.typeId).toBe('whelp-black');
      expect(ally?.faction).toBe('player');
    });

    it('awakens unique Hogger on first gnoll Lv3 upgrade, never duplicates on second gnoll Lv3, and promotes regular gnoll-warlord after Hogger dies', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGGGGGGC',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
      ]);
      const pHero = createGameUnit('p-hero', 'hero-human', 'player', { col: 0, row: 0 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 16, row: 0 }, { race: 'orc' });
      const g1 = createGameUnit('gnoll-g1', 'gnoll-warlord', 'creep', { col: 5, row: 1 }, {
        nestId: 'gnoll-n1',
        wildRole: 'guardian',
        isElite: true,
        isDetectorElite: true,
      });
      const g1Pat = createGameUnit('gnoll-p1', 'gnoll-raider', 'creep', { col: 6, row: 1 }, {
        nestId: 'gnoll-n1',
        wildRole: 'patrol',
        xp: 10,
      });
      const g2 = createGameUnit('gnoll-g2', 'gnoll-warlord', 'creep', { col: 11, row: 1 }, {
        nestId: 'gnoll-n2',
        wildRole: 'guardian',
        isElite: true,
        isDetectorElite: true,
      });

      const base = makeTestState({
        map,
        turn: 1,
        units: [pHero, eHero, g1, g1Pat, g2],
        castleOwners: { '0,0': 'player', '16,0': 'enemy' },
        nests: [
          {
            id: 'gnoll-n1',
            family: 'gnoll',
            center: { col: 5, row: 1 },
            level: 2,
            guardianUnitId: 'gnoll-g1',
            nextUpgradeTurn: 2,
            nextSpawnTurn: 99,
            alive: true,
            nestKind: 'wild',
          },
          {
            id: 'gnoll-n2',
            family: 'gnoll',
            center: { col: 11, row: 1 },
            level: 2,
            guardianUnitId: 'gnoll-g2',
            nextUpgradeTurn: 3,
            nextSpawnTurn: 99,
            alive: true,
            nestKind: 'wild',
          },
        ],
      });

      // Turn 2: first gnoll nest reaches Lv3 -> awakens unique Hogger
      let cur = endTurn(endTurn(base));
      expect(cur.hoggerSpawned).toBe(true);
      const n1After = cur.nests?.find((n) => n.id === 'gnoll-n1');
      expect(n1After?.level).toBe(3);
      const hogger = cur.units.find((u) => u.id === n1After?.guardianUnitId);
      expect(hogger?.typeId).toBe(CREEP_HERO_TEMPLATE_ID);
      expect(hogger?.isNamedBoss).toBe(true);
      expect(hogger?.isElite).toBe(true);
      expect(hogger?.isDetectorElite).toBe(true);
      expect(calcWildKillReward(pHero, hogger!, cur.nests)?.gold).toBe(HOGGER_KILL_GOLD);

      // Turn 3: second gnoll nest reaches Lv3 -> stays regular gnoll-warlord (no second Hogger)
      cur = endTurn(endTurn(cur));
      const n2After = cur.nests?.find((n) => n.id === 'gnoll-n2');
      expect(n2After?.level).toBe(3);
      expect(cur.units.filter((u) => u.isNamedBoss)).toHaveLength(1);
      expect(cur.units.find((u) => u.id === n2After?.guardianUnitId)?.typeId).toBe('gnoll-warlord');

      // Kill Hogger -> after promotionTurn (6 turns), gnoll-p1 promotes to regular gnoll-warlord (not Hogger)
      const hoggerPos = cur.units.find((u) => u.isNamedBoss)!.position;
      const adj = getNeighbors(hoggerPos, map).find(
        (nb) => !cur.units.some((u) => u.hp > 0 && hexKey(u.position) === hexKey(nb)),
      )!;
      const killPrep: GameState = {
        ...cur,
        units: [
          ...cur.units.map((u) => (u.isNamedBoss ? { ...u, hp: 1 } : u)),
          createGameUnit('p-hogger-slayer', 'hero-human', 'player', adj),
        ],
      };
      const killed = attackUnit(
        killPrep,
        'p-hogger-slayer',
        hogger!.id,
        pHero.weapons[0].id,
        createFixedRng([0.01, 0.01]),
      ).state;
      expect(killed.hoggerSpawned).toBe(true);
      const promoTurn = killed.nests?.find((n) => n.id === 'gnoll-n1')?.promotionTurn;
      expect(promoTurn).toBeDefined();

      // Withdraw slayer away from gnoll territory so gnoll-p1 survives until promotionTurn
      let afterPromo: GameState = {
        ...killed,
        units: killed.units.filter((u) => u.id !== 'p-hogger-slayer'),
      };
      while (afterPromo.turn < promoTurn!) {
        afterPromo = endTurn(endTurn(afterPromo));
      }
      const newGuard = afterPromo.units.find(
        (u) => u.id === afterPromo.nests?.find((n) => n.id === 'gnoll-n1')?.guardianUnitId,
      );
      expect(newGuard?.id).toBe('gnoll-p1');
      expect(newGuard?.isElite).toBe(true);
      expect(newGuard?.isNamedBoss).toBeUndefined();
      expect(newGuard?.name).toBe(WILD_FAMILY_DEFS.gnoll.eliteTitle);
    });

    it('enforces map-size wild nest caps, hard global cap 42, and troll/ogre non-detector families', () => {
      const small = createInitialSkirmishState(2026, 'classic-river');
      const med = createInitialSkirmishState(2026, 'northrend-tundra', undefined, 4);
      const large = createInitialSkirmishState(2026, 'azeroth-grand-war', undefined, 4);

      expect(getMaxWildNestsForMap(small.map)).toBe(4);
      expect((small.nests ?? []).filter((n) => n.nestKind !== 'raid').length).toBeLessThanOrEqual(4);
      expect(getMaxWildNestsForMap(med.map)).toBe(6);
      expect((med.nests ?? []).filter((n) => n.nestKind !== 'raid').length).toBeLessThanOrEqual(6);
      expect(getMaxWildNestsForMap(large.map)).toBe(7);
      expect((large.nests ?? []).filter((n) => n.nestKind !== 'raid').length).toBeLessThanOrEqual(7);

      // Troll and Ogre elites are non-detector
      expect(WILD_FAMILY_DEFS.troll.isDetectorElite).toBe(false);
      expect(WILD_FAMILY_DEFS.ogre.isDetectorElite).toBe(false);

      // Global wild cap is hard-capped at 42
      const tenNests: WildNest[] = Array.from({ length: 10 }, (_, idx) => ({
        id: `n-${idx}`,
        family: 'lion',
        center: { col: idx, row: 0 },
        level: 1,
        nextUpgradeTurn: 10,
        nextSpawnTurn: 10,
        alive: true,
        nestKind: 'wild',
      }));
      expect(getGlobalWildCap(tenNests)).toBe(WILD_GLOBAL_MAX_CAP);
    });

    it('resolves simulated duel subjugation (win at 45% HP with real damage, fail non-lethal >= 1 HP, blocks elites/Hogger/raid/pop-full)', () => {
      const map = createMapFromAscii([
        'CGGGGGGGC',
        'GGGGGGGGG',
      ]);
      const trollRecruiter = createGameUnit('p-troll', 'warrior', 'player', { col: 2, row: 0 }, {
        race: 'troll',
        hp: 40,
      });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 8, row: 0 }, { race: 'orc' });
      const weakTrollCreep = createGameUnit('c-troll-weak', 'forest-troll-berserker', 'creep', { col: 3, row: 0 }, {
        hp: 10,
        nestId: 'n-troll',
        wildRole: 'patrol',
      });
      const strongTrollCreep = createGameUnit('c-troll-strong', 'forest-troll-berserker', 'creep', { col: 2, row: 1 }, {
        hp: 44,
        nestId: 'n-troll',
        wildRole: 'patrol',
      });
      const eliteTroll = createGameUnit('c-troll-elite', 'forest-troll-warlord', 'creep', { col: 1, row: 1 }, {
        nestId: 'n-troll',
        wildRole: 'guardian',
        isElite: true,
      });
      const raidTroll = createGameUnit('c-raid', 'forest-troll-berserker', 'creep', { col: 1, row: 0 }, {
        nestId: 'n-raid',
        wildRole: 'patrol',
      });

      const base = makeTestState({
        map,
        turn: 1,
        units: [trollRecruiter, eHero, weakTrollCreep, strongTrollCreep, eliteTroll, raidTroll],
        castleOwners: { '0,0': 'player', '8,0': 'enemy' },
        nests: [
          { id: 'n-troll', family: 'troll', center: { col: 4, row: 1 }, level: 1, nextUpgradeTurn: 10, nextSpawnTurn: 10, alive: true, nestKind: 'wild' },
          { id: 'n-raid', family: 'lion', center: { col: 5, row: 1 }, level: 2, nextUpgradeTurn: 9999, nextSpawnTurn: 9999, alive: true, nestKind: 'raid', raidTier: 'mini', dragonColor: 'red' },
        ],
      });

      // Blocked on elite & raid units
      expect(canSubjugateCreep(base, trollRecruiter, eliteTroll)).toBe(false);
      expect(canSubjugateCreep(base, trollRecruiter, raidTroll)).toBe(false);

      // Blocked when population is full (castle cap = 6; add 5 warriors = 6 used)
      const fullPopState: GameState = {
        ...base,
        units: [
          ...base.units,
          ...Array.from({ length: 5 }, (_, i) =>
            createGameUnit(`p-fill-${i}`, 'warrior', 'player', { col: i, row: 1 }),
          ),
        ],
      };
      expect(canSubjugateCreep(fullPopState, trollRecruiter, weakTrollCreep)).toBe(false);

      // 1. Win against weakened target: recruiter takes damage, target joins at <= 45% HP & clears wild fields
      const winRes = subjugateCreep(base, 'p-troll', 'c-troll-weak', createFixedRng([0.01, 0.01, 0.01, 0.01]));
      expect(winRes.subjugated).toBe(true);
      expect(winRes.rounds).toBeGreaterThanOrEqual(1);
      const recAfterWin = winRes.state.units.find((u) => u.id === 'p-troll')!;
      expect(recAfterWin.hasAttacked).toBe(true);
      expect(recAfterWin.hp).toBeGreaterThanOrEqual(1);
      const converted = winRes.state.units.find((u) => u.id === 'c-troll-weak')!;
      expect(converted.faction).toBe('player');
      expect(converted.race).toBe('troll');
      expect(converted.nestId).toBeUndefined();
      expect(converted.wildRole).toBeUndefined();
      expect(converted.hp).toBeLessThanOrEqual(Math.round(converted.maxHp * 0.45));
      expect(converted.hasAttacked).toBe(true);

      // 2. Disadvantaged duel (1 HP recruiter vs full HP berserker) fails non-lethally (both >= 1 HP, target stays creep)
      const weakRecState: GameState = {
        ...base,
        units: base.units.map((u) =>
          u.id === 'p-troll' ? { ...u, hp: 5 } : u,
        ),
      };
      const failRes = subjugateCreep(
        weakRecState,
        'p-troll',
        'c-troll-strong',
        createFixedRng([0.99, 0.99, 0.99, 0.01, 0.01, 0.01]),
      );
      expect(failRes.subjugated).toBe(false);
      const recAfterFail = failRes.state.units.find((u) => u.id === 'p-troll')!;
      const tarAfterFail = failRes.state.units.find((u) => u.id === 'c-troll-strong')!;
      expect(recAfterFail.hp).toBeGreaterThanOrEqual(1);
      expect(recAfterFail.hasAttacked).toBe(true);
      expect(tarAfterFail.faction).toBe('creep');
      expect(tarAfterFail.nestId).toBe('n-troll');
      expect(tarAfterFail.hp).toBeGreaterThanOrEqual(1);
      // Simulated duel increases per-nest kinAffinity (+15, once per nest per turn), does NOT touch racialHatred/mercHatred, and sets non-hostile truce
      expect(getNestKinAffinity(failRes.state, 'player', 'n-troll')).toBe(15);
      expect(failRes.state.racialHatred).toEqual(weakRecState.racialHatred);
      expect(failRes.state.mercHatred).toEqual(weakRecState.mercHatred);
      expect(tarAfterFail.sparringTruceSides?.player).toBe(weakRecState.turn + 1);
      const afterCreepTurn = endTurn(endTurn(failRes.state));
      expect(afterCreepTurn.units.find((u) => u.id === 'p-troll')?.hp).toBe(recAfterFail.hp);
    });

    it('isolates per-nest kinAffinity & nestPacts, enforces 3-tier pact costs (70G/40G/20G) with zero-affinity hard sign, and handles pact benefits, breach cooldown, and cleanup', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGGGGGGGC',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
        'GGGGGGGGGGGGGGGGG',
      ]);
      const nestA: WildNest = {
        id: 'nest-troll-A',
        family: 'troll',
        center: { col: 5, row: 1 },
        level: 2,
        guardianUnitId: 'troll-gA',
        nextUpgradeTurn: 99,
        nextSpawnTurn: 99,
        alive: true,
        nestKind: 'wild',
      };
      const nestB: WildNest = {
        id: 'nest-troll-B',
        family: 'troll',
        center: { col: 11, row: 1 },
        level: 1,
        guardianUnitId: 'troll-gB',
        nextUpgradeTurn: 99,
        nextSpawnTurn: 99,
        alive: true,
        nestKind: 'wild',
      };
      const pEnvoy = createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', { col: 4, row: 1 }, {
        race: 'troll',
        stealth: true,
        isEnvoy: true,
      });
      const pWarrior = createGameUnit('p-war', 'warrior', 'player', { col: 6, row: 1 }, {
        race: 'troll',
        hp: 20,
      });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 16, row: 0 }, {
        race: 'orc',
      });
      const guardA = createGameUnit('troll-gA', 'forest-troll-warlord', 'creep', { col: 5, row: 1 }, {
        nestId: nestA.id,
        wildRole: 'guardian',
        isElite: true,
      });
      const patA = createGameUnit('troll-pA', 'forest-troll-berserker', 'creep', { col: 5, row: 2 }, {
        nestId: nestA.id,
        wildRole: 'patrol',
      });
      const guardB = createGameUnit('troll-gB', 'forest-troll-warlord', 'creep', { col: 11, row: 1 }, {
        nestId: nestB.id,
        wildRole: 'guardian',
        isElite: true,
      });

      const base = makeTestState({
        map,
        turn: 1,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'troll', enemy: 'orc' },
        units: [pEnvoy, pWarrior, eHero, guardA, patA, guardB],
        castleOwners: { '0,0': 'player', '16,0': 'enemy' },
        gold: createGoldMap({ player: 69, enemy: 100 }),
        nests: [nestA, nestB],
        kinAffinity: {},
        nestPacts: {},
        nestPactCooldownUntil: {},
      });

      // 1. 3-tier cost formula check
      expect(getNestPactCost(0)).toBe(70);
      expect(getNestPactCost(29)).toBe(70);
      expect(getNestPactCost(30)).toBe(40);
      expect(getNestPactCost(59)).toBe(40);
      expect(getNestPactCost(60)).toBe(20);

      // 2. Zero affinity with 69G -> blocked; with 70G -> hard-sign succeeds, envoy kept & exhausted, affinity jumps to 60
      expect(canSignNestKinPact(base, 'player', 'p-envoy', nestA.id).ok).toBe(false);
      const with70G: GameState = { ...base, gold: createGoldMap({ player: 70, enemy: 100 }) };
      const signed = signNestKinPact(with70G, 'player', 'p-envoy', nestA.id);
      expect(signed.signed).toBe(true);
      expect(signed.cost).toBe(70);
      expect(signed.state.gold.player).toBe(0);
      expect(hasNestKinPact(signed.state, nestA.id, 'player')).toBe(true);
      expect(getNestKinAffinity(signed.state, 'player', nestA.id)).toBe(60);
      // Envoy is NOT consumed, only exhausted for the turn
      const envoyAfter = signed.state.units.find((u) => u.id === 'p-envoy')!;
      expect(envoyAfter).toBeDefined();
      expect(envoyAfter.hasAttacked).toBe(true);

      // 3. Single-nest isolation: Nest B is completely unaffected!
      expect(hasNestKinPact(signed.state, nestB.id, 'player')).toBe(false);
      expect(getNestKinAffinity(signed.state, 'player', nestB.id)).toBe(0);

      // 4. Tier 2 (affinity 30 -> 40G) & Tier 3 (affinity 60 -> 20G), plus non-kin / non-envoy / distance > 2 blocks
      const midAffState: GameState = {
        ...with70G,
        kinAffinity: { player: { [nestA.id]: 30 } },
      };
      expect(signNestKinPact(midAffState, 'player', 'p-envoy', nestA.id).cost).toBe(40);
      const highAffState: GameState = {
        ...with70G,
        kinAffinity: { player: { [nestA.id]: 60 } },
      };
      expect(signNestKinPact(highAffState, 'player', 'p-envoy', nestA.id).cost).toBe(20);
      // Non-envoy blocked
      expect(canSignNestKinPact(with70G, 'player', 'p-war', nestA.id).ok).toBe(false);
      // Distance > 2 blocked (p-envoy at col 4, nestB at col 11)
      expect(canSignNestKinPact(with70G, 'player', 'p-envoy', nestB.id).ok).toBe(false);
      // Non-kin faction blocked (human trying to sign with troll nest)
      const humanState: GameState = {
        ...with70G,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        units: with70G.units.map((u) =>
          u.faction === 'player' ? { ...u, race: 'human' as const } : u,
        ),
      };
      expect(canSignNestKinPact(humanState, 'player', 'p-envoy', nestA.id).ok).toBe(false);

      // 5. Pact benefits: during creep turn, nest A units do NOT attack p-war (standing at 6,1 inside nestA territory), and p-war heals +2 HP at Turn 2 start!
      const afterRound = endTurn(endTurn(signed.state));
      const warAfterRound = afterRound.units.find((u) => u.id === 'p-war')!;
      expect(warAfterRound.hp).toBe(22); // 20 + 2 HP pact territory heal, 0 damage from guardA/patA

      // 6. Breach: normal attack by player against guardA immediately breaks pact, resets affinity to 0, sets 3-turn cooldown
      const guardANow = afterRound.units.find((u) => u.id === 'troll-gA')!;
      const adjToGuardA = getNeighbors(guardANow.position, map).find(
        (nb) => !afterRound.units.some((u) => u.hp > 0 && u.id !== 'p-war' && hexKey(u.position) === hexKey(nb)),
      )!;
      const breached = attackUnit(
        {
          ...afterRound,
          gold: createGoldMap({ player: 100, enemy: 100 }),
          units: afterRound.units.map((u) =>
            u.id === 'p-war' ? { ...u, position: adjToGuardA } : u,
          ),
        },
        'p-war',
        'troll-gA',
        pWarrior.weapons[0].id,
        createFixedRng([0.5, 0.5]),
      ).state;
      expect(hasNestKinPact(breached, nestA.id, 'player')).toBe(false);
      expect(getNestKinAffinity(breached, 'player', nestA.id)).toBe(0);
      expect(getNestPactCooldownRemaining(breached, nestA.id, 'player')).toBe(3);
      // Cannot re-sign during cooldown even with 100G
      expect(canSignNestKinPact(breached, 'player', 'p-envoy', nestA.id).ok).toBe(false);

      // 7. Clearing old nest removes pact/cooldown and migrated new nest starts fresh
      const unguardedNestA: GameState = {
        ...signed.state,
        units: signed.state.units.filter((u) => u.id !== 'troll-gA'),
      };
      const clearedByEnemy = clearWildNest(unguardedNestA, nestA.id, 'enemy');
      expect(hasNestKinPact(clearedByEnemy, nestA.id, 'player')).toBe(false);
    });
  });

  describe('Fair randomization: 7-family Bag Shuffle dynamic nests, random castle slots, and turnOrder', () => {
    it('produces identical dynamic nests, castle assignments, and turnOrder for the same seed', () => {
      const s1 = createInitialSkirmishState(20261228, 'twin-castles', undefined, 4);
      const s2 = createInitialSkirmishState(20261228, 'twin-castles', undefined, 4);

      expect(s1.turnOrder).toEqual(s2.turnOrder);
      expect(s1.activeFaction).toBe(s2.activeFaction);
      expect(s1.castleOwners).toEqual(s2.castleOwners);
      const nests1 = (s1.nests ?? [])
        .filter((n) => n.nestKind !== 'raid')
        .map((n) => ({ family: n.family, center: n.center }));
      const nests2 = (s2.nests ?? [])
        .filter((n) => n.nestKind !== 'raid')
        .map((n) => ({ family: n.family, center: n.center }));
      expect(nests1).toEqual(nests2);
    });

    it('across 140 seeds on twin-castles: covers all non-snow wild families near P1, no duplicates when <=10, rotates castles & turnOrder[0], and keeps distance invariants', () => {
      const nearestFamilyCounts: Record<string, number> = {};
      const firstTurnCounts: Record<string, number> = {};
      const p1CastleSlots = new Set<string>();

      for (let i = 0; i < 140; i++) {
        const seed = 10001 + i * 7919;
        const st = createInitialSkirmishState(seed, 'twin-castles', undefined, 4);

        const order = getTurnOrder(st);
        expect(order).toHaveLength(4);
        expect(st.activeFaction).toBe(order[0]);
        firstTurnCounts[order[0]] = (firstTurnCounts[order[0]] ?? 0) + 1;

        const allCastleCoords: OffsetCoord[] = [];
        const p1CastleCoords: OffsetCoord[] = [];
        for (const [key, owner] of Object.entries(st.castleOwners)) {
          const [cStr, rStr] = key.split(',');
          const coord = { col: Number(cStr), row: Number(rStr) };
          allCastleCoords.push(coord);
          if (owner === 'player') p1CastleCoords.push(coord);
        }
        expect(p1CastleCoords.length).toBeGreaterThan(0);
        const p1Key = p1CastleCoords
          .map((c) => hexKey(c))
          .sort()
          .join('|');
        p1CastleSlots.add(p1Key);

        const wildNests = (st.nests ?? []).filter((n) => n.nestKind !== 'raid' && n.alive);
        expect(wildNests.length).toBeGreaterThan(0);

        if (wildNests.length <= ALL_WILD_FAMILY_IDS.length) {
          const uniqueFams = new Set(wildNests.map((n) => getNestWildFamilyId(n)));
          expect(uniqueFams.size).toBe(wildNests.length);
        }

        for (let a = 0; a < wildNests.length; a++) {
          for (const cc of allCastleCoords) {
            expect(hexDistance(wildNests[a].center, cc)).toBeGreaterThanOrEqual(5);
          }
          for (let b = a + 1; b < wildNests.length; b++) {
            expect(
              hexDistance(wildNests[a].center, wildNests[b].center),
            ).toBeGreaterThanOrEqual(4);
          }
        }

        let nearest = wildNests[0];
        let bestDist = Number.POSITIVE_INFINITY;
        for (const n of wildNests) {
          const d = p1CastleCoords.reduce(
            (m, c) => Math.min(m, hexDistance(n.center, c)),
            Number.POSITIVE_INFINITY,
          );
          if (d < bestDist) {
            bestDist = d;
            nearest = n;
          }
        }
        const nearestFam = getNestWildFamilyId(nearest);
        nearestFamilyCounts[nearestFam] = (nearestFamilyCounts[nearestFam] ?? 0) + 1;
      }

      for (const fam of ALL_WILD_FAMILY_IDS) {
        if (fam === 'frost-wolf') continue; // twin-castles has no snow terrain
        expect(nearestFamilyCounts[fam] ?? 0).toBeGreaterThan(0);
      }
      expect(p1CastleSlots.size).toBeGreaterThanOrEqual(3);
      expect(Object.keys(firstTurnCounts).length).toBe(4);
    });

    it('advances turn and runs creep phase only after the last side in shuffled turnOrder finishes, and handles AI as turnOrder[0]', () => {
      let aiFirstState: GameState | null = null;
      for (let seed = 1; seed <= 50; seed++) {
        const candidate = createInitialSkirmishState(seed, 'classic-river', undefined, 2);
        if (candidate.activeFaction === 'enemy') {
          aiFirstState = candidate;
          break;
        }
      }
      expect(aiFirstState).not.toBeNull();
      const s0 = aiFirstState!;
      expect(getTurnOrder(s0)).toEqual(['enemy', 'player']);

      const aiRes = runAiTurn(s0);
      expect(aiRes.state.turn).toBe(1);
      expect(aiRes.state.activeFaction).toBe('player');

      const turn2 = endTurn(aiRes.state);
      expect(turn2.turn).toBe(2);
      expect(turn2.activeFaction).toBe('enemy');
      expect(turn2.timeOfDay).toBe('day');
    });
  });

  describe('Five Core Rule Updates (無主直佔、英雄人口、城堡附屬擴張、建築領地擴大)', () => {
    it('allows direct capture of unowned villages and towns (0 gold, 0 town cores, immediate pop/income/territory update, AI prioritizes)', () => {
      const map = createMapFromAscii([
        'CGGVGGT',
        'GGGGGGG',
        'GGGGGGC',
      ]);
      const p1 = createGameUnit('p1', 'warrior', 'player', { col: 2, row: 0 });
      const e1 = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 0 }, { race: 'orc' });
      const state = makeTestState({
        map,
        units: [p1, e1],
        castleOwners: { '0,0': 'player', '6,2': 'enemy' },
        buildingHp: buildInitialBuildingHp(map),
        gold: createGoldMap({ player: 100, enemy: 100 }),
        townCores: { player: 0, enemy: 0 },
      });

      const villageCoord = { col: 3, row: 0 };
      const townCoord = { col: 6, row: 0 };
      expect(isSiegeableBuilding(state, villageCoord, 'player')).toBe(false);
      expect(isSiegeableBuilding(state, townCoord, 'enemy')).toBe(false);

      // Player directly captures unowned village without spending gold or town cores
      const capCapBefore = getSidePopulationCap(state, 'player');
      const incBeforeObj = getFactionIncome(state, 'player');
      const capVillage = moveUnit(state, 'p1', villageCoord);
      expect(capVillage.moved).toBe(true);
      expect(capVillage.capturedVillage).toBe(true);
      expect(capVillage.state.villageOwners[hexKey(villageCoord)]).toBe('player');
      expect(capVillage.state.gold.player).toBe(100);
      expect(capVillage.state.townCores?.player ?? 0).toBe(0);
      expect(getSidePopulationCap(capVillage.state, 'player')).toBe(capCapBefore + 2);
      const incAfterObj = getFactionIncome(capVillage.state, 'player');
      expect(incAfterObj.netIncome).toBe(
        incBeforeObj.netIncome +
          GOLD_PER_VILLAGE +
          (incAfterObj.territoryIncome - incBeforeObj.territoryIncome),
      );
      expect(computeBuildingTerritoryMap(capVillage.state)[hexKey(villageCoord)]?.owner).toBe('player');

      // Enemy AI prioritizes directly capturing the adjacent unowned town
      const aiTurnState: GameState = {
        ...capVillage.state,
        activeFaction: 'enemy',
      };
      const aiChoice = chooseBestUnitAction(aiTurnState, 'e1');
      expect(aiChoice?.kind).toBe('move');
      expect(aiChoice?.moveTo).toEqual(townCoord);
      const capTown = moveUnit(aiTurnState, 'e1', townCoord);
      expect(capTown.moved).toBe(true);
      expect(capTown.capturedVillage).toBe(true);
      expect(capTown.state.villageOwners[hexKey(townCoord)]).toBe('enemy');
      expect(capTown.state.gold.enemy).toBe(100);
      expect(capTown.state.townCores?.enemy ?? 0).toBe(0);
      expect(getSidePopulationCap(capTown.state, 'enemy')).toBe(10); // Castle 6 + Town 4
    });

    it('counts heroes toward population (Lv1-3=1, Lv4-6=2, Lv7+=3) while Rexxar animal companions cost 0 before/after split & recall', () => {
      const map = createMapFromAscii([
        'CGGGG',
        'GGGGG',
        'GGGGC',
      ]);
      const rexxar = createGameUnit('p-rexxar', 'hero-hybrid-rexxar', 'player', { col: 2, row: 1 }, { level: 4 });
      const eHero = createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 4, row: 2 }, { level: 7 });
      const state = makeTestState({
        map,
        units: [rexxar, eHero],
        castleOwners: { '0,0': 'player', '4,2': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
      });

      // Lv4 Rexxar = 2 pop; Lv7 Enemy Hero = 3 pop
      expect(getSidePopulationUsed(state, 'player')).toBe(2);
      expect(getSidePopulationUsed(state, 'enemy')).toBe(3);

      // Split Rexxar companions (Misha, Huffer, Leokk) -> all 3 companions cost 0 pop!
      const splitRes = splitRexxarCompanions(state, 'p-rexxar');
      expect(splitRes.spawnedUnits.length).toBeGreaterThan(0);
      expect(getSidePopulationUsed(splitRes.state, 'player')).toBe(2);
      for (const comp of splitRes.spawnedUnits) {
        expect(getUnitPopulationCost(comp)).toBe(0);
      }

      // Recall companions -> total pop stays 2 (no double deduction or drift)
      const nextTurnState = endTurn(endTurn(splitRes.state));
      const recalledState = recallRexxarCompanions(nextTurnState, 'p-rexxar');
      expect(recalledState.units.some((u) => u.summonerId === 'p-rexxar')).toBe(false);
      expect(getSidePopulationUsed(recalledState, 'player')).toBe(2);
    });

    it('normalizes starting castles to 1 keep + 2 annexes across maps, expands +1/level up to 6 annexes (capped at Lv6-7), does not double-count pop/income, and persists via save/load', () => {
      const mapsToCheck = ['twin-castles', 'northrend-tundra', 'azeroth-grand-war'] as const;
      for (const mapId of mapsToCheck) {
        const st = createInitialSkirmishState(777, mapId, undefined, 2);
        for (const side of st.activeSides!) {
          const ownedKeys = Object.entries(st.castleOwners)
            .filter(([, o]) => o === side)
            .map(([k]) => k);
          expect(ownedKeys).toHaveLength(1 + INITIAL_CASTLE_ANNEX_COUNT);
          const keepKeys = ownedKeys.filter((k) => st.castleLevels?.[k] !== undefined);
          expect(keepKeys).toHaveLength(1);
          expect(st.castleLevels?.[keepKeys[0]]).toBe(1);
          expect(getSidePopulationCap(st, side)).toBe(6);
        }
      }

      // Upgrade Lv1 -> Lv7 on twin-castles and verify annex count, pop cap, income, and save/load persistence
      let st = createInitialSkirmishState(888, 'twin-castles', undefined, 2);
      st = { ...st, activeFaction: 'player', gold: createGoldMap({ player: 1000 }) };
      const playerKeepKey = Object.entries(st.castleOwners).find(
        ([k, o]) => o === 'player' && st.castleLevels?.[k] !== undefined,
      )![0];
      const [kCol, kRow] = playerKeepKey.split(',').map(Number);
      const keepCoord = { col: kCol, row: kRow };

      const expectedAnnexByLevel: Record<number, number> = {
        1: 2,
        2: 3,
        3: 4,
        4: 5,
        5: 6,
        6: 6,
        7: 6,
      };
      expect(getOwnedCastleCluster(st, keepCoord, 'player').length - 1).toBe(expectedAnnexByLevel[1]);

      for (let targetLv = 2; targetLv <= 7; targetLv++) {
        const up = upgradeBuilding(st, keepCoord);
        expect(up.upgraded).toBe(true);
        st = up.state;
        const cluster = getOwnedCastleCluster(st, keepCoord, 'player');
        expect(cluster.length - 1).toBe(expectedAnnexByLevel[targetLv]);
        // Population cap & income depend strictly on castle level, never double-counted by annex count
        expect(getSidePopulationCap(st, 'player')).toBe(getCastlePopulationCap(targetLv));
        expect(getFactionIncome(st, 'player').castleCount).toBe(1);
      }

      // Save & load preserves all 7 castle hexes (1 keep + 6 annexes) and Lv7
      const json = serializeGameSave(st, { player: 'manual', enemy: 'ai' });
      const parsed = parseGameSave(json);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const loadedCluster = getOwnedCastleCluster(parsed.payload.state, keepCoord, 'player');
        expect(loadedCluster).toHaveLength(1 + MAX_CASTLE_ANNEX_COUNT);
        expect(getCastleKeepAndLevel(parsed.payload.state, keepCoord, 'player')?.level).toBe(7);
      }
    });

    it('expands building territory radius on upgrade with cap, enforces overlap priority, updates on capture, and never overwrites enemy buildings or wild nest cores', () => {
      // Check radius progression table
      expect(getBuildingTerritoryRadius('village', 1)).toBe(1);
      expect(getBuildingTerritoryRadius('village', 2)).toBe(2);
      expect(getBuildingTerritoryRadius('village', 4)).toBe(3);
      expect(getBuildingTerritoryRadius('town', 1)).toBe(2);
      expect(getBuildingTerritoryRadius('town', 3)).toBe(4);
      expect(getBuildingTerritoryRadius('castle', 1)).toBe(2);
      expect(getBuildingTerritoryRadius('castle', 2)).toBe(3);
      expect(getBuildingTerritoryRadius('castle', 3)).toBe(4);
      expect(getBuildingTerritoryRadius('castle', 4)).toBe(5);
      expect(getBuildingTerritoryRadius('castle', 5)).toBe(6);
      expect(getBuildingTerritoryRadius('castle', 6)).toBe(7);
      expect(getBuildingTerritoryRadius('castle', 7)).toBe(8);
      expect(getBuildingTerritoryRadius('castle', 9)).toBe(8);

      const map = createMapFromAscii([
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGCGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
      ]);
      const keepCoord = { col: 6, row: 5 };
      const nestCenter = { col: 8, row: 5 }; // distance 2 from keep (inside castle territory radius)
      const activeNest: WildNest = {
        id: 'nest-test-1',
        family: 'lion',
        center: nestCenter,
        level: 1,
        nextUpgradeTurn: 8,
        nextSpawnTurn: 6,
        alive: true,
      };
      let st = makeTestState({
        map,
        castleOwners: { [hexKey(keepCoord)]: 'player' },
        castleLevels: { [hexKey(keepCoord)]: 1 },
        nests: [activeNest],
        gold: createGoldMap({ player: 1000 }),
        units: [
          createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }),
          createGameUnit('e1', 'warrior', 'enemy', { col: 12, row: 10 }),
        ],
      });

      const countLv1 = getBuildingTerritoryHexes(st, keepCoord).length;
      // Wild nest core is never overwritten by castle territory
      expect(computeBuildingTerritoryMap(st)[hexKey(nestCenter)]).toBeUndefined();

      st = upgradeBuilding(st, keepCoord).state; // Lv2 -> R3
      const countLv2 = getBuildingTerritoryHexes(st, keepCoord).length;
      expect(countLv2).toBeGreaterThan(countLv1);

      st = upgradeBuilding(st, keepCoord).state; // Lv3 -> R4
      const countLv3 = getBuildingTerritoryHexes(st, keepCoord).length;
      expect(countLv3).toBeGreaterThan(countLv2);

      st = upgradeBuilding(st, keepCoord).state; // Lv4 -> R5
      const countLv4 = getBuildingTerritoryHexes(st, keepCoord).length;
      expect(countLv4).toBeGreaterThan(countLv3);

      st = upgradeBuilding(st, keepCoord).state; // Lv5 -> R6
      const countLv5 = getBuildingTerritoryHexes(st, keepCoord).length;
      expect(countLv5).toBeGreaterThan(countLv4);

      st = upgradeBuilding(st, keepCoord).state; // Lv6 -> R7
      const countLv6 = getBuildingTerritoryHexes(st, keepCoord).length;
      expect(countLv6).toBeGreaterThan(countLv5);
      expect(computeBuildingTerritoryMap(st)[hexKey(nestCenter)]).toBeUndefined();

      // Overlap priority: closer wins; at equal distance, higher level wins; enemy building hex itself is never overwritten
      const overlapMap = createMapFromAscii([
        'GGGGGGGGGGG',
        'GGVGGGGGGVG',
        'GGGGGGGGGGG',
      ]);
      // Player town at (2,1) (R2, level 2) vs Enemy village at (6,1) (R1, level 1) -> midpoint (4,1) is dist 2 from player & dist 2 from enemy (outside enemy R1)
      // Put Enemy village at (4,1) (dist 2 from player town at (2,1)):
      // - (3,1) is dist 1 from both -> player town (level 2) beats enemy village (level 1)!
      // - (4,1) is enemy village itself -> NEVER overwritten by player territory!
      const overlapMap2 = createMapFromAscii([
        'GGGGGGG',
        'GGTGVGG',
        'GGGGGGG',
      ]);
      const overlapState = makeTestState({
        map: overlapMap2,
        villageOwners: { '2,1': 'player', '4,1': 'enemy' },
        units: [
          createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 }),
          createGameUnit('e1', 'warrior', 'enemy', { col: 6, row: 2 }),
        ],
      });
      const claims = computeBuildingTerritoryMap(overlapState);
      expect(claims['3,1']?.owner).toBe('player'); // equal dist 1, Town Lv2 > Village Lv1
      expect(claims['4,1']?.owner).toBe('enemy'); // enemy building hex stays enemy

      // Ownership transfer immediately transfers territory to new owner
      const transferredState: GameState = {
        ...overlapState,
        villageOwners: { '2,1': 'enemy', '4,1': 'enemy' },
      };
      expect(computeBuildingTerritoryMap(transferredState)['2,1']?.owner).toBe('enemy');
      expect(computeBuildingTerritoryMap(transferredState)['1,1']?.owner).toBe('enemy');
      expect(overlapMap.cols).toBe(11);
    });
  });

  describe('Ogre Raider, Race/Alignment Inheritance & Two-Headed Full-Pool Awakening', () => {
    it('inherits faction race and alignment on recruited regular units, envoys, and Ogre Raider for non-human factions', () => {
      const map = createMapFromAscii([
        'CCCGG',
        'GGGGG',
        'GGCCC',
      ]);
      const state = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'ogre', enemy: 'orc' },
        castleOwners: {
          '0,0': 'player',
          '1,0': 'player',
          '2,0': 'player',
          '2,2': 'enemy',
          '3,2': 'enemy',
          '4,2': 'enemy',
        },
        gold: createGoldMap({ player: 200, enemy: 200 }),
        units: [
          createGameUnit('p-hero', 'hero-ogre', 'player', { col: 0, row: 1 }, { race: 'ogre', alignment: 'neutral' }),
          createGameUnit('e-hero', 'hero-orc', 'enemy', { col: 4, row: 1 }, { race: 'orc', alignment: 'chaotic' }),
        ],
      });

      const recWarrior = recruitUnit(state, 'warrior', { col: 0, row: 0 });
      expect(recWarrior.recruitedUnit?.race).toBe('ogre');
      expect(recWarrior.recruitedUnit?.alignment).toBe('neutral');

      const recEnvoy = recruitUnit(recWarrior.state, ENVOY_TEMPLATE_ID, { col: 1, row: 0 });
      expect(recEnvoy.recruitedUnit?.race).toBe('ogre');
      expect(recEnvoy.recruitedUnit?.alignment).toBe('neutral');
      expect(recEnvoy.recruitedUnit?.name).toBe('食人魔使者');

      const recRaider = recruitUnit(recEnvoy.state, 'ogre-raider', { col: 2, row: 0 });
      expect(recRaider.recruitedUnit?.race).toBe('ogre');
      expect(recRaider.recruitedUnit?.alignment).toBe('neutral');
      expect(recRaider.recruitedUnit?.maxMoves).toBe(7);
      expect(getUnitPopulationCost(recRaider.recruitedUnit!)).toBe(1);

      // Orc enemy recruiting shared warrior also inherits orc / chaotic
      const orcTurn = { ...recRaider.state, activeFaction: 'enemy' as const };
      const orcWarrior = recruitUnit(orcTurn, 'warrior', { col: 2, row: 2 });
      expect(orcWarrior.recruitedUnit?.race).toBe('orc');
      expect(orcWarrior.recruitedUnit?.alignment).toBe('chaotic');
    });

    it('adds Ogre Raider (MP 7, high stats/cost like Dragonkin, 1 pop) while keeping existing Ogre units at MP 5, and preserves MP 7 on awakening', () => {
      const raiderTpl = UNIT_TEMPLATES['ogre-raider'];
      const vanguardTpl = UNIT_TEMPLATES['dragonkin-vanguard'];
      expect(raiderTpl).toBeDefined();
      expect(raiderTpl.level).toBe(1);
      expect(raiderTpl.maxMoves).toBe(7);
      expect(raiderTpl.cost).toBeGreaterThanOrEqual(vanguardTpl.cost);
      expect(raiderTpl.maxHp).toBeGreaterThanOrEqual(42);
      expect(getUnitPopulationCost(raiderTpl)).toBe(1);
      expect(FACTION_PRESETS.ogre.recruitIds).toContain('ogre-raider');

      // Existing Ogre combat units remain MP 5
      expect(UNIT_TEMPLATES['hero-ogre'].maxMoves).toBe(5);
      expect(UNIT_TEMPLATES.warrior.maxMoves).toBe(5);
      expect(UNIT_TEMPLATES.mage.maxMoves).toBe(5);
      expect(UNIT_TEMPLATES.priest.maxMoves).toBe(5);

      // Ogre Raider can move and awaken into Two-Headed Ogre keeping MP 7
      const map = createMapFromAscii([
        'GGGGGGG',
        'GGGGGGG',
      ]);
      const raider = createGameUnit('p-raider', 'ogre-raider', 'player', { col: 0, row: 0 }, {
        race: 'ogre',
        alignment: 'neutral',
        level: PROMOTION_LEVEL,
      });
      const state = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'ogre', enemy: 'orc' },
        gold: createGoldMap({ player: PROMOTION_GOLD_COST }),
        units: [raider, createGameUnit('e1', 'warrior', 'enemy', { col: 6, row: 1 })],
      });
      const moved = moveUnit(state, 'p-raider', { col: 5, row: 0 });
      expect(moved.moved).toBe(true);
      const awakened = advanceUnit(moved.state, 'p-raider', 'two-headed-ogre');
      const evolved = awakened.units.find((u) => u.id === 'p-raider');
      expect(evolved?.typeId).toBe('two-headed-ogre');
      expect(evolved?.maxMoves).toBe(7);
    });

    it('validates Two-Headed Awakening choices, handles <3 remaining skills, persists across turns & saves, and auto-resolves for AI', () => {
      const map = createMapFromAscii([
        'CGGGC',
        'GGGGG',
      ]);
      const ogreMage = createGameUnit('p-ogre-mage', 'mage', 'player', { col: 1, row: 0 }, {
        race: 'ogre',
        alignment: 'neutral',
        level: PROMOTION_LEVEL,
      });
      const aiOgre = createGameUnit('e-ogre-war', 'warrior', 'enemy', { col: 3, row: 0 }, {
        race: 'ogre',
        alignment: 'neutral',
        level: PROMOTION_LEVEL,
      });
      const state = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'ogre', enemy: 'ogre' },
        castleOwners: { '0,0': 'player', '4,0': 'enemy' },
        gold: createGoldMap({ player: 100, enemy: 100 }),
        units: [ogreMage, aiOgre],
      });

      const promoted = advanceUnit(state, 'p-ogre-mage', 'two-headed-ogre');
      expect(promoted.pendingAwakenings).toHaveLength(1);

      // Rejects invalid ID, duplicate ID, wrong count
      expect(chooseTwoHeadedAwakeningSkills(promoted, 'p-ogre-mage', ['bad-id', 'warrior-berserk', 'mage-frostbolt']).applied).toBe(false);
      expect(chooseTwoHeadedAwakeningSkills(promoted, 'p-ogre-mage', ['warrior-berserk', 'warrior-berserk', 'mage-frostbolt']).applied).toBe(false);
      expect(chooseTwoHeadedAwakeningSkills(promoted, 'p-ogre-mage', ['warrior-berserk', 'mage-frostbolt']).applied).toBe(false);
      expect(chooseTwoHeadedAwakeningSkills(promoted, 'p-ogre-mage', ['warrior-berserk', 'warrior-leadership', 'mage-frostbolt', 'mage-pyroblast']).applied).toBe(false);

      // Persists across endTurn and save/load
      const afterEndTurn = endTurn(promoted);
      expect(afterEndTurn.pendingAwakenings).toHaveLength(1);
      const savedJson = serializeGameSave(afterEndTurn, { player: 'manual', enemy: 'ai' });
      const loaded = parseGameSave(savedJson);
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.payload.state.pendingAwakenings).toEqual([
          { unitId: 'p-ogre-mage', faction: 'player', picksRequired: 3 },
        ]);
      }

      // Old saves missing pendingAwakenings load cleanly with []
      const legacyParsed = JSON.parse(savedJson) as { state: Record<string, unknown> };
      delete legacyParsed.state.pendingAwakenings;
      const legacyLoaded = parseGameSave(JSON.stringify(legacyParsed));
      expect(legacyLoaded.ok).toBe(true);
      if (legacyLoaded.ok) {
        expect(legacyLoaded.payload.state.pendingAwakenings ?? []).toEqual([]);
      }

      // AI promotion via stepAiPromote auto-selects 3 skills and leaves no AI pendingAwakenings
      const aiPromoted = stepAiPromote(afterEndTurn);
      const aiEvolved = aiPromoted.units.find((u) => u.id === 'e-ogre-war');
      expect(aiEvolved?.typeId).toBe('two-headed-ogre');
      expect(aiEvolved?.stackedSkills).toHaveLength(3);
      expect(aiPromoted.pendingAwakenings?.some((p) => p.unitId === 'e-ogre-war')).toBe(false);

      // When fewer than 3 skills remain unheld (e.g. already holds 4 skills), choosing all remaining 2 completes cleanly
      const alreadyHeldIds = OGRE_UPGRADE_SKILL_POOL.slice(0, 4).map((s) => s.id);
      const scarceState: GameState = {
        ...promoted,
        units: promoted.units.map((u) =>
          u.id === 'p-ogre-mage' ? { ...u, awakenedSkillIds: alreadyHeldIds } : u,
        ),
        pendingAwakenings: [{ unitId: 'p-ogre-mage', faction: 'player', picksRequired: 2 }],
      };
      const remaining = getAvailableTwoHeadedAwakeningSkills(
        scarceState.units.find((u) => u.id === 'p-ogre-mage')!,
      );
      expect(remaining).toHaveLength(2);
      // Rejects picking an already-held skill
      expect(
        chooseTwoHeadedAwakeningSkills(scarceState, 'p-ogre-mage', [alreadyHeldIds[0], remaining[0].id]).applied,
      ).toBe(false);
      // Accepts picking all 2 remaining skills
      const scarceDone = chooseTwoHeadedAwakeningSkills(
        scarceState,
        'p-ogre-mage',
        remaining.map((s) => s.id),
      );
      expect(scarceDone.applied).toBe(true);
      expect(scarceDone.state.pendingAwakenings).toEqual([]);
    });
  });

  describe('Starting Lord, >=2 Racial Heroes per Faction & 3-Track Hero Quota', () => {
    it('spawns a deterministic weakened Lv99 Starting Lord from combat base classes (no envoy), skips promotion/awakening, and is save-compatible', () => {
      const s1 = createInitialSkirmishState(20261229, 'twin-castles', { player: 'ogre', enemy: 'human' }, 2);
      const s2 = createInitialSkirmishState(20261229, 'twin-castles', { player: 'ogre', enemy: 'human' }, 2);

      const lord1 = s1.units.find((u) => u.faction === 'player')!;
      const lord2 = s2.units.find((u) => u.faction === 'player')!;
      expect(lord1.isStartingLord).toBe(true);
      expect(lord1.typeId).toBe(lord2.typeId);
      expect(lord1.typeId).not.toBe(ENVOY_TEMPLATE_ID);
      expect(lord1.race).toBe('ogre');
      expect(lord1.alignment).toBe('neutral');
      expect(getUnitMaxLevel(lord1)).toBe(99);
      expect(getUnitPromotionOptions({ ...lord1, level: PROMOTION_LEVEL })).toEqual([]);
      expect(getUnitPopulationCost(lord1)).toBe(1);
      expect(getSideHeroCounts(s1, 'player')).toMatchObject({
        startingLordCount: 1,
        formalRacialHeroCount: 0,
        extraHeroCount: 0,
      });

      const baseTpl = UNIT_TEMPLATES[lord1.lordBaseTypeId!];
      expect(lord1.maxHp).toBeGreaterThan(baseTpl.maxHp);
      expect(lord1.weapons[0].damage).toBe(baseTpl.weapons[0].damage + 1);

      // Legacy save missing isStartingLord loads cleanly as false/undefined
      const json = serializeGameSave(s1, { player: 'manual', enemy: 'ai' });
      const raw = JSON.parse(json) as { state: { units: Array<Record<string, unknown>> } };
      for (const u of raw.state.units) {
        delete u.isStartingLord;
      }
      const legacyParsed = parseGameSave(JSON.stringify(raw));
      expect(legacyParsed.ok).toBe(true);
      if (legacyParsed.ok) {
        expect(Boolean(legacyParsed.payload.state.units[0].isStartingLord)).toBe(false);
      }
    });

    it('provides >= 2 distinct formal racial heroes for all 21 factions', () => {
      expect(FACTION_PRESET_IDS).toHaveLength(21);
      for (const factionId of FACTION_PRESET_IDS) {
        const preset = FACTION_PRESETS[factionId];
        const heroIds = getFactionHeroIds(preset);
        expect(heroIds.length).toBeGreaterThanOrEqual(2);
        expect(new Set(heroIds).size).toBe(heroIds.length);
        for (const hid of heroIds) {
          const tpl = UNIT_TEMPLATES[hid];
          expect(tpl).toBeDefined();
          expect(tpl.isHero).toBe(true);
          expect(tpl.isHybridHero).toBeFalsy();
        }
      }
    });

    it('enforces 3-track hero cap (1 formal racial + 1 extra/hybrid per side, including captured prisoners, excluding Rexxar companions) and prevents draining other players', () => {
      const map = createMapFromAscii([
        'CCCGG',
        'GGGGG',
        'GGCCC',
      ]);
      const state = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'orc', enemy: 'orc' },
        castleOwners: {
          '0,0': 'player',
          '1,0': 'player',
          '2,0': 'player',
          '2,2': 'enemy',
          '3,2': 'enemy',
          '4,2': 'enemy',
        },
        gold: createGoldMap({ player: 500, enemy: 500 }),
        units: [
          createGameUnit('p-lord', 'warrior', 'player', { col: 0, row: 1 }, { race: 'orc', alignment: 'chaotic', isHero: true }),
          createGameUnit('e-lord', 'warrior', 'enemy', { col: 4, row: 1 }, { race: 'orc', alignment: 'chaotic', isHero: true }),
        ],
      });
      // Mark both as starting lords
      let st: GameState = {
        ...state,
        units: state.units.map((u) => ({ ...u, isHero: true, isStartingLord: true })),
      };

      // Player recruits 1st formal Orc hero (Thrall) -> succeeds
      const r1 = recruitUnit(st, 'hero-orc', { col: 0, row: 0 });
      expect(r1.recruitedUnit).not.toBeNull();
      st = r1.state;

      // Player tries to recruit 2nd formal Orc hero (Grommash) -> blocked by 1/1 cap!
      const r2 = recruitUnit(st, 'hero-orc-grommash', { col: 1, row: 0 });
      expect(r2.recruitedUnit).toBeNull();
      expect(canRecruitHero(st, 'player', 'hero-orc-grommash').allowed).toBe(false);

      // Player tries to recruit cross-faction hero (Human) -> blocked!
      expect(canRecruitHero(st, 'player', 'hero-human').allowed).toBe(false);

      // Player recruits 1st hybrid hero (Rexxar) -> succeeds
      const r3 = recruitUnit(st, 'hero-hybrid-rexxar', { col: 1, row: 0 });
      expect(r3.recruitedUnit).not.toBeNull();
      st = r3.state;

      // Split Rexxar companions -> companions do NOT count toward hero cap
      const rexxarUnit = r3.recruitedUnit!;
      const splitState = splitRexxarCompanions(
        {
          ...st,
          units: st.units.map((u) =>
            u.id === rexxarUnit.id ? { ...u, hasAttacked: false, movesLeft: u.maxMoves } : u,
          ),
        },
        rexxarUnit.id,
      ).state;
      expect(getSideHeroCounts(splitState, 'player')).toMatchObject({
        startingLordCount: 1,
        formalRacialHeroCount: 1,
        extraHeroCount: 1,
      });

      // Player tries to recruit 2nd hybrid hero (Garona) -> blocked by 1/1 extra hero cap!
      const r4 = recruitUnit(st, 'hero-hybrid-garona', { col: 2, row: 0 });
      expect(r4.recruitedUnit).toBeNull();

      // Enemy Orc player can STILL recruit the remaining formal hero (Grommash) AND remaining hybrid hero (Garona)!
      const enemyTurn: GameState = { ...st, activeFaction: 'enemy' };
      expect(canRecruitHero(enemyTurn, 'enemy', 'hero-orc').allowed).toBe(false); // Thrall already taken
      expect(canRecruitHero(enemyTurn, 'enemy', 'hero-orc-grommash').allowed).toBe(true);
      expect(canRecruitHero(enemyTurn, 'enemy', 'hero-hybrid-garona').allowed).toBe(true);

      // Captured hero in prisoners STILL counts toward player's formal hero cap (prevents bypass!)
      const capturedState: GameState = {
        ...st,
        units: st.units.filter((u) => u.typeId !== 'hero-orc'),
        prisoners: [
          {
            id: 'pris-thrall',
            originalSide: 'player',
            captorSide: 'enemy',
            capturedTurn: 2,
            ransomCost: 30,
            unitSnapshot: {
              templateId: 'hero-orc',
              name: '大酋長索爾',
              race: 'orc',
              level: 1,
              xp: 0,
              maxXp: 16,
              maxHp: 54,
              maxMoves: 6,
              alignment: 'chaotic',
              isHero: true,
              weapons: [],
            },
          },
        ],
      };
      expect(getSideHeroCounts(capturedState, 'player').formalRacialHeroCount).toBe(1);
      expect(canRecruitHero(capturedState, 'player', 'hero-orc-grommash').allowed).toBe(false);
    });

    it('honors valid startingLordClassBySide (e.g. ogre -> ogre-raider) and safely falls back on invalid/cross-faction/envoy without shifting other sides RNG', () => {
      const explicitState = createInitialSkirmishState(
        20261229,
        'twin-castles',
        { player: 'ogre', enemy: 'human' },
        2,
        undefined,
        { startingLordClassBySide: { player: 'ogre-raider' } },
      );
      const ogreLord = explicitState.units.find((u) => u.faction === 'player')!;
      const raiderTpl = UNIT_TEMPLATES['ogre-raider'];
      expect(ogreLord.isStartingLord).toBe(true);
      expect(ogreLord.typeId).toBe('ogre-raider');
      expect(ogreLord.lordBaseTypeId).toBe('ogre-raider');
      expect(ogreLord.maxHp).toBe(raiderTpl.maxHp + 8);
      expect(ogreLord.maxMoves).toBe(raiderTpl.maxMoves);
      expect(ogreLord.weapons[0].damage).toBe(raiderTpl.weapons[0].damage + 1);
      expect(getUnitMaxLevel(ogreLord)).toBe(99);
      expect(getUnitPromotionOptions({ ...ogreLord, level: PROMOTION_LEVEL })).toEqual([]);

      // Invalid / envoy / cross-faction IDs fall back safely without throwing or perturbing enemy's random lord
      const baselineState = createInitialSkirmishState(
        20261229,
        'twin-castles',
        { player: 'ogre', enemy: 'human' },
        2,
      );
      const invalidCases = [ENVOY_TEMPLATE_ID, 'dragonkin-vanguard', '', 'nonexistent-id'];
      for (const badId of invalidCases) {
        const fallbackState = createInitialSkirmishState(
          20261229,
          'twin-castles',
          { player: 'ogre', enemy: 'human' },
          2,
          undefined,
          { startingLordClassBySide: { player: badId } },
        );
        const fbOgreLord = fallbackState.units.find((u) => u.faction === 'player')!;
        const fbEnemyLord = fallbackState.units.find((u) => u.faction === 'enemy')!;
        const baseEnemyLord = baselineState.units.find((u) => u.faction === 'enemy')!;
        expect(getStartingLordClassCandidates(FACTION_PRESETS.ogre)).toContain(fbOgreLord.typeId);
        expect(fbEnemyLord.typeId).toBe(baseEnemyLord.typeId);
      }
      // Valid override on player also does NOT perturb enemy's random lord
      expect(explicitState.units.find((u) => u.faction === 'enemy')!.typeId).toBe(
        baselineState.units.find((u) => u.faction === 'enemy')!.typeId,
      );
    });
  });

  describe('Beast Tide Pass Map (獸潮隘口)', () => {
    it('supports 2-player and 4-player setups with 1 keep + 2 annexes, full Lv5 6-annex expansion room, 7 distinct wild families >= 7 hexes from castles, and save/load round-trip', () => {
      for (const playerCount of [2, 4] as const) {
        const st = createInitialSkirmishState(20261229, 'beast-tide-pass', undefined, playerCount);
        expect(st.mapId).toBe('beast-tide-pass');
        expect(st.map.cols).toBe(54);
        expect(st.map.rows).toBe(38);
        expect(st.activeSides).toHaveLength(playerCount);

        const allCastleCoords: OffsetCoord[] = [];
        for (const side of st.activeSides!) {
          const ownedKeys = Object.entries(st.castleOwners)
            .filter(([, o]) => o === side)
            .map(([k]) => k);
          expect(ownedKeys).toHaveLength(3);
          for (const k of ownedKeys) {
            const [c, r] = k.split(',').map(Number);
            allCastleCoords.push({ col: c, row: r });
          }
        }

        // Zero mercenary camps or merc guards on beast-tide-pass
        expect(getMercCampCoords(st.map)).toHaveLength(0);
        expect(Object.keys(st.mercCampBranches ?? {})).toHaveLength(0);
        expect(st.units.filter((u) => Boolean(u.homeMercCamp))).toHaveLength(0);

        const wildNests = (st.nests ?? []).filter((n) => n.nestKind !== 'raid' && n.alive);
        expect(wildNests).toHaveLength(7);
        expect(new Set(wildNests.map((n) => getNestWildFamilyId(n))).size).toBe(7);

        // All 5 chromatic mini dragon raid nests (red, blue, green, bronze, black) present with 1 adult + 2 whelps each
        const dragonNests = (st.nests ?? []).filter((n) => n.nestKind === 'raid' && n.alive);
        expect(dragonNests).toHaveLength(5);
        expect(new Set(dragonNests.map((n) => n.dragonColor))).toEqual(
          new Set(['red', 'blue', 'green', 'bronze', 'black']),
        );
        for (const dn of dragonNests) {
          expect(dn.raidTier).toBe('mini');
          expect(hasDragonBloodline(dn)).toBe(true);
          const members = st.units.filter((u) => u.nestId === dn.id && u.hp > 0);
          expect(members).toHaveLength(3);
          for (const m of members) {
            expect(hasDragonBloodline(m)).toBe(true);
          }
          const tile = getTerrainAt(st.map, dn.center)?.id;
          expect(tile).toBeDefined();
          expect(['castle', 'village', 'town', 'merc-camp', 'river', 'mountain', 'lair']).not.toContain(tile);
          for (const cc of allCastleCoords) {
            expect(hexDistance(dn.center, cc)).toBeGreaterThanOrEqual(7);
          }
        }

        // All 12 nest centers & spawned units have zero coordinate overlaps, pairwise distance >= 8,
        // safe distance >= 7 from castles, and balanced coverage across all 4 quadrants (NW / NE / SW / SE) & sides (N / S / W / E)
        const allNests = [...wildNests, ...dragonNests];
        const centerKeys = new Set(allNests.map((n) => hexKey(n.center)));
        expect(centerKeys.size).toBe(12);
        const unitPosKeys = new Set(st.units.map((u) => hexKey(u.position)));
        expect(unitPosKeys.size).toBe(st.units.length);
        for (let i = 0; i < allNests.length; i++) {
          for (const cc of allCastleCoords) {
            expect(hexDistance(allNests[i].center, cc)).toBeGreaterThanOrEqual(7);
          }
          for (let j = i + 1; j < allNests.length; j++) {
            expect(hexDistance(allNests[i].center, allNests[j].center)).toBeGreaterThanOrEqual(8);
          }
        }
        // Verify all 4 quadrants (NW / NE / SW / SE) have wild nests so no side is left empty
        const midCol = st.map.cols / 2;
        const midRow = st.map.rows / 2;
        expect(wildNests.some((n) => n.center.col < midCol && n.center.row < midRow)).toBe(true);
        expect(wildNests.some((n) => n.center.col >= midCol && n.center.row < midRow)).toBe(true);
        expect(wildNests.some((n) => n.center.col < midCol && n.center.row >= midRow)).toBe(true);
        expect(wildNests.some((n) => n.center.col >= midCol && n.center.row >= midRow)).toBe(true);
      }

      // Verify Lv1 -> Lv5 reaches full 6 annexes without hitting rivers/mountains
      let upgSt = createInitialSkirmishState(20261229, 'beast-tide-pass', undefined, 4);
      upgSt = { ...upgSt, activeFaction: 'player', gold: createGoldMap({ player: 1000 }) };
      const keepKey = Object.entries(upgSt.castleOwners).find(
        ([k, o]) => o === 'player' && upgSt.castleLevels?.[k] !== undefined,
      )![0];
      const [kc, kr] = keepKey.split(',').map(Number);
      const keepCoord = { col: kc, row: kr };
      for (let lv = 2; lv <= 5; lv++) {
        upgSt = upgradeBuilding(upgSt, keepCoord).state;
      }
      expect(getOwnedCastleCluster(upgSt, keepCoord, 'player')).toHaveLength(7);

      // Verify caravan trade options & AI turn operate cleanly with 0 mercenary camps
      const caravanSample = createGameUnit('test-car', 'kodo-caravan', 'player', keepCoord, { race: 'goblin' });
      expect(Array.isArray(getCaravanTradeOptions(upgSt, caravanSample))).toBe(true);
      const aiAfter = runAiTurn(upgSt, createFixedRng([0.3]));
      expect(aiAfter.state.mapId).toBe('beast-tide-pass');

      // Verify triggering dragonRiderFeudTriggered includes all 5 dragon nests & units in the dragon bloodline alliance
      const dragonRiderSample = createGameUnit('dr-1', 'dragon-rider', 'player', keepCoord, {
        race: 'human',
        flying: true,
      });
      const feudSt: GameState = {
        ...upgSt,
        dragonRiderFeudTriggered: true,
        units: [...upgSt.units, dragonRiderSample],
      };
      const feudDragonNests = (feudSt.nests ?? []).filter((n) => n.nestKind === 'raid' && n.alive);
      expect(feudDragonNests).toHaveLength(5);
      const feudDragonUnits = feudSt.units.filter((u) =>
        feudDragonNests.some((dn) => dn.id === u.nestId),
      );
      expect(feudDragonUnits).toHaveLength(15);
      for (const du of feudDragonUnits) {
        expect(isDragonFeudHostilePair(feudSt, du, dragonRiderSample)).toBe(true);
        expect(isDragonBloodlineAlliedPair(feudSt, du, feudDragonUnits[0])).toBe(true);
      }

      // Save & load preserves beast-tide-pass cleanly (7 wild + 5 mini dragon nests)
      const json = serializeGameSave(upgSt, { player: 'manual', enemy: 'ai' });
      const parsed = parseGameSave(json);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.payload.state.mapId).toBe('beast-tide-pass');
        expect(parsed.payload.state.nests?.filter((n) => n.nestKind !== 'raid')).toHaveLength(7);
        expect(parsed.payload.state.nests?.filter((n) => n.nestKind === 'raid')).toHaveLength(5);
      }
    });

    it('triggers periodic beast tide waves on turn 3, 7, ... within getGlobalWildCap, stops spawning from cleared nests, and never triggers on twin-castles', () => {
      expect(getBeastTideWaveInfo('twin-castles', 3)).toBeNull();
      expect(getBeastTideWaveInfo('beast-tide-pass', 2)).toMatchObject({ isWaveTurn: false, nextWaveTurn: 3 });
      expect(getBeastTideWaveInfo('beast-tide-pass', 3)).toMatchObject({ isWaveTurn: true, waveNumber: 1, nextWaveTurn: 7 });
      expect(getBeastTideWaveInfo('beast-tide-pass', 7)).toMatchObject({ isWaveTurn: true, waveNumber: 2, nextWaveTurn: 11 });

      const base = createInitialSkirmishState(20261229, 'beast-tide-pass', undefined, 2);
      const raidIds = new Set((base.nests ?? []).filter((n) => n.nestKind === 'raid').map((n) => n.id));
      const clearedNest = (base.nests ?? []).find((n) => n.nestKind !== 'raid' && n.alive)!;
      const turn2Ending: GameState = {
        ...base,
        turn: 2,
        nests: (base.nests ?? []).map((n) =>
          n.id === clearedNest.id ? { ...n, alive: false } : n,
        ),
        units: base.units.filter((u) => u.nestId !== clearedNest.id),
      };
      const beforeSurge = turn2Ending.units.filter(
        (u) => u.faction === 'creep' && u.hp > 0 && u.nestId && !raidIds.has(u.nestId),
      ).length;

      const order = getTurnOrder(turn2Ending);
      const lastSideState: GameState = {
        ...turn2Ending,
        activeFaction: order[order.length - 1],
      };
      // Ending turn 2 advances into turn 3 and executes runCreepPhase(turn=3) -> Wave 1!
      const afterWave = endTurn(lastSideState);
      expect(afterWave.turn).toBe(3);
      const afterSurgeUnits = afterWave.units.filter(
        (u) => u.faction === 'creep' && u.hp > 0 && u.nestId && !raidIds.has(u.nestId),
      );
      expect(afterSurgeUnits.length).toBeGreaterThan(beforeSurge);
      expect(afterSurgeUnits.length).toBeLessThanOrEqual(getGlobalWildCap(afterWave.nests ?? []));
      expect(afterSurgeUnits.some((u) => u.nestId === clearedNest.id)).toBe(false);
      expect(afterWave.log.some((l) => l.includes('獸潮第 1 波來襲'))).toBe(true);

      const twin = createInitialSkirmishState(20261229, 'twin-castles', undefined, 2);
      const twinOrder = getTurnOrder(twin);
      const twinAfterTurn3 = endTurn({
        ...twin,
        turn: 3,
        activeFaction: twinOrder[twinOrder.length - 1],
      });
      expect(twinAfterTurn3.log.some((l) => l.includes('獸潮第'))).toBe(false);
    });

    it('prevents Envoy from sieging any building, supports Lv5 annexed castle diplomacy at dist 2 from keep, and keeps regular combat siege intact', () => {
      // Build a Lv5 enemy castle (1 keep + 6 annexes surrounding it) + neutral merc camp + enemy village/town
      const map = createMapFromAscii([
        'GGGGGGGGGGG',
        'GGGGGGGGGGG',
        'GGGGMCGGGGG',
        'GGGVCCGGGGG',
        'GGGGCCGGGGG',
        'GGGGTCGGGGG',
        'GGGGGGGGGGG',
      ]);
      // Start with enemy Lv1 castle at (5,3) on a clean open map and upgrade to Lv5 (1 keep + 6 annexes)
      const openMap = createMapFromAscii([
        'GGGGGGGGGGG',
        'GGGGGGGGGGG',
        'GGGGGGGGGGG',
        'GGGGGCGGGGM',
        'GGGGGGGGGGV',
        'GGGGGGGGGGT',
        'GGGGGGGGGGG',
      ]);
      const keepCoord = { col: 5, row: 3 };
      const mercCoord = { col: 10, row: 3 };
      const villageCoord = { col: 10, row: 4 };
      const townCoord = { col: 10, row: 5 };
      let st = makeTestState({
        map: openMap,
        activeFaction: 'enemy',
        castleOwners: { [hexKey(keepCoord)]: 'enemy' },
        castleLevels: { [hexKey(keepCoord)]: 1 },
        villageOwners: { [hexKey(villageCoord)]: 'enemy', [hexKey(townCoord)]: 'enemy' },
        buildingHp: buildInitialBuildingHp(openMap),
        gold: createGoldMap({ player: 100, enemy: 1000 }),
        units: [
          createGameUnit('p-war', 'warrior', 'player', { col: 9, row: 4 }),
          createGameUnit('e-war', 'warrior', 'enemy', { col: 0, row: 0 }),
        ],
      });
      for (let lv = 2; lv <= 5; lv++) {
        st = upgradeBuilding(st, keepCoord).state;
      }
      const enemyCluster = getOwnedCastleCluster(st, keepCoord, 'enemy');
      expect(enemyCluster).toHaveLength(7); // 1 keep + 6 annexes

      // Pick a hex at distance 2 from keepCoord that is adjacent (dist 1) to an outer annex
      const outerAnnex = enemyCluster.find((c) => hexDistance(c, keepCoord) === 1)!;
      const envoyPosAtOuterAnnex = getNeighbors(outerAnnex, st.map).find(
        (nb) =>
          hexDistance(nb, keepCoord) === 2 &&
          !enemyCluster.some((c) => hexEquals(c, nb)),
      )!;
      expect(envoyPosAtOuterAnnex).toBeDefined();

      const envoy: GameUnit = {
        ...createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', envoyPosAtOuterAnnex, {
          race: 'human',
          alignment: 'lawful',
        }),
        isEnvoy: true,
        envoyMission: { type: 'ransom', targetSide: 'enemy', prisonerId: 'p-1', goldAmount: 10 },
      };

      const testState: GameState = {
        ...st,
        activeFaction: 'player',
        units: [...st.units, envoy],
      };

      // 1. Envoy standing at distance 2 from keep (adjacent to Lv5 outer annex) satisfies faction diplomacy range!
      expect(isEnvoyAdjacentToFactionCastle(testState, envoy, 'enemy')).toBe(true);
      expect(canCompleteEnvoyMission(testState, envoy)).toBe(true);

      // 2. Envoy is NEVER allowed to siege enemy castle/annex, neutral merc-camp, enemy village, or enemy town
      expect(isSiegeableBuilding(testState, outerAnnex, 'player', envoy)).toBe(false);
      expect(isSiegeableBuilding(testState, keepCoord, 'player', envoy)).toBe(false);
      expect(isSiegeableBuilding(testState, mercCoord, 'player', envoy)).toBe(false);
      expect(isSiegeableBuilding(testState, villageCoord, 'player', envoy)).toBe(false);
      expect(isSiegeableBuilding(testState, townCoord, 'player', envoy)).toBe(false);
      expect(attackBuilding(testState, 'p-envoy', outerAnnex).attacked).toBe(false);

      // 3. Regular combat unit ('p-war' adjacent to enemy villageCoord & mercCoord) still sieges normally!
      expect(isSiegeableBuilding(testState, villageCoord, 'player', testState.units[0])).toBe(true);
      expect(isSiegeableBuilding(testState, mercCoord, 'player', testState.units[0])).toBe(true);
      const regularSiege = attackBuilding(testState, 'p-war', villageCoord, 'greatsword', createFixedRng([0.1]));
      expect(regularSiege.attacked).toBe(true);
      expect(regularSiege.damageDealt).toBeGreaterThan(0);
      expect(map.cols).toBe(11);
    });

    it('lets Caravan attack enemy/creep units, blocks Caravan from sieging buildings, and supports trade with merc camps, sapient nests (excluding beasts/raids), and Lv5 castle annexes', () => {
      const map = createMapFromAscii([
        'CGGGGGGGGGG',
        'GGGGMGGGGGG',
        'GGGGGGGGGGG',
        'GGGGGGGGGGG',
        'GGGGGGGGGCV',
      ]);
      const originCoord = { col: 0, row: 0 };
      const mercCoord = { col: 4, row: 1 };
      const gnollNestCenter = { col: 6, row: 1 };
      const trollNestCenter = { col: 6, row: 3 };
      const lionNestCenter = { col: 8, row: 1 };
      const raidNestCenter = { col: 8, row: 3 };
      const enemyKeepCoord = { col: 9, row: 4 };
      const enemyVillageCoord = { col: 10, row: 4 };

      const nests: WildNest[] = [
        { id: 'nest-gnoll', family: 'gnoll', center: gnollNestCenter, level: 1, nextUpgradeTurn: 8, nextSpawnTurn: 5, alive: true, nestKind: 'wild' },
        { id: 'nest-troll', family: 'troll', center: trollNestCenter, level: 1, nextUpgradeTurn: 8, nextSpawnTurn: 5, alive: true, nestKind: 'wild' },
        { id: 'nest-lion', family: 'lion', center: lionNestCenter, level: 1, nextUpgradeTurn: 8, nextSpawnTurn: 6, alive: true, nestKind: 'wild' },
        { id: 'nest-raid', family: 'gnoll', center: raidNestCenter, level: 2, nextUpgradeTurn: 999, nextSpawnTurn: 999, alive: true, nestKind: 'raid', raidTier: 'mini', dragonColor: 'red' },
      ];

      // Sapient vs pure beast classification check
      expect(SAPIENT_WILD_FAMILY_IDS).toEqual(['gnoll', 'murloc', 'kobold', 'troll', 'ogre']);
      expect(isSapientWildFamily('gnoll')).toBe(true);
      expect(isSapientWildFamily('troll')).toBe(true);
      expect(isSapientWildFamily('lion')).toBe(false);
      expect(isSapientWildFamily('frost-wolf')).toBe(false);

      const caravan: GameUnit = {
        ...createGameUnit('p-caravan', 'kodo-caravan', 'player', { col: 5, row: 1 }, { race: 'goblin', alignment: 'neutral' }),
        caravanOrigin: originCoord,
      };
      const creepTarget = createGameUnit('c-1', 'gnoll-raider', 'creep', { col: 5, row: 2 }, { race: 'creep' });
      const enemyGuard = createGameUnit('e-1', 'warrior', 'enemy', { col: 10, row: 3 }, { race: 'human' });

      const baseState = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'goblin', enemy: 'human' },
        castleOwners: { [hexKey(originCoord)]: 'player', [hexKey(enemyKeepCoord)]: 'enemy' },
        castleLevels: { [hexKey(originCoord)]: 1, [hexKey(enemyKeepCoord)]: 1 },
        villageOwners: { [hexKey(enemyVillageCoord)]: 'enemy' },
        buildingHp: buildInitialBuildingHp(map),
        mercHatred: { player: 20 },
        nests,
        gold: createGoldMap({ player: 100, enemy: 100 }),
        units: [caravan, creepTarget, enemyGuard],
      });

      // 1. Caravan CAN attack adjacent creep/enemy units normally
      const atkRes = attackUnit(baseState, 'p-caravan', 'c-1', 'kodo-trample', createFixedRng([0.1, 0.1, 0.9, 0.9]));
      expect(atkRes.resolution).not.toBeNull();
      expect(atkRes.resolution!.defenderHpAfter).toBeLessThan(creepTarget.hp);

      // 2. Caravan CANNOT siege any building (neutral merc camp, enemy castle, enemy village)
      expect(isSiegeableBuilding(baseState, mercCoord, 'player', caravan)).toBe(false);
      expect(isSiegeableBuilding(baseState, enemyKeepCoord, 'player', caravan)).toBe(false);
      expect(isSiegeableBuilding(baseState, enemyVillageCoord, 'player', caravan)).toBe(false);
      expect(attackBuilding(baseState, 'p-caravan', mercCoord).attacked).toBe(false);

      // 3. Caravan trades with neutral merc camp (gold + XP + hatred reduction) and persists via save/load
      const optsAtMid = getCaravanTradeOptions(baseState, caravan);
      expect(optsAtMid.some((o) => o.targetKind === 'merc-camp' && o.canTrade)).toBe(true);
      expect(optsAtMid.some((o) => o.targetKind === 'wild-nest' && o.targetNestId === 'nest-gnoll' && o.canTrade)).toBe(true);
      const mercTrade = tradeWithCastle(baseState, 'p-caravan', mercCoord);
      expect(mercTrade.traded).toBe(true);
      expect(mercTrade.goldEarned).toBeGreaterThan(0);
      expect(mercTrade.state.mercHatred?.player).toBeLessThan(20);
      const tradedCaravan = mercTrade.state.units.find((u) => u.id === 'p-caravan')!;
      expect(tradedCaravan.hasAttacked).toBe(true);
      expect(tradedCaravan.movesLeft).toBe(0);
      const saved = serializeGameSave(mercTrade.state, { player: 'manual', enemy: 'ai' });
      const parsed = parseGameSave(saved);
      expect(parsed.ok).toBe(true);

      // 4. Caravan trades with friendly owned merc camp too
      const ownedMercState: GameState = {
        ...baseState,
        mercCampOwners: { [hexKey(mercCoord)]: 'player' },
      };
      const ownedMercTrade = tradeWithCastle(ownedMercState, 'p-caravan', mercCoord);
      expect(ownedMercTrade.traded).toBe(true);
      expect(ownedMercTrade.goldEarned).toBeGreaterThan(0);

      // 5. Caravan trades with sapient Troll nest (+10 kinAffinity), blocked when under pact breach cooldown
      const nearTrollState: GameState = {
        ...baseState,
        units: baseState.units.map((u) =>
          u.id === 'p-caravan' ? { ...u, position: { col: 5, row: 3 } } : u,
        ),
      };
      const trollTrade = tradeWithCastle(nearTrollState, 'p-caravan', trollNestCenter);
      expect(trollTrade.traded).toBe(true);
      expect(getNestKinAffinity(trollTrade.state, 'player', 'nest-troll')).toBe(10);

      const breachCooldownState: GameState = {
        ...nearTrollState,
        nestPactCooldownUntil: { 'nest-troll': { player: 5 } },
      };
      expect(tradeWithCastle(breachCooldownState, 'p-caravan', trollNestCenter).traded).toBe(false);

      // 6. Pure beast nest (lion) and dragon raid nest are strictly excluded from caravan trade
      const nearBeastAndRaidState: GameState = {
        ...baseState,
        units: baseState.units.map((u) =>
          u.id === 'p-caravan' ? { ...u, position: { col: 8, row: 2 } } : u,
        ),
      };
      const beastRaidOpts = getCaravanTradeOptions(
        nearBeastAndRaidState,
        nearBeastAndRaidState.units.find((u) => u.id === 'p-caravan')!,
      );
      expect(beastRaidOpts.some((o) => o.targetNestId === 'nest-lion')).toBe(false);
      expect(beastRaidOpts.some((o) => o.targetNestId === 'nest-raid')).toBe(false);
      expect(tradeWithCastle(nearBeastAndRaidState, 'p-caravan', lionNestCenter).traded).toBe(false);
      expect(tradeWithCastle(nearBeastAndRaidState, 'p-caravan', raidNestCenter).traded).toBe(false);
    });

    it('prioritizes human players ahead of AI in turnOrder when sideControl is provided, and protects Envoy from friendly/neutral/pact attackers while keeping hostile attacks intact', () => {
      // 1. Mixed human + AI match: all human sides precede all AI sides across multiple seeds
      for (const seed of [11, 42, 99, 2026]) {
        const mixed = createInitialSkirmishState(
          seed,
          'twin-castles',
          { player: 'human', enemy: 'orc', side3: 'ogre', side4: 'night-elf' },
          4,
          undefined,
          {
            sideControl: {
              player: 'manual',
              enemy: 'ai',
              side3: 'manual',
              side4: 'ai',
            },
          },
        );
        const order = getTurnOrder(mixed);
        expect(order).toHaveLength(4);
        expect(new Set(order.slice(0, 2))).toEqual(new Set(['player', 'side3']));
        expect(new Set(order.slice(2, 4))).toEqual(new Set(['enemy', 'side4']));
        expect(['player', 'side3']).toContain(mixed.activeFaction);
      }

      // 2. Envoy protection: neutral (0), friendly (>0), treaty-protected, merc friendly, and nest-pact protected
      const map = createMapFromAscii([
        'CGGMGGC',
        'GGGGGGG',
        'GGGGGGG',
      ]);
      const playerEnvoy: GameUnit = {
        ...createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', { col: 2, row: 1 }, {
          race: 'human',
          alignment: 'lawful',
        }),
        isEnvoy: true,
        stealth: false,
      };
      // Neutral pandaren (friendliness 0 with human) vs hostile orc (friendliness < 0 with human)
      const neutralUnit = createGameUnit('s3-war', 'warrior', 'side3', { col: 2, row: 0 }, { race: 'pandaren' });
      const hostileOrc = createGameUnit('e-orc', 'warrior', 'enemy', { col: 3, row: 1 }, { race: 'orc' });
      const friendlyMercGuard = createGameUnit('c-merc', 'merc-centaur-raider', 'creep', { col: 3, row: 0 }, {
        race: 'creep',
        homeMercCamp: { col: 3, row: 0 },
      });
      const pactTroll = createGameUnit('c-troll', 'forest-troll-berserker', 'creep', { col: 1, row: 1 }, {
        race: 'creep',
        nestId: 'nest-troll-pact',
        wildRole: 'patrol',
      });
      const nestObj: WildNest = {
        id: 'nest-troll-pact',
        family: 'troll',
        center: { col: 0, row: 1 },
        level: 1,
        nextUpgradeTurn: 8,
        nextSpawnTurn: 8,
        alive: true,
        nestKind: 'wild',
      };

      const st = makeTestState({
        map,
        activeSides: ['player', 'enemy', 'side3'],
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'pandaren' },
        activeFaction: 'side3',
        nests: [nestObj],
        nestPacts: { 'nest-troll-pact': { player: { signedTurn: 1, affinityAtSign: 60 } } },
        mercHatred: { player: 10 }, // merc friendliness = 90 >= 50
        units: [playerEnvoy, neutralUnit, hostileOrc, friendlyMercGuard, pactTroll],
      });

      // Neutral faction (pandaren, friendliness 0) CANNOT attack human envoy
      expect(isEnvoyProtectedFromAttacker(st, 'side3', playerEnvoy, neutralUnit)).toBe(true);
      expect(attackUnit(st, 's3-war', 'p-envoy', 'greatsword', createFixedRng([0.1])).resolution).toBeNull();

      // Friendly merc guard (hatred 10 -> friendliness 90) & pact-protected wild nest CANNOT attack envoy
      expect(isEnvoyProtectedFromAttacker(st, 'creep', playerEnvoy, friendlyMercGuard)).toBe(true);
      expect(isEnvoyProtectedFromAttacker(st, 'creep', playerEnvoy, pactTroll)).toBe(true);

      // Hostile faction (orc, friendliness < 0) CAN attack visible human envoy!
      const orcTurn: GameState = { ...st, activeFaction: 'enemy' };
      expect(isEnvoyProtectedFromAttacker(orcTurn, 'enemy', playerEnvoy, hostileOrc)).toBe(false);
      const hostileAtk = attackUnit(orcTurn, 'e-orc', 'p-envoy', 'greatsword', createFixedRng([0.1, 0.1, 0.9, 0.9]));
      expect(hostileAtk.resolution).not.toBeNull();
      expect(hostileAtk.resolution!.defenderHpAfter).toBeLessThan(playerEnvoy.hp);
    });

    it('prevents pact-protected wild nests from pushing beast-tide surge creeps toward the signatory castle while hostile nests still advance', () => {
      // On beast-tide-pass, put a wandering troll surge unit right between player's castle (pact signed) and enemy's castle (no pact)
      const base = createInitialSkirmishState(20261229, 'beast-tide-pass', { player: 'troll', enemy: 'human' }, 2);
      const trollNest =
        (base.nests ?? []).find(
          (n) => n.nestKind !== 'raid' && getNestWildFamilyId(n) === 'troll',
        ) ?? (base.nests ?? []).find((n) => n.nestKind !== 'raid')!;
      expect(trollNest).toBeDefined();

      // Verify unified hostility helpers
      expect(canHostileAttackFaction(base, 'player', 'enemy')).toBe(true); // troll vs human
      expect(canNestAttackFaction(base, trollNest.id, 'player')).toBe(true);

      const playerCastleKey = Object.entries(base.castleOwners).find(([, o]) => o === 'player')![0];
      const enemyCastleKey = Object.entries(base.castleOwners).find(([, o]) => o === 'enemy')![0];
      const [pc, pr] = playerCastleKey.split(',').map(Number);
      const [ec, er] = enemyCastleKey.split(',').map(Number);
      const enemyCastle = { col: ec, row: er };

      // Place a wandering troll surge creep closer to playerCastle than enemyCastle, with a pact signed by player
      const midPos = {
        col: Math.round((pc + ec) / 2),
        row: Math.round((pr + er) / 2),
      };
      const surgeTroll: GameUnit = createGameUnit('surge-troll-test', 'forest-troll-berserker', 'creep', midPos, {
        race: 'creep',
        nestId: trollNest.id,
        wildRole: 'wandering',
      });
      const pactState: GameState = {
        ...base,
        turn: 2,
        nestPacts: { [trollNest.id]: { player: { signedTurn: 1, affinityAtSign: 60 } } },
        units: [...base.units, surgeTroll],
      };
      expect(canNestAttackFaction(pactState, trollNest.id, 'player')).toBe(false);
      expect(canNestAttackFaction(pactState, trollNest.id, 'enemy')).toBe(true);

      const order = getTurnOrder(pactState);
      const afterCreep = endTurn({ ...pactState, activeFaction: order[order.length - 1] });
      const movedTroll = afterCreep.units.find((u) => u.id === 'surge-troll-test')!;
      // Because player has a pact, the surge troll advances toward enemyCastle instead of playerCastle!
      expect(hexDistance(movedTroll.position, enemyCastle)).toBeLessThan(
        hexDistance(midPos, enemyCastle),
      );
    });

    it('keeps starting gold, unit stats, and population identical across casual / normal / hard aiDifficulty and defaults legacy saves to normal', () => {
      const sCasual = createInitialSkirmishState(7777, 'twin-castles', { player: 'human', enemy: 'orc' }, 2, undefined, {
        aiDifficulty: 'casual',
      });
      const sNormal = createInitialSkirmishState(7777, 'twin-castles', { player: 'human', enemy: 'orc' }, 2, undefined, {
        aiDifficulty: 'normal',
      });
      const sHard = createInitialSkirmishState(7777, 'twin-castles', { player: 'human', enemy: 'orc' }, 2, undefined, {
        aiDifficulty: 'hard',
      });

      expect(sCasual.aiDifficulty).toBe('casual');
      expect(sNormal.aiDifficulty).toBe('normal');
      expect(sHard.aiDifficulty).toBe('hard');

      // Zero gold / population / unit stat bonuses across all difficulty tiers
      expect(sCasual.gold).toEqual(sNormal.gold);
      expect(sHard.gold).toEqual(sNormal.gold);
      expect(getSidePopulationCap(sCasual, 'enemy')).toBe(getSidePopulationCap(sNormal, 'enemy'));
      expect(getSidePopulationCap(sHard, 'enemy')).toBe(getSidePopulationCap(sNormal, 'enemy'));
      expect(getSidePopulationUsed(sCasual, 'enemy')).toBe(getSidePopulationUsed(sNormal, 'enemy'));
      expect(getSidePopulationUsed(sHard, 'enemy')).toBe(getSidePopulationUsed(sNormal, 'enemy'));

      const summarizeUnits = (st: GameState) =>
        st.units
          .filter((u) => u.faction !== 'creep')
          .map((u) => ({
            id: u.id,
            typeId: u.typeId,
            hp: u.hp,
            maxHp: u.maxHp,
            maxMoves: u.maxMoves,
            weapons: u.weapons,
          }));
      expect(summarizeUnits(sCasual)).toEqual(summarizeUnits(sNormal));
      expect(summarizeUnits(sHard)).toEqual(summarizeUnits(sNormal));

      // Legacy save JSON without aiDifficulty safely falls back to 'normal'
      const rawJson = serializeGameSave(sHard, true);
      const parsedObj = JSON.parse(rawJson) as { state: Record<string, unknown> };
      delete parsedObj.state.aiDifficulty;
      const loaded = parseGameSave(JSON.stringify(parsedObj));
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.payload.state.aiDifficulty).toBe('normal');
        expect(getAiDifficulty(loaded.payload.state)).toBe('normal');
      }
    });

    it('supports caravan escorts (cap 3, adjacent assign/unload, population release, combat support, and death evacuation)', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const caravan = createGameUnit('p-caravan', 'kodo-caravan', 'player', { col: 2, row: 1 }, { race: 'goblin' });
      const g1 = createGameUnit('p-g1', 'warrior', 'player', { col: 1, row: 1 }, { race: 'human' });
      const g2 = createGameUnit('p-g2', 'warrior', 'player', { col: 2, row: 0 }, { race: 'human' });
      const g3 = createGameUnit('p-g3', 'warrior', 'player', { col: 3, row: 1 }, { race: 'human' });
      const g4 = createGameUnit('p-g4', 'warrior', 'player', { col: 2, row: 2 }, { race: 'human' });
      const farGuard = createGameUnit('p-far', 'warrior', 'player', { col: 5, row: 1 }, { race: 'human' });

      let st: GameState = {
        ...createInitialSkirmishState(1001, map, { player: 'goblin', enemy: 'orc' }, 2),
        activeFaction: 'player',
        units: [caravan, g1, g2, g3, g4, farGuard],
      };

      const popBefore = getSidePopulationUsed(st, 'player');
      // Too far (> 1 hex) rejected
      expect(canAssignCaravanEscort(st, 'p-caravan', 'p-far').ok).toBe(false);

      // Assign up to MAX_CARAVAN_ESCORTS (3), releasing population with no double counting
      for (const id of ['p-g1', 'p-g2', 'p-g3']) {
        const res = assignCaravanEscort(st, 'p-caravan', id);
        expect(res.ok).toBe(true);
        st = res.state;
      }
      expect(st.units.find((u) => u.id === 'p-caravan')!.escorts).toHaveLength(MAX_CARAVAN_ESCORTS);
      expect(getSidePopulationUsed(st, 'player')).toBe(popBefore - 3);

      // 4th escort blocked by cap 3
      expect(assignCaravanEscort(st, 'p-caravan', 'p-g4').ok).toBe(false);

      // Unload blocked when all 6 adjacent neighbors are impassable mountains (X, moveCost = 99)
      const blockedMap = createMapFromAscii([
        'XXXXXX',
        'XXGXXX',
        'XXXXXX',
      ]);
      const blockedSt: GameState = {
        ...st,
        map: blockedMap,
        units: [st.units.find((u) => u.id === 'p-caravan')!],
      };
      expect(unloadCaravanEscort(blockedSt, 'p-caravan', 'p-g1').ok).toBe(false);

      // Unload succeeds onto open neighbor and restores population count
      const unloadRes = unloadCaravanEscort(st, 'p-caravan', 'p-g1');
      expect(unloadRes.ok).toBe(true);
      expect(unloadRes.state.units.find((u) => u.id === 'p-caravan')!.escorts).toHaveLength(2);
      expect(getSidePopulationUsed(unloadRes.state, 'player')).toBe(popBefore - 2);

      // Combat support: defending caravan's escorts strike attacker during combat
      const enemyAtk = createGameUnit('e-atk', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'orc', hp: 40 });
      const combatSt: GameState = {
        ...st,
        activeFaction: 'enemy',
        units: [
          { ...st.units.find((u) => u.id === 'p-caravan')!, hp: 1 },
          enemyAtk,
        ],
      };
      const atkRes = attackUnit(combatSt, 'e-atk', 'p-caravan', enemyAtk.weapons[0].id, createFixedRng([0.01]));
      expect(atkRes.resolution?.defenderKilled).toBe(true);
      // Escorts dealt combat support damage to attacker AND evacuated onto adjacent empty hexes
      const survivingEnemy = atkRes.state.units.find((u) => u.id === 'e-atk');
      expect(!survivingEnemy || survivingEnemy.hp < 40).toBe(true);
      const evacuated = atkRes.state.units.filter((u) => ['p-g1', 'p-g2', 'p-g3'].includes(u.id));
      expect(evacuated).toHaveLength(3);

      // When caravan dies surrounded by impassable mountains (no empty adjacent hexes), escorts are lost into fallenUnits
      const trapMap = createMapFromAscii([
        'XXXXXX',
        'XGGXXX',
        'XXXXXX',
      ]);
      const trapCaravan = {
        ...st.units.find((u) => u.id === 'p-caravan')!,
        hp: 1,
        position: { col: 2, row: 1 },
      };
      const trapEnemy = createGameUnit('e-trap', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'orc', hp: 40 });
      const trapSt: GameState = {
        ...st,
        map: trapMap,
        activeFaction: 'enemy',
        units: [trapCaravan, trapEnemy],
      };
      const trapRes = attackUnit(trapSt, 'e-trap', 'p-caravan', trapEnemy.weapons[0].id, createFixedRng([0.01]));
      expect(trapRes.state.units.some((u) => ['p-g1', 'p-g2', 'p-g3'].includes(u.id))).toBe(false);
      expect(trapRes.state.fallenUnits.filter((f) => ['p-g1', 'p-g2', 'p-g3'].includes(f.id))).toHaveLength(3);
    });

    it('gives human wagon caravan lower trade yield than kodo caravan and promotes Lv5 kodo caravan to high-altitude trade airship', () => {
      const routeMap = createMapFromAscii([
        'CGGGGC',
        'XRXRXR',
        'GGGGGG',
      ]);
      const kodo = createGameUnit('kodo', 'kodo-caravan', 'player', { col: 4, row: 0 }, {
        race: 'human',
        caravanOrigin: { col: 0, row: 0 },
      });
      const wagon = createGameUnit('wagon', 'human-wagon-caravan', 'player', { col: 4, row: 0 }, {
        race: 'human',
        caravanOrigin: { col: 0, row: 0 },
      });
      const baseSt: GameState = {
        ...createInitialSkirmishState(1002, routeMap, { player: 'human', enemy: 'dwarf' }, 2),
        activeFaction: 'player',
        castleOwners: { '0,0': 'player', '5,0': 'enemy' },
        buildingHp: buildInitialBuildingHp(routeMap),
        units: [kodo],
      };
      const kodoGold = getCaravanTradeOptions(baseSt, kodo).find((o) => o.canTrade)!.goldEarned;
      const wagonGold = getCaravanTradeOptions({ ...baseSt, units: [wagon] }, wagon).find((o) => o.canTrade)!.goldEarned;
      expect(wagonGold).toBeLessThan(kodoGold);
      expect(isSiegeableBuilding(baseSt, { col: 5, row: 0 }, 'player', wagon)).toBe(false);

      // Lv5 Kodo Caravan promotes to Trade Airship with terrain-ignoring flight and high-altitude protection
      const lv5Kodo = { ...kodo, level: 5, position: { col: 0, row: 0 } };
      expect(getUnitPromotionOptions(lv5Kodo)).toContain('trade-airship');
      const promoSt = advanceUnit(
        { ...baseSt, gold: createGoldMap({ player: 100, enemy: 100 }), units: [lv5Kodo] },
        'kodo',
        'trade-airship',
      );
      const airship = promoSt.units.find((u) => u.id === 'kodo')!;
      expect(airship.typeId).toBe('trade-airship');
      expect(airship.flying).toBe(true);
      expect(airship.highAltitudeCapable).toBe(true);
      expect(isHighAltitudeAirship(airship)).toBe(true);

      // Flying trade airship can traverse mountain & river at cost 1
      expect(getUnitMoveCost(routeMap, { col: 0, row: 1 }, airship.race, undefined, airship.flying)).toBe(1);
      expect(getUnitMoveCost(routeMap, { col: 1, row: 1 }, airship.race, undefined, airship.flying)).toBe(1);

      // High altitude: ground unit cannot attack airship, flying unit CAN
      const groundEnemy = createGameUnit('e-ground', 'warrior', 'enemy', { col: 1, row: 0 }, { race: 'orc' });
      const flyingEnemy = createGameUnit('e-fly', 'whelp-black', 'enemy', { col: 1, row: 0 }, { race: 'orc', flying: true });
      expect(canAttackerReachTargetAltitude(groundEnemy, airship)).toBe(false);
      expect(canAttackerReachTargetAltitude(flyingEnemy, airship)).toBe(true);

      const blockedGroundAtk = attackUnit(
        { ...promoSt, activeFaction: 'enemy', factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' }, units: [airship, groundEnemy] },
        'e-ground',
        'kodo',
        groundEnemy.weapons[0].id,
      );
      expect(blockedGroundAtk.resolution).toBeNull();

      // Airship actively attacks -> switches to low altitude -> ground enemy can attack on next turn -> auto-ascends on owner's next turn
      const airshipAtk = attackUnit(
        { ...promoSt, activeFaction: 'player', factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' }, units: [airship, groundEnemy] },
        'kodo',
        'e-ground',
        airship.weapons[0].id,
        createFixedRng([0.5]),
      );
      const lowAirship = airshipAtk.state.units.find((u) => u.id === 'kodo')!;
      expect(lowAirship.isLowAltitude).toBe(true);
      expect(isHighAltitudeAirship(lowAirship)).toBe(false);
      expect(canAttackerReachTargetAltitude(groundEnemy, lowAirship)).toBe(true);

      // End player turn -> enemy turn: still low altitude so ground unit can strike it
      const enemyTurnSt = endTurn(airshipAtk.state);
      const enemyTurnAirship = enemyTurnSt.units.find((u) => u.id === 'kodo')!;
      expect(enemyTurnAirship.isLowAltitude).toBe(true);
      const groundStrike = attackUnit(
        enemyTurnSt,
        'e-ground',
        'kodo',
        groundEnemy.weapons[0].id,
        createFixedRng([0.5]),
      );
      expect(groundStrike.resolution).not.toBeNull();

      // End enemy turn -> back to player's turn: auto-ascends to high altitude
      const nextPlayerTurn = endTurn(groundStrike.state);
      const ascendedAirship = nextPlayerTurn.units.find((u) => u.id === 'kodo')!;
      expect(ascendedAirship.isLowAltitude).toBe(false);
      expect(isHighAltitudeAirship(ascendedAirship)).toBe(true);
    });

    it('supports undead Death Knight recruitment, high mobility, runic combat, Lv5 specializations, and 0 hero quota impact', () => {
      const st = createInitialSkirmishState(1003, 'twin-castles', { player: 'undead', enemy: 'human' }, 2, undefined, {
        sideControl: { player: 'manual', enemy: 'ai' },
      });
      const dkTpl = UNIT_TEMPLATES['death-knight'];
      expect(dkTpl).toBeDefined();
      expect(dkTpl.maxMoves).toBe(6);
      expect(dkTpl.isHero).toBeUndefined();
      expect(FACTION_PRESETS.undead.recruitIds).toContain('death-knight');

      const emptyCastle = Object.entries(st.castleOwners)
        .filter(([, owner]) => owner === 'player')
        .map(([k]) => {
          const [c, r] = k.split(',').map(Number);
          return { col: c, row: r };
        })
        .find((c) => !st.units.some((u) => hexEquals(u.position, c)))!;
      const recruited = recruitUnit(st, 'death-knight', emptyCastle);
      expect(recruited.recruitedUnit).not.toBeNull();
      const dk = recruited.recruitedUnit!;
      expect(dk.typeId).toBe('death-knight');
      expect(dk.maxMoves).toBe(6);
      expect(dk.abilities).toContain('runic-power');
      // Does NOT consume formal racial or extra hero quota
      const counts = getSideHeroCounts(recruited.state, 'player');
      expect(counts.formalRacialHeroCount).toBe(0);
      expect(counts.extraHeroCount).toBe(0);
      // Lv5 advancement offers both Blood (tank) and Frost (DPS)
      expect(getUnitPromotionOptions({ ...dk, level: 5 })).toEqual([
        'blood-death-knight',
        'frost-death-knight',
      ]);
    });

    it('unlocks high-cost regular fallen unit revival only at Lv5 starting castle without altering hero/lord revival', () => {
      const base = createInitialSkirmishState(1004, 'twin-castles', { player: 'human', enemy: 'orc' }, 2, undefined, {
        sideControl: { player: 'manual', enemy: 'ai' },
      });
      const keepCoord = base.startingKeepCoords!.player!;
      const keepKey = hexKey(keepCoord);
      const emptyCastle = Object.entries(base.castleOwners)
        .filter(([, owner]) => owner === 'player')
        .map(([k]) => {
          const [c, r] = k.split(',').map(Number);
          return { col: c, row: r };
        })
        .find((c) => !base.units.some((u) => hexEquals(u.position, c)))!;

      const fallenRegular: GameUnit = createGameUnit('p-fall-w', 'warrior', 'player', { col: 0, row: 0 }, {
        race: 'human',
        level: 2,
      });
      const stateWithFallen: GameState = {
        ...base,
        gold: createGoldMap({ player: 200, enemy: 100 }),
        fallenUnits: [
          {
            id: fallenRegular.id,
            typeId: fallenRegular.typeId,
            name: fallenRegular.name,
            faction: 'player',
            race: 'human',
            level: 2,
            turnFallen: 2,
            killerName: '獸人戰士',
            unitSnapshot: fallenRegular,
          },
        ],
      };

      // Lv4 starting castle -> locked!
      const lv4State: GameState = {
        ...stateWithFallen,
        castleLevels: { ...(stateWithFallen.castleLevels ?? {}), [keepKey]: 4 },
      };
      expect(canReviveRegularUnitsAtStartingCastle(lv4State, 'player')).toBe(false);
      expect(reviveFallenUnit(lv4State, fallenRegular.id, emptyCastle).revivedUnit).toBeNull();

      // Lv5 starting castle -> unlocked with high multiplier cost (> hero revive formula)
      const lv5State: GameState = {
        ...stateWithFallen,
        castleLevels: {
          ...(stateWithFallen.castleLevels ?? {}),
          [keepKey]: REGULAR_UNIT_REVIVE_MIN_CASTLE_LEVEL,
        },
      };
      expect(canReviveRegularUnitsAtStartingCastle(lv5State, 'player')).toBe(true);
      expect(getRevivableFallenUnits(lv5State, 'player')).toHaveLength(1);

      const regularCost = getRegularUnitReviveCost(
        stateWithFallen.fallenUnits[0],
        'human',
      );
      const heroFormulaCost = getHeroReviveCost(fallenRegular, 'human');
      expect(regularCost).toBeGreaterThanOrEqual(
        UNIT_TEMPLATES.warrior.cost * REGULAR_UNIT_REVIVE_COST_MULTIPLIER,
      );
      expect(regularCost).toBeGreaterThan(heroFormulaCost);

      const revived = reviveFallenUnit(lv5State, fallenRegular.id, emptyCastle);
      expect(revived.revivedUnit).not.toBeNull();
      expect(revived.costPaid).toBe(regularCost);
      expect(revived.state.gold.player).toBe(200 - regularCost);
      // Removed from fallenUnits after revival so it cannot be revived twice
      expect(getRevivableFallenUnits(revived.state, 'player')).toHaveLength(0);
      expect(reviveFallenUnit(revived.state, fallenRegular.id, emptyCastle).revivedUnit).toBeNull();
    });

    it('supports human-cavalry -> dragon-rider and orc-wolf-rider -> orc-kodo-rider with 0 hero quota, permanent dragon feud lock, creep dragon rally, and manual player autonomy', () => {
      // 1. Human Cavalry & Orc Wolf Rider recruitment, high mobility, 0 hero quota, Lv5 promotions
      expect(FACTION_PRESETS.human.recruitIds).toContain('human-cavalry');
      expect(FACTION_PRESETS.orc.recruitIds).toContain('orc-wolf-rider');
      expect(UNIT_TEMPLATES['human-cavalry'].maxMoves).toBe(7);
      expect(UNIT_TEMPLATES['orc-wolf-rider'].maxMoves).toBe(7);
      expect(UNIT_TEMPLATES['human-cavalry'].isHero).toBeUndefined();
      expect(UNIT_TEMPLATES['orc-wolf-rider'].isHero).toBeUndefined();
      expect(UNIT_TEMPLATES['orc-kodo-rider'].isCaravan).toBeUndefined();

      const map = createMapFromAscii([
        'CGGGGG',
        'GGGGGG',
        'GGGGGC',
      ]);
      const lv5Cav = createGameUnit('p-cav', 'human-cavalry', 'player', { col: 1, row: 0 }, { race: 'human', level: 5 });
      const lv5Wolf = createGameUnit('e-wolf', 'orc-wolf-rider', 'enemy', { col: 4, row: 2 }, { race: 'orc', level: 5 });
      expect(getUnitPromotionOptions(lv5Cav)).toEqual(['dragon-rider']);
      expect(getUnitPromotionOptions(lv5Wolf)).toEqual(['orc-kodo-rider']);

      const initSt: GameState = {
        ...createInitialSkirmishState(20261230, map, { player: 'human', enemy: 'orc' }, 2),
        activeFaction: 'player',
        gold: createGoldMap({ player: 120, enemy: 120 }),
        castleOwners: { '0,0': 'player', '5,2': 'enemy' },
        units: [lv5Cav, lv5Wolf],
      };
      expect(isDragonRiderFeudActive(initSt)).toBe(false);

      // Promote Orc Wolf Rider -> Orc Kodo Rider (combat rider, NOT caravan, does not trigger dragon feud)
      const afterOrcPromo = advanceUnit({ ...initSt, activeFaction: 'enemy' }, 'e-wolf', 'orc-kodo-rider');
      const kodoRider = afterOrcPromo.units.find((u) => u.id === 'e-wolf')!;
      expect(kodoRider.typeId).toBe('orc-kodo-rider');
      expect(kodoRider.isCaravan).toBeUndefined();
      expect(getSideHeroCounts(afterOrcPromo, 'enemy').formalRacialHeroCount).toBe(0);
      expect(isDragonRiderFeudActive(afterOrcPromo)).toBe(false);

      // Promote Human Cavalry -> Dragon Rider: permanently sets dragonRiderFeudTriggered = true!
      const afterDragonPromo = advanceUnit({ ...afterOrcPromo, activeFaction: 'player' }, 'p-cav', 'dragon-rider');
      const dragonRider = afterDragonPromo.units.find((u) => u.id === 'p-cav')!;
      expect(dragonRider.typeId).toBe('dragon-rider');
      expect(dragonRider.flying).toBe(true);
      expect(afterDragonPromo.dragonRiderFeudTriggered).toBe(true);
      expect(isDragonRiderFeudActive(afterDragonPromo)).toBe(true);
      expect(getSideHeroCounts(afterDragonPromo, 'player').formalRacialHeroCount).toBe(0);

      // 2. hasDragonBloodline covers dragonkin, raid dragons/whelps, merc dragons, and raid nests, but excludes dragon-rider
      const dkGuard = createGameUnit('d-1', 'dragonkin-vanguard', 'enemy', { col: 2, row: 0 }, { race: 'dragonkin' });
      const miniRed = createGameUnit('c-red', 'mini-dragon-red', 'creep', { col: 5, row: 0 }, { race: 'creep' });
      const mercBlue = createGameUnit('m-blue', 'merc-dragon-blue', 'enemy', { col: 3, row: 1 }, { race: 'dragonkin', mercBranch: 'dragonflight' });
      expect(hasDragonBloodline(dragonRider)).toBe(false);
      expect(hasDragonBloodline(dkGuard)).toBe(true);
      expect(hasDragonBloodline(miniRed)).toBe(true);
      expect(hasDragonBloodline(mercBlue)).toBe(true);
      expect(hasDragonBloodline({ nestKind: 'raid', dragonColor: 'red' })).toBe(true);
      expect(hasDragonBloodline({ nestKind: 'wild' })).toBe(false);

      // Sworn feud overrides formal non-aggression treaty between dragon-rider and dragon bloodline
      const treatyFeudSt: GameState = {
        ...afterDragonPromo,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'dragonkin' },
        treaties: [{ id: 'nap-d', type: 'non_aggression', sideA: 'player', sideB: 'enemy', signedTurn: 1 }],
        units: [
          { ...dragonRider, hp: 1 },
          dkGuard,
        ],
      };
      expect(isDragonFeudHostilePair(treatyFeudSt, dkGuard, dragonRider)).toBe(true);
      expect(isDragonBloodlineAlliedPair(treatyFeudSt, dkGuard, mercBlue)).toBe(true);

      // Killing the ONLY Dragon Rider does NOT clear dragonRiderFeudTriggered (permanent lock until match end)
      const killRes = attackUnit(treatyFeudSt, 'd-1', 'p-cav', dkGuard.weapons[0].id, createFixedRng([0.01]));
      expect(killRes.resolution?.defenderKilled).toBe(true);
      expect(killRes.state.units.some((u) => u.typeId === 'dragon-rider')).toBe(false);
      expect(killRes.state.dragonRiderFeudTriggered).toBe(true);
      expect(isDragonRiderFeudActive(killRes.state)).toBe(true);

      // 3. Manual player controlling a dragonkin unit still decides its own move/wait (no forced AI takeover)
      const manualDragonSt: GameState = {
        ...afterDragonPromo,
        activeFaction: 'player',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'dragonkin', enemy: 'human' },
        units: [
          createGameUnit('p-dk', 'dragonkin-vanguard', 'player', { col: 0, row: 1 }, { race: 'dragonkin' }),
          createGameUnit('e-dr', 'dragon-rider', 'enemy', { col: 5, row: 1 }, { race: 'human', flying: true }),
        ],
      };
      const manualMove = moveUnit(manualDragonSt, 'p-dk', { col: 0, row: 2 });
      expect(manualMove.moved).toBe(true);
      expect(manualMove.state.units.find((u) => u.id === 'p-dk')?.position).toEqual({ col: 0, row: 2 });

      // 4. Creep mini-dragon rallies across map toward Dragon Rider when feud is active, and ignores allied dragonkin
      const rallySt: GameState = {
        ...afterDragonPromo,
        turn: 2,
        activeFaction: 'enemy',
        units: [
          createGameUnit('p-dr', 'dragon-rider', 'player', { col: 1, row: 0 }, { race: 'human', flying: true }),
          createGameUnit('p-dk', 'dragonkin-vanguard', 'player', { col: 4, row: 0 }, { race: 'dragonkin' }),
          createGameUnit('c-red', 'mini-dragon-red', 'creep', { col: 5, row: 0 }, {
            race: 'creep',
            homeLair: { col: 5, row: 0 },
            wildRole: 'guardian',
            isElite: true,
          }),
          createGameUnit('e-dummy', 'warrior', 'enemy', { col: 5, row: 2 }, { race: 'orc' }),
        ],
      };
      const rallyOrder = getTurnOrder(rallySt);
      const afterCreep = endTurn({
        ...rallySt,
        activeFaction: rallyOrder[rallyOrder.length - 1],
      });
      const movedDragon = afterCreep.units.find((u) => u.id === 'c-red')!;
      // Moved closer to p-dr (1,0) and did NOT attack adjacent dragonkin p-dk (4,0)!
      expect(hexDistance(movedDragon.position, { col: 1, row: 0 })).toBeLessThan(
        hexDistance({ col: 5, row: 0 }, { col: 1, row: 0 }),
      );
      expect(afterCreep.units.find((u) => u.id === 'p-dk')?.hp).toBe(
        UNIT_TEMPLATES['dragonkin-vanguard'].maxHp,
      );
    });
  });

  describe('Castle Lv3 / Lv5 / Lv7 Racial Tech Tree (RACIAL_TECH_TREE)', () => {
    it('merges Goblin & Gnome into one group, includes Troll, and covers all 21 playable races with Lv3/5/7 tiers', () => {
      // 地精與哥布林合併為同一族
      expect(getRacialTechGroupForRace('goblin')).toBe('goblin');
      expect(getRacialTechGroupForRace('bilgewater-goblin')).toBe('goblin');
      expect(getRacialTechGroupForRace('gnome')).toBe('goblin');
      expect(Object.keys(RACIAL_TECH_TREE)).not.toContain('gnome');

      // 食人妖／巨魔完整納入
      expect(getRacialTechGroupForRace('troll')).toBe('troll');
      expect(getRacialTechGroupForRace('zandalari-troll')).toBe('troll');
      expect(RACIAL_TECH_TREE.troll.tiers.map((t) => t.id)).toEqual([
        'troll-t1',
        'troll-t2',
        'troll-t3',
      ]);

      // 全部 21 種族皆有對應 Lv3 / Lv5 / Lv7 三階科技與 1.0x -> 1.45x -> 2.0x 曲線
      for (const factionId of FACTION_PRESET_IDS) {
        const raceId = FACTION_PRESETS[factionId].raceId;
        const tree = getRacialTechTreeForRace(raceId);
        expect(tree).not.toBeNull();
        expect(tree!.tiers.map((t) => t.requiredCastleLevel)).toEqual([3, 5, 7]);
        expect(tree!.tiers.map((t) => t.powerMultiplier)).toEqual([1.0, 1.45, 2.0]);
      }
    });

    it('gates racial tech research strictly by Castle Lv3 / Lv5 / Lv7 and deducts gold', () => {
      const map = createMapFromAscii([
        'CGGG',
        'GGGG',
        'GGGC',
      ]);
      const base = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'tauren', enemy: 'orc' },
        castleOwners: { '0,0': 'player', '3,2': 'enemy' },
        castleLevels: { '0,0': 2, '3,2': 1 },
        gold: createGoldMap({ player: 300, enemy: 100 }),
        units: [
          createGameUnit('p1', 'warrior', 'player', { col: 0, row: 1 }, { race: 'tauren' }),
          createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 1 }, { race: 'orc' }),
        ],
      });

      // Lv2 不可研發 Lv3 科技
      expect(canResearchRacialTech(base, 'player', 'tauren-t1').ok).toBe(false);
      expect(researchRacialTech(base, 'tauren-t1').researched).toBe(false);

      // 升至 Lv3 -> 可研發 T1，不可研發 T2
      const lv3State: GameState = { ...base, castleLevels: { '0,0': 3, '3,2': 1 } };
      const resT1 = researchRacialTech(lv3State, 'tauren-t1');
      expect(resT1.researched).toBe(true);
      expect(resT1.state.gold.player).toBe(300 - RACIAL_TECH_TREE.tauren.tiers[0].cost);
      expect(getResearchedRacialTechs(resT1.state, 'player')).toContain('tauren-t1');
      expect(canResearchRacialTech(resT1.state, 'player', 'tauren-t2').ok).toBe(false);

      // 升至 Lv5 -> 可研發 T2，不可研發 T3
      const lv5State: GameState = { ...resT1.state, castleLevels: { '0,0': 5, '3,2': 1 } };
      const resT2 = researchRacialTech(lv5State, 'tauren-t2');
      expect(resT2.researched).toBe(true);
      expect(canResearchRacialTech(resT2.state, 'player', 'tauren-t3').ok).toBe(false);

      // 升至 Lv7 -> 可研發 T3
      const lv7State: GameState = { ...resT2.state, castleLevels: { '0,0': 7, '3,2': 1 } };
      const resT3 = researchRacialTech(lv7State, 'tauren-t3');
      expect(resT3.researched).toBe(true);
      expect(getResearchedRacialTechs(resT3.state, 'player')).toEqual([
        'tauren-t1',
        'tauren-t2',
        'tauren-t3',
      ]);
    });

    it('lets Tauren cast War Stomp after moving without consuming normal attack, respects CD and ceasefire/envoy protection', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const tauren = createGameUnit('p-tau', 'warrior', 'player', { col: 0, row: 1 }, {
        race: 'tauren',
      });
      const hostile = createGameUnit('e-hostile', 'warrior', 'enemy', { col: 2, row: 1 }, {
        race: 'human',
        hp: 40,
        maxHp: 40,
      });
      const treatyUnit = createGameUnit('s3-ally', 'warrior', 'side3', { col: 1, row: 0 }, {
        race: 'orc',
        hp: 40,
        maxHp: 40,
      });
      const envoyUnit = createGameUnit('s3-envoy', ENVOY_TEMPLATE_ID, 'side3', { col: 1, row: 2 }, {
        race: 'orc',
        isEnvoy: true,
        hp: 20,
        maxHp: 20,
      });
      const st = makeTestState({
        map,
        activeSides: ['player', 'enemy', 'side3'],
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'tauren', enemy: 'human', side3: 'orc' },
        researchedRacialTechs: { player: ['tauren-t1'] },
        treaties: [
          { sideA: 'player', sideB: 'side3', type: 'non-aggression', signedTurn: 1 },
        ],
        units: [tauren, hostile, treatyUnit, envoyUnit],
      });

      // 先移動至 (1,1)
      const moved = moveUnit(st, 'p-tau', { col: 1, row: 1 });
      expect(moved.moved).toBe(true);
      const movedTau = moved.state.units.find((u) => u.id === 'p-tau')!;
      expect(movedTau.hasMoved).toBe(true);

      // 移動後仍可施放戰爭踐踏，且不消耗普通攻擊
      const avail = getUnitAvailableRacialActiveSkills(moved.state, movedTau);
      expect(avail).toHaveLength(1);
      expect(avail[0].skillId).toBe('tauren-war-stomp');
      expect(avail[0].canCast).toBe(true);

      const stomped = castUnitRacialActiveSkill(moved.state, 'p-tau', 'tauren-war-stomp');
      expect(stomped.cast).toBe(true);
      const tauAfter = stomped.state.units.find((u) => u.id === 'p-tau')!;
      expect(tauAfter.hasAttacked).toBe(false);
      expect(tauAfter.racialSkillCooldowns?.['tauren-war-stomp']).toBe(3);

      // 僅命中敵對單位並附加緩速，完全不誤傷簽約方與使者
      const hostileAfter = stomped.state.units.find((u) => u.id === 'e-hostile')!;
      expect(hostileAfter.hp).toBe(30);
      expect(hostileAfter.slowed).toBe(true);
      expect(stomped.state.units.find((u) => u.id === 's3-ally')?.hp).toBe(40);
      expect(stomped.state.units.find((u) => u.id === 's3-envoy')?.hp).toBe(20);

      // 冷卻中不可重複施放
      const secondCast = castUnitRacialActiveSkill(stomped.state, 'p-tau', 'tauren-war-stomp');
      expect(secondCast.cast).toBe(false);

      // 施放後仍可緊接著進行普通攻擊！
      const atk = attackUnit(
        stomped.state,
        'p-tau',
        'e-hostile',
        tauAfter.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(atk.resolution).not.toBeNull();
    });

    it('applies Troll Regeneration (stacking with village heal) and Troll T3 Voodoo Curse without consuming attack', () => {
      const map = createMapFromAscii([
        'VGGGG',
        'GGGGG',
      ]);
      const troll = createGameUnit('p-tr', 'hunter', 'player', { col: 0, row: 0 }, {
        race: 'troll',
        hp: 15,
        maxHp: 40,
      });
      const enemy1 = createGameUnit('e1', 'warrior', 'enemy', { col: 2, row: 0 }, { hp: 35, maxHp: 35 });
      const enemy2 = createGameUnit('e2', 'warrior', 'enemy', { col: 3, row: 0 }, { hp: 35, maxHp: 35 });
      const st = makeTestState({
        map,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'troll', enemy: 'human' },
        villageOwners: { '0,0': 'player' },
        researchedRacialTechs: { player: ['troll-t1', 'troll-t3'] },
        units: [troll, enemy1, enemy2],
      });

      // 輪到食人妖回合：村莊回血 (+8) 與 巨魔再生 T3 (+9) 疊加 = +17 HP
      const afterTurn = endTurn(st);
      const healedTroll = afterTurn.units.find((u) => u.id === 'p-tr')!;
      expect(healedTroll.hp).toBe(15 + VILLAGE_HEAL_AMOUNT + 9);

      // 施放巫毒詛咒：傷害 + 劇毒 + 破防 + 持續傷害，不耗普攻
      const cursed = castUnitRacialActiveSkill(
        afterTurn,
        'p-tr',
        'troll-voodoo-curse',
        { col: 2, row: 0 },
      );
      expect(cursed.cast).toBe(true);
      expect(cursed.state.units.find((u) => u.id === 'p-tr')?.hasAttacked).toBe(false);
      const e1After = cursed.state.units.find((u) => u.id === 'e1')!;
      const e2After = cursed.state.units.find((u) => u.id === 'e2')!;
      expect(e1After.hp).toBe(23);
      expect(e1After.poisoned).toBe(true);
      expect(e1After.armorBrokenTurns).toBe(2);
      expect(e1After.voodooDotTurns).toBe(2);
      expect(e2After.hp).toBe(23);
    });

    it('triggers Goblin/Gnome Death Explosion on hostile enemies with T3 kill gold refund while sparing friendly/treaty units and envoys', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const goblin = createGameUnit('p-gob', 'goblin-sapper', 'player', { col: 1, row: 1 }, {
        race: 'goblin',
        hp: 1,
      });
      const killer = createGameUnit('e-kill', 'warrior', 'enemy', { col: 2, row: 1 }, {
        race: 'orc',
        hp: 10,
      });
      const treatyUnit = createGameUnit('s3-friend', 'warrior', 'side3', { col: 1, row: 0 }, {
        race: 'human',
        hp: 30,
      });
      const envoyUnit = createGameUnit('s3-envoy', ENVOY_TEMPLATE_ID, 'side3', { col: 0, row: 1 }, {
        race: 'human',
        isEnvoy: true,
        hp: 20,
      });
      const st = makeTestState({
        map,
        activeFaction: 'enemy',
        activeSides: ['player', 'enemy', 'side3'],
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'gnome', enemy: 'orc', side3: 'human' },
        racialHatred: { 'gnome->orc': -50, 'orc->gnome': -50 },
        gold: createGoldMap({ player: 10, enemy: 10, side3: 10 }),
        researchedRacialTechs: { player: ['goblin-t1', 'goblin-t2', 'goblin-t3'] },
        treaties: [{ sideA: 'player', sideB: 'side3', type: 'non-aggression', signedTurn: 1 }],
        units: [goblin, killer, treatyUnit, envoyUnit],
      });

      const res = attackUnit(st, 'e-kill', 'p-gob', 'greatsword', createFixedRng([0.01]));
      expect(res.resolution?.defenderKilled).toBe(true);
      // T3 內圈 22 傷直接炸死 10 HP 敵軍，並為地精／哥布林返還 +15G
      expect(res.state.units.find((u) => u.id === 'e-kill')).toBeUndefined();
      expect(res.state.gold.player).toBe(25);
      // 絕不誤傷簽約方與使者
      expect(res.state.units.find((u) => u.id === 's3-friend')?.hp).toBe(30);
      expect(res.state.units.find((u) => u.id === 's3-envoy')?.hp).toBe(20);
    });

    it('applies Ogre Devour heal/maxHP on real enemy kills and blocks summon/clone heal-farming', () => {
      const map = createMapFromAscii([
        'GGGGG',
        'GGGGG',
      ]);
      const ogre = createGameUnit('p-ogre', 'warrior', 'player', { col: 1, row: 0 }, {
        race: 'ogre',
        hp: 20,
        maxHp: 40,
      });
      const realEnemy = createGameUnit('e-real', 'warrior', 'enemy', { col: 2, row: 0 }, {
        race: 'human',
        hp: 1,
      });
      const summonEnemy = createGameUnit('e-summon', 'rexxar-misha', 'enemy', { col: 0, row: 0 }, {
        race: 'orc',
        hp: 1,
        summonerId: 'e-rexxar',
      });
      const st = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'ogre', enemy: 'human' },
        researchedRacialTechs: { player: ['ogre-t1', 'ogre-t2', 'ogre-t3'] },
        units: [ogre, realEnemy, summonEnemy],
      });

      // 擊殺召喚物／分身：禁止刷血與疊加最大生命
      const killSummon = attackUnit(st, 'p-ogre', 'e-summon', 'greatsword', createFixedRng([0.01]));
      const ogreAfterSummon = killSummon.state.units.find((u) => u.id === 'p-ogre')!;
      expect(ogreAfterSummon.hp).toBe(20);
      expect(ogreAfterSummon.maxHp).toBe(38);

      // 擊殺真正敵軍：T3 吞噬回血 +16、永久上限 +4 MaxHP、獲得攻擊強化 +25%
      const readyAgain: GameState = {
        ...killSummon.state,
        units: killSummon.state.units.map((u) =>
          u.id === 'p-ogre' ? { ...u, hasAttacked: false, xp: 0 } : u,
        ),
      };
      const killReal = attackUnit(readyAgain, 'p-ogre', 'e-real', 'greatsword', createFixedRng([0.01]));
      const ogreAfterReal = killReal.state.units.find((u) => u.id === 'p-ogre')!;
      expect(ogreAfterReal.ogreDevourMaxHpBonus).toBe(4);
      expect(ogreAfterReal.maxHp).toBe(42);
      expect(ogreAfterReal.hp).toBe(40); // 20 + 16 heal + 4 maxHp gain
      expect(ogreAfterReal.racialAtkBuffPct).toBe(25);
    });

    it('applies Dwarf Forged Armor defense bonuses & CC immunity and Dragonkin self-healing & cleanse', () => {
      const map = createMapFromAscii([
        'CGGGG',
        'GGGGG',
      ]);
      const dwarf = createGameUnit('p-dw', 'warrior', 'player', { col: 0, row: 0 }, { race: 'dwarf' });
      const attacker = createGameUnit('e-atk', 'warrior', 'enemy', { col: 1, row: 0 }, { race: 'orc' });
      const dwarfSt = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'dwarf', enemy: 'orc' },
        researchedRacialTechs: { player: ['dwarf-t1', 'dwarf-t2', 'dwarf-t3'] },
        units: [dwarf, attacker],
      });
      const mods = getUnitRacialCombatModifiers(dwarfSt, attacker, dwarf, attacker.weapons[0]);
      // T1 物理抗性 +12% + T3 建築駐守 +25% = +37% 防禦加成，且免疫緩速
      expect(mods.defenderDefenseBonus).toBe(37);
      expect(mods.defenderImmuneToSlow).toBe(true);
      expect(getUnitRacialPassiveBadges(dwarfSt, dwarf)).toHaveLength(3);

      // 半龍人 T3：回合開始自癒 (+12 + 低血量 +6 = +18) 並解除中毒與緩速
      const dragonkin = createGameUnit('p-dk', 'dragonkin-vanguard', 'player', { col: 2, row: 1 }, {
        race: 'dragonkin',
        hp: 20,
        maxHp: 50,
        poisoned: true,
        slowed: true,
      });
      const dkSt = makeTestState({
        map,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'dragonkin', enemy: 'orc' },
        researchedRacialTechs: { player: ['dragonkin-t1', 'dragonkin-t2', 'dragonkin-t3'] },
        units: [dragonkin, attacker],
      });
      const afterDkTurn = endTurn(dkSt);
      const healedDk = afterDkTurn.units.find((u) => u.id === 'p-dk')!;
      expect(healedDk.poisoned).toBe(false);
      expect(healedDk.slowed).toBe(false);
      expect(healedDk.hp).toBe(38); // 20 + 12 + 6 low-HP bonus
    });
  });

  describe('6-Player, 8-Player, and 12-Player Beast Tide Pass Maps (beast-tide-pass-6p / 8p / 12p)', () => {
    it('supports 6-player, 8-player, and 12-player setups with human-first turnOrder, 7+ wild + 5 mini dragon nests, 0 merc camps, central pressure on 12p, and strict spacing invariants', () => {
      const configs = [
        { mapId: 'beast-tide-pass-6p' as const, cols: 68, rows: 50, maxPlayers: 6 as const, expectedWild: 8 },
        { mapId: 'beast-tide-pass-8p' as const, cols: 72, rows: 52, maxPlayers: 8 as const, expectedWild: 7 },
        { mapId: 'beast-tide-pass-12p' as const, cols: 88, rows: 64, maxPlayers: 12 as const, expectedWild: 9 },
      ];

      for (const cfg of configs) {
        expect(getMapMaxPlayers(cfg.mapId)).toBe(cfg.maxPlayers);
        const rawMap = createMapFromPreset(cfg.mapId);
        expect(rawMap.cols).toBe(cfg.cols);
        expect(rawMap.rows).toBe(cfg.rows);
        expect(getMercCampCoords(rawMap)).toHaveLength(0);
        expect(getMinBuildingDistance(rawMap)).toBeGreaterThanOrEqual(MIN_BUILDING_SPACING);

        const st = createInitialSkirmishState(20261230, cfg.mapId, undefined, cfg.maxPlayers, undefined, {
          sideControl: { player: 'manual', side4: 'manual' },
        });
        expect(st.activeSides).toHaveLength(cfg.maxPlayers);
        expect(st.turnOrder).toHaveLength(cfg.maxPlayers);
        // Manual players always appear first in turnOrder
        const firstTwo = new Set(st.turnOrder!.slice(0, 2));
        expect(firstTwo.has('player')).toBe(true);
        expect(firstTwo.has('side4')).toBe(true);

        // 0 merc guards
        const mercGuards = st.units.filter((u) => u.faction === 'creep' && Boolean(u.homeMercCamp));
        expect(mercGuards).toHaveLength(0);

        // 7 distinct dynamic wild families (+2 central wild nests on 12p) + 5 colored mini dragon raid nests
        const allNests = st.nests ?? [];
        expect(allNests).toHaveLength(cfg.expectedWild + 5);
        const wildNests = allNests.filter((n) => n.nestKind === 'wild');
        const raidNests = allNests.filter((n) => n.nestKind === 'raid');
        expect(wildNests).toHaveLength(cfg.expectedWild);
        expect(new Set(wildNests.map((n) => getNestWildFamilyId(n))).size).toBe(
          cfg.expectedWild,
        );
        expect(raidNests).toHaveLength(5);
        expect(new Set(raidNests.map((n) => n.dragonColor))).toEqual(
          new Set(['red', 'blue', 'green', 'bronze', 'black']),
        );
        expect(raidNests.every((n) => n.raidTier === 'mini')).toBe(true);

        // All nest centers & 6 neighbors are valid passable natural terrain, pairwise >= 9, castle (incl. annexes) >= 10
        const castleHexes: OffsetCoord[] = [];
        for (const k of Object.keys(st.castleOwners)) {
          const [cStr, rStr] = k.split(',');
          castleHexes.push({ col: Number(cStr), row: Number(rStr) });
        }
        // Also include all 6 neighbors of every starting keep (Lv5 max annex expansion)
        const allCastleCheckHexes: OffsetCoord[] = [...castleHexes];
        for (const keep of Object.values(st.startingKeepCoords ?? {})) {
          if (!keep) continue;
          allCastleCheckHexes.push(keep, ...getNeighbors(keep, st.map));
        }

        const seenCenters = new Set<string>();
        const invalidNestTerrains = new Set(['river', 'mountain', 'castle', 'town', 'village', 'merc-camp', 'lair', 'shrine']);
        for (const nest of allNests) {
          const ck = hexKey(nest.center);
          expect(seenCenters.has(ck)).toBe(false);
          seenCenters.add(ck);
          const centerTid = getTerrainAt(st.map, nest.center)?.id;
          expect(centerTid).toBeDefined();
          expect(invalidNestTerrains.has(centerTid!)).toBe(false);
          for (const nb of getNeighbors(nest.center, st.map)) {
            const nbTid = getTerrainAt(st.map, nb)?.id;
            expect(nbTid).toBeDefined();
            expect(invalidNestTerrains.has(nbTid!)).toBe(false);
          }
          for (const ch of allCastleCheckHexes) {
            expect(hexDistance(nest.center, ch)).toBeGreaterThanOrEqual(10);
          }
        }
        for (let i = 0; i < allNests.length; i++) {
          for (let j = i + 1; j < allNests.length; j++) {
            expect(hexDistance(allNests[i].center, allNests[j].center)).toBeGreaterThanOrEqual(9);
          }
        }

        // Balanced 4-quadrant distribution (>= 3 nests per quadrant, >= 1 wild nest per quadrant)
        const midC = st.map.cols / 2;
        const midR = st.map.rows / 2;
        const quadCounts = { nw: 0, ne: 0, sw: 0, se: 0 };
        const wildQuadCounts = { nw: 0, ne: 0, sw: 0, se: 0 };
        for (const n of allNests) {
          const q =
            n.center.row < midR
              ? n.center.col < midC
                ? 'nw'
                : 'ne'
              : n.center.col < midC
                ? 'sw'
                : 'se';
          quadCounts[q]++;
          if (n.nestKind === 'wild') wildQuadCounts[q]++;
        }
        expect(quadCounts.nw).toBeGreaterThanOrEqual(3);
        expect(quadCounts.ne).toBeGreaterThanOrEqual(3);
        expect(quadCounts.sw).toBeGreaterThanOrEqual(3);
        expect(quadCounts.se).toBeGreaterThanOrEqual(3);
        expect(wildQuadCounts.nw).toBeGreaterThanOrEqual(1);
        expect(wildQuadCounts.ne).toBeGreaterThanOrEqual(1);
        expect(wildQuadCounts.sw).toBeGreaterThanOrEqual(1);
        expect(wildQuadCounts.se).toBeGreaterThanOrEqual(1);

        // 12p central two castles (35,31) & (51,31) now face direct wild nest pressure (dist 12 instead of 32)
        if (cfg.mapId === 'beast-tide-pass-12p') {
          const centralCastles: OffsetCoord[] = [
            { col: 35, row: 31 },
            { col: 51, row: 31 },
          ];
          for (const cc of centralCastles) {
            const minWildDist = Math.min(
              ...wildNests.map((wn) => hexDistance(cc, wn.center)),
            );
            expect(minWildDist).toBeLessThanOrEqual(12);
          }

          // Wandering surge from central nest (43,23) marches south toward central castles due to centralPressureBias
          const centralNorthNest = wildNests.find(
            (n) => n.center.col === 43 && n.center.row === 23,
          )!;
          expect(centralNorthNest).toBeDefined();
          const surgeUnit = createGameUnit(
            'c-central-surge',
            WILD_FAMILY_DEFS[centralNorthNest.family].basicTemplateId,
            'creep',
            { col: 43, row: 24 },
            {
              race: 'creep',
              nestId: centralNorthNest.id,
              wildRole: 'wandering',
            },
          );
          const surgeSt: GameState = {
            ...st,
            turn: 3,
            units: [...st.units, surgeUnit],
          };
          const afterCreep = runCreepPhase(surgeSt);
          const movedSurge = afterCreep.units.find((u) => u.id === 'c-central-surge')!;
          const distBefore = Math.min(
            hexDistance({ col: 43, row: 24 }, { col: 35, row: 31 }),
            hexDistance({ col: 43, row: 24 }, { col: 51, row: 31 }),
          );
          const distAfter = Math.min(
            hexDistance(movedSurge.position, { col: 35, row: 31 }),
            hexDistance(movedSurge.position, { col: 51, row: 31 }),
          );
          expect(distAfter).toBeLessThan(distBefore);
        }

        // Dragon rider feud includes all 5 mini dragon nests & Lv3 racial tech works cleanly
        const dragonUnits = st.units.filter((u) =>
          raidNests.some((rn) => rn.id === u.nestId),
        );
        expect(dragonUnits.length).toBeGreaterThanOrEqual(15); // 5 nests * (1 adult + 2 whelps)
        expect(dragonUnits.every((u) => hasDragonBloodline(u))).toBe(true);

        const firstSide = st.activeFaction;
        const keepCoord = st.startingKeepCoords![firstSide]!;
        const lv3Ready: GameState = {
          ...st,
          castleLevels: { ...(st.castleLevels ?? {}), [hexKey(keepCoord)]: 3 },
          gold: { ...st.gold, [firstSide]: 120 },
        };
        const techTree = getRacialTechTreeForRace(FACTION_PRESETS[lv3Ready.factions[firstSide]].raceId)!;
        const resTech = researchRacialTech(lv3Ready, techTree.tiers[0].id);
        expect(resTech.researched).toBe(true);
        expect(getResearchedRacialTechs(resTech.state, firstSide)).toContain(techTree.tiers[0].id);
      }

      // Existing 4-player beast-tide-pass remains untouched
      expect(getMapMaxPlayers('beast-tide-pass')).toBe(4);
      const orig4p = createMapFromPreset('beast-tide-pass');
      expect(orig4p.cols).toBe(54);
      expect(orig4p.rows).toBe(38);
    });
  });

  describe('All-Race Grand Brawl (全種族大亂鬥: 全 21 族 + 全 8 傭兵分支 + 全 7 動態野巢 + 5 色巨龍 + 奧妮克希亞)', () => {
    it('fields all 21 races, all 8 mercenary branches (12 camps), all 7 wild families, 5 colored mini dragons, and Onyxia with balanced non-choked castles', () => {
      const st = createInitialSkirmishState(20261230, 'azeroth-grand-war', undefined, 21, undefined, {
        sideControl: { player: 'manual' },
      });
      expect(st.allRaceBrawl).toBe(true);
      expect(st.activeSides).toHaveLength(21);
      expect(st.turnOrder?.[0]).toBe('player');
      expect(getMinBuildingDistance(st.map)).toBeGreaterThanOrEqual(MIN_BUILDING_SPACING);

      // 全部 21 族皆不重複上場且都有種族技能樹（哥布林／地精合併、食人妖納入）
      const fieldedRaces = new Set(st.activeSides!.map((s) => FACTION_PRESETS[st.factions[s]].raceId));
      expect(fieldedRaces.size).toBe(21);
      for (const r of fieldedRaces) {
        expect(getRacialTechTreeForRace(r)).not.toBeNull();
      }
      expect(getRacialTechGroupForRace('gnome')).toBe('goblin');
      expect(getRacialTechGroupForRace('troll')).toBe('troll');

      // 全部 21 座主堡周圍 <= 2 格均無河無山阻擋（Lv5 滿 6 附屬完全公平）
      for (const keep of Object.values(st.startingKeepCoords ?? {})) {
        if (!keep) continue;
        for (const nb of getNeighbors(keep, st.map)) {
          const tid = getTerrainAt(st.map, nb)?.id;
          expect(tid).not.toBe('river');
          expect(tid).not.toBe('mountain');
        }
      }

      // 12 座傭兵營地與 12 名守衛，涵蓋全 8 大傭兵種族分支
      const camps = getMercCampCoords(st.map);
      expect(camps).toHaveLength(12);
      const branches = new Set(camps.map((c) => getMercCampBranch(st, c)));
      expect(branches).toEqual(new Set(MERCENARY_BRANCH_IDS));
      expect(st.units.filter((u) => u.faction === 'creep' && Boolean(u.homeMercCamp))).toHaveLength(12);

      // 全 7 族動態野怪巢穴 + 5 色巨龍迷你巢穴 + 1 座奧妮克希亞大型副本，零重疊
      const nests = st.nests ?? [];
      const wildNests = nests.filter((n) => n.nestKind === 'wild');
      const miniDragons = nests.filter((n) => n.nestKind === 'raid' && n.raidTier === 'mini');
      const majorRaids = nests.filter((n) => n.nestKind === 'raid' && n.raidTier === 'major');
      expect(wildNests).toHaveLength(7);
      expect(new Set(wildNests.map((n) => getNestWildFamilyId(n))).size).toBe(7);
      expect(miniDragons).toHaveLength(5);
      expect(new Set(miniDragons.map((n) => n.dragonColor))).toEqual(
        new Set(['red', 'blue', 'green', 'bronze', 'black']),
      );
      expect(majorRaids).toHaveLength(1);

      const occupied = new Set<string>();
      for (const u of st.units) {
        const k = hexKey(u.position);
        expect(occupied.has(k)).toBe(false);
        occupied.add(k);
      }

      // AI 可於大亂鬥場次正常推進一回合不卡死
      const aiTurn = runAiTurn(endTurn(st));
      expect(aiTurn.state.winner).toBeNull();
    });

    it('supports explicit allRaceBrawl flag on mercenary maps without breaking 0-merc invariant on Beast Tide maps', () => {
      const eightBrawl = createInitialSkirmishState(20261230, 'eight-realms', undefined, 8, undefined, {
        allRaceBrawl: true,
      });
      expect(eightBrawl.allRaceBrawl).toBe(true);
      expect(getMercCampCoords(eightBrawl.map).length).toBeGreaterThanOrEqual(4);
      expect((eightBrawl.nests ?? []).filter((n) => n.nestKind === 'wild')).toHaveLength(7);
      expect((eightBrawl.nests ?? []).filter((n) => n.nestKind === 'raid' && n.raidTier === 'mini')).toHaveLength(5);

      // 純獸潮地圖即使帶入 allRaceBrawl 旗標仍維持 0 傭兵營地不變量
      for (const btMap of ['beast-tide-pass', 'beast-tide-pass-6p', 'beast-tide-pass-8p', 'beast-tide-pass-12p'] as const) {
        const bt = createInitialSkirmishState(20261230, btMap, undefined, 4, undefined, {
          allRaceBrawl: true,
        });
        expect(bt.allRaceBrawl).toBeUndefined();
        expect(getMercCampCoords(bt.map)).toHaveLength(0);
      }
    });

    it('enforces multiplayer brawl balance caps: no same-turn movement stacking on Crusade Horn and 45G cap on Goblin T3 death blast', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      // 1. 兩名人類單位同回合接連吹響聖戰號角：每位友軍每回合僅獲得 1 次 +2 移動力
      const h1 = createGameUnit('h1', 'warrior', 'player', { col: 0, row: 1 }, { race: 'human' });
      const h2 = createGameUnit('h2', 'warrior', 'player', { col: 1, row: 1 }, { race: 'human' });
      const enemy = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 1 }, { race: 'orc' });
      const hornSt = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        researchedRacialTechs: { player: ['human-t3'] },
        units: [h1, h2, enemy],
      });
      const after1 = castUnitRacialActiveSkill(hornSt, 'h1', 'human-crusade-horn');
      expect(after1.cast).toBe(true);
      expect(after1.state.units.find((u) => u.id === 'h1')?.movesLeft).toBe(h1.maxMoves + 2);
      const after2 = castUnitRacialActiveSkill(after1.state, 'h2', 'human-crusade-horn');
      expect(after2.cast).toBe(true);
      expect(after2.state.units.find((u) => u.id === 'h1')?.movesLeft).toBe(h1.maxMoves + 2);

      // 2. 哥布林 T3 殉爆同時炸死 4 名敵軍時，單次返金受 45G 上限約束
      const gob = createGameUnit('p-gob', 'goblin-sapper', 'player', { col: 2, row: 1 }, { race: 'goblin', hp: 1 });
      const foes = [
        createGameUnit('e-a', 'warrior', 'enemy', { col: 3, row: 1 }, { race: 'orc', hp: 5 }),
        createGameUnit('e-b', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc', hp: 5 }),
        createGameUnit('e-c', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'orc', hp: 5 }),
        createGameUnit('e-d', 'warrior', 'enemy', { col: 2, row: 2 }, { race: 'orc', hp: 5 }),
      ];
      const blastSt = makeTestState({
        map,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'gnome', enemy: 'orc' },
        racialHatred: { 'gnome->orc': -50, 'orc->gnome': -50 },
        gold: createGoldMap({ player: 0, enemy: 10 }),
        researchedRacialTechs: { player: ['goblin-t1', 'goblin-t2', 'goblin-t3'] },
        units: [gob, ...foes],
      });
      const blastRes = attackUnit(blastSt, 'e-a', 'p-gob', 'greatsword', createFixedRng([0.01]));
      expect(blastRes.resolution?.defenderKilled).toBe(true);
      expect(blastRes.state.gold.player).toBe(GOBLIN_BLAST_T3_MAX_GOLD_PER_DEATH);
    });
  });

  describe('Classic Elites & Rare Elites (開局／野區稀有刷新 + 後期獸潮波次領袖)', () => {
    it('defines all 6 classic elites with predictCombat-consistent stats/abilities and spawns collision-free rare elites on medium/large maps with extra kill gold', () => {
      // 1. 6 種經典精英怪定義齊全（含新增魔暴龍 devilsaur 與熔岩巨人 molten-giant）
      expect(CLASSIC_ELITE_IDS).toEqual([
        'rare-elite',
        'warbringer',
        'devilsaur',
        'mogu-warlock',
        'molten-giant',
        'elemental-avatar',
      ]);
      expect(BEAST_TIDE_WAVE_LEADER_ROTATION).toEqual(CLASSIC_ELITE_IDS);
      for (const id of CLASSIC_ELITE_IDS) {
        const tpl = UNIT_TEMPLATES[id];
        const def = CLASSIC_ELITE_DEFS[id];
        expect(tpl).toBeDefined();
        expect(def.killGold).toBeGreaterThanOrEqual(28);
        expect(['elite', 'rare-elite']).toContain(def.eliteTier);
      }

      // 魔暴龍 devilsaur（rare-elite, +65G, skirmisher, 反潛行偵查）與熔岩巨人 molten-giant（elite, +36G, runic-bulwark）數值與 predictCombat 一致
      expect(CLASSIC_ELITE_DEFS.devilsaur.eliteTier).toBe('rare-elite');
      expect(CLASSIC_ELITE_DEFS.devilsaur.killGold).toBe(65);
      expect(CLASSIC_ELITE_DEFS.devilsaur.isDetectorElite).toBe(true);
      expect(UNIT_TEMPLATES.devilsaur.abilities).toContain('skirmisher');
      expect(CLASSIC_ELITE_DEFS['molten-giant'].eliteTier).toBe('elite');
      expect(CLASSIC_ELITE_DEFS['molten-giant'].killGold).toBe(36);
      expect(UNIT_TEMPLATES['molten-giant'].abilities).toContain('runic-bulwark');

      const molten = createGameUnit('c-molten', 'molten-giant', 'creep', { col: 1, row: 0 }, {
        isElite: true,
        eliteTier: 'elite',
      });
      const dummySoldier = createGameUnit('p-w0', 'warrior', 'player', { col: 0, row: 0 });
      const moltenPred = predictCombat({
        attacker: dummySoldier,
        defender: molten,
        attackerWeapon: dummySoldier.weapons[0],
        attackerDefense: 40,
        defenderDefense: 40,
        timeOfDay: 'dawn',
      });
      // blade res 30% + runic-bulwark 25% = 55% effective damage mitigation
      expect(moltenPred.attacker.targetResistance).toBeGreaterThanOrEqual(55);

      const dino = createGameUnit('c-dino', 'devilsaur', 'creep', { col: 1, row: 0 }, {
        isElite: true,
        eliteTier: 'rare-elite',
        isDetectorElite: true,
      });
      expect(isDetectorUnit(dino)).toBe(true);
      expect(calcWildKillReward(dummySoldier, dino)?.gold).toBe(65);
      expect(calcWildKillReward(dummySoldier, molten)?.gold).toBe(36);

      // 元素化身 runic-power 與 predictCombat 數值完全一致
      const elem = createGameUnit('c-elem', 'elemental-avatar', 'creep', { col: 1, row: 0 }, {
        isElite: true,
        eliteTier: 'elite',
      });
      const dummy = createGameUnit('p-w', 'warrior', 'player', { col: 0, row: 0 });
      const pred = predictCombat({
        attacker: elem,
        defender: dummy,
        attackerWeapon: elem.weapons[0],
        attackerDefense: 40,
        defenderDefense: 40,
        timeOfDay: 'day',
      });
      // runic-power grants +15% offense (9 * 1.15 = 10.35 -> 10) and +15% defense against retaliation
      expect(pred.attacker.damagePerStrike).toBeGreaterThan(elem.weapons[0].damage);
      expect(pred.defender.targetResistance).toBeGreaterThanOrEqual(30);

      // 2. 開局稀有刷新：中型圖 1 隻（銀龍稀有精英）、大型 12 人圖 2 隻，座標合法無重疊且距主堡 >= 7、距巢穴 >= 5
      const med = createInitialSkirmishState(20261230, 'beast-tide-pass', undefined, 4);
      const medRares = med.units.filter((u) => u.faction === 'creep' && Boolean(u.eliteTier));
      expect(medRares).toHaveLength(1);
      expect(medRares[0].typeId).toBe('rare-elite');
      expect(medRares[0].eliteTier).toBe('rare-elite');
      expect(isDetectorUnit(medRares[0])).toBe(true);

      const large12 = createInitialSkirmishState(20261230, 'beast-tide-pass-12p', undefined, 12);
      const largeRares = large12.units.filter((u) => u.faction === 'creep' && Boolean(u.eliteTier));
      expect(largeRares).toHaveLength(2);
      expect(largeRares.some((u) => u.eliteTier === 'rare-elite')).toBe(true);
      expect(getMercCampCoords(large12.map)).toHaveLength(0);

      const allCastles12: OffsetCoord[] = [];
      for (const keep of Object.values(large12.startingKeepCoords ?? {})) {
        if (!keep) continue;
        allCastles12.push(keep, ...getNeighbors(keep, large12.map));
      }
      for (const r of largeRares) {
        const tid = getTerrainAt(large12.map, r.position)?.id;
        expect(['grassland', 'forest', 'hills', 'desert', 'snow']).toContain(tid);
        for (const ch of allCastles12) {
          expect(hexDistance(r.position, ch)).toBeGreaterThanOrEqual(7);
        }
        for (const n of large12.nests ?? []) {
          expect(hexDistance(r.position, n.center)).toBeGreaterThanOrEqual(5);
        }
      }

      // 3. 擊殺野區銀龍稀有精英發放 +60G 額外賞金，且抗性（物 20%／元素魔抗 30%）與 predictCombat 一致
      expect(CLASSIC_ELITE_DEFS['rare-elite'].killGold).toBe(60);
      expect(UNIT_TEMPLATES['rare-elite'].resistances).toEqual({
        blade: 20,
        pierce: 20,
        impact: 20,
        fire: 30,
        cold: 30,
      });

      const killMap = createMapFromAscii(['GGGGG', 'GGGGG']);
      const heroKiller = createGameUnit('p-h', 'warrior', 'player', { col: 0, row: 0 }, { race: 'human' });
      const mageAttacker = createGameUnit('p-m', 'mage', 'player', { col: 0, row: 1 }, { race: 'human' });
      const lowRare = createGameUnit('c-rare', 'rare-elite', 'creep', { col: 1, row: 0 }, {
        hp: 1,
        isElite: true,
        eliteTier: 'rare-elite',
        isDetectorElite: true,
      });
      const physPred = predictCombat({
        attacker: heroKiller,
        defender: lowRare,
        attackerWeapon: heroKiller.weapons[0],
        attackerDefense: 40,
        defenderDefense: 40,
        timeOfDay: 'dawn',
      });
      expect(physPred.attacker.targetResistance).toBe(20);
      const magicPred = predictCombat({
        attacker: mageAttacker,
        defender: lowRare,
        attackerWeapon: mageAttacker.weapons.find((w) => w.type === 'fire' || w.type === 'cold')!,
        attackerDefense: 40,
        defenderDefense: 40,
        timeOfDay: 'dawn',
      });
      expect(magicPred.attacker.targetResistance).toBe(30);

      const killSt = makeTestState({
        map: killMap,
        gold: createGoldMap({ player: 10, enemy: 10 }),
        units: [heroKiller, lowRare, createGameUnit('e-k', 'warrior', 'enemy', { col: 4, row: 0 })],
      });
      const res = attackUnit(killSt, 'p-h', 'c-rare', 'greatsword', createFixedRng([0.01]));
      expect(res.resolution?.defenderKilled).toBe(true);
      expect(res.state.gold.player).toBe(70);

      // 召喚物被哥布林 T3 自爆炸死不計入返金
      const gob = createGameUnit('p-gob', 'goblin-sapper', 'player', { col: 1, row: 0 }, { race: 'goblin', hp: 1 });
      const killerOrc = createGameUnit('e-orc', 'warrior', 'enemy', { col: 2, row: 0 }, { race: 'orc', hp: 38 });
      const summonPet = createGameUnit('e-pet', 'rexxar-misha', 'enemy', { col: 0, row: 0 }, {
        race: 'orc',
        hp: 1,
        summonerId: 'e-rexxar',
      });
      const noFarmSt = makeTestState({
        map: killMap,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'gnome', enemy: 'orc' },
        racialHatred: { 'gnome->orc': -50, 'orc->gnome': -50 },
        gold: createGoldMap({ player: 0, enemy: 10 }),
        researchedRacialTechs: { player: ['goblin-t1', 'goblin-t2', 'goblin-t3'] },
        units: [gob, killerOrc, summonPet],
      });
      const noFarmRes = attackUnit(noFarmSt, 'e-orc', 'p-gob', 'greatsword', createFixedRng([0.01]));
      expect(noFarmRes.state.units.find((u) => u.id === 'e-pet')).toBeUndefined();
      expect(noFarmRes.state.gold.player).toBe(0);
    });

    it('spawns no wave leader on early Beast Tide waves (Wave 1-2), spawns rotating rare/classic elite leaders on Wave 3+ capped at 2 alive, and respects pact ceasefire', () => {
      const base = createInitialSkirmishState(20261230, 'beast-tide-pass-12p', undefined, 12);

      // Wave 1 (Turn 3) & Wave 2 (Turn 7) -> 不出波次領袖
      const wave1 = runCreepPhase({ ...base, turn: 3 });
      expect(wave1.units.filter((u) => u.isWaveLeader)).toHaveLength(0);
      const wave2 = runCreepPhase({ ...base, turn: 7 });
      expect(wave2.units.filter((u) => u.isWaveLeader)).toHaveLength(0);

      // Wave 3 (Turn 11, BEAST_TIDE_WAVE_LEADER_MIN_WAVE) -> 夾帶 1 名銀龍稀有精英領袖
      expect(BEAST_TIDE_WAVE_LEADER_MIN_WAVE).toBe(3);
      const wave3 = runCreepPhase({ ...base, turn: 11 });
      const leadersW3 = wave3.units.filter((u) => u.isWaveLeader);
      expect(leadersW3).toHaveLength(1);
      expect(leadersW3[0].typeId).toBe('rare-elite');
      expect(leadersW3[0].eliteTier).toBe('rare-elite');
      expect(leadersW3[0].wildRole).toBe('wandering');
      expect(leadersW3[0].nestId).toBeDefined();

      // Wave 4 (Turn 15) -> 輪替生成第 2 名領袖（warbringer）；Wave 5 (Turn 19) 受上限 2 名控管不無限堆疊
      const wave4 = runCreepPhase({ ...wave3, turn: 15 });
      const leadersW4 = wave4.units.filter((u) => u.isWaveLeader);
      expect(leadersW4).toHaveLength(BEAST_TIDE_WAVE_LEADER_MAX_ALIVE);
      expect(leadersW4.some((u) => u.typeId === 'warbringer')).toBe(true);

      const wave5 = runCreepPhase({ ...wave4, turn: 19 });
      expect(wave5.units.filter((u) => u.isWaveLeader)).toHaveLength(
        BEAST_TIDE_WAVE_LEADER_MAX_ALIVE,
      );

      // 若前波領袖陣亡釋出空位，Wave 5 依 6 怪輪替生成魔暴龍 devilsaur
      const wave4ClearedOne: GameState = {
        ...wave4,
        units: wave4.units.filter((u) => u.id !== leadersW4[0].id),
      };
      const wave5WithSlot = runCreepPhase({ ...wave4ClearedOne, turn: 19 });
      const leadersW5Slot = wave5WithSlot.units.filter((u) => u.isWaveLeader);
      expect(leadersW5Slot).toHaveLength(BEAST_TIDE_WAVE_LEADER_MAX_ALIVE);
      expect(leadersW5Slot.some((u) => u.typeId === 'devilsaur')).toBe(true);

      // 波次領袖遵守單巢契約免戰：與其所屬巢穴簽約的勢力主堡不列入敵對推進目標
      const leader = leadersW3[0];
      const pactedSide = base.activeSides![0];
      const pactedState: GameState = {
        ...wave3,
        nestPacts: {
          ...(wave3.nestPacts ?? {}),
          [leader.nestId!]: {
            [pactedSide]: { signedTurn: 2, affinityAtSign: 30 },
          },
        },
      };
      expect(canNestAttackFaction(pactedState, leader.nestId!, pactedSide)).toBe(false);
    });

    it('rotates all 10 wild families (incl. centaur, quilboar, furbolg) via Bag Shuffle with zero per-match duplicates and valid stats', () => {
      expect(ALL_WILD_FAMILY_IDS).toHaveLength(10);
      expect(ALL_WILD_FAMILY_IDS).toContain('centaur');
      expect(ALL_WILD_FAMILY_IDS).toContain('quilboar');
      expect(ALL_WILD_FAMILY_IDS).toContain('furbolg');

      // Validate the 3 new family definitions & templates
      expect(WILD_FAMILY_POOL_DEFS.centaur.basicTemplateId).toBe('centaur-outrider');
      expect(WILD_FAMILY_POOL_DEFS.centaur.eliteTemplateId).toBe('centaur-khan');
      expect(UNIT_TEMPLATES['centaur-outrider'].maxMoves).toBe(7);
      expect(UNIT_TEMPLATES['centaur-outrider'].abilities).toContain('skirmisher');
      expect(UNIT_TEMPLATES['quilboar-brute'].resistances?.blade).toBeGreaterThanOrEqual(15);
      expect(UNIT_TEMPLATES['furbolg-warder'].abilities).toContain('heals');
      expect(UNIT_TEMPLATES['furbolg-elder'].abilities).toContain('heals-8');

      // Across seeds on beast-tide-pass-12p (9 wild nests), each match has 9 distinct families and all 10 families appear across seeds
      const seenFamilies = new Set<string>();
      for (const seed of [101, 202, 303, 404, 505, 606]) {
        const st = createInitialSkirmishState(seed, 'beast-tide-pass-12p', undefined, 12);
        const wildNests = (st.nests ?? []).filter((n) => n.nestKind === 'wild' && n.alive);
        expect(wildNests).toHaveLength(9);
        const matchFams = new Set(wildNests.map((n) => getNestWildFamilyId(n)));
        expect(matchFams.size).toBe(9);
        for (const f of matchFams) seenFamilies.add(f);
        // Zero merc camps invariant stays intact
        expect(getMercCampCoords(st.map)).toHaveLength(0);
      }
      expect(seenFamilies.has('centaur')).toBe(true);
      expect(seenFamilies.has('quilboar')).toBe(true);
      expect(seenFamilies.has('furbolg')).toBe(true);
    });

    it('strictly locks wild nest & lair guardians/spawns to same-family whitelists (murloc nests never spawn gnoll-warlord or Hogger)', () => {
      // 1. All 10 families have explicit whitelists; only gnoll permits gnoll-warlord / hero-creep-chieftain
      for (const famId of ALL_WILD_FAMILY_IDS) {
        const wl = WILD_FAMILY_ALLOWED_TEMPLATES[famId];
        expect(wl.length).toBeGreaterThanOrEqual(2);
        if (famId === 'gnoll') {
          expect(wl).toContain('gnoll-warlord');
          expect(wl).toContain(CREEP_HERO_TEMPLATE_ID);
        } else {
          expect(wl).not.toContain('gnoll-warlord');
          expect(wl).not.toContain(CREEP_HERO_TEMPLATE_ID);
        }
      }
      expect(isTemplateAllowedForWildFamily('murloc', 'murloc-oracle')).toBe(true);
      expect(isTemplateAllowedForWildFamily('murloc', 'gnoll-warlord')).toBe(false);
      expect(isTemplateAllowedForWildFamily('murloc', CREEP_HERO_TEMPLATE_ID)).toBe(false);

      // 2. Opening wild nests on 12p Beast Tide strictly match their family whitelist
      const st12 = createInitialSkirmishState(20261231, 'beast-tide-pass-12p', undefined, 12);
      for (const nest of (st12.nests ?? []).filter((n) => n.nestKind === 'wild' && n.alive)) {
        const famId = getNestWildFamilyId(nest);
        const guard = st12.units.find((u) => u.id === nest.guardianUnitId);
        expect(guard).toBeDefined();
        expect(isTemplateAllowedForWildFamily(famId, guard!.typeId)).toBe(true);
      }

      // 3. Legacy murloc lair spawner at radius 3 -> 4 never spawns Hogger (hero-creep-chieftain) or gnoll-warlord
      const lairMap = createMapFromAscii([
        'GGGGGGG',
        'GGGLGGG',
        'GGGGGGG',
      ]);
      const pHero = createGameUnit('p1', 'warrior', 'player', { col: 0, row: 0 });
      const eHero = createGameUnit('e1', 'warrior', 'enemy', { col: 6, row: 2 });
      for (let seed = 1; seed <= 25; seed++) {
        const lairState = makeTestState({
          map: lairMap,
          turn: 5,
          rngSeed: seed,
          lairTerritories: { '3,1': 3 },
          lairSpecies: { '3,1': 'murloc' },
          units: [pHero, eHero],
        });
        const after = runCreepPhase(lairState);
        const spawned = after.units.filter((u) => u.faction === 'creep');
        expect(spawned.length).toBeGreaterThanOrEqual(1);
        for (const c of spawned) {
          expect(c.typeId).not.toBe('gnoll-warlord');
          expect(c.typeId).not.toBe(CREEP_HERO_TEMPLATE_ID);
          expect(isTemplateAllowedForWildFamily('murloc', c.typeId)).toBe(true);
        }
      }

      // 4. sanitizeWildNestGuardians repairs corrupted cross-family guardian (murloc nest with gnoll-warlord) while keeping wave leaders intact
      const murlocNest: WildNest = {
        id: 'nest-murloc-corrupt',
        family: 'murloc',
        poolFamily: 'murloc',
        center: { col: 3, row: 1 },
        level: 1,
        guardianUnitId: 'bad-guard',
        nextUpgradeTurn: 8,
        nextSpawnTurn: 5,
        alive: true,
        nestKind: 'wild',
      };
      const badGuard = createGameUnit('bad-guard', 'gnoll-warlord', 'creep', { col: 3, row: 1 }, {
        race: 'creep',
        nestId: murlocNest.id,
        wildRole: 'guardian',
        isElite: true,
      });
      const waveLeader = createGameUnit('wl-keep', 'rare-elite', 'creep', { col: 4, row: 1 }, {
        race: 'creep',
        nestId: murlocNest.id,
        wildRole: 'wandering',
        isElite: true,
        eliteTier: 'rare-elite',
        isWaveLeader: true,
      });
      const repaired = sanitizeWildNestGuardians(
        makeTestState({
          map: lairMap,
          nests: [murlocNest],
          units: [pHero, eHero, badGuard, waveLeader],
        }),
      );
      const fixedGuard = repaired.units.find((u) => u.id === 'bad-guard')!;
      expect(fixedGuard.typeId).toBe('murloc-oracle');
      expect(isTemplateAllowedForWildFamily('murloc', fixedGuard.typeId)).toBe(true);
      expect(repaired.units.find((u) => u.id === 'wl-keep')?.typeId).toBe('rare-elite');
    });

    it('progressively expands racial territory terrain around castles on upgrade and wild nests on level-up without blocking passable paths', () => {
      // 1. Opening skirmish applies racial biomes around starting keeps and tracks territoryRings
      const openSt = createInitialSkirmishState(
        20261231,
        'twin-castles',
        { player: 'night-elf', enemy: 'undead' },
        2,
      );
      const pKeep = openSt.startingKeepCoords!.player!;
      const eKeep = openSt.startingKeepCoords!.enemy!;
      expect(openSt.territoryRings?.[hexKey(pKeep)]).toBe(getBuildingTerritoryRadius('castle', 1));
      expect(openSt.territoryRings?.[hexKey(eKeep)]).toBe(getBuildingTerritoryRadius('castle', 1));
      expect(getRaceTerritoryTerrain('night-elf')).toBe('forest');
      expect(getRaceTerritoryTerrain('undead')).toBe('snow');

      // 2. Castle Lv1 -> Lv2 -> Lv3 progressively expands forest terrain radius (2 -> 3 -> 4) while preserving river/bridge/mountain
      const upgradeMap = createMapFromAscii([
        'GGGGGGGGGGG',
        'GGGGGRGGGGG',
        'GGGGGBGGGGG',
        'GGGGGXGGGGG',
        'GGGGGCGGGGG',
        'GGGGGGGGGGG',
        'GGGGGGGGGGG',
        'GGGGGGGGGGG',
        'GGGGGGGGGGG',
      ]);
      const keepCoord = { col: 5, row: 4 };
      const pUnit = createGameUnit('p-lord', 'warrior', 'player', keepCoord, { race: 'night-elf' });
      const eUnit = createGameUnit('e-lord', 'warrior', 'enemy', { col: 0, row: 0 }, { race: 'orc' });
      let st = makeTestState({
        map: upgradeMap,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'night-elf', enemy: 'orc' },
        castleOwners: { [hexKey(keepCoord)]: 'player' },
        castleLevels: { [hexKey(keepCoord)]: 1 },
        territoryRings: { [hexKey(keepCoord)]: 2 },
        gold: createGoldMap({ player: 500, enemy: 100 }),
        units: [pUnit, eUnit],
      });

      const lv2 = upgradeBuilding(st, keepCoord);
      expect(lv2.upgraded).toBe(true);
      expect(lv2.state.territoryRings?.[hexKey(keepCoord)]).toBe(3);
      // Tile at distance 3 south (5, 7) becomes forest; tile at distance 4 (5, 8) stays grassland
      expect(getTerrainAt(lv2.state.map, { col: 5, row: 7 })?.id).toBe('forest');
      expect(getTerrainAt(lv2.state.map, { col: 5, row: 8 })?.id).toBe('grassland');
      // River (5,1), Bridge (5,2), Mountain (5,3) are strictly untouched!
      expect(getTerrainAt(lv2.state.map, { col: 5, row: 1 })?.id).toBe('river');
      expect(getTerrainAt(lv2.state.map, { col: 5, row: 2 })?.id).toBe('bridge');
      expect(getTerrainAt(lv2.state.map, { col: 5, row: 3 })?.id).toBe('mountain');

      st = lv2.state;
      const lv3 = upgradeBuilding(st, keepCoord);
      expect(lv3.upgraded).toBe(true);
      expect(lv3.state.territoryRings?.[hexKey(keepCoord)]).toBe(4);
      // Tile at distance 4 (5, 8) now expands into forest; river/bridge/mountain still intact
      expect(getTerrainAt(lv3.state.map, { col: 5, row: 8 })?.id).toBe('forest');
      expect(getTerrainAt(lv3.state.map, { col: 5, row: 2 })?.id).toBe('bridge');
      expect(getTerrainAt(lv3.state.map, { col: 5, row: 2 })?.moveCost).toBeLessThan(99);

      // 3. Wild nest Lv1 -> Lv2 expands nest biome terrain (troll -> forest) and updates territoryRings
      const nestMap = createMapFromAscii([
        'GGGGGGGGG',
        'GGGGGGGGG',
        'GGGGGGGGG',
        'GGGGGGGGG',
        'GGGGGGGGG',
      ]);
      const trollNest: WildNest = {
        id: 'nest-troll-grow',
        family: 'troll',
        poolFamily: 'troll',
        center: { col: 4, row: 2 },
        level: 1,
        guardianUnitId: 'g-troll',
        nextUpgradeTurn: 8,
        nextSpawnTurn: 99,
        alive: true,
        nestKind: 'wild',
      };
      const trollGuard = createGameUnit('g-troll', 'forest-troll-warlord', 'creep', { col: 4, row: 2 }, {
        race: 'creep',
        nestId: trollNest.id,
        wildRole: 'guardian',
        isElite: true,
      });
      const beforeNestUpgrade = makeTestState({
        map: nestMap,
        turn: 8,
        nests: [trollNest],
        territoryRings: { [trollNest.id]: 1 },
        units: [
          createGameUnit('p-far', 'warrior', 'player', { col: 0, row: 0 }),
          createGameUnit('e-far', 'warrior', 'enemy', { col: 8, row: 4 }),
          trollGuard,
        ],
      });
      const afterNestUpgrade = runCreepPhase(beforeNestUpgrade);
      expect(afterNestUpgrade.territoryRings?.[trollNest.id]).toBe(2);
      expect(getTerrainAt(afterNestUpgrade.map, { col: 4, row: 0 })?.id).toBe(
        WILD_FAMILY_TERRITORY_TERRAIN.troll,
      );
      expect(getTerrainAt(afterNestUpgrade.map, { col: 4, row: 0 })?.moveCost).toBeLessThan(99);
    });

    it('expands castle territory by +1 ring on every single level (Lv1->Lv7) while preserving rivers, bridges, and mountains, and scales territory income with snowball curve', () => {
      // 1. Verify snowball per-tile rate (10 tiles/+1G + extra castle level multiplier) & unbounded multi-castle cap
      expect(TERRITORY_TILES_PER_GOLD).toBe(10);
      expect(getTerritoryIncomeCap(0, 0)).toBe(6);
      expect(getTerritoryIncomeCap(1, 1)).toBe(6);
      expect(getTerritoryIncomeCap(4, 1)).toBe(18);
      expect(getTerritoryIncomeCap(7, 1)).toBe(30);
      expect(TERRITORY_INCOME_CAP).toBe(30);
      // Multi-castle snowball: 2x Lv7 castles unlock 60G cap (no global hard cap!)
      expect(getTerritoryIncomeCap(14, 2)).toBe(60);
      expect(getTerritoryGoldIncome(0, 1, 1)).toBe(0);
      expect(getTerritoryGoldIncome(9, 1, 1)).toBe(0);
      expect(getTerritoryGoldIncome(19, 1, 1)).toBe(1);
      // Lv1 single castle with 200 tiles is capped at 6G, while 2x Lv7 castles with 380 tiles earn 53G (snowball!)
      expect(getTerritoryGoldIncome(200, 1, 1)).toBe(6);
      expect(getTerritoryGoldIncome(217, 7, 1)).toBe(26);
      expect(getTerritoryGoldIncome(380, 14, 2)).toBe(53);
      expect(getTerritoryGoldIncome(800, 14, 2)).toBe(60);
      // Castle gold & population feedback strictly accelerates at Lv4..Lv7
      expect([1, 2, 3, 4, 5, 6, 7].map((lv) => getCastleGoldIncome(lv))).toEqual([
        6, 8, 10, 14, 19, 25, 32,
      ]);
      expect([1, 2, 3, 4, 5, 6, 7].map((lv) => getCastlePopulationCap(lv))).toEqual([
        6, 10, 14, 19, 25, 32, 40,
      ]);

      // 2. Build a 21x21 map with a central Orc castle (desert biome) + river, bridge, and mountain in rings 5..8
      const rows = Array.from({ length: 21 }, () => 'G'.repeat(21).split(''));
      rows[10][10] = 'C';
      rows[10][15] = 'R'; // dist 5 (river - must stay river)
      rows[10][16] = 'B'; // dist 6 (bridge - must stay bridge)
      rows[10][17] = 'X'; // dist 7 (mountain - must stay mountain)
      const map = createMapFromAscii(rows.map((r) => r.join('')));
      const keepCoord = { col: 10, row: 10 };
      const keepKey = hexKey(keepCoord);

      const baseGold = makeTestState({ map }).gold;
      let st = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'orc', enemy: 'human' },
        castleOwners: { [keepKey]: 'player' },
        castleLevels: { [keepKey]: 1 },
        territoryRings: { [keepKey]: 2 },
        gold: { ...baseGold, player: 5000, enemy: 100 },
        units: [
          createGameUnit('p-k', 'warrior', 'player', { col: 10, row: 10 }, { race: 'orc' }),
          createGameUnit('e-k', 'warrior', 'enemy', { col: 0, row: 0 }, { race: 'human' }),
        ],
      });

      let prevIncome = getFactionIncome(st, 'player');
      expect(prevIncome.territoryTileCount).toBeGreaterThan(0);

      for (let targetLv = 2; targetLv <= MAX_CASTLE_LEVEL; targetLv++) {
        const upg = upgradeBuilding(st, keepCoord);
        expect(upg.upgraded).toBe(true);
        expect(upg.nextLevel).toBe(targetLv);
        st = upg.state;
        const expectedRadius = targetLv + 1; // Lv2->3 .. Lv7->8
        expect(st.territoryRings?.[keepKey]).toBe(expectedRadius);

        // Ring boundary natural tile becomes desert (orc biome)
        const westRingTile = { col: 10 - expectedRadius, row: 10 };
        expect(getTerrainAt(st.map, westRingTile)?.id).toBe('desert');

        // River, bridge, and mountain are strictly preserved
        expect(getTerrainAt(st.map, { col: 15, row: 10 })?.id).toBe('river');
        expect(getTerrainAt(st.map, { col: 16, row: 10 })?.id).toBe('bridge');
        expect(getTerrainAt(st.map, { col: 17, row: 10 })?.id).toBe('mountain');

        const curIncome = getFactionIncome(st, 'player');
        expect(curIncome.territoryTileCount).toBeGreaterThan(prevIncome.territoryTileCount);
        expect(curIncome.territoryIncomeCap).toBe(getTerritoryIncomeCap(targetLv));
        expect(curIncome.territoryIncome).toBeGreaterThan(prevIncome.territoryIncome);
        expect(curIncome.castleIncome).toBe(getCastleGoldIncome(targetLv));
        expect(getSidePopulationCap(st, 'player')).toBe(getCastlePopulationCap(targetLv));
        expect(curIncome.totalIncome).toBe(
          curIncome.baseIncome +
            curIncome.villageIncome +
            curIncome.townIncome +
            curIncome.castleIncome +
            curIncome.territoryIncome,
        );
        prevIncome = curIncome;
      }

      // Lv7 territory income snowballs with multiplier and is applied in endTurn
      expect(prevIncome.territoryIncomeCap).toBe(getTerritoryIncomeCap(MAX_CASTLE_LEVEL, 1));
      expect(prevIncome.territoryIncome).toBe(
        getTerritoryGoldIncome(prevIncome.territoryTileCount, MAX_CASTLE_LEVEL, 1),
      );
      expect(prevIncome.territoryIncome).toBeGreaterThanOrEqual(20);
      const goldBefore = st.gold.player;
      const afterEnemy = endTurn(st);
      const backToPlayer = endTurn(afterEnemy);
      expect(backToPlayer.gold.player).toBe(goldBefore + prevIncome.totalIncome);

      // 3. Full frontline promotion chain: village (R1) -> town (R2) -> castle Lv1 (R3) -> Lv2..Lv7 (R4..R9)
      const promoRows = Array.from({ length: 23 }, () => 'G'.repeat(23).split(''));
      promoRows[11][11] = 'V';
      const promoMap = createMapFromAscii(promoRows.map((r) => r.join('')));
      const promoCoord = { col: 11, row: 11 };
      const promoKey = hexKey(promoCoord);
      let promoSt = makeTestState({
        map: promoMap,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'night-elf', enemy: 'human' },
        villageOwners: { [promoKey]: 'player' },
        castleOwners: {},
        gold: { ...makeTestState({ map: promoMap }).gold, player: 8000 },
        units: [
          createGameUnit('p-pro', 'warrior', 'player', { col: 0, row: 0 }, { race: 'night-elf' }),
          createGameUnit('e-pro', 'warrior', 'enemy', { col: 22, row: 22 }, { race: 'human' }),
        ],
      });
      let prevPromoCount = getBuildingTerritoryHexes(promoSt, promoCoord).length;

      // village -> town (R2)
      const toTown = upgradeBuilding(promoSt, promoCoord);
      expect(toTown.upgraded).toBe(true);
      promoSt = toTown.state;
      expect(promoSt.territoryRings?.[promoKey]).toBe(2);
      const townCount = getBuildingTerritoryHexes(promoSt, promoCoord).length;
      expect(townCount).toBeGreaterThan(prevPromoCount);
      prevPromoCount = townCount;

      // town -> castle Lv1 (R3, strictly +1 over town R2)
      const toCastle = upgradeBuilding(promoSt, promoCoord);
      expect(toCastle.upgraded).toBe(true);
      expect(toCastle.nextLevel).toBe(1);
      promoSt = toCastle.state;
      expect(promoSt.territoryRings?.[promoKey]).toBe(3);
      const castleLv1Count = getBuildingTerritoryHexes(promoSt, promoCoord).length;
      expect(castleLv1Count).toBeGreaterThan(prevPromoCount);
      prevPromoCount = castleLv1Count;

      // castle Lv1 -> Lv7 (R4..R9, strictly +1 ring per level)
      for (let targetLv = 2; targetLv <= MAX_CASTLE_LEVEL; targetLv++) {
        const upg = upgradeBuilding(promoSt, promoCoord);
        expect(upg.upgraded).toBe(true);
        expect(upg.nextLevel).toBe(targetLv);
        promoSt = upg.state;
        expect(promoSt.territoryRings?.[promoKey]).toBe(targetLv + 2);
        const curCount = getBuildingTerritoryHexes(promoSt, promoCoord).length;
        expect(curCount).toBeGreaterThan(prevPromoCount);
        prevPromoCount = curCount;
      }
    });

    it('schedules seeded delayed respawn (6..12 turns) on cleared wild nests, relocates if occupied by a building, and safely postpones when no site is available', () => {
      const base = createInitialSkirmishState(20270101, 'beast-tide-pass-6p', undefined, 6);
      const targetNest = (base.nests ?? []).find((n) => n.nestKind === 'wild' && n.alive)!;
      expect(targetNest).toBeDefined();

      // Remove guardian so clearWildNest succeeds
      const unguarded: GameState = {
        ...base,
        turn: 4,
        units: base.units.filter((u) => u.id !== targetNest.guardianUnitId),
      };
      const cleared = clearWildNest(unguarded, targetNest.id, 'player');
      const clearedNest = (cleared.nests ?? []).find((n) => n.id === targetNest.id)!;
      expect(clearedNest.alive).toBe(false);
      expect(clearedNest.respawnTurn).toBeDefined();
      const expectedDelay = computeWildNestRespawnDelay(unguarded.rngSeed, unguarded.turn, targetNest.id);
      expect(expectedDelay).toBeGreaterThanOrEqual(WILD_NEST_RESPAWN_MIN_DELAY);
      expect(expectedDelay).toBeLessThanOrEqual(WILD_NEST_RESPAWN_MAX_DELAY);
      expect(clearedNest.respawnTurn).toBe(unguarded.turn + expectedDelay);

      // Before respawnTurn: stays dead
      const beforeDue = runCreepPhase({
        ...cleared,
        turn: clearedNest.respawnTurn! - 1,
      });
      expect((beforeDue.nests ?? []).find((n) => n.id === targetNest.id)?.alive).toBe(false);

      // Occupy the original center with a player village; at respawnTurn it must relocate cleanly without overwriting the village
      const origCenter = targetNest.center;
      const origKey = hexKey(origCenter);
      const tilesWithVillage = cleared.map.tiles.map((rowArr, r) =>
        r === origCenter.row
          ? rowArr.map((t, c) => (c === origCenter.col ? ('village' as const) : t))
          : rowArr,
      );
      const atDue = runCreepPhase({
        ...cleared,
        turn: clearedNest.respawnTurn!,
        map: { ...cleared.map, tiles: tilesWithVillage },
        villageOwners: { ...cleared.villageOwners, [origKey]: 'player' },
      });
      const respawned = (atDue.nests ?? []).find((n) => n.id === targetNest.id)!;
      expect(respawned.alive).toBe(true);
      expect(respawned.level).toBe(1);
      expect(respawned.respawnTurn).toBeUndefined();
      expect(hexKey(respawned.center)).not.toBe(origKey);
      // Original village is preserved
      expect(getTerrainAt(atDue.map, origCenter)?.id).toBe('village');
      expect(atDue.villageOwners[origKey]).toBe('player');
      // Respawned guardian obeys family whitelist & territoryRings is synced
      const guardian = atDue.units.find((u) => u.id === respawned.guardianUnitId && u.hp > 0)!;
      expect(guardian).toBeDefined();
      expect(
        isTemplateAllowedForWildFamily(getNestWildFamilyId(respawned), guardian.typeId),
      ).toBe(true);
      expect(atDue.territoryRings?.[respawned.id]).toBe(1);

      // Tiny crowded map where every tile is within castle min distance -> safely postpones respawnTurn
      const tinyMap = createMapFromAscii([
        'GGGGGGG',
        'GGGGGGG',
        'GGGCGGG',
        'GGGGGGG',
        'GGGGGGG',
      ]);
      const blockedNest: WildNest = {
        id: 'nest-blocked-1',
        family: 'gnoll',
        poolFamily: 'gnoll',
        center: { col: 1, row: 1 },
        level: 1,
        nextUpgradeTurn: 99,
        nextSpawnTurn: 99,
        respawnTurn: 10,
        alive: false,
        nestKind: 'wild',
      };
      const blockedSt = makeTestState({
        map: tinyMap,
        turn: 10,
        castleOwners: { [hexKey({ col: 3, row: 2 })]: 'player' },
        nests: [blockedNest],
        units: [
          createGameUnit('p-tiny', 'warrior', 'player', { col: 3, row: 2 }),
          createGameUnit('e-tiny', 'warrior', 'enemy', { col: 6, row: 4 }),
        ],
      });
      const postponedSt = runCreepPhase(blockedSt);
      const postponedNest = (postponedSt.nests ?? []).find((n) => n.id === 'nest-blocked-1')!;
      expect(postponedNest.alive).toBe(false);
      expect(postponedNest.respawnTurn).toBe(10 + WILD_NEST_RESPAWN_RETRY_DELAY);
    });

    it('links hero recruitment cap to owned castle cluster count, preserves living heroes on castle loss, and blocks over-cap recruitment for both player and AI', () => {
      // Build a map with 2 separate player castles (plus annexes on castle 1 to verify annexes count as 1 cluster) and 1 enemy castle
      const map = createMapFromAscii([
        'CCGGGGGGGGCGG',
        'CGGGGGGGGGGGG',
        'GGGGGGGGGGGGG',
        'GGGGGGGGGGCCC',
      ]);
      const orcHeroes = getFactionHeroIds(FACTION_PRESETS.orc);
      expect(orcHeroes.length).toBeGreaterThanOrEqual(2);
      const [hero1, hero2] = orcHeroes;

      // Start with 1 castle (3 connected hexes -> castleCount = 1)
      let st = makeTestState({
        map,
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'orc', enemy: 'human' },
        castleOwners: {
          '0,0': 'player',
          '1,0': 'player',
          '0,1': 'player',
          '10,3': 'enemy',
          '11,3': 'enemy',
          '12,3': 'enemy',
        },
        castleLevels: { '0,0': 2, '10,3': 1 },
        gold: { ...makeTestState({ map }).gold, player: 1000, enemy: 500 },
        units: [
          createGameUnit('p-lord', 'warrior', 'player', { col: 2, row: 1 }, { race: 'orc', isHero: true, isStartingLord: true }),
          createGameUnit('e-lord', 'warrior', 'enemy', { col: 9, row: 3 }, { race: 'human', isHero: true, isStartingLord: true }),
        ],
      });

      expect(getSideCastleCount(st, 'player')).toBe(1);
      expect(getSideHeroCounts(st, 'player')).toMatchObject({
        castleCount: 1,
        formalRacialHeroCount: 0,
        maxFormalRacialHeroes: 1,
        maxExtraHeroes: 1,
      });

      // Recruit 1st racial hero -> allowed
      const rec1 = recruitUnit(st, hero1, { col: 0, row: 0 });
      expect(rec1.recruitedUnit?.typeId).toBe(hero1);
      st = rec1.state;

      // Trying to recruit 2nd racial hero with only 1 castle -> blocked with clear castle-cap reason
      const check2Blocked = canRecruitHero(st, 'player', hero2);
      expect(check2Blocked.allowed).toBe(false);
      expect(check2Blocked.reason).toContain('已達英雄上限：1/1');
      const rec2Blocked = recruitUnit(st, hero2, { col: 1, row: 0 });
      expect(rec2Blocked.recruitedUnit).toBeNull();

      // Gain a 2nd independent castle at (10,0) -> hero cap increases to 2 and 2nd hero is now allowed!
      const withTwoCastles: GameState = {
        ...st,
        castleOwners: { ...st.castleOwners, '10,0': 'player' },
        castleLevels: { ...st.castleLevels, '10,0': 1 },
      };
      expect(getSideCastleCount(withTwoCastles, 'player')).toBe(2);
      expect(getSideHeroCounts(withTwoCastles, 'player').maxFormalRacialHeroes).toBe(2);
      expect(canRecruitHero(withTwoCastles, 'player', hero2).allowed).toBe(true);

      const rec2 = recruitUnit(withTwoCastles, hero2, { col: 10, row: 0 });
      expect(rec2.recruitedUnit?.typeId).toBe(hero2);
      expect(getSideHeroCounts(rec2.state, 'player')).toMatchObject({
        castleCount: 2,
        formalRacialHeroCount: 2,
        maxFormalRacialHeroes: 2,
      });

      // Lose the 2nd castle -> both existing heroes remain alive, cap drops to 1, and over-cap recruitment is blocked
      const lostCastleOwners = { ...rec2.state.castleOwners };
      delete lostCastleOwners['10,0'];
      const afterLoss: GameState = {
        ...rec2.state,
        castleOwners: lostCastleOwners,
      };
      expect(getSideCastleCount(afterLoss, 'player')).toBe(1);
      expect(afterLoss.units.filter((u) => u.faction === 'player' && !u.isStartingLord && u.isHero)).toHaveLength(2);
      expect(getSideHeroCounts(afterLoss, 'player')).toMatchObject({
        castleCount: 1,
        formalRacialHeroCount: 2,
        maxFormalRacialHeroes: 1,
      });
      // Extra hybrid hero track (Rexxar, orc x ogre bloodline) has 0/1 with 1 castle, then 0/0 at 0 castles
      const hybridCheck = canRecruitHero(afterLoss, 'player', 'hero-hybrid-rexxar');
      expect(hybridCheck.allowed).toBe(true); // extra track has 0/1
      const afterZeroCastles: GameState = {
        ...afterLoss,
        castleOwners: { '10,3': 'enemy', '11,3': 'enemy', '12,3': 'enemy' },
      };
      expect(getSideCastleCount(afterZeroCastles, 'player')).toBe(0);
      expect(canRecruitHero(afterZeroCastles, 'player', 'hero-hybrid-rexxar').allowed).toBe(false);
      expect(canRecruitHero(afterZeroCastles, 'player', 'hero-hybrid-rexxar').reason).toContain('已達英雄上限：0/0');
      // Living heroes are still preserved even at 0 castles
      expect(afterZeroCastles.units.filter((u) => u.faction === 'player' && !u.isStartingLord && u.isHero)).toHaveLength(2);
    });
  });

  describe('Goblin Airship Support Ship crash-landing resolution', () => {
    it('deducts 50% max HP (min 1 HP) and marks passengers acted when a high-altitude airship is destroyed', () => {
      const landMap = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const base = createInitialSkirmishState(
        20270102,
        landMap,
        { player: 'goblin', enemy: 'orc' },
        2,
      );
      // 3 onboard passengers: two full HP and one already wounded to verify min 1 HP floor
      const p1 = createGameUnit('p-pass-1', 'warrior', 'player', { col: 1, row: 1 }, {
        race: 'goblin',
        hp: 40,
      });
      const p2 = createGameUnit('p-pass-2', 'hunter', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        hp: 10, // lower than 50% of maxHp -> must be clamped to 1 HP, not killed
      });
      const p3 = createGameUnit('p-pass-3', 'rogue', 'player', { col: 3, row: 1 }, {
        race: 'goblin',
        hp: 34,
      });
      const zeppelin = createGameUnit('p-zep', 'goblin-zeppelin', 'player', { col: 2, row: 2 }, {
        race: 'goblin',
        hp: 1,
        altitude: 'high',
        passengers: [p1, p2, p3],
      });
      expect(getAirshipAltitude(zeppelin)).toBe('high');

      // Flying enemy attacker can strike high-altitude airship and destroy it
      const flyingEnemy = createGameUnit('e-fly', 'whelp-black', 'enemy', { col: 1, row: 2 }, {
        race: 'orc',
        flying: true,
        hp: 40,
      });

      const combatSt: GameState = {
        ...base,
        activeFaction: 'enemy',
        units: [zeppelin, flyingEnemy],
      };

      const res = attackUnit(
        combatSt,
        'e-fly',
        'p-zep',
        flyingEnemy.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(res.resolution?.defenderKilled).toBe(true);
      expect(res.state.units.some((u) => u.id === 'p-zep')).toBe(false);

      const landed1 = res.state.units.find((u) => u.id === 'p-pass-1');
      const landed2 = res.state.units.find((u) => u.id === 'p-pass-2');
      const landed3 = res.state.units.find((u) => u.id === 'p-pass-3');
      expect(landed1).toBeDefined();
      expect(landed2).toBeDefined();
      expect(landed3).toBeDefined();

      // 1st passenger prioritizes airship's original hex (2,2)
      expect(landed1!.position).toEqual({ col: 2, row: 2 });
      // All 3 occupy distinct valid land hexes within radius 2
      const posKeys = new Set([
        hexKey(landed1!.position),
        hexKey(landed2!.position),
        hexKey(landed3!.position),
      ]);
      expect(posKeys.size).toBe(3);
      for (const u of [landed1!, landed2!, landed3!]) {
        expect(hexDistance(zeppelin.position, u.position)).toBeLessThanOrEqual(
          AIRSHIP_CRASH_SEARCH_RADIUS,
  AIRSHIP_EMERGENCY_REPAIR_BASE_HEAL,
  AIRSHIP_EMERGENCY_REPAIR_COOLDOWN,
  AIRSHIP_EMERGENCY_REPAIR_EXTRA_PER_ENGINEER,
  AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN,
        );
        // Marked as acted this turn
        expect(u.movesLeft).toBe(0);
        expect(u.hasMoved).toBe(true);
        expect(u.hasAttacked).toBe(true);
      }

      // 50% max HP crash damage with minimum 1 HP floor
      expect(landed1!.hp).toBe(Math.max(1, p1.hp - Math.round(p1.maxHp * 0.5)));
      expect(landed2!.hp).toBe(1);
      expect(landed3!.hp).toBe(Math.max(1, p3.hp - Math.round(p3.maxHp * 0.5)));

      // Battle log records crash-landing damage and coordinates
      const crashLogs = res.state.log.filter((line) => line.includes('迫降至'));
      expect(crashLogs).toHaveLength(3);
      expect(crashLogs[0]).toContain('高空');
      expect(crashLogs[0]).toContain('(2,2)');
      expect(crashLogs[0]).toContain('50%');
    });

    it('deducts 25% max HP when a low-altitude airship is destroyed by a ground attacker', () => {
      const landMap = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const base = createInitialSkirmishState(
        20270103,
        landMap,
        { player: 'goblin', enemy: 'orc' },
        2,
      );
      const p1 = createGameUnit('p-low-1', 'warrior', 'player', { col: 1, row: 1 }, {
        race: 'goblin',
        hp: 40,
      });
      const zeppelin = createGameUnit('p-zep-low', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        hp: 1,
        altitude: 'low',
        passengers: [p1],
      });
      expect(getAirshipAltitude(zeppelin)).toBe('low');

      const groundEnemy = createGameUnit('e-ground', 'warrior', 'enemy', { col: 1, row: 1 }, {
        race: 'orc',
        hp: 40,
      });

      const combatSt: GameState = {
        ...base,
        activeFaction: 'enemy',
        units: [zeppelin, groundEnemy],
      };

      const res = attackUnit(
        combatSt,
        'e-ground',
        'p-zep-low',
        groundEnemy.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(res.resolution?.defenderKilled).toBe(true);
      const landed = res.state.units.find((u) => u.id === 'p-low-1')!;
      expect(landed).toBeDefined();
      expect(landed.position).toEqual({ col: 2, row: 1 });
      const expectedDmg = Math.round(p1.maxHp * 0.25);
      expect(landed.hp).toBe(Math.max(1, p1.hp - expectedDmg));
      expect(landed.movesLeft).toBe(0);
      expect(landed.hasMoved).toBe(true);
      expect(landed.hasAttacked).toBe(true);
      expect(res.state.log.some((l) => l.includes('低空') && l.includes('25%') && l.includes('(2,1)'))).toBe(true);
    });

    it('BFS crash-lands passengers to nearest empty land hex within radius 2 over water, and kills passengers if none exist within radius 2', () => {
      // Case A: Airship dies over river at (2,2); nearest land hexes are at distance 2: (0,2) and (4,2)
      const waterWithCoastMap = createMapFromAscii([
        'RRRRRR',
        'RRRRRR',
        'GRRRGR',
        'RRRRRR',
        'RRRRRR',
      ]);
      const baseA = createInitialSkirmishState(
        20270104,
        waterWithCoastMap,
        { player: 'goblin', enemy: 'orc' },
        2,
      );
      const p1 = createGameUnit('w-p1', 'warrior', 'player', { col: 0, row: 2 }, { race: 'goblin', hp: 40 });
      const p2 = createGameUnit('w-p2', 'hunter', 'player', { col: 0, row: 2 }, { race: 'goblin', hp: 36 });
      const p3 = createGameUnit('w-p3', 'rogue', 'player', { col: 0, row: 2 }, { race: 'goblin', hp: 34 });
      const zepOverWater = createGameUnit('p-zep-water', 'goblin-zeppelin', 'player', { col: 2, row: 2 }, {
        race: 'goblin',
        hp: 1,
        altitude: 'high',
        passengers: [p1, p2, p3],
      });
      const flyingEnemyA = createGameUnit('e-fly-a', 'whelp-black', 'enemy', { col: 2, row: 1 }, {
        race: 'orc',
        flying: true,
        hp: 40,
      });

      const resA = attackUnit(
        { ...baseA, activeFaction: 'enemy', units: [zepOverWater, flyingEnemyA] },
        'e-fly-a',
        'p-zep-water',
        flyingEnemyA.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(resA.resolution?.defenderKilled).toBe(true);
      // Only 2 land hexes exist within radius 2: (0,2) and (4,2) -> 2 passengers land on them, 3rd crashes and dies!
      const landedA1 = resA.state.units.find((u) => u.id === 'w-p1');
      const landedA2 = resA.state.units.find((u) => u.id === 'w-p2');
      const landedA3 = resA.state.units.find((u) => u.id === 'w-p3');
      expect(landedA1).toBeDefined();
      expect(landedA2).toBeDefined();
      expect(landedA3).toBeUndefined();
      const landedCoords = new Set([hexKey(landedA1!.position), hexKey(landedA2!.position)]);
      expect(landedCoords).toEqual(new Set(['0,2', '4,2']));
      for (const u of [landedA1!, landedA2!]) {
        expect(getTerrainAt(waterWithCoastMap, u.position)?.id).toBe('grassland');
        expect(u.hasMoved).toBe(true);
        expect(u.hasAttacked).toBe(true);
      }
      // 3rd passenger has no remaining land hex within radius 2 -> dies and recorded in fallenUnits + log
      expect(resA.state.fallenUnits.some((f) => f.id === 'w-p3')).toBe(true);
      expect(resA.state.log.some((l) => l.includes('w-p3') || l.includes('墜毀陣亡'))).toBe(true);

      // Case B: Airship dies over open water where nearest land is at distance 3 (outside radius 2) -> all passengers die
      const deepWaterMap = createMapFromAscii([
        'GRRRRRRG',
        'GRRRRRRG',
        'GRRRRRRG',
        'GRRRRRRG',
        'GRRRRRRG',
        'GRRRRRRG',
        'GRRRRRRG',
      ]);
      const baseB = createInitialSkirmishState(
        20270105,
        deepWaterMap,
        { player: 'goblin', enemy: 'orc' },
        2,
      );
      const deepP1 = createGameUnit('d-p1', 'warrior', 'player', { col: 0, row: 0 }, { race: 'goblin', hp: 40 });
      const deepZep = createGameUnit('p-zep-deep', 'goblin-zeppelin', 'player', { col: 3, row: 3 }, {
        race: 'goblin',
        hp: 1,
        altitude: 'low',
        passengers: [deepP1],
      });
      const flyingEnemyB = createGameUnit('e-fly-b', 'whelp-black', 'enemy', { col: 3, row: 2 }, {
        race: 'orc',
        flying: true,
        hp: 40,
      });

      const resB = attackUnit(
        { ...baseB, activeFaction: 'enemy', units: [deepZep, flyingEnemyB] },
        'e-fly-b',
        'p-zep-deep',
        flyingEnemyB.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(resB.resolution?.defenderKilled).toBe(true);
      expect(resB.state.units.some((u) => u.id === 'd-p1')).toBe(false);
      expect(resB.state.fallenUnits.some((f) => f.id === 'd-p1')).toBe(true);
      expect(resB.state.log.some((l) => l.includes('無合法陸地落點') && l.includes('墜毀陣亡'))).toBe(true);

      // Boarding & unloading helper sanity check (max 3 passengers)
      const boardMap = createMapFromAscii(['GGGG', 'GGGG', 'GGGG']);
      const baseC = createInitialSkirmishState(20270106, boardMap, { player: 'goblin', enemy: 'orc' }, 2);
      const zShip = createGameUnit('z-ship', 'goblin-zeppelin', 'player', { col: 1, row: 1 }, { race: 'goblin' });
      const u1 = createGameUnit('b1', 'warrior', 'player', { col: 0, row: 1 }, { race: 'goblin' });
      const u2 = createGameUnit('b2', 'hunter', 'player', { col: 2, row: 1 }, { race: 'goblin' });
      const u3 = createGameUnit('b3', 'rogue', 'player', { col: 1, row: 0 }, { race: 'goblin' });
      const u4 = createGameUnit('b4', 'mage', 'player', { col: 1, row: 2 }, { race: 'goblin' });
      let stC: GameState = { ...baseC, activeFaction: 'player', units: [zShip, u1, u2, u3, u4] };
      expect(boardAirship(stC, 'z-ship', 'b1').ok).toBe(true);
      stC = boardAirship(stC, 'z-ship', 'b1').state;
      stC = boardAirship(stC, 'z-ship', 'b2').state;
      stC = boardAirship(stC, 'z-ship', 'b3').state;
      expect(boardAirship(stC, 'z-ship', 'b4').ok).toBe(false);
      const unloaded = unloadAirshipPassenger(stC, 'z-ship', 'b1');
      expect(unloaded.ok).toBe(true);
      expect(unloaded.state.units.find((u) => u.id === 'z-ship')?.passengers).toHaveLength(2);
    });

    it('enables Engineer emergency repair with cooldown, Sapper high-altitude bombardment keeping high altitude, and Ranged aerial combat support', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const base = createInitialSkirmishState(
        20270110,
        map,
        { player: 'bilgewater-goblin', enemy: 'human' },
        2,
      );

      // 1. Engineer -> Emergency Repair + cooldown decrement across turns
      const eng1 = createGameUnit('eng-1', 'goblin-engineer', 'player', { col: 1, row: 1 }, { race: 'goblin' });
      const eng2 = createGameUnit('eng-2', 'goblin-engineer', 'player', { col: 1, row: 1 }, { race: 'goblin' });
      const injuredZep = createGameUnit('zep-eng', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        hp: 20,
        passengers: [eng1, eng2],
      });
      const dummyEnemy = createGameUnit('e-dummy', 'warrior', 'enemy', { col: 5, row: 3 }, { race: 'orc' });
      const stEng: GameState = { ...base, activeFaction: 'player', units: [injuredZep, dummyEnemy] };

      const empEng = getAirshipEmpowerments(injuredZep);
      expect(empEng.hasEmergencyRepair).toBe(true);
      expect(empEng.hasHighAltitudeBombard).toBe(false);
      expect(empEng.hasAerialCombat).toBe(false);
      expect(empEng.emergencyRepairHealAmount).toBe(
        AIRSHIP_EMERGENCY_REPAIR_BASE_HEAL + AIRSHIP_EMERGENCY_REPAIR_EXTRA_PER_ENGINEER,
      );

      const repairRes = castAirshipEmergencyRepair(stEng, 'zep-eng');
      expect(repairRes.ok).toBe(true);
      expect(repairRes.healedAmount).toBe(16);
      const repairedZep = repairRes.state.units.find((u) => u.id === 'zep-eng')!;
      expect(repairedZep.hp).toBe(36);
      expect(repairedZep.airshipSkillCooldowns?.['emergency-repair']).toBe(
        AIRSHIP_EMERGENCY_REPAIR_COOLDOWN,
      );
      expect(repairRes.state.log.some((l) => l.includes('【緊急修復】') && l.includes('+16 HP'))).toBe(true);

      // Immediately reusing is blocked by cooldown
      expect(castAirshipEmergencyRepair(repairRes.state, 'zep-eng').ok).toBe(false);

      // Advance 2 full player turn cycles -> cooldown reaches 0 and repair is usable again
      let turnSt = endTurn(repairRes.state); // -> enemy
      turnSt = endTurn(turnSt); // -> player (CD 2 -> 1)
      expect(
        getAirshipEmpowerments(turnSt.units.find((u) => u.id === 'zep-eng')!).emergencyRepairCooldown,
      ).toBe(1);
      expect(castAirshipEmergencyRepair(turnSt, 'zep-eng').ok).toBe(false);
      turnSt = endTurn(turnSt); // -> enemy
      turnSt = endTurn(turnSt); // -> player (CD 1 -> 0)
      expect(
        getAirshipEmpowerments(turnSt.units.find((u) => u.id === 'zep-eng')!).emergencyRepairCooldown,
      ).toBe(0);
      expect(castAirshipEmergencyRepair(turnSt, 'zep-eng').ok).toBe(true);

      // 2. Sapper -> High-Altitude Bombardment within range 2 without dropping to low altitude
      const sapper = createGameUnit('sap-1', 'goblin-sapper', 'player', { col: 1, row: 1 }, { race: 'goblin' });
      const zepSapper = createGameUnit('zep-sap', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'high',
        passengers: [sapper],
      });
      const groundTarget = createGameUnit('e-grnd', 'warrior', 'enemy', { col: 4, row: 1 }, {
        race: 'orc',
        hp: 40,
      });
      const stSap: GameState = { ...base, activeFaction: 'player', units: [zepSapper, groundTarget] };
      expect(getAirshipHighAltitudeBombardTargets(stSap, zepSapper)).toHaveLength(1);

      const bombardRes = castAirshipHighAltitudeBombard(stSap, 'zep-sap', 'e-grnd');
      expect(bombardRes.ok).toBe(true);
      expect(bombardRes.damageDealt).toBeGreaterThan(0);
      const afterBombardZep = bombardRes.state.units.find((u) => u.id === 'zep-sap')!;
      expect(getAirshipAltitude(afterBombardZep)).toBe('high');
      expect(afterBombardZep.isLowAltitude).toBe(false);
      expect(afterBombardZep.airshipSkillCooldowns?.['high-altitude-bombard']).toBe(
        AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN,
      );
      expect(bombardRes.state.units.find((u) => u.id === 'e-grnd')!.hp).toBeLessThan(40);
      expect(bombardRes.state.log.some((l) => l.includes('【高空投射】') && l.includes('維持高空狀態'))).toBe(true);

      // Blocked when on cooldown or when at low altitude
      const lowZepSapper = createGameUnit('zep-sap-low', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'low',
        passengers: [sapper],
      });
      expect(
        castAirshipHighAltitudeBombard(
          { ...base, activeFaction: 'player', units: [lowZepSapper, groundTarget] },
          'zep-sap-low',
          'e-grnd',
        ).ok,
      ).toBe(false);

      // 3. Ranged unit -> Aerial Combat support triggers against flying enemies (and NOT ground enemies)
      const hunter = createGameUnit('hunt-1', 'hunter', 'player', { col: 1, row: 1 }, { race: 'goblin' });
      const zepRanged = createGameUnit('zep-rng', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'low',
        passengers: [hunter],
      });
      const flyingEnemy = createGameUnit('e-fly', 'whelp-black', 'enemy', { col: 3, row: 1 }, {
        race: 'orc',
        flying: true,
        hp: 50,
      });
      const airCombatRes = attackUnit(
        { ...base, activeFaction: 'enemy', units: [zepRanged, flyingEnemy] },
        'e-fly',
        'zep-rng',
        flyingEnemy.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(airCombatRes.state.log.some((l) => l.includes('【空戰支援】'))).toBe(true);

      // Ground attacker does NOT trigger aerial combat support
      const groundAtk = createGameUnit('e-g2', 'warrior', 'enemy', { col: 3, row: 1 }, {
        race: 'orc',
        hp: 50,
      });
      const groundCombatRes = attackUnit(
        { ...base, activeFaction: 'enemy', units: [zepRanged, groundAtk] },
        'e-g2',
        'zep-rng',
        groundAtk.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(groundCombatRes.state.log.some((l) => l.includes('【空戰支援】'))).toBe(false);
    });

    it('supports mixed crew (Engineer + Sapper + Ranged) simultaneously without overwriting empowerments', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const base = createInitialSkirmishState(20270111, map, { player: 'goblin', enemy: 'orc' }, 2);
      const eng = createGameUnit('mix-eng', 'goblin-engineer', 'player', { col: 0, row: 0 }, { race: 'goblin' });
      const sap = createGameUnit('mix-sap', 'goblin-sapper', 'player', { col: 0, row: 0 }, { race: 'goblin' });
      const hunter = createGameUnit('mix-hunt', 'hunter', 'player', { col: 0, row: 0 }, { race: 'goblin' });

      const mixedZep = createGameUnit('zep-mix', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        hp: 26,
        altitude: 'high',
        passengers: [eng, sap, hunter],
      });
      const flyingTarget = createGameUnit('e-fly-mix', 'whelp-black', 'enemy', { col: 3, row: 1 }, {
        race: 'orc',
        flying: true,
        hp: 60,
      });

      const emp = getAirshipEmpowerments(mixedZep);
      expect(emp.hasEmergencyRepair).toBe(true);
      expect(emp.hasHighAltitudeBombard).toBe(true);
      expect(emp.hasAerialCombat).toBe(true);
      expect(emp.engineerCount).toBe(1);
      expect(emp.sapperCount).toBe(1);
      expect(emp.rangedCount).toBe(1);

      // Step 1: Emergency Repair heals the airship without consuming normal attack
      const afterRepair = castAirshipEmergencyRepair(
        { ...base, activeFaction: 'player', units: [mixedZep, flyingTarget] },
        'zep-mix',
      );
      expect(afterRepair.ok).toBe(true);
      expect(afterRepair.state.units.find((u) => u.id === 'zep-mix')!.hp).toBe(
        26 + AIRSHIP_EMERGENCY_REPAIR_BASE_HEAL,
      );

      // Step 2: Same turn, attack flying enemy -> Sapper retains high altitude AND Hunter fires aerial combat support!
      const atkRes = attackUnit(
        afterRepair.state,
        'zep-mix',
        'e-fly-mix',
        mixedZep.weapons[1].id,
        createFixedRng([0.01]),
      );
      const afterAtkZep = atkRes.state.units.find((u) => u.id === 'zep-mix')!;
      expect(getAirshipAltitude(afterAtkZep)).toBe('high');
      expect(afterAtkZep.isLowAltitude).toBe(false);
      expect(afterAtkZep.airshipSkillCooldowns?.['emergency-repair']).toBe(
        AIRSHIP_EMERGENCY_REPAIR_COOLDOWN,
      );
      expect(afterAtkZep.airshipSkillCooldowns?.['high-altitude-bombard']).toBe(
        AIRSHIP_HIGH_ALTITUDE_BOMBARD_COOLDOWN,
      );
      expect(atkRes.state.log.some((l) => l.includes('【高空投射】'))).toBe(true);
      expect(atkRes.state.log.some((l) => l.includes('【空戰支援】'))).toBe(true);
    });

    it('varies aerial combat output across regular ranged units, ranged heroes, mixed ranged+hero crews, and excludes melee heroes while keeping hero state consistent', () => {
      const map = createMapFromAscii([
        'CGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const base = createInitialSkirmishState(
        20270115,
        map,
        { player: 'bilgewater-goblin', enemy: 'human' },
        2,
      );

      const hunter = createGameUnit('ar-hunt', 'hunter', 'player', { col: 1, row: 1 }, { race: 'goblin' });
      const rangedHero = createGameUnit('ar-rhero', 'hero-night-elf', 'player', { col: 1, row: 1 }, { race: 'night-elf' });
      const goblinHero = createGameUnit('ar-ghero', 'hero-bilgewater-goblin', 'player', { col: 1, row: 1 }, { race: 'goblin' });
      const meleeHeroVarian = createGameUnit('ar-mhero-1', 'hero-human', 'player', { col: 1, row: 1 }, { race: 'human' });
      const meleeHeroMuradin = createGameUnit('ar-mhero-2', 'hero-dwarf', 'player', { col: 1, row: 1 }, { race: 'dwarf' });
      const meleeHeroGrom = createGameUnit('ar-mhero-3', 'hero-orc-grommash', 'player', { col: 1, row: 1 }, { race: 'orc' });
      const meleeWarrior = createGameUnit('ar-war', 'warrior', 'player', { col: 1, row: 1 }, { race: 'goblin' });

      // Classification accuracy: ranged units & ranged heroes included; melee units & melee heroes (with secondary throws) excluded
      expect(isAirshipRangedPassenger(hunter)).toBe(true);
      expect(isAirshipRangedPassenger(rangedHero)).toBe(true);
      expect(isAirshipRangedPassenger(goblinHero)).toBe(true);
      expect(isAirshipRangedPassenger(meleeHeroVarian)).toBe(false);
      expect(isAirshipRangedPassenger(meleeHeroMuradin)).toBe(false);
      expect(isAirshipRangedPassenger(meleeHeroGrom)).toBe(false);
      expect(isAirshipRangedPassenger(meleeWarrior)).toBe(false);

      const makeFlyTarget = (hp: number) =>
        createGameUnit('e-fly-t', 'mini-dragon-red', 'enemy', { col: 3, row: 1 }, {
          race: 'dragonkin',
          flying: true,
          hp,
        });

      // 1. Pure regular ranged unit (hunter): 75% coeff, max 2 strikes
      const zepReg = createGameUnit('zep-reg', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'high',
        passengers: [hunter],
      });
      const empReg = getAirshipEmpowerments(zepReg);
      expect(empReg).toMatchObject({ rangedCount: 1, rangedRegularCount: 1, rangedHeroCount: 0, hasAerialCombat: true });
      const resReg = attackUnit(
        { ...base, activeFaction: 'player', units: [zepReg, makeFlyTarget(90)] },
        'zep-reg',
        'e-fly-t',
        zepReg.weapons[0].id,
        createFixedRng([0.01]),
      );
      const hpAfterReg = resReg.state.units.find((u) => u.id === 'e-fly-t')!.hp;
      expect(resReg.state.log.some((l) => l.includes('【空戰支援】載員「獵人」'))).toBe(true);

      // 2. Ranged hero alone (Tyrande): 90% coeff, max 3 strikes -> deals strictly more damage than regular hunter
      const zepHero = createGameUnit('zep-hero', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'high',
        passengers: [rangedHero],
      });
      const empHero = getAirshipEmpowerments(zepHero);
      expect(empHero).toMatchObject({ rangedCount: 1, rangedRegularCount: 0, rangedHeroCount: 1, hasAerialCombat: true });
      const resHero = attackUnit(
        { ...base, activeFaction: 'player', units: [zepHero, makeFlyTarget(90)] },
        'zep-hero',
        'e-fly-t',
        zepHero.weapons[0].id,
        createFixedRng([0.01]),
      );
      const hpAfterHero = resHero.state.units.find((u) => u.id === 'e-fly-t')!.hp;
      expect(hpAfterHero).toBeLessThan(hpAfterReg);
      expect(resHero.state.log.some((l) => l.includes('【空戰支援】👑 英雄載員「泰蘭妲・語風」'))).toBe(true);

      // 3. Mixed regular ranged + ranged hero crew: combined output > hero alone, clean kill/XP attribution without overflow
      const zepMixed = createGameUnit('zep-mix-r', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'high',
        passengers: [hunter, rangedHero],
      });
      const empMixed = getAirshipEmpowerments(zepMixed);
      expect(empMixed).toMatchObject({ rangedCount: 2, rangedRegularCount: 1, rangedHeroCount: 1, hasAerialCombat: true });
      const resMixedSurvive = attackUnit(
        { ...base, activeFaction: 'player', units: [zepMixed, makeFlyTarget(90)] },
        'zep-mix-r',
        'e-fly-t',
        zepMixed.weapons[0].id,
        createFixedRng([0.01]),
      );
      const hpAfterMixed = resMixedSurvive.state.units.find((u) => u.id === 'e-fly-t')!.hp;
      expect(hpAfterMixed).toBeLessThan(hpAfterHero);

      // Kill via aerial support awards full kill XP to surviving airship & logs killer passenger cleanly
      const resMixedKill = attackUnit(
        { ...base, activeFaction: 'player', units: [zepMixed, makeFlyTarget(35)] },
        'zep-mix-r',
        'e-fly-t',
        zepMixed.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(resMixedKill.state.units.some((u) => u.id === 'e-fly-t')).toBe(false);
      const fallenDragon = resMixedKill.state.fallenUnits.find((f) => f.id === 'e-fly-t');
      expect(fallenDragon).toBeDefined();
      expect(fallenDragon!.killerName).toContain('空戰支援');
      const survivingZep = resMixedKill.state.units.find((u) => u.id === 'zep-mix-r')!;
      // Kill XP (16) levels up Lv2 zeppelin (BASE_MAX_XP = 16) to Lv3
      expect(
        survivingZep.level > zepMixed.level ||
          survivingZep.xp >= Math.max(4, makeFlyTarget(35).level * 8),
      ).toBe(true);
      expect(survivingZep.level).toBe(zepMixed.level + 1);

      // 4. Melee hero alone does NOT falsely trigger aerial combat
      const zepMeleeHero = createGameUnit('zep-mhero', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'high',
        passengers: [meleeHeroVarian],
      });
      expect(getAirshipEmpowerments(zepMeleeHero).hasAerialCombat).toBe(false);
      const resMeleeHero = attackUnit(
        { ...base, activeFaction: 'player', units: [zepMeleeHero, makeFlyTarget(90)] },
        'zep-mhero',
        'e-fly-t',
        zepMeleeHero.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(resMeleeHero.state.log.some((l) => l.includes('【空戰支援】'))).toBe(false);

      // 5. Hero boarding / unloading consistency: hero count & global uniqueness remain enforced while hero is aboard
      const zepBoard = createGameUnit('zep-b', 'goblin-zeppelin', 'player', { col: 2, row: 1 }, { race: 'goblin' });
      const stBeforeBoard: GameState = {
        ...base,
        activeFaction: 'player',
        castleOwners: { '0,0': 'player' },
        units: [zepBoard, goblinHero],
      };
      expect(getSideHeroCounts(stBeforeBoard, 'player').formalRacialHeroCount).toBe(1);
      const boarded = boardAirship(stBeforeBoard, 'zep-b', 'ar-ghero');
      expect(boarded.ok).toBe(true);
      expect(getSideHeroCounts(boarded.state, 'player').formalRacialHeroCount).toBe(1);
      expect(canRecruitHero(boarded.state, 'player', 'hero-bilgewater-goblin').allowed).toBe(false);
      const unloaded = unloadAirshipPassenger(boarded.state, 'zep-b', 'ar-ghero');
      expect(unloaded.ok).toBe(true);
      expect(unloaded.state.units.find((u) => u.id === 'ar-ghero')?.isHero).toBe(true);
      expect(getSideHeroCounts(unloaded.state, 'player').formalRacialHeroCount).toBe(1);
    });
  });

  describe('Diplomatic Gold Gift (小額/大額兩檔), Caravan Friendliness Cap, and Multi-Stop Trade Route', () => {
    it('supports small (20G->+10, CD1) and large (60G->+25, CD2) gift tiers for AI and player targets with cooldown enforcement', () => {
      const base3p = createInitialSkirmishState(
        20270120,
        'twin-castles',
        { player: 'human', enemy: 'orc', side3: 'goblin' },
        3,
        undefined,
        { sideControl: { player: 'manual', enemy: 'ai', side3: 'manual' } },
      );
      const st: GameState = {
        ...base3p,
        activeFaction: 'player',
        gold: { ...base3p.gold, player: 140, enemy: 50, side3: 40 },
      };

      // 1. Small tier (20G -> +10 friendliness, CD 1) to AI target (enemy: orc)
      const beforeEnemyF = getRacialFriendliness('human', 'orc', st.racialHatred);
      const resSmall = sendDiplomaticGift(st, 'player', 'enemy', 'small');
      expect(resSmall.ok).toBe(true);
      expect(resSmall.tier).toBe('small');
      expect(resSmall.goldSent).toBe(DIPLOMATIC_GIFT_TIERS.small.goldCost);
      expect(resSmall.friendlinessGain).toBe(10);
      expect(resSmall.cooldownTurns).toBe(1);
      expect(resSmall.state.gold.player).toBe(120);
      expect(resSmall.state.gold.enemy).toBe(70);
      expect(getRacialFriendliness('human', 'orc', resSmall.state.racialHatred)).toBe(beforeEnemyF + 10);
      expect(getDiplomaticGiftCooldownRemaining(resSmall.state, 'player', 'enemy')).toBe(1);
      expect(resSmall.state.log.some((l) => l.includes('小額金援') && l.includes('20G'))).toBe(true);

      // Immediately gifting same AI target again is blocked by cooldown
      expect(sendDiplomaticGift(resSmall.state, 'player', 'enemy', 'small').ok).toBe(false);

      // 2. Large tier (60G -> +25 friendliness, CD 2) to human player target (side3: goblin) on the same turn
      const beforeSide3F = getRacialFriendliness('human', 'goblin', resSmall.state.racialHatred);
      const resLarge = sendDiplomaticGift(resSmall.state, 'player', 'side3', 'large');
      expect(resLarge.ok).toBe(true);
      expect(resLarge.tier).toBe('large');
      expect(resLarge.goldSent).toBe(60);
      expect(resLarge.friendlinessGain).toBe(25);
      expect(resLarge.cooldownTurns).toBe(2);
      expect(resLarge.state.gold.player).toBe(60);
      expect(resLarge.state.gold.side3).toBe(100);
      expect(getRacialFriendliness('human', 'goblin', resLarge.state.racialHatred)).toBe(beforeSide3F + 25);
      expect(getDiplomaticGiftCooldownRemaining(resLarge.state, 'player', 'side3')).toBe(2);
      expect(resLarge.state.log.some((l) => l.includes('大額金援') && l.includes('60G'))).toBe(true);

      // After +1 turn: small-tier CD on enemy expires (0), large-tier CD on side3 still has 1 turn left
      const plus1Turn: GameState = { ...resLarge.state, turn: resLarge.state.turn + 1 };
      expect(getDiplomaticGiftCooldownRemaining(plus1Turn, 'player', 'enemy')).toBe(0);
      expect(getDiplomaticGiftCooldownRemaining(plus1Turn, 'player', 'side3')).toBe(1);
      expect(sendDiplomaticGift(plus1Turn, 'player', 'side3', 'small').ok).toBe(false);

      // After +2 turns: large-tier CD on side3 also expires
      const plus2Turn: GameState = { ...resLarge.state, turn: resLarge.state.turn + 2 };
      expect(getDiplomaticGiftCooldownRemaining(plus2Turn, 'player', 'side3')).toBe(0);
      expect(sendDiplomaticGift(plus2Turn, 'player', 'side3', 'small').ok).toBe(true);
    });

    it('blocks diplomatic gift when gold is insufficient, friendliness is maxed (+100), or irreconcilable feud (-100)', () => {
      const base = createInitialSkirmishState(
        20270121,
        'twin-castles',
        { player: 'human', enemy: 'orc' },
        2,
      );

      // Insufficient gold for small (20G) and large (60G)
      const brokeSt: GameState = {
        ...base,
        activeFaction: 'player',
        gold: { ...base.gold, player: 10 },
      };
      expect(sendDiplomaticGift(brokeSt, 'player', 'enemy', 'small').error).toContain('金幣不足');
      expect(
        sendDiplomaticGift({ ...brokeSt, gold: { ...base.gold, player: 40 } }, 'player', 'enemy', 'large').error,
      ).toContain('金幣不足');

      // Max friendliness (+100)
      const maxed = adjustRacialFriendliness(base.racialHatred, 'human', 'orc', 200, true);
      const maxSt: GameState = {
        ...base,
        activeFaction: 'player',
        gold: { ...base.gold, player: 100 },
        racialHatred: maxed.map,
      };
      expect(sendDiplomaticGift(maxSt, 'player', 'enemy', 'small').error).toContain('上限');

      // Irreconcilable feud (-100): worgen vs undead
      const feudBase = createInitialSkirmishState(
        20270122,
        'twin-castles',
        { player: 'worgen', enemy: 'undead' },
        2,
      );
      expect(
        sendDiplomaticGift(
          { ...feudBase, activeFaction: 'player', gold: { ...feudBase.gold, player: 100 } },
          'player',
          'enemy',
          'large',
        ).error,
      ).toContain('不可調和世仇');
    });

    it('caps caravan trade friendliness gain per target per turn at 30 while still awarding gold and XP', () => {
      const map = createMapFromAscii([
        'CGGGGGGC',
        'GGGGGGGG',
      ]);
      const home = { col: 0, row: 0 };
      const partner = { col: 7, row: 0 };
      const c1 = createGameUnit('c-1', 'kodo-caravan', 'player', { col: 6, row: 0 }, {
        race: 'goblin',
        caravanOrigin: home,
      });
      const c2 = createGameUnit('c-2', 'kodo-caravan', 'player', { col: 6, row: 1 }, {
        race: 'goblin',
        caravanOrigin: home,
      });
      const c3 = createGameUnit('c-3', 'kodo-caravan', 'player', { col: 7, row: 1 }, {
        race: 'goblin',
        caravanOrigin: home,
      });
      const base = createInitialSkirmishState(20270123, map, { player: 'goblin', enemy: 'human' }, 2);
      const st: GameState = {
        ...base,
        map,
        activeFaction: 'player',
        castleOwners: { [hexKey(home)]: 'player', [hexKey(partner)]: 'enemy' },
        units: [c1, c2, c3],
      };

      expect(CARAVAN_TRADE_FRIENDLINESS_MAX_PER_TARGET_PER_TURN).toBe(30);
      const fBefore = getRacialFriendliness('goblin', 'human', st.racialHatred);
      const trade1 = tradeWithCastle(st, 'c-1', partner);
      expect(trade1.traded).toBe(true);
      expect(trade1.friendlinessGain).toBe(CARAVAN_TRADE_FRIENDLINESS_GAIN); // +15

      const trade2 = tradeWithCastle(trade1.state, 'c-2', partner);
      expect(trade2.traded).toBe(true);
      expect(trade2.friendlinessGain).toBe(CARAVAN_TRADE_FRIENDLINESS_GAIN); // +15 -> total +30 (cap reached)
      expect(getRacialFriendliness('goblin', 'human', trade2.state.racialHatred)).toBe(
        fBefore + CARAVAN_TRADE_FRIENDLINESS_MAX_PER_TARGET_PER_TURN,
      );

      // 3rd caravan trading with the SAME partner on the SAME turn: gold & XP awarded, friendliness capped at 0
      const trade3 = tradeWithCastle(trade2.state, 'c-3', partner);
      expect(trade3.traded).toBe(true);
      expect(trade3.goldEarned).toBeGreaterThan(0);
      expect(trade3.friendlinessGain).toBe(0);
      expect(getRacialFriendliness('goblin', 'human', trade3.state.racialHatred)).toBe(
        fBefore + CARAVAN_TRADE_FRIENDLINESS_MAX_PER_TARGET_PER_TURN,
      );
      expect(trade3.state.log.some((l) => l.includes('本回合貿易友好度增量已達上限（30'))).toBe(true);
    });

    it('advances multi-stop tradeRoute with loop wrapping, stop removal, and safely pauses when a stop turns hostile', () => {
      const map = createMapFromAscii([
        'CGGGCGGGC',
        'GGGGGGGGG',
      ]);
      const stopA = { col: 0, row: 0 };
      const stopB = { col: 4, row: 0 };
      const stopC = { col: 8, row: 0 };
      const caravan = createGameUnit('m-caravan', 'kodo-caravan', 'player', { col: 1, row: 0 }, {
        race: 'goblin',
        caravanOrigin: stopA,
      });
      const base = createInitialSkirmishState(
        20270124,
        map,
        { player: 'goblin', enemy: 'human', side3: 'orc' },
        3,
      );
      let st: GameState = {
        ...base,
        map,
        activeFaction: 'player',
        castleOwners: {
          [hexKey(stopA)]: 'player',
          [hexKey(stopB)]: 'enemy',
          [hexKey(stopC)]: 'side3',
        },
        units: [caravan],
      };

      // Build 3-stop loop: A -> B -> C (loop: true)
      st = addCaravanTradeRouteStop(st, 'm-caravan', stopB, true);
      st = addCaravanTradeRouteStop(st, 'm-caravan', stopC, true);
      let unit = st.units.find((u) => u.id === 'm-caravan')!;
      expect(unit.tradeRoute?.stops).toEqual([stopA, stopB, stopC]);
      expect(unit.tradeRoute?.currentIndex).toBe(1);
      expect(unit.tradeRoute?.loop).toBe(true);

      // Advance -> reaches stopB (distance 3, movesLeft 6), trades at B, advances currentIndex to 2 (stopC)
      st = advanceCaravanAlongRoute(st, 'm-caravan');
      unit = st.units.find((u) => u.id === 'm-caravan')!;
      expect(unit.caravanTradesCompleted).toBe(1);
      expect(unit.tradeRoute?.currentIndex).toBe(2);

      // Refresh moves & advance -> reaches stopC, trades at C, loops currentIndex back to 0 (stopA)
      st = {
        ...st,
        units: st.units.map((u) =>
          u.id === 'm-caravan' ? { ...u, movesLeft: u.maxMoves, hasMoved: false, hasAttacked: false } : u,
        ),
      };
      st = advanceCaravanAlongRoute(st, 'm-caravan');
      unit = st.units.find((u) => u.id === 'm-caravan')!;
      expect(unit.caravanTradesCompleted).toBe(2);
      expect(unit.tradeRoute?.currentIndex).toBe(0);

      // Toggle loop & remove stop sanity check
      st = toggleCaravanTradeRouteLoop(st, 'm-caravan');
      expect(st.units.find((u) => u.id === 'm-caravan')!.tradeRoute?.loop).toBe(false);
      st = removeCaravanTradeRouteStop(st, 'm-caravan', 2);
      expect(st.units.find((u) => u.id === 'm-caravan')!.tradeRoute?.stops).toHaveLength(2);

      // Next stop (stopB, owned by enemy/human) turns hostile (-50) -> route safely pauses with warning log
      const hostileStopSt: GameState = {
        ...st,
        racialHatred: { 'goblin->human': -50, 'human->goblin': -50 },
        units: st.units.map((u) =>
          u.id === 'm-caravan' && u.tradeRoute
            ? {
                ...u,
                movesLeft: u.maxMoves,
                hasMoved: false,
                hasAttacked: false,
                tradeRoute: { ...u.tradeRoute, currentIndex: 1, paused: false },
              }
            : u,
        ),
      };
      const pausedSt = advanceCaravanAlongRoute(hostileStopSt, 'm-caravan');
      const pausedUnit = pausedSt.units.find((u) => u.id === 'm-caravan')!;
      expect(pausedUnit.tradeRoute?.paused).toBe(true);
      expect(pausedUnit.tradeRoute?.pauseReason).toContain('敵對');
      expect(pausedSt.log.some((l) => l.includes('安全暫停'))).toBe(true);
    });

    it('supports Trade Airship passenger boarding/unloading with hero count consistency and Dwarf/Earthen/Gnome Armored APC (MP 7, cap 3, 15% eject damage)', () => {
      // 1. Trade Airship transport capacity (promoted from Lv5 kodo-caravan) + hero count consistency
      const map = createMapFromAscii([
        'CGGGGG',
        'GFGGGG',
        'GRXGGG',
      ]);
      const baseGob = createInitialSkirmishState(
        20270125,
        map,
        { player: 'goblin', enemy: 'orc' },
        2,
      );
      const lv5Kodo = createGameUnit('k-promo', 'kodo-caravan', 'player', { col: 0, row: 0 }, {
        race: 'goblin',
        level: 5,
      });
      const promoSt = advanceUnit(
        {
          ...baseGob,
          map,
          castleOwners: { '0,0': 'player' },
          gold: createGoldMap({ player: 100, enemy: 100 }),
          units: [lv5Kodo],
        },
        'k-promo',
        'trade-airship',
      );
      const tradeShip = promoSt.units.find((u) => u.id === 'k-promo')!;
      expect(tradeShip.transportCapacity).toBe(3);

      const gobHero = createGameUnit('g-hero', 'hero-goblin', 'player', { col: 1, row: 0 }, { race: 'goblin' });
      const stShip: GameState = {
        ...promoSt,
        activeFaction: 'player',
        units: [tradeShip, gobHero],
      };
      const boardedShip = boardAirship(stShip, 'k-promo', 'g-hero');
      expect(boardedShip.ok).toBe(true);
      expect(boardedShip.state.units.find((u) => u.id === 'k-promo')!.passengers).toHaveLength(1);
      expect(getSideHeroCounts(boardedShip.state, 'player').formalRacialHeroCount).toBe(1);
      expect(canRecruitHero(boardedShip.state, 'player', 'hero-goblin').allowed).toBe(false);
      const unloadedShip = unloadAirshipPassenger(boardedShip.state, 'k-promo', 'g-hero');
      expect(unloadedShip.ok).toBe(true);
      expect(unloadedShip.state.units.find((u) => u.id === 'g-hero')?.isHero).toBe(true);

      // 2. Dwarf / Earthen / Gnome Ground Armored APC (MP 7, ground terrain costs, cap 3, 15% eject damage)
      expect(FACTION_PRESETS.dwarf.recruitIds).not.toContain('shaman');
      expect(FACTION_PRESETS.dwarf.recruitIds).toContain('artisan');
      expect(FACTION_PRESETS.earthen.recruitIds).toContain('artisan');
      expect(FACTION_PRESETS.gnome.recruitIds).toContain('artisan');
      expect(FACTION_PRESETS.human.recruitIds).not.toContain('artisan');
      expect(FACTION_PRESETS.dwarf.recruitIds).toContain('armored-apc');
      expect(FACTION_PRESETS.earthen.recruitIds).toContain('armored-apc');
      expect(FACTION_PRESETS.gnome.recruitIds).toContain('armored-apc');
      expect(FACTION_PRESETS.human.recruitIds).not.toContain('armored-apc');
      expect(FACTION_PRESETS.orc.recruitIds).not.toContain('armored-apc');

      const apcTpl = UNIT_TEMPLATES['armored-apc'];
      expect(apcTpl.cost).toBe(28);
      expect(apcTpl.resistances).toEqual({ blade: 20, pierce: 20, impact: 10, fire: 10 });
      expect(apcTpl.maxMoves).toBe(7);
      expect(apcTpl.transportCapacity).toBe(3);
      expect(apcTpl.flying).toBeUndefined();
      // Ground terrain movement applies (forest > 1, mountain = 99)
      expect(getUnitMoveCost(map, { col: 1, row: 1 }, apcTpl.race, undefined, apcTpl.flying)).toBeGreaterThan(1);
      expect(getUnitMoveCost(map, { col: 2, row: 2 }, apcTpl.race, undefined, apcTpl.flying)).toBe(99);

      const baseDwarf = createInitialSkirmishState(
        20270126,
        map,
        { player: 'dwarf', enemy: 'orc' },
        2,
      );
      const apc = createGameUnit('d-apc', 'armored-apc', 'player', { col: 3, row: 1 }, { race: 'dwarf' });
      const d1 = createGameUnit('d-p1', 'warrior', 'player', { col: 2, row: 1 }, { race: 'dwarf', hp: 40 });
      const d2 = createGameUnit('d-p2', 'hunter', 'player', { col: 4, row: 1 }, { race: 'dwarf', hp: 3 }); // low HP -> floor 1 HP
      const d3 = createGameUnit('d-p3', 'hero-dwarf', 'player', { col: 3, row: 0 }, { race: 'dwarf', hp: 58 });
      const d4 = createGameUnit('d-p4', 'mage', 'player', { col: 3, row: 2 }, { race: 'dwarf' });

      let stApc: GameState = {
        ...baseDwarf,
        map,
        activeFaction: 'player',
        castleOwners: { '0,0': 'player' },
        units: [apc, d1, d2, d3, d4],
      };
      stApc = boardAirship(stApc, 'd-apc', 'd-p1').state;
      stApc = boardAirship(stApc, 'd-apc', 'd-p2').state;
      stApc = boardAirship(stApc, 'd-apc', 'd-p3').state;
      // 4th passenger exceeds cap 3 -> blocked
      expect(boardAirship(stApc, 'd-apc', 'd-p4').ok).toBe(false);
      // Hero count stays 1 while dwarf hero is aboard APC
      expect(getSideHeroCounts(stApc, 'player').formalRacialHeroCount).toBe(1);
      expect(canRecruitHero(stApc, 'player', 'hero-dwarf').allowed).toBe(false);

      // Destroy APC in combat -> passengers eject via BFS, take 15% max HP (min 1 HP), marked acted
      const loadedApc = { ...stApc.units.find((u) => u.id === 'd-apc')!, hp: 1 };
      const orcEnemy = createGameUnit('e-orc', 'warrior', 'enemy', { col: 4, row: 1 }, { race: 'orc', hp: 40 });
      const destroyRes = attackUnit(
        { ...stApc, activeFaction: 'enemy', units: [loadedApc, orcEnemy] },
        'e-orc',
        'd-apc',
        orcEnemy.weapons[0].id,
        createFixedRng([0.01]),
      );
      expect(destroyRes.resolution?.defenderKilled).toBe(true);
      const ej1 = destroyRes.state.units.find((u) => u.id === 'd-p1')!;
      const ej2 = destroyRes.state.units.find((u) => u.id === 'd-p2')!;
      const ej3 = destroyRes.state.units.find((u) => u.id === 'd-p3')!;
      expect(ej1).toBeDefined();
      expect(ej2).toBeDefined();
      expect(ej3).toBeDefined();
      expect(ej1.position).toEqual({ col: 3, row: 1 }); // original APC hex prioritized
      expect(ej1.hp).toBe(Math.max(1, d1.hp - Math.round(d1.maxHp * 0.15)));
      expect(ej2.hp).toBe(1); // min 1 HP floor
      expect(ej3.hp).toBe(Math.max(1, d3.hp - Math.round(d3.maxHp * 0.15)));
      for (const u of [ej1, ej2, ej3]) {
        expect(u.movesLeft).toBe(0);
        expect(u.hasMoved).toBe(true);
        expect(u.hasAttacked).toBe(true);
      }
      expect(destroyRes.state.log.filter((l) => l.includes('迫離') && l.includes('15%'))).toHaveLength(3);
    });

    it('restricts armored-apc mechanical hull from healers/village regen (healing biological passengers instead) and allows engineer/artisan hull repair', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GVGGGG',
        'GGGGGG',
      ]);
      const base = createInitialSkirmishState(
        20270127,
        map,
        { player: 'dwarf', enemy: 'orc' },
        2,
      );
      const woundedPassenger = createGameUnit('bio-p1', 'warrior', 'player', { col: 1, row: 1 }, {
        race: 'dwarf',
        hp: 20,
      });
      // Damaged APC standing on village (1,1) with injured biological passenger inside
      const apc = createGameUnit('mech-apc', 'armored-apc', 'player', { col: 1, row: 1 }, {
        race: 'dwarf',
        hp: 30,
        passengers: [woundedPassenger],
      });
      expect(apc.isMechanical).toBe(true);
      expect(isMechanicalUnit(apc)).toBe(true);

      const priest = createGameUnit('d-priest', 'priest', 'player', { col: 2, row: 1 }, { race: 'dwarf' });
      const shaman = createGameUnit('d-shaman', 'shaman', 'player', { col: 1, row: 0 }, { race: 'dwarf' });
      const dwarfArtisan = createGameUnit('d-artisan', 'artisan', 'player', { col: 0, row: 1 }, { race: 'dwarf' });
      const gobEngineer = createGameUnit('g-eng', 'goblin-engineer', 'player', { col: 1, row: 2 }, { race: 'goblin' });
      const dummyEnemy = createGameUnit('e-far', 'warrior', 'enemy', { col: 5, row: 2 }, { race: 'orc' });

      const st: GameState = {
        ...base,
        map,
        activeFaction: 'enemy', // endTurn -> player's turn start triggers village + priest + shaman healing
        units: [apc, priest, shaman, dwarfArtisan, gobEngineer, dummyEnemy],
      };

      const afterTurnStart = endTurn(st);
      const apcAfterHeal = afterTurnStart.units.find((u) => u.id === 'mech-apc')!;
      // Mechanical hull does NOT gain HP from village, priest, or shaman
      expect(apcAfterHeal.hp).toBe(30);
      // Biological passenger inside DOES get healed & logged
      expect(apcAfterHeal.passengers![0].hp).toBeGreaterThan(20);
      expect(afterTurnStart.log.some((l) => l.includes('【載員治療】') && l.includes('無法修復機械車體'))).toBe(true);

      // Priest cannot use repairMechanicalUnit on hull
      const priestRepair = repairMechanicalUnit(afterTurnStart, 'd-priest', 'mech-apc');
      expect(priestRepair.ok).toBe(false);
      expect(priestRepair.error).toContain('僅工匠／工程師');

      // Dedicated Artisan (+16 HP) repairs APC hull (30 -> 46) and consumes its turn action
      const artisanRepair = repairMechanicalUnit(afterTurnStart, 'd-artisan', 'mech-apc');
      expect(artisanRepair.ok).toBe(true);
      expect(artisanRepair.healedAmount).toBe(16);
      expect(artisanRepair.state.units.find((u) => u.id === 'mech-apc')!.hp).toBe(46);
      expect(artisanRepair.state.units.find((u) => u.id === 'd-artisan')!.hasAttacked).toBe(true);
      expect(artisanRepair.state.log.some((l) => l.includes('【機械修復】') && l.includes('+16 HP'))).toBe(true);

      // Same artisan cannot repair twice in one turn
      expect(repairMechanicalUnit(artisanRepair.state, 'd-artisan', 'mech-apc').ok).toBe(false);

      // Goblin engineer (+16 HP, clamped to maxHp 52 -> +6 HP) tops off APC hull
      const engRepair = repairMechanicalUnit(artisanRepair.state, 'g-eng', 'mech-apc');
      expect(engRepair.ok).toBe(true);
      expect(engRepair.healedAmount).toBe(6);
      expect(engRepair.state.units.find((u) => u.id === 'mech-apc')!.hp).toBe(52);
      expect(engRepair.state.units.find((u) => u.id === 'g-eng')!.hasAttacked).toBe(true);
    });

    it('marks goblin-zeppelin, artisan, orc-wolf-rider, hunter/rogue (+Lv2) and high-altitude trade-airship as detectors while excluding low trade-airship, armored-apc, and ground caravans', () => {
      const map = createMapFromAscii([
        'GGGGGG',
        'GGGGGG',
        'GGGGGG',
      ]);
      const base = {
        ...createInitialSkirmishState(
          20270128,
          map,
          { player: 'goblin', enemy: 'human' },
          2,
        ),
        map,
        castleOwners: {},
        nests: [],
      };

      const detectorTemplates = [
        'goblin-zeppelin',
        'artisan',
        'orc-wolf-rider',
        'hunter',
        'rogue',
        'marksmanship-hunter',
        'beast-mastery-hunter',
        'assassination-rogue',
        'subtlety-rogue',
      ] as const;

      const enemyEnvoy = createGameUnit('e-envoy', 'envoy', 'enemy', { col: 4, row: 1 }, {
        race: 'human',
        stealth: true,
      });

      for (const tplId of detectorTemplates) {
        const det = createGameUnit(`det-${tplId}`, tplId, 'player', { col: 2, row: 1 }, {
          race: 'goblin',
        });
        expect(isDetectorUnit(det)).toBe(true);
        const revealedSt = recalculateStealthDetection({
          ...base,
          map,
          units: [det, enemyEnvoy],
        });
        const checkedEnvoy = revealedSt.units.find((u) => u.id === 'e-envoy')!;
        expect(checkedEnvoy.revealedToSides).toContain('player');
      }

      // Trade Airship: high altitude -> true (reveals stealth envoy); low altitude -> false (does NOT reveal)
      const highTradeShip = createGameUnit('ts-high', 'trade-airship', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'high',
      });
      const lowTradeShip = createGameUnit('ts-low', 'trade-airship', 'player', { col: 2, row: 1 }, {
        race: 'goblin',
        altitude: 'low',
      });
      expect(isDetectorUnit(highTradeShip)).toBe(true);
      expect(isDetectorUnit(lowTradeShip)).toBe(false);

      const highRevealSt = recalculateStealthDetection({
        ...base,
        map,
        units: [highTradeShip, enemyEnvoy],
      });
      expect(highRevealSt.units.find((u) => u.id === 'e-envoy')?.revealedToSides).toContain('player');

      const lowRevealSt = recalculateStealthDetection({
        ...base,
        map,
        units: [lowTradeShip, enemyEnvoy],
      });
      expect(lowRevealSt.units.find((u) => u.id === 'e-envoy')?.revealedToSides ?? []).not.toContain('player');

      // Non-detectors: armored-apc and ground caravans return false and do NOT reveal stealth envoy
      const apc = createGameUnit('nd-apc', 'armored-apc', 'player', { col: 2, row: 1 }, { race: 'dwarf' });
      const kodo = createGameUnit('nd-kodo', 'kodo-caravan', 'player', { col: 2, row: 1 }, { race: 'goblin' });
      const wagon = createGameUnit('nd-wagon', 'human-wagon-caravan', 'player', { col: 2, row: 1 }, { race: 'human' });
      expect(isDetectorUnit(apc)).toBe(false);
      expect(isDetectorUnit(kodo)).toBe(false);
      expect(isDetectorUnit(wagon)).toBe(false);

      const apcCheckSt = recalculateStealthDetection({
        ...base,
        map,
        units: [apc, kodo, wagon, enemyEnvoy],
      });
      expect(apcCheckSt.units.find((u) => u.id === 'e-envoy')?.revealedToSides ?? []).not.toContain('player');
    });
  });
});
