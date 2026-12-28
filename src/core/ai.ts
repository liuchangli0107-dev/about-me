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
  getUnitTerrainDefense,
} from './factions';
import { getNeighbors, hexDistance, hexEquals, hexKey, type OffsetCoord } from './hex';
import { TERRAINS, getTerrainAt } from './map';
import type { Rng } from './rng';
import {
  GOBROU_HERO_TEMPLATE_ID,
  UNIT_TEMPLATES,
  advanceUnit,
  attackBuilding,
  attackUnit,
  canPromoteUnit,
  canRecruitUnitByPopulation,
  canSubjugateCreep,
  computeReachableForUnit,
  endTurn,
  getAccessibleGoblinCaravanCastles,
  getAccessibleMercCamps,
  getBuildingHp,
  getBuildingUpgradeInfo,
  getCaravanTradeOptions,
  getEffectiveMercenaryCost,
  getEffectiveRecruitCost,
  getFactionIncome,
  getMercCampHireableTemplateIds,
  getMercCampOwner,
  getMercCampSpawnHexes,
  getMercHatred,
  getMercenaryUnitCombatHatredBonus,
  getRecruitableCastleHexes,
  getRecruitableUnitIds,
  getShrineBonus,
  getSidePopulationCap,
  getSidePopulationUsed,
  getUnitPopulationCost,
  getUnitPromotionOptions,
  hasNonAggressionTreaty,
  hasParentRaceAffinity,
  hireMercenary,
  isSiegeableBuilding,
  isUnitVisibleToSides,
  mediateWithCastle,
  moveUnit,
  recruitCaravanAtGoblinCastle,
  recruitUnit,
  subjugateCreep,
  tradeWithCastle,
  upgradeBuilding,
  type GameState,
  type GameUnit,
} from './state';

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

  const pred = predictCombat({
    attacker,
    defender,
    attackerWeapon: weapon,
    attackerDefense: atkDefense,
    defenderDefense: defDefense,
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
  });

  const expectedDamageScore = pred.attacker.expectedEffectiveDamage * 3.0;
  const retaliationPenalty = -pred.defender.expectedEffectiveDamage * 2.2;
  const killBonus = pred.attacker.killChance * 1.25;
  const deathPenalty = -pred.defender.killChance * 1.7;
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
    ((defender.maxHp - defender.hp) / Math.max(1, defender.maxHp)) * 25;
  const terrainBonus = atkDefense * 0.25;

  const destKey = hexKey(dest);
  const existingVillageOwner = state.villageOwners[destKey];
  const canTakeVillage =
    !existingVillageOwner ||
    (existingVillageOwner !== attacker.faction &&
      !hasNonAggressionTreaty(state, attacker.faction, existingVillageOwner) &&
      canAiAttackTarget(
        attacker.race,
        state.factions[existingVillageOwner],
        state.racialHatred,
      ));
  const capturesVillage =
    (atkTerrain.id === 'village' || atkTerrain.id === 'town') && canTakeVillage;
  const villageBonus = capturesVillage
    ? atkTerrain.id === 'town'
      ? 45
      : 35
    : 0;

  // 種族友好度加成（-100 不可調和世仇最優先集火 -> +45 分；0 休戰 -> 0 分）
  const friendliness = getEffectiveUnitFriendliness(attacker, defender, state.racialHatred);
  const hostilityBonus = (-friendliness - 25) * 0.45;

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
    terrainBonus +
    villageBonus +
    hostilityBonus
  );
}

