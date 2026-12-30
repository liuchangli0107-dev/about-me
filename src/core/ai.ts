/**
 * Pure TypeScript Scoring AI for Battle for Wesnoth Web
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

import {
  getHybridAffinityBonus,
  getLeadershipBonus,
  getSwarmBonus,
  predictCombat,
} from './combat';
import {
  FACTION_PRESETS,
  canAiAttackTarget,
  getEffectiveUnitFriendliness,
  getRacialFriendliness,
  getUnitTerrainDefense,
} from './factions';
import { getNeighbors, hexDistance, hexEquals, hexKey, type OffsetCoord } from './hex';
import { TERRAINS, getMercCampCoords, getTerrainAt } from './map';
import type { Rng } from './rng';
import {
  CARAVAN_MIN_ROUTE_DISTANCE,
  ENVOY_DISPATCH_COST,
  ENVOY_TEMPLATE_ID,
  MAX_ACTIVE_ENVOYS_PER_SIDE,
  MAX_CARAVAN_ESCORTS,
  MUTUAL_DEFENSE_MIN_FRIENDLINESS,
  NON_AGGRESSION_MIN_FRIENDLINESS,
  UNIT_TEMPLATES,
  advanceUnit,
  assignCaravanEscort,
  attackBuilding,
  attackUnit,
  canAssignCaravanEscort,
  canAttackerReachTargetAltitude,
  canCompleteEnvoyMission,
  canHostileAttackFaction,
  canNestAttackFaction,
  canPromoteUnit,
  canRecruitHero,
  canRecruitUnitByPopulation,
  canSideKinDiplomacyWithNest,
  canSignNestKinPact,
  canSubjugateCreep,
  completeEnvoyMission,
  computeReachableForUnit,
  dispatchEnvoy,
  endTurn,
  getAccessibleGoblinCaravanCastles,
  getAccessibleMercCamps,
  getActiveSides,
  getAiDifficulty,
  getBuildingHp,
  canResearchRacialTech,
  castUnitRacialActiveSkill,
  getBuildingOwner,
  getBuildingUpgradeInfo,
  getCaravanRouteTargets,
  getCaravanTradeOptions,
  getEffectiveMercenaryCost,
  getEffectiveRecruitCost,
  getEnvoyMercTreatyOption,
  getEnvoyTreatyOptions,
  getFactionIncome,
  getMercCampHireableTemplateIds,
  getMercCampOwner,
  getMercCampSpawnHexes,
  getMercFriendliness,
  getMercHatred,
  getMercenaryUnitCombatHatredBonus,
  getNestKinAffinity,
  getNestPactCooldownRemaining,
  getNestPactCost,
  getRacialTechTreeForRace,
  getRecruitableCastleHexes,
  getRecruitableUnitIds,
  getShrineBonus,
  getSidePopulationCap,
  getSidePopulationUsed,
  getUnitAvailableRacialActiveSkills,
  getUnitPopulationCost,
  getUnitPromotionOptions,
  getUnitRacialCombatModifiers,
  hasMercNonAggressionTreaty,
  hasMercTreaty,
  hasNestKinPact,
  hasParentRaceAffinity,
  hasTreaty,
  hasDragonBloodline,
  hireMercenary,
  isDetectorUnit,
  isDragonBloodlineAlliedPair,
  isDragonFeudHostilePair,
  isDragonRiderFeudActive,
  isDragonRiderUnit,
  isEnvoyProtectedFromAttacker,
  isExtraHeroType,
  isRacialSkillHostileTarget,
  isSapientWildFamily,
  isSiegeableBuilding,
  isUnitVisibleToSides,
  mediateWithCastle,
  moveUnit,
  recruitCaravanAtGoblinCastle,
  recruitUnit,
  researchRacialTech,
  signNestKinPact,
  signOrCancelMercTreaty,
  signOrCancelTreaty,
  subjugateCreep,
  tradeWithCastle,
  upgradeBuilding,
  type AiDifficulty,
  type GameState,
  type GameUnit,
} from './state';

/**
 * 純戰術評分權重設定（不改任何單位數值、不給予額外金幣／人口／資源加成）：
 * - casual：較保守、延後搶共用／混血英雄、較不主動集火與拆巢
 * - normal：基準戰術權重，且會實際執行商隊貿易、外交條約與戰俘決策
 * - hard：提高集火斬殺、高威脅切入、拆巢與搶外環據點權重，同樣完整執行貿易、外交與戰俘決策
 */
export interface AiDifficultyWeights {
  readonly damageWeight: number;
  readonly retaliationWeight: number;
  readonly killFocusWeight: number;
  readonly lowHpTargetWeight: number;
  readonly highThreatBonus: number;
  readonly nestClearBonus: number;
  readonly outerSettlementWeight: number;
  readonly outerSettlementDistBonus: number;
  readonly siegeWeight: number;
  readonly earlyExtraHeroTurns: number;
  readonly earlyExtraHeroPenalty: number;
  readonly lateExtraHeroPenalty: number;
  readonly enableProactiveDiplomacyAndPrisoners: boolean;
  readonly diplomacyGoldBuffer: number;
  readonly ransomGoldBuffer: number;
  readonly goodwillGoldBuffer: number;
  readonly caravanGoldBuffer: number;
}

export const AI_DIFFICULTY_WEIGHTS: Readonly<Record<AiDifficulty, AiDifficultyWeights>> = {
  casual: {
    damageWeight: 0.85,
    retaliationWeight: 1.25,
    killFocusWeight: 0.75,
    lowHpTargetWeight: 0.7,
    highThreatBonus: 0,
    nestClearBonus: 0,
    outerSettlementWeight: 0.85,
    outerSettlementDistBonus: 0,
    siegeWeight: 0.85,
    earlyExtraHeroTurns: 6,
    earlyExtraHeroPenalty: 4.0,
    lateExtraHeroPenalty: 1.5,
    enableProactiveDiplomacyAndPrisoners: false,
    diplomacyGoldBuffer: 25,
    ransomGoldBuffer: 30,
    goodwillGoldBuffer: 35,
    caravanGoldBuffer: 20,
  },
  normal: {
    damageWeight: 1.0,
    retaliationWeight: 1.0,
    killFocusWeight: 1.0,
    lowHpTargetWeight: 1.0,
    highThreatBonus: 4,
    nestClearBonus: 4,
    outerSettlementWeight: 1.0,
    outerSettlementDistBonus: 0,
    siegeWeight: 1.0,
    earlyExtraHeroTurns: 4,
    earlyExtraHeroPenalty: 2.5,
    lateExtraHeroPenalty: 0.75,
    enableProactiveDiplomacyAndPrisoners: true,
    diplomacyGoldBuffer: 10,
    ransomGoldBuffer: 12,
    goodwillGoldBuffer: 18,
    caravanGoldBuffer: 12,
  },
  hard: {
    damageWeight: 1.15,
    retaliationWeight: 0.9,
    killFocusWeight: 1.35,
    lowHpTargetWeight: 1.35,
    highThreatBonus: 14,
    nestClearBonus: 16,
    outerSettlementWeight: 1.22,
    outerSettlementDistBonus: 6,
    siegeWeight: 1.15,
    earlyExtraHeroTurns: 4,
    earlyExtraHeroPenalty: 2.0,
    lateExtraHeroPenalty: 0.5,
    enableProactiveDiplomacyAndPrisoners: true,
    diplomacyGoldBuffer: 5,
    ransomGoldBuffer: 5,
    goodwillGoldBuffer: 12,
    caravanGoldBuffer: 6,
  },
};

function getAiWeights(state: GameState): AiDifficultyWeights {
  return AI_DIFFICULTY_WEIGHTS[getAiDifficulty(state)];
}

function isHighThreatTarget(defender: GameUnit): boolean {
  if (defender.isHero || defender.isElite || defender.isNamedBoss) return true;
  if (isDetectorUnit(defender)) return true;
  if (
    defender.abilities?.some(
      (ab) =>
        ab === 'heals' ||
        ab === 'heals-8' ||
        ab === 'heal-single' ||
        ab === 'heal-single-plus' ||
        ab === 'cures' ||
        ab === 'leadership',
    )
  ) {
    return true;
  }
  return defender.weapons.some((w) => w.range === 'ranged');
}