function scoreMoveCandidate(
  state: GameState,
  unit: GameUnit,
  dest: OffsetCoord,
  enemies: readonly GameUnit[],
): number {
  const terrain = getTerrainAt(state.map, dest) ?? TERRAINS.grassland;
  const destKey = hexKey(dest);
  const isSamePos = hexEquals(dest, unit.position);
  const hpRatio = unit.hp / Math.max(1, unit.maxHp);

  let score = 0;

  // 1. Strongly value capturing unowned / hostile enemy villages, towns, and mercenary camps (never steal from same-camp allies)
  const existingOwner = state.villageOwners[destKey];
  const isAlliedOwner =
    existingOwner !== undefined &&
    existingOwner !== unit.faction &&
    (hasNonAggressionTreaty(state, unit.faction, existingOwner) ||
      !canAiAttackTarget(unit.race, state.factions[existingOwner], state.racialHatred));
  const capturesSettlement =
    (terrain.id === 'village' || terrain.id === 'town') &&
    existingOwner !== unit.faction &&
    !isAlliedOwner;
  if (capturesSettlement) {
    score += terrain.id === 'town' ? 72 : 58;
  } else if (isAlliedOwner) {
    score -= 40;
  }

  if (terrain.id === 'merc-camp') {
    const campOwner = state.mercCampOwners?.[destKey];
    const isAlliedCamp =
      campOwner !== undefined &&
      campOwner !== unit.faction &&
      !canAiAttackTarget(unit.race, state.factions[campOwner], state.racialHatred);
    if (campOwner !== unit.faction && !isAlliedCamp) {
      score += 66;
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

  const enemies = state.units.filter(
    (u) =>
      u.faction !== unit.faction &&
      u.hp > 0 &&
      isUnitVisibleToSides(state, u, [state.activeFaction]) &&
      !hasNonAggressionTreaty(state, unit.faction, u.faction) &&
      canAiAttackTarget(unit.race, u.race, state.racialHatred),
  );
  if (enemies.length === 0) {
    return { kind: 'wait', unitId: unit.id, score: 0 };
  }

  const reachResult = computeReachableForUnit(state, unit);
  const candidatePositions: OffsetCoord[] = [
    unit.position,
    ...Array.from(reachResult.reachable.values()).map((n) => n.coord),
  ];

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

    // Evaluate sieging any adjacent unowned fortified building
    for (const nb of getNeighbors(dest, state.map)) {
      if (!isSiegeableBuilding(state, nb)) {
        continue;
      }
      const nbTerrain = getTerrainAt(state.map, nb);
      const hpLeft = getBuildingHp(state, nb);
      const baseSiegeScore =
        nbTerrain?.id === 'castle'
          ? 58
          : nbTerrain?.id === 'town'
            ? 54
            : nbTerrain?.id === 'merc-camp'
              ? 52
              : 48;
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
    // AI 科多獸商隊若已在可貿易主城旁，直接完成貿易；若對象友好度 < 0 且金幣充裕則先付費進行外交協調！
    if (actingUnit.isCaravan) {
      const allOpts = getCaravanTradeOptions(state, actingUnit);
      const tradeOpts = allOpts.filter((o) => o.canTrade);
      if (tradeOpts.length > 0) {
        const bestOpt = [...tradeOpts].sort((a, b) => b.goldEarned - a.goldEarned)[0];
        const tradeRes = tradeWithCastle(state, actingUnit.id, bestOpt.targetCastleCoord);
        if (tradeRes.traded) {
          return {
            state: tradeRes.state,
            action: { kind: 'wait', unitId: actingUnit.id, score: 130 },
          };
        }
      }
      const mediateOpts = allOpts.filter((o) => o.canMediate);
      if (
        mediateOpts.length > 0 &&
        state.gold[state.activeFaction] >= mediateOpts[0].mediationCost + 10
      ) {
        const medRes = mediateWithCastle(
          state,
          actingUnit.id,
          mediateOpts[0].targetCastleCoord,
        );
        if (medRes.mediated) {
          return {
            state: medRes.state,
            action: { kind: 'wait', unitId: actingUnit.id, score: 115 },
          };
        }
      }
    }
    // AI 食人魔或雷克薩若緊鄰可招降的「森林巨魔狂戰士」，優先直接招降入隊！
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
    const attacked = attackUnit(
      nextState,
      unitId,
      action.targetId,
      action.weaponId,
      injectedRng,
    );
    nextState = attacked.state;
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
      const advanced = advanceUnit(nextState, pending.unitId, chosen);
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
  const hasAliveRacialHero = state.units.some(
    (u) =>
      u.faction === faction &&
      u.isHero &&
      !u.isHybridHero &&
      u.typeId !== GOBROU_HERO_TEMPLATE_ID &&
      u.hp > 0,
  );
  const livingUniqueSpecialHeroIds = new Set(
    state.units
      .filter(
        (u) =>
          (u.isHybridHero || u.typeId === GOBROU_HERO_TEMPLATE_ID) && u.hp > 0,
      )
      .map((u) => u.typeId),
  );

  const recruitIds = getRecruitableUnitIds(state, faction);
  const affordable = recruitIds.filter((id) => {
    const tpl = UNIT_TEMPLATES[id];
    if (!tpl) return false;
    if (tpl.isEnvoy) return false;
    if (id === GOBROU_HERO_TEMPLATE_ID) {
      if (livingUniqueSpecialHeroIds.has(id)) return false;
    } else if (tpl.isHybridHero) {
      if (livingUniqueSpecialHeroIds.has(id)) return false;
      if (!hasParentRaceAffinity(tpl, factionRaceId)) {
        return false;
      }
    } else if (tpl.isHero && hasAliveRacialHero) {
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
  const chosenType = [...affordable].sort((a, b) => {
    const aPopPenalty =
      remainingPop <= 2 ? getUnitPopulationCost(UNIT_TEMPLATES[a]) * 0.25 : 0;
    const bPopPenalty =
      remainingPop <= 2 ? getUnitPopulationCost(UNIT_TEMPLATES[b]) * 0.25 : 0;
    const aPriority = hasParentRaceAffinity(UNIT_TEMPLATES[a], factionRaceId) ? -0.5 : 0;
    const bPriority = hasParentRaceAffinity(UNIT_TEMPLATES[b], factionRaceId) ? -0.5 : 0;
    return (
      (counts.get(a) ?? 0) + aPriority + aPopPenalty -
      ((counts.get(b) ?? 0) + bPriority + bPopPenalty)
    );
  })[0];

  // Pick the empty castle hex closest to enemies
  const enemies = state.units.filter((u) => u.faction !== faction);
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
    current = advanceUnit(current, unit.id, chosen);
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

export function runAiTurn(
  state: GameState,
  injectedRng?: Rng,
): AiTurnResult {
  if (state.winner !== null) {
    return { state, actions: [] };
  }

  let current = stepAiPromote(state);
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

  // Neutral AI adjacent to a peaceful Gnome castle may commission a Kodo Caravan (paying Gnome a commission)
  if (
    current.winner === null &&
    !current.units.some((u) => u.faction === aiFaction && u.isCaravan && u.hp > 0)
  ) {
    const goblinCastles = getAccessibleGoblinCaravanCastles(current, aiFaction);
    if (
      goblinCastles.length > 0 &&
      goblinCastles[0].spawnHexes.length > 0 &&
      current.gold[aiFaction] >= goblinCastles[0].cost + 12
    ) {
      const comm = recruitCaravanAtGoblinCastle(current, goblinCastles[0].castleCoord);
      if (comm.recruitedUnit) {
        current = comm.state;
        actions.push({
          kind: 'recruit',
          unitId: comm.recruitedUnit.id,
          templateId: 'kodo-caravan',
          castleCoord: comm.recruitedUnit.position,
          score: 52,
        });
      }
    }
  }

  // Recruit at empty castles while AI has gold & free slots
  if (current.turn !== 1) {
    recruitAvailable();
  }

  if (current.winner === null) {
    current = endTurn(current);
  }

  return { state: current, actions };
}