function getOwnCastleCoordsForSide(
  state: GameState,
  side: GameState['activeFaction'],
): OffsetCoord[] {
  const coords: OffsetCoord[] = [];
  for (const [k, owner] of Object.entries(state.castleOwners)) {
    if (owner !== side) continue;
    const [colStr, rowStr] = k.split(',');
    const col = Number(colStr);
    const row = Number(rowStr);
    if (Number.isFinite(col) && Number.isFinite(row)) {
      coords.push({ col, row });
    }
  }
  return coords;
}

function getCaravanDestinationCoords(
  state: GameState,
  unit: GameUnit,
): OffsetCoord[] {
  if (!unit.isCaravan || unit.faction === 'creep') return [];
  const origin = unit.caravanOrigin ?? unit.position;
  const targets: OffsetCoord[] = getCaravanRouteTargets(state, unit).map(
    (t) => t.castleCoord,
  );
  const actorRace = FACTION_PRESETS[state.factions[unit.faction]]?.raceId ?? unit.race;

  for (const camp of getMercCampCoords(state.map)) {
    if (hexDistance(origin, camp) < CARAVAN_MIN_ROUTE_DISTANCE) continue;
    const campOwner = getMercCampOwner(state, camp);
    if (campOwner === undefined) {
      if (getMercHatred(state, unit.faction) < 60) {
        targets.push(camp);
      }
    } else if (campOwner === unit.faction) {
      targets.push(camp);
    } else {
      const targetRace = FACTION_PRESETS[state.factions[campOwner]]?.raceId;
      if (
        targetRace &&
        getRacialFriendliness(actorRace, targetRace, state.racialHatred) >= 0
      ) {
        targets.push(camp);
      }
    }
  }

  for (const nest of state.nests ?? []) {
    if (!nest.alive || nest.nestKind === 'raid') continue;
    if (!isSapientWildFamily(nest.family)) continue;
    if (hexDistance(origin, nest.center) < CARAVAN_MIN_ROUTE_DISTANCE) continue;
    if (getNestPactCooldownRemaining(state, nest.id, unit.faction) > 0) continue;
    targets.push(nest.center);
  }

  return targets;
}

function pickBestMoveTowardTargets(
  state: GameState,
  unit: GameUnit,
  candidatePositions: readonly OffsetCoord[],
  targets: readonly OffsetCoord[],
  desiredDist = 1,
): AiAction {
  let bestPos = unit.position;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const pos of candidatePositions) {
    let minDist = Number.POSITIVE_INFINITY;
    for (const t of targets) {
      const d = hexDistance(pos, t);
      if (d < minDist) minDist = d;
    }
    if (desiredDist >= 1 && minDist === 0) {
      continue;
    }
    const def = getUnitTerrainDefense(state.map, pos, unit.race, unit.affinityRaces);
    const arrivalBonus = minDist <= desiredDist ? 40 : 0;
    const score = arrivalBonus - minDist * 10 + def * 0.1;
    if (score > bestScore) {
      bestScore = score;
      bestPos = pos;
    }
  }
  if (hexEquals(bestPos, unit.position)) {
    return { kind: 'wait', unitId: unit.id, score: 10 };
  }
  return { kind: 'move', unitId: unit.id, moveTo: bestPos, score: 65 };
}

export type AiAction =
  | {
      readonly kind: 'move_and_attack';
      readonly unitId: string;
      readonly moveTo: OffsetCoord;
      readonly targetId: string;
      readonly weaponId: string;
      readonly score: number;
    }
  | {
      readonly kind: 'move_and_siege';
      readonly unitId: string;
      readonly moveTo: OffsetCoord;
      readonly targetCoord: OffsetCoord;
      readonly score: number;
    }
  | {
      readonly kind: 'move';
      readonly unitId: string;
      readonly moveTo: OffsetCoord;
      readonly score: number;
    }
  | {
      readonly kind: 'recruit';
      readonly unitId: string;
      readonly templateId: string;
      readonly castleCoord: OffsetCoord;
      readonly score: number;
    }
  | {
      readonly kind: 'wait';
      readonly unitId: string;
      readonly score: number;
    };

export interface AiStepResult {
  readonly state: GameState;
  readonly action: AiAction | null;
}

export interface AiTurnResult {
  readonly state: GameState;
  readonly actions: readonly AiAction[];
}

function getNearestEnemyDistance(
  pos: OffsetCoord,
  enemies: readonly GameUnit[],
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const d = hexDistance(pos, enemy.position);
    if (d < best) {
      best = d;
    }
  }
  return best;
}

function scoreAttackCandidate(
  state: GameState,
  attacker: GameUnit,
  dest: OffsetCoord,
  defender: GameUnit,
  weaponId: string,
): number {
  const weapon =
    attacker.weapons.find((w) => w.id === weaponId) ?? attacker.weapons[0];
  const atkTerrain = getTerrainAt(state.map, dest) ?? TERRAINS.grassland;
  const atkDefense = getUnitTerrainDefense(
    state.map,
    dest,
    attacker.race,
    attacker.affinityRaces,
  );
  const defDefense = getUnitTerrainDefense(
    state.map,
    defender.position,
    defender.race,
    defender.affinityRaces,
  );

  const attackerLeadershipBonus = getLeadershipBonus(
    attacker,
    dest,
    state.units,
  );
  const defenderLeadershipBonus = getLeadershipBonus(
    defender,
    defender.position,
    state.units,
  );
  const attackerAffinityBonus = getHybridAffinityBonus(
    attacker,
    dest,
    state.units,
  );
  const defenderAffinityBonus = getHybridAffinityBonus(
    defender,
    defender.position,
    state.units,
  );
  const attackerSwarmBonus = getSwarmBonus(attacker, dest, state.units);
  const defenderSwarmBonus = getSwarmBonus(
    defender,
    defender.position,
    state.units,
  );
  const attackerShrineBonus = getShrineBonus(state.map, dest);
  const defenderShrineBonus = getShrineBonus(state.map, defender.position);
  const attackerMercHatredBonus = getMercenaryUnitCombatHatredBonus(
    state,
    attacker,
    defender,
  );
  const defenderMercHatredBonus = getMercenaryUnitCombatHatredBonus(
    state,
    defender,
    attacker,
  );

  const racialMods = getUnitRacialCombatModifiers(
    state,
    { ...attacker, position: dest },
    defender,
    weapon,
  );
  const pred = predictCombat({
    attacker,
    defender,
    attackerWeapon: weapon,
    attackerDefense: Math.min(80, atkDefense + racialMods.attackerTerrainDefenseBonus),
    defenderDefense: Math.min(80, defDefense + racialMods.defenderTerrainDefenseBonus),
    timeOfDay: state.timeOfDay,
    attackerLeadershipBonus,
    defenderLeadershipBonus,
    attackerAffinityBonus,
    defenderAffinityBonus,
    attackerSwarmBonus,
    defenderSwarmBonus,
    attackerShrineBonus,
    defenderShrineBonus,
    attackerMercHatredBonus,
    defenderMercHatredBonus,
    attackerRacialOffenseBonus: racialMods.attackerOffenseBonus,
    defenderRacialOffenseBonus: racialMods.defenderOffenseBonus,
    attackerRacialDefenseBonus: racialMods.attackerDefenseBonus,
    defenderRacialDefenseBonus: racialMods.defenderDefenseBonus,
    attackerHitChanceBonus: racialMods.attackerHitChanceBonus,
    defenderHitChanceBonus: racialMods.defenderHitChanceBonus,
    attackerInflictsSlowOverride: racialMods.attackerInflictsSlowOverride,
    defenderImmuneToSlow: racialMods.defenderImmuneToSlow,
    defenderImmuneToPoison: racialMods.defenderImmuneToPoison,
    attackerImmuneToSlow: racialMods.attackerImmuneToSlow,
    attackerImmuneToPoison: racialMods.attackerImmuneToPoison,
  });

  const weights = getAiWeights(state);
  const expectedDamageScore =
    pred.attacker.expectedEffectiveDamage * 3.0 * weights.damageWeight;
  const escortCautionPenalty =
    defender.isCaravan && (defender.escorts?.length ?? 0) > 0
      ? -defender.escorts!.length * 10 * weights.retaliationWeight
      : 0;
  const retaliationPenalty =
    -pred.defender.expectedEffectiveDamage * 2.2 * weights.retaliationWeight +
    escortCautionPenalty;
  const killBonus = pred.attacker.killChance * 1.25 * weights.killFocusWeight;
  const deathPenalty = -pred.defender.killChance * 1.7 * weights.retaliationWeight;
  const noRetaliationBonus = pred.defender.canStrike ? 0 : 18;
  const slowBonus =
    !defender.slowed && weapon.specials?.includes('slow')
      ? pred.attacker.hitChance * 0.14
      : 0;
  const drainBonus =
    weapon.specials?.includes('drain') && attacker.hp < attacker.maxHp
      ? Math.min(
          attacker.maxHp - attacker.hp,
          pred.attacker.expectedEffectiveDamage * 0.5,
        ) * 1.4
      : 0;
  const lowHpTargetBonus =
    ((defender.maxHp - defender.hp) / Math.max(1, defender.maxHp)) *
    25 *
    weights.lowHpTargetWeight;
  const highThreatTargetBonus = isHighThreatTarget(defender)
    ? weights.highThreatBonus
    : 0;
  const nestClearTargetBonus =
    defender.faction === 'creep' && defender.nestId
      ? weights.nestClearBonus * (defender.isElite ? 1.25 : 0.85)
      : 0;
  const terrainBonus = atkDefense * 0.25;

  const destKey = hexKey(dest);
  const existingVillageOwner = state.villageOwners[destKey];
  const canTakeVillage =
    !existingVillageOwner ||
    canHostileAttackFaction(state, attacker.faction, existingVillageOwner);
  const capturesVillage =
    (atkTerrain.id === 'village' || atkTerrain.id === 'town') && canTakeVillage;
  const villageBonus = capturesVillage
    ? (atkTerrain.id === 'town' ? 45 : 35) * weights.outerSettlementWeight
    : 0;

  // 種族友好度加成（-100 不可調和世仇最優先集火 -> +45 分；0 休戰 -> 0 分）
  const friendliness = getEffectiveUnitFriendliness(attacker, defender, state.racialHatred);
  const hostilityBonus = (-friendliness - 25) * 0.45;
  // 龍騎兵世仇啟動後：龍族血脈與龍騎兵互為最高優先級集火目標
  const dragonFeudBonus = isDragonFeudHostilePair(state, attacker, defender) ? 95 : 0;

  return (
    20 +
    expectedDamageScore +
    retaliationPenalty +
    killBonus +
    deathPenalty +
    noRetaliationBonus +
    slowBonus +
    drainBonus +
    lowHpTargetBonus +
    highThreatTargetBonus +
    nestClearTargetBonus +
    terrainBonus +
    villageBonus +
    hostilityBonus +
    dragonFeudBonus
  );
}

function scoreMoveCandidate(
  state: GameState,
  unit: GameUnit,
  dest: OffsetCoord,
  enemies: readonly GameUnit[],
): number {
  const weights = getAiWeights(state);
  const terrain = getTerrainAt(state.map, dest) ?? TERRAINS.grassland;
  const destKey = hexKey(dest);
  const isSamePos = hexEquals(dest, unit.position);
  const hpRatio = unit.hp / Math.max(1, unit.maxHp);

  let score = 0;

  // 1. Strongly value capturing unowned / hostile enemy villages, towns, and mercenary camps (never steal from friendly/neutral/treaty allies)
  const existingOwner = state.villageOwners[destKey];
  const isAlliedOwner =
    existingOwner !== undefined &&
    existingOwner !== unit.faction &&
    !canHostileAttackFaction(state, unit.faction, existingOwner);
  const capturesSettlement =
    (terrain.id === 'village' || terrain.id === 'town') &&
    existingOwner !== unit.faction &&
    !isAlliedOwner;
  if (capturesSettlement) {
    let baseCap = (terrain.id === 'town' ? 72 : 58) * weights.outerSettlementWeight;
    if (weights.outerSettlementDistBonus > 0 && unit.faction !== 'creep') {
      const ownCastles = getOwnCastleCoordsForSide(state, unit.faction);
      if (ownCastles.length > 0) {
        const minHomeDist = ownCastles.reduce(
          (m, c) => Math.min(m, hexDistance(dest, c)),
          Number.POSITIVE_INFINITY,
        );
        if (minHomeDist >= 5) {
          baseCap += weights.outerSettlementDistBonus;
        }
      }
    }
    score += baseCap;
  } else if (isAlliedOwner) {
    score -= 40;
  }

  if (terrain.id === 'merc-camp') {
    const campOwner = state.mercCampOwners?.[destKey];
    const isProtectedNeutralCamp =
      campOwner === undefined && hasMercNonAggressionTreaty(state, unit.faction);
    const isAlliedCamp =
      isProtectedNeutralCamp ||
      (campOwner !== undefined &&
        campOwner !== unit.faction &&
        !canHostileAttackFaction(state, unit.faction, campOwner));
    if (campOwner !== unit.faction && !isAlliedCamp) {
      score += 66 * weights.outerSettlementWeight;
    } else if (isAlliedCamp) {
      score -= 40;
    }
  }

  // 2. Low-HP units prioritize retreating onto healing terrain (village / castle)
  if (hpRatio <= 0.45 && terrain.healAmount > 0) {
    score += 65 + (1 - hpRatio) * 30;
  } else if (hpRatio < 0.75 && terrain.healAmount > 0) {
    score += 18;
  }

  // 3. Advance toward nearest enemy (unless critically wounded and already healing)
  // 龍騎兵世仇啟動後：AI 龍族血脈優先朝場上龍騎兵集結逼近（不蓋過貼身攻擊得分）
  if (isDragonRiderFeudActive(state) && hasDragonBloodline(unit)) {
    const dragonRiders = enemies.filter((e) => isDragonRiderUnit(e));
    if (dragonRiders.length > 0) {
      const minRiderDist = getNearestEnemyDistance(dest, dragonRiders);
      if (Number.isFinite(minRiderDist)) {
        score += Math.max(0, 14 - minRiderDist) * 2.2;
      }
    }
  }
  const minDist = getNearestEnemyDistance(dest, enemies);
  if (Number.isFinite(minDist)) {
    if (hpRatio <= 0.4 && terrain.healAmount > 0) {
      // Wounded unit on healing tile prefers distance from danger
      score += Math.min(6, minDist) * 2.5;
    } else {
      score += Math.max(0, 14 - minDist) * 2.6;
    }
  }

  // 4. Favor higher-defense terrain (accounting for racial & hybrid affinity)
  const effectiveDefense = getUnitTerrainDefense(
    state.map,
    dest,
    unit.race,
    unit.affinityRaces,
  );
  score += effectiveDefense * 0.18;

  // 5. Small nudge to avoid idling when not healing
  if (isSamePos && terrain.healAmount === 0) {
    score -= 2;
  }

  return score;
}

/**
 * Evaluate all legal moves and attack combinations for a single unit
 * and return the highest-scoring action.
 */
export function chooseBestUnitAction(
  state: GameState,
  unitId: string,
): AiAction | null {
  if (state.winner !== null) {
    return null;
  }

  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || unit.faction !== state.activeFaction || unit.hasAttacked) {
    return null;
  }

  const weights = getAiWeights(state);
  const reachResult = computeReachableForUnit(state, unit);
  const candidatePositions: OffsetCoord[] = [
    unit.position,
    ...Array.from(reachResult.reachable.values()).map((n) => n.coord),
  ];

  // 外交使者專屬尋路：優先前往外交／戰俘任務目標主堡或可締約之同族野巢，不參與前線戰鬥或攻城
  if (unit.isEnvoy) {
    if (unit.envoyMission) {
      const targetCastles = getOwnCastleCoordsForSide(
        state,
        unit.envoyMission.targetSide,
      );
      if (targetCastles.length > 0) {
        return pickBestMoveTowardTargets(
          state,
          unit,
          candidatePositions,
          targetCastles,
          1,
        );
      }
    }
    if (weights.enableProactiveDiplomacyAndPrisoners) {
      const kinNests = (state.nests ?? []).filter(
        (n) =>
          n.alive &&
          n.nestKind !== 'raid' &&
          (n.family === 'troll' || n.family === 'ogre') &&
          canSideKinDiplomacyWithNest(state, unit.faction as GameState['activeFaction'], n) &&
          !hasNestKinPact(state, n.id, unit.faction as GameState['activeFaction']) &&
          getNestPactCooldownRemaining(state, n.id, unit.faction as GameState['activeFaction']) === 0,
      );
      if (kinNests.length > 0) {
        return pickBestMoveTowardTargets(
          state,
          unit,
          candidatePositions,
          kinNests.map((n) => n.center),
          2,
        );
      }
    }
    return { kind: 'wait', unitId: unit.id, score: 0 };
  }

  // 商隊專屬尋路：優先前往可貿易城堡／中立或友好傭兵營／智慧種族巢穴
  if (unit.isCaravan) {
    const tradeTargets = getCaravanDestinationCoords(state, unit);
    if (tradeTargets.length > 0) {
      return pickBestMoveTowardTargets(
        state,
        unit,
        candidatePositions,
        tradeTargets,
        1,
      );
    }
  }

  const attackerFactionRace =
    FACTION_PRESETS[state.factions[unit.faction]]?.raceId ?? unit.race;
  const enemies = state.units.filter((u) => {
    if (u.faction === unit.faction || u.hp <= 0) return false;
    if (!isUnitVisibleToSides(state, u, [state.activeFaction])) return false;
    if (!canAttackerReachTargetAltitude(unit, u)) return false;
    if (isEnvoyProtectedFromAttacker(state, unit.faction, u, unit)) return false;
    // 龍騎兵世仇啟動後：全圖 AI 龍族血脈結盟（互不攻擊），並將龍騎兵視為最高優先級世仇目標（覆蓋一般友好／條約）
    if (isDragonBloodlineAlliedPair(state, unit, u)) {
      return false;
    }
    if (isDragonFeudHostilePair(state, unit, u)) {
      return true;
    }
    if (u.faction === 'creep') {
      if (u.homeMercCamp && hasMercNonAggressionTreaty(state, unit.faction)) {
        return false;
      }
      if (u.nestId && !canNestAttackFaction(state, u.nestId, unit.faction)) {
        return false;
      }
      return canAiAttackTarget(attackerFactionRace, u.race, state.racialHatred);
    }
    return canHostileAttackFaction(state, unit.faction, u.faction);
  });
  if (enemies.length === 0) {
    return { kind: 'wait', unitId: unit.id, score: 0 };
  }

  let bestAction: AiAction = {
    kind: 'wait',
    unitId: unit.id,
    score: scoreMoveCandidate(state, unit, unit.position, enemies),
  };

  for (const dest of candidatePositions) {
    // Evaluate pure move (skip start position since wait already represents staying)
    if (!hexEquals(dest, unit.position)) {
      const moveScore = scoreMoveCandidate(state, unit, dest, enemies);
      if (moveScore > bestAction.score) {
        bestAction = {
          kind: 'move',
          unitId: unit.id,
          moveTo: dest,
          score: moveScore,
        };
      }
    }

    // Evaluate sieging any adjacent hostile fortified building (skip friendly/neutral/treaty buildings)
    for (const nb of getNeighbors(dest, state.map)) {
      if (!isSiegeableBuilding(state, nb, unit.faction, unit)) {
        continue;
      }
      const bOwner = getBuildingOwner(state, nb);
      if (bOwner !== undefined && !canHostileAttackFaction(state, unit.faction, bOwner)) {
        continue;
      }
      const nbTerrain = getTerrainAt(state.map, nb);
      const hpLeft = getBuildingHp(state, nb);
      const baseSiegeScore =
        (nbTerrain?.id === 'castle'
          ? 58
          : nbTerrain?.id === 'town'
            ? 54
            : nbTerrain?.id === 'merc-camp'
              ? 52
              : 48) * weights.siegeWeight;
      const finishBonus = hpLeft <= 20 ? 14 : 0;
      const siegeScore = baseSiegeScore + finishBonus;
      if (siegeScore > bestAction.score) {
        bestAction = {
          kind: 'move_and_siege',
          unitId: unit.id,
          moveTo: dest,
          targetCoord: nb,
          score: siegeScore,
        };
      }
    }

    // Evaluate attacks against any enemy adjacent to `dest`
    for (const enemy of enemies) {
      if (hexDistance(dest, enemy.position) !== 1) {
        continue;
      }
      for (const weapon of unit.weapons) {
        const atkScore = scoreAttackCandidate(
          state,
          unit,
          dest,
          enemy,
          weapon.id,
        );
        if (atkScore > bestAction.score) {
          bestAction = {
            kind: 'move_and_attack',
            unitId: unit.id,
            moveTo: dest,
            targetId: enemy.id,
            weaponId: weapon.id,
            score: atkScore,
          };
        }
      }
    }
  }

  return bestAction;
}

/**
 * Choose the best Lv2 advancement option for an AI-controlled unit based on current army needs.
 */
export function chooseBestAdvancement(
  state: GameState,
  unit: GameUnit,
  options: readonly string[],
): string {
  const allies = state.units.filter((u) => u.faction === unit.faction && u.id !== unit.id);
  const hasLeader = allies.some((u) => u.abilities?.includes('leadership'));
  const hasHealer = allies.some((u) =>
    u.abilities?.some(
      (ab) =>
        ab === 'heals' ||
        ab === 'heals-8' ||
        ab === 'heal-single' ||
        ab === 'heal-single-plus' ||
        ab === 'cures',
    ),
  );
  const lowLevelAllies = allies.filter((u) => u.level <= 1).length;

  let bestId = options[0];
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const optionId of options) {
    const tpl = UNIT_TEMPLATES[optionId];
    if (!tpl) continue;
    let score = tpl.maxHp * 0.8 + tpl.maxMoves * 3;

    const maxWeaponPower = Math.max(
      ...tpl.weapons.map((w) => w.damage * w.strikes),
    );
    score += maxWeaponPower * 1.4;

    if (tpl.abilities?.includes('leadership') && !hasLeader && lowLevelAllies >= 2) {
      score += 22;
    }
    if (
      tpl.abilities?.some(
        (ab) =>
          ab === 'heals-8' ||
          ab === 'heals' ||
          ab === 'heal-single-plus' ||
          ab === 'heal-single',
      ) &&
      !hasHealer
    ) {
      score += 20;
    }
    if (tpl.abilities?.includes('skirmisher')) {
      score += 10;
    }
    if (tpl.weapons.some((w) => w.specials?.includes('magical') || w.specials?.includes('marksman'))) {
      score += 8;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = optionId;
    }
  }

  return bestId;
}

function tryExecuteCaravanImmediateAction(
  state: GameState,
  caravan: GameUnit,
): AiStepResult | null {
  if (!caravan.isCaravan || caravan.hasAttacked || caravan.hp <= 0) {
    return null;
  }
  const weights = getAiWeights(state);
  const allOpts = getCaravanTradeOptions(state, caravan);
  const tradeOpts = allOpts.filter((o) => o.canTrade);
  if (tradeOpts.length > 0) {
    const bestOpt = [...tradeOpts].sort((a, b) => b.goldEarned - a.goldEarned)[0];
    const tradeRes = tradeWithCastle(state, caravan.id, bestOpt.targetCastleCoord);
    if (tradeRes.traded) {
      return {
        state: tradeRes.state,
        action: { kind: 'wait', unitId: caravan.id, score: 130 },
      };
    }
  }
  if (weights.enableProactiveDiplomacyAndPrisoners) {
    const mediateOpts = allOpts.filter((o) => o.canMediate);
    if (
      mediateOpts.length > 0 &&
      state.gold[state.activeFaction] >=
        mediateOpts[0].mediationCost + weights.diplomacyGoldBuffer
    ) {
      const medRes = mediateWithCastle(
        state,
        caravan.id,
        mediateOpts[0].targetCastleCoord,
      );
      if (medRes.mediated) {
        return {
          state: medRes.state,
          action: { kind: 'wait', unitId: caravan.id, score: 115 },
        };
      }
    }
  }
  return null;
}

function tryExecuteEnvoyImmediateAction(
  state: GameState,
  envoy: GameUnit,
): AiStepResult | null {
  if (
    !envoy.isEnvoy ||
    envoy.faction !== state.activeFaction ||
    envoy.hp <= 0 ||
    envoy.hasAttacked
  ) {
    return null;
  }
  const side = state.activeFaction;
  const weights = getAiWeights(state);

  // 1. 若攜帶戰俘外交任務且已抵達目標主堡旁，立即呈遞國書完成任務
  if (envoy.envoyMission) {
    if (canCompleteEnvoyMission(state, envoy)) {
      const res = completeEnvoyMission(state, envoy.id);
      if (res.ok) {
        return {
          state: res.state,
          action: { kind: 'wait', unitId: envoy.id, score: 135 },
        };
      }
    }
    return null;
  }

  // 2. 標準／困難難度下，常駐外交使者主動締結友好勢力條約、中立傭兵條約與單巢同族契約
  if (!weights.enableProactiveDiplomacyAndPrisoners) {
    return null;
  }

  const treatyOpts = getEnvoyTreatyOptions(state, envoy.id);
  const mdpTarget = treatyOpts.find((o) => o.canSignMutualDefense);
  if (mdpTarget) {
    const res = signOrCancelTreaty(
      state,
      envoy.id,
      mdpTarget.targetFaction,
      'mutual_defense',
      'sign',
    );
    if (res.ok) {
      return {
        state: res.state,
        action: { kind: 'wait', unitId: envoy.id, score: 132 },
      };
    }
  }
  const napTarget = treatyOpts.find((o) => o.canSignNonAggression);
  if (napTarget) {
    const res = signOrCancelTreaty(
      state,
      envoy.id,
      napTarget.targetFaction,
      'non_aggression',
      'sign',
    );
    if (res.ok) {
      return {
        state: res.state,
        action: { kind: 'wait', unitId: envoy.id, score: 128 },
      };
    }
  }

  const mercOpt = getEnvoyMercTreatyOption(state, envoy.id);
  if (mercOpt?.canSignMutualDefense) {
    const res = signOrCancelMercTreaty(state, envoy.id, 'mutual_defense', 'sign');
    if (res.ok) {
      return {
        state: res.state,
        action: { kind: 'wait', unitId: envoy.id, score: 126 },
      };
    }
  }
  if (mercOpt?.canSignNonAggression) {
    const res = signOrCancelMercTreaty(state, envoy.id, 'non_aggression', 'sign');
    if (res.ok) {
      return {
        state: res.state,
        action: { kind: 'wait', unitId: envoy.id, score: 124 },
      };
    }
  }

  for (const nest of state.nests ?? []) {
    if (!nest.alive || nest.nestKind === 'raid') continue;
    const pactCheck = canSignNestKinPact(state, side, envoy.id, nest.id);
    if (
      pactCheck.ok &&
      state.gold[side] >= pactCheck.cost + weights.diplomacyGoldBuffer
    ) {
      const res = signNestKinPact(state, side, envoy.id, nest.id);
      if (res.signed) {
        return {
          state: res.state,
          action: { kind: 'wait', unitId: envoy.id, score: 125 },
        };
      }
    }
  }

  return null;
}

/**
 * Execute the single best action for one active-faction AI unit.
 */
export function stepAiUnit(
  state: GameState,
  unitId: string,
  injectedRng?: Rng,
): AiStepResult {
  const actingUnit = state.units.find((u) => u.id === unitId);
  if (actingUnit && actingUnit.faction === state.activeFaction && !actingUnit.hasAttacked) {
    // 1. 外交使者優先執行任務呈遞、條約締結或單巢契約
    if (actingUnit.isEnvoy) {
      const envoyImmediate = tryExecuteEnvoyImmediateAction(state, actingUnit);
      if (envoyImmediate) {
        return envoyImmediate;
      }
    }
    // 2. AI 科多獸商隊若已在可貿易城堡／傭兵營／智慧巢穴旁，直接完成貿易或協調
    if (actingUnit.isCaravan) {
      const caravanImmediate = tryExecuteCaravanImmediateAction(state, actingUnit);
      if (caravanImmediate) {
        return caravanImmediate;
      }
    }
    // 3. AI 食人魔或雷克薩若緊鄰可招降的「森林巨魔狂戰士」，優先直接招降入隊！
    const subjugatable = state.units.find((u) =>
      canSubjugateCreep(state, actingUnit, u),
    );
    if (subjugatable) {
      const subRes = subjugateCreep(state, actingUnit.id, subjugatable.id);
      if (subRes.subjugated) {
        return {
          state: subRes.state,
          action: { kind: 'wait', unitId: actingUnit.id, score: 120 },
        };
      }
    }
  }

  const action = chooseBestUnitAction(state, unitId);
  if (!action || action.kind === 'wait' || action.kind === 'recruit') {
    return { state, action };
  }

  let nextState = state;
  const unit = nextState.units.find((u) => u.id === unitId);
  if (!unit) {
    return { state, action: null };
  }

  if (!hexEquals(action.moveTo, unit.position)) {
    const moved = moveUnit(nextState, unitId, action.moveTo);
    if (moved.moved) {
      nextState = moved.state;
    }
  }

  // 移動後優先評估施放不耗普攻之種族主動技（牛頭人戰爭踐踏、食人妖巫毒詛咒、各族 T3 主動技）
  if (nextState.winner === null) {
    nextState = tryCastAiRacialActiveSkill(nextState, unitId);
  }

  // 移動抵達後立即檢查商隊貿易與使者外交／戰俘任務完成
  if (action.kind === 'move' && nextState.winner === null) {
    const movedUnit = nextState.units.find((u) => u.id === unitId);
    if (movedUnit && movedUnit.hp > 0 && !movedUnit.hasAttacked) {
      if (movedUnit.isEnvoy) {
        const postEnvoy = tryExecuteEnvoyImmediateAction(nextState, movedUnit);
        if (postEnvoy) {
          return { state: postEnvoy.state, action };
        }
      } else if (movedUnit.isCaravan) {
        const postCaravan = tryExecuteCaravanImmediateAction(nextState, movedUnit);
        if (postCaravan) {
          return { state: postCaravan.state, action };
        }
      }
    }
  }

  if (action.kind === 'move_and_siege' && nextState.winner === null) {
    const sieged = attackBuilding(
      nextState,
      unitId,
      action.targetCoord,
      undefined,
      injectedRng,
    );
    nextState = sieged.state;
  } else if (action.kind === 'move_and_attack' && nextState.winner === null) {
    // 若先前種族主動技已先擊殺該目標，則略過重複普攻
    const targetStillAlive = nextState.units.some(
      (u) => u.id === action.targetId && u.hp > 0,
    );
    if (targetStillAlive) {
      const attacked = attackUnit(
        nextState,
        unitId,
        action.targetId,
        action.weaponId,
        injectedRng,
      );
      nextState = attacked.state;
    }
  }

  if (
    (action.kind === 'move_and_attack' || action.kind === 'move_and_siege') &&
    nextState.winner === null
  ) {
    // Auto-resolve advancement if the acting AI side unit leveled up
    while (
      nextState.pendingAdvancement &&
      nextState.pendingAdvancement.faction === unit.faction
    ) {
      const pending = nextState.pendingAdvancement;
      const promoting = nextState.units.find((u) => u.id === pending.unitId);
      if (!promoting) break;
      const chosen = chooseBestAdvancement(nextState, promoting, pending.options);
      const advanced = advanceUnit(nextState, pending.unitId, chosen, {
        autoResolveAwakening: true,
      });
      if (advanced === nextState) break;
      nextState = advanced;
    }
  }

  return { state: nextState, action };
}

/**
 * Recruit one unit for the active AI faction if it owns an empty castle hex
 * and has enough gold. Picks whichever core class it currently has the fewest of.
 */
export function stepAiRecruit(state: GameState): AiStepResult {
  if (state.winner !== null) {
    return { state, action: null };
  }

  const faction = state.activeFaction;
  const emptyCastles = getRecruitableCastleHexes(state, faction);
  if (emptyCastles.length === 0) {
    return { state, action: null };
  }

  const gold = state.gold[faction];
  const factionRaceId = FACTION_PRESETS[state.factions[faction]].raceId;

  const recruitIds = getRecruitableUnitIds(state, faction);
  const affordable = recruitIds.filter((id) => {
    const tpl = UNIT_TEMPLATES[id];
    if (!tpl) return false;
    if (tpl.isEnvoy) return false;
    if (tpl.isHero && !canRecruitHero(state, faction, id).allowed) {
      return false;
    }
    return (
      getEffectiveRecruitCost(id, factionRaceId) <= gold &&
      canRecruitUnitByPopulation(state, faction, tpl)
    );
  });
  if (affordable.length === 0) {
    // 若因人口已滿或不足無法招募，優先嘗試用金幣升級現有建築（城堡／村莊／城鎮）以提升人口上限
    if (getSidePopulationUsed(state, faction) >= getSidePopulationCap(state, faction)) {
      const buildingCoords: OffsetCoord[] = [];
      for (const [key, owner] of Object.entries(state.castleOwners)) {
        if (owner === faction) {
          const [c, r] = key.split(',');
          buildingCoords.push({ col: Number(c), row: Number(r) });
        }
      }
      for (const [key, owner] of Object.entries(state.villageOwners)) {
        if (owner === faction) {
          const [c, r] = key.split(',');
          buildingCoords.push({ col: Number(c), row: Number(r) });
        }
      }
      for (const coord of buildingCoords) {
        const upg = getBuildingUpgradeInfo(state, coord, faction);
        if (upg && gold >= upg.cost) {
          const res = upgradeBuilding(state, coord);
          if (res.upgraded) {
            return { state: res.state, action: null };
          }
        }
      }
    }
    return { state, action: null };
  }

  // Pick the affordable unit type with the lowest current count (preferring lower pop cost when tight)
  const remainingPop = Math.max(
    0,
    getSidePopulationCap(state, faction) - getSidePopulationUsed(state, faction),
  );
  const counts = new Map<string, number>();
  for (const u of state.units) {
    if (u.faction === faction) {
      counts.set(u.typeId, (counts.get(u.typeId) ?? 0) + 1);
    }
  }
  const weights = getAiWeights(state);
  const chosenType = [...affordable].sort((a, b) => {
    const aTpl = UNIT_TEMPLATES[a];
    const bTpl = UNIT_TEMPLATES[b];
    const aPopPenalty =
      remainingPop <= 2 ? getUnitPopulationCost(aTpl) * 0.25 : 0;
    const bPopPenalty =
      remainingPop <= 2 ? getUnitPopulationCost(bTpl) * 0.25 : 0;
    // 依 AI 智慧權重控制早期共用／混血英雄招募節奏（始終受三軌英雄配額限制）
    const extraHeroPenalty =
      state.turn <= weights.earlyExtraHeroTurns
        ? weights.earlyExtraHeroPenalty
        : weights.lateExtraHeroPenalty;
    const aExtraPenalty = isExtraHeroType(aTpl) ? extraHeroPenalty : 0;
    const bExtraPenalty = isExtraHeroType(bTpl) ? extraHeroPenalty : 0;
    const aPriority =
      !isExtraHeroType(aTpl) && hasParentRaceAffinity(aTpl, factionRaceId) ? -0.5 : 0;
    const bPriority =
      !isExtraHeroType(bTpl) && hasParentRaceAffinity(bTpl, factionRaceId) ? -0.5 : 0;
    return (
      (counts.get(a) ?? 0) + aPriority + aExtraPenalty + aPopPenalty -
      ((counts.get(b) ?? 0) + bPriority + bExtraPenalty + bPopPenalty)
    );
  })[0];

  // Pick the empty castle hex closest to hostile enemies
  const enemies = state.units.filter(
    (u) =>
      u.faction !== faction &&
      u.hp > 0 &&
      (u.faction === 'creep' || canHostileAttackFaction(state, faction, u.faction)),
  );
  const castleCoord =
    enemies.length > 0
      ? [...emptyCastles].sort(
          (a, b) =>
            getNearestEnemyDistance(a, enemies) -
            getNearestEnemyDistance(b, enemies),
        )[0]
      : emptyCastles[0];

  const res = recruitUnit(state, chosenType, castleCoord);
  if (!res.recruitedUnit) {
    return { state, action: null };
  }

  return {
    state: res.state,
    action: {
      kind: 'recruit',
      unitId: res.recruitedUnit.id,
      templateId: chosenType,
      castleCoord,
      score: 50,
    },
  };
}

/**
 * Execute an entire AI turn: act with every ready unit of `state.activeFaction`,
 * recruit reinforcements at empty castles if affordable, then automatically end the turn.
 */
/**
 * 若 AI 陣營有達到第 5 級且金幣足夠的單位，自動消耗金幣為其執行轉職。
 */
export function stepAiPromote(state: GameState): GameState {
  if (state.winner !== null) {
    return state;
  }
  let current = state;
  for (const unit of current.units) {
    if (!canPromoteUnit(current, unit)) {
      continue;
    }
    const options = getUnitPromotionOptions(unit);
    if (options.length === 0) continue;
    const chosen =
      options.length === 1
        ? options[0]
        : chooseBestAdvancement(current, unit, options);
    current = advanceUnit(current, unit.id, chosen, {
      autoResolveAwakening: true,
    });
  }
  return current;
}

/**
 * 若 AI 有單位駐守於中立傭兵營地旁、金幣充裕且淨收入足以負荷維持費，自動僱傭 1 支合適傭兵。
 */
export function stepAiHireMercenary(state: GameState): AiStepResult {
  if (state.winner !== null) {
    return { state, action: null };
  }
  const faction = state.activeFaction;
  const camps = getAccessibleMercCamps(state, faction);
  if (camps.length === 0) {
    return { state, action: null };
  }
  const income = getFactionIncome(state, faction);
  const gold = state.gold[faction];
  if (income.netIncome < 3) {
    return { state, action: null };
  }

  const hatred = getMercHatred(state, faction);
  for (const camp of camps) {
    const spawns = getMercCampSpawnHexes(state, camp);
    if (spawns.length === 0) continue;
    const isOwned = getMercCampOwner(state, camp) === faction;

    const campHireableIds = getMercCampHireableTemplateIds(state, camp);
    const candidates = campHireableIds.map((id) => UNIT_TEMPLATES[id]).filter(
      (tpl) =>
        Boolean(tpl) &&
        getEffectiveMercenaryCost(tpl.typeId, isOwned, hatred) <= gold &&
        income.netIncome - (tpl.upkeepPerTurn ?? 0) >= 2 &&
        canRecruitUnitByPopulation(state, faction, tpl),
    );
    if (candidates.length === 0) continue;

    // Pick highest-value affordable mercenary that stays sustainably within upkeep budget
    const chosen = [...candidates].sort((a, b) => b.cost - a.cost)[0];
    const res = hireMercenary(state, chosen.typeId, camp, spawns[0]);
    if (res.recruitedUnit) {
      return {
        state: res.state,
        action: {
          kind: 'recruit',
          unitId: res.recruitedUnit.id,
          templateId: chosen.typeId,
          castleCoord: res.recruitedUnit.position,
          score: 55,
        },
      };
    }
  }
  return { state, action: null };
}

/**
 * 標準（normal）與困難（hard）AI 在回合中執行的貿易、外交條約與戰俘管理決策：
 * - 戰俘：依序評估「換俘（exchange）」→「贖回己方戰俘（ransom）」→「索取贖金（demand）」→「善意歸還改善關係（goodwill）」，呼叫 dispatchEnvoy 派員執行。
 * - 外交：若存在可簽訂互不侵犯／安保條約之友好勢力、中立傭兵營或可簽單巢契約之同族野巢，招募 1 名 0 人口使者執行締約。
 * - 商隊：若場上尚無商隊且鄰近友善哥布林城堡，依既有規則委託建造科多獸商隊（不給任何資源加成）。
 */
export function stepAiDiplomacyAndEconomy(state: GameState): GameState {
  if (state.winner !== null) {
    return state;
  }
  const weights = getAiWeights(state);
  if (!weights.enableProactiveDiplomacyAndPrisoners) {
    return state;
  }

  let current = state;
  const side = current.activeFaction;
  const myRace = FACTION_PRESETS[current.factions[side]]?.raceId;

  const countActiveEnvoys = (s: GameState) =>
    s.units.filter((u) => u.faction === side && u.hp > 0 && u.isEnvoy).length;

  // 0. 城堡 Lv3 / Lv5 / Lv7 種族技能樹研發（金幣足夠時自動解鎖）
  current = stepAiRacialResearch(current);

  // 1. 戰俘外交判斷（每次回合最多派遣 1 名任務使者，避免過度消耗金幣）
  const prisoners = current.prisoners ?? [];
  if (
    prisoners.length > 0 &&
    countActiveEnvoys(current) < MAX_ACTIVE_ENVOYS_PER_SIDE
  ) {
    let prisonerHandled = false;

    const ourHeld = prisoners.filter(
      (p) => p.captorSide === side && p.originalSide !== side && !p.escortedByEnvoyId,
    );
    const ourCaptured = prisoners
      .filter(
        (p) => p.originalSide === side && p.captorSide !== side && !p.escortedByEnvoyId,
      )
      .sort(
        (a, b) =>
          b.unitSnapshot.level - a.unitSnapshot.level || b.ransomCost - a.ransomCost,
      );

    // 1a. 雙方換俘（最省金幣：僅需派遣費 10G 且需滿足對方接受門檻 >= 0.8x）
    if (
      !prisonerHandled &&
      ourHeld.length > 0 &&
      ourCaptured.length > 0 &&
      current.gold[side] >= ENVOY_DISPATCH_COST + weights.diplomacyGoldBuffer
    ) {
      for (const theirs of ourCaptured) {
        const match = ourHeld.find(
          (ours) =>
            ours.originalSide === theirs.captorSide &&
            ours.ransomCost >= theirs.ransomCost * 0.8,
        );
        if (match) {
          const res = dispatchEnvoy(current, side, {
            type: 'exchange',
            targetSide: theirs.captorSide,
            prisonerId: match.id,
            requestedPrisonerId: theirs.id,
          });
          if (res.envoy) {
            current = res.state;
            prisonerHandled = true;
            break;
          }
        }
      }
    }

    // 1b. 贖回己方被俘單位（優先高等級單位）
    if (!prisonerHandled && ourCaptured.length > 0) {
      for (const captive of ourCaptured) {
        const totalCost = ENVOY_DISPATCH_COST + captive.ransomCost;
        if (current.gold[side] >= totalCost + weights.ransomGoldBuffer) {
          const res = dispatchEnvoy(current, side, {
            type: 'ransom',
            targetSide: captive.captorSide,
            prisonerId: captive.id,
          });
          if (res.envoy) {
            current = res.state;
            prisonerHandled = true;
            break;
          }
        }
      }
    }

    // 1c. 向對方索取贖金（僅限非世仇、對方付得起且淨收益 >= 6G）
    if (
      !prisonerHandled &&
      ourHeld.length > 0 &&
      myRace &&
      current.gold[side] >= ENVOY_DISPATCH_COST + weights.diplomacyGoldBuffer
    ) {
      const sortedHeld = [...ourHeld].sort((a, b) => b.ransomCost - a.ransomCost);
      for (const captive of sortedHeld) {
        const targetRace = FACTION_PRESETS[current.factions[captive.originalSide]]?.raceId;
        if (!targetRace) continue;
        const friendliness = getRacialFriendliness(myRace, targetRace, current.racialHatred);
        const targetGold = current.gold[captive.originalSide] ?? 0;
        if (
          friendliness > -100 &&
          targetGold >= captive.ransomCost &&
          captive.ransomCost >= ENVOY_DISPATCH_COST + 6
        ) {
          const res = dispatchEnvoy(current, side, {
            type: 'demand',
            targetSide: captive.originalSide,
            prisonerId: captive.id,
          });
          if (res.envoy) {
            current = res.state;
            prisonerHandled = true;
            break;
          }
        }
      }
    }

    // 1d. 無償歸還非世仇俘虜以改善關係（爭取停戰／條約／貿易空間）
    if (
      !prisonerHandled &&
      ourHeld.length > 0 &&
      myRace &&
      current.gold[side] >= ENVOY_DISPATCH_COST + weights.goodwillGoldBuffer
    ) {
      for (const captive of ourHeld) {
        const targetRace = FACTION_PRESETS[current.factions[captive.originalSide]]?.raceId;
        if (!targetRace) continue;
        const friendliness = getRacialFriendliness(myRace, targetRace, current.racialHatred);
        if (friendliness > -100 && friendliness < NON_AGGRESSION_MIN_FRIENDLINESS) {
          const res = dispatchEnvoy(current, side, {
            type: 'goodwill',
            targetSide: captive.originalSide,
            prisonerId: captive.id,
          });
          if (res.envoy) {
            current = res.state;
            break;
          }
        }
      }
    }
  }

  // 2. 外交使者招募：若有可簽訂之友好勢力條約、中立傭兵營條約或同族單巢契約，招募 1 名常駐使者（0 人口）
  const hasGeneralEnvoy = current.units.some(
    (u) => u.faction === side && u.hp > 0 && u.isEnvoy && !u.envoyMission,
  );
  if (
    !hasGeneralEnvoy &&
    countActiveEnvoys(current) < MAX_ACTIVE_ENVOYS_PER_SIDE &&
    myRace
  ) {
    const emptyCastles = getRecruitableCastleHexes(current, side);
    const envoyCost = getEffectiveRecruitCost(ENVOY_TEMPLATE_ID, myRace);
    if (
      emptyCastles.length > 0 &&
      current.gold[side] >= envoyCost + weights.diplomacyGoldBuffer
    ) {
      let hasDiplomaticOpportunity = false;

      // 2a. 友好勢力可簽互不侵犯（>=50）或互相安保（>=100）
      for (const other of getActiveSides(current)) {
        if (other === side) continue;
        if (!current.units.some((u) => u.faction === other && u.hp > 0)) continue;
        const otherRace = FACTION_PRESETS[current.factions[other]]?.raceId;
        if (!otherRace) continue;
        const f = getRacialFriendliness(myRace, otherRace, current.racialHatred);
        if (
          (f >= MUTUAL_DEFENSE_MIN_FRIENDLINESS &&
            !hasTreaty(current, side, other, 'mutual_defense')) ||
          (f >= NON_AGGRESSION_MIN_FRIENDLINESS &&
            !hasTreaty(current, side, other, 'non_aggression'))
        ) {
          hasDiplomaticOpportunity = true;
          break;
        }
      }

      // 2b. 中立傭兵營可簽互不侵犯／安保條約
      if (!hasDiplomaticOpportunity) {
        const hasNeutralCamp = getMercCampCoords(current.map).some(
          (c) => getMercCampOwner(current, c) === undefined,
        );
        if (hasNeutralCamp) {
          const mf = getMercFriendliness(current, side);
          if (
            (mf >= MUTUAL_DEFENSE_MIN_FRIENDLINESS &&
              !hasMercTreaty(current, side, 'mutual_defense')) ||
            (mf >= NON_AGGRESSION_MIN_FRIENDLINESS &&
              !hasMercTreaty(current, side, 'non_aggression'))
          ) {
            hasDiplomaticOpportunity = true;
          }
        }
      }

      // 2c. 同族野巢（troll / ogre）可締約且金幣足夠負擔使者費 + 契約費
      if (!hasDiplomaticOpportunity) {
        for (const nest of current.nests ?? []) {
          if (!nest.alive || nest.nestKind === 'raid') continue;
          if (!canSideKinDiplomacyWithNest(current, side, nest)) continue;
          if (hasNestKinPact(current, nest.id, side)) continue;
          if (getNestPactCooldownRemaining(current, nest.id, side) > 0) continue;
          const pactCost = getNestPactCost(getNestKinAffinity(current, side, nest.id));
          if (
            current.gold[side] >=
            envoyCost + pactCost + weights.diplomacyGoldBuffer
          ) {
            hasDiplomaticOpportunity = true;
            break;
          }
        }
      }

      if (hasDiplomaticOpportunity) {
        const res = recruitUnit(current, ENVOY_TEMPLATE_ID, emptyCastles[0]);
        if (res.recruitedUnit) {
          current = res.state;
        }
      }
    }
  }

  // 3. 商隊委託：若尚無存活商隊且鄰近和平哥布林城堡，依正常規則付費委託建造商隊
  if (!current.units.some((u) => u.faction === side && u.isCaravan && u.hp > 0)) {
    const goblinCastles = getAccessibleGoblinCaravanCastles(current, side);
    if (
      goblinCastles.length > 0 &&
      goblinCastles[0].spawnHexes.length > 0 &&
      current.gold[side] >= goblinCastles[0].cost + weights.caravanGoldBuffer
    ) {
      const comm = recruitCaravanAtGoblinCastle(
        current,
        goblinCastles[0].castleCoord,
      );
      if (comm.recruitedUnit) {
        current = comm.state;
      }
    }
  }

  // 4. 商隊隨扈指派：若商隊有空位且己方常規戰鬥單位充裕（>= 3 名），將 1 名緊鄰之非英雄單位編入護航
  const combatUnits = current.units.filter(
    (u) =>
      u.faction === side &&
      u.hp > 0 &&
      !u.isHero &&
      !u.isCaravan &&
      !u.isEnvoy &&
      !u.summonerId,
  );
  if (combatUnits.length >= 3) {
    const aiCaravan = current.units.find(
      (u) =>
        u.faction === side &&
        u.hp > 0 &&
        u.isCaravan &&
        (u.escorts?.length ?? 0) < MAX_CARAVAN_ESCORTS,
    );
    if (aiCaravan) {
      const adjGuard = combatUnits.find(
        (g) => canAssignCaravanEscort(current, aiCaravan.id, g.id).ok,
      );
      if (adjGuard) {
        const assigned = assignCaravanEscort(current, aiCaravan.id, adjGuard.id);
        if (assigned.ok) {
          current = assigned.state;
        }
      }
    }
  }

  return current;
}

export function runAiTurn(
  state: GameState,
  injectedRng?: Rng,
): AiTurnResult {
  if (state.winner !== null) {
    return { state, actions: [] };
  }

  let current = stepAiPromote(state);
  current = stepAiDiplomacyAndEconomy(current);
  const aiFaction = current.activeFaction;
  const actions: AiAction[] = [];
  const actedUnitIds = new Set<string>();

  const actWithReadyUnits = () => {
    const unitOrder = current.units
      .filter(
        (u) =>
          u.faction === aiFaction &&
          !u.hasAttacked &&
          !actedUnitIds.has(u.id),
      )
      .map((u) => u.id);

    for (const unitId of unitOrder) {
      if (current.winner !== null) {
        break;
      }
      const stillAlive = current.units.some((u) => u.id === unitId);
      if (!stillAlive) {
        continue;
      }
      actedUnitIds.add(unitId);
      const step = stepAiUnit(current, unitId, injectedRng);
      current = step.state;
      if (step.action) {
        actions.push(step.action);
      }
    }
  };

  const recruitAvailable = () => {
    while (current.winner === null) {
      const recruitStep = stepAiRecruit(current);
      if (!recruitStep.action) {
        break;
      }
      current = recruitStep.state;
      actions.push(recruitStep.action);
    }
  };

  // 第 1 回合特例：AI 優先招募開局兵種，再操作剛募得的新單位與主帥英雄移動、佔點與戰鬥
  if (current.turn === 1) {
    for (let wave = 0; wave < 4 && current.winner === null; wave++) {
      const beforeCount = actions.length;
      recruitAvailable();
      if (current.winner === null) {
        const mercStep = stepAiHireMercenary(current);
        if (mercStep.action) {
          current = mercStep.state;
          actions.push(mercStep.action);
        }
      }
      actWithReadyUnits();
      if (actions.length === beforeCount) {
        break;
      }
    }
  } else {
    actWithReadyUnits();

    // Hire at accessible neutral mercenary camps when economy is healthy
    if (current.winner === null) {
      const mercStep = stepAiHireMercenary(current);
      if (mercStep.action) {
        current = mercStep.state;
        actions.push(mercStep.action);
      }
    }
  }

  // Recruit at empty castles while AI has gold & free slots
  if (current.turn !== 1) {
    current = stepAiRacialResearch(current);
    recruitAvailable();
  }

  if (current.winner === null) {
    current = endTurn(current);
  }

  return { state: current, actions };
}

/**
 * AI 自動研發已達城堡等級門檻（Lv3 / Lv5 / Lv7）且金幣足夠的種族科技。
 */
export function stepAiRacialResearch(state: GameState): GameState {
  if (state.winner !== null) return state;
  let current = state;
  const side = current.activeFaction;
  const preset = FACTION_PRESETS[current.factions[side]];
  const tree = getRacialTechTreeForRace(preset.raceId);
  if (!tree) return current;

  for (const tier of tree.tiers) {
    const check = canResearchRacialTech(current, side, tier.id);
    if (check.ok) {
      const res = researchRacialTech(current, tier.id);
      if (res.researched) {
        current = res.state;
      }
    }
  }
  return current;
}

/**
 * AI 單位在移動後評估施放不消耗普通攻擊的種族主動技（嚴格遵守敵對／免戰規則）。
 */
function tryCastAiRacialActiveSkill(state: GameState, unitId: string): GameState {
  const unit = state.units.find((u) => u.id === unitId && u.hp > 0);
  if (!unit || unit.faction !== state.activeFaction) return state;
  const skills = getUnitAvailableRacialActiveSkills(state, unit).filter((s) => s.canCast);
  if (skills.length === 0) return state;

  let current = state;
  for (const sk of skills) {
    const activeUnit = current.units.find((u) => u.id === unitId && u.hp > 0);
    if (!activeUnit) break;
    const faction = current.activeFaction;
    const hostilesNear = (maxDist: number) =>
      current.units.filter(
        (t) =>
          hexDistance(activeUnit.position, t.position) >= 1 &&
          hexDistance(activeUnit.position, t.position) <= maxDist &&
          isRacialSkillHostileTarget(current, faction, t, activeUnit),
      );

    let shouldCast = false;
    let targetCoord: OffsetCoord | undefined;

    if (sk.skillId === 'tauren-war-stomp') {
      const radius = sk.tech.tier >= 3 ? 2 : 1;
      shouldCast = hostilesNear(radius).length > 0;
    } else if (sk.skillId === 'troll-voodoo-curse') {
      const targets = hostilesNear(2);
      if (targets.length > 0) {
        // 優先瞄準周圍敵軍最密集者
        const best = [...targets].sort((a, b) => {
          const countA = targets.filter((o) => hexDistance(a.position, o.position) <= 1).length;
          const countB = targets.filter((o) => hexDistance(b.position, o.position) <= 1).length;
          return countB - countA;
        })[0];
        targetCoord = best.position;
        shouldCast = true;
      }
    } else if (sk.skillId === 'elf-starfall-volley') {
      shouldCast = hostilesNear(2).length > 0;
    } else if (sk.skillId === 'pandaren-storm-earth-fire') {
      shouldCast = hostilesNear(1).length > 0 || activeUnit.hp <= activeUnit.maxHp * 0.6;
    } else if (sk.skillId === 'draenei-astral-judgment') {
      const hurtAllies = current.units.some(
        (a) =>
          a.faction === faction &&
          a.hp > 0 &&
          a.hp < a.maxHp &&
          hexDistance(activeUnit.position, a.position) <= 2,
      );
      shouldCast = hostilesNear(1).length > 0 || hurtAllies;
    } else if (
      sk.skillId === 'human-crusade-horn' ||
      sk.skillId === 'orc-horde-fury' ||
      sk.skillId === 'worgen-bloodmoon-hunt'
    ) {
      shouldCast = hostilesNear(4).length > 0;
    } else if (sk.skillId === 'undead-raise-dead') {
      shouldCast = hostilesNear(5).length > 0;
    }

    if (shouldCast) {
      const res = castUnitRacialActiveSkill(current, unitId, sk.skillId, targetCoord);
      if (res.cast) {
        current = res.state;
      }
    }
  }
  return current;
}
