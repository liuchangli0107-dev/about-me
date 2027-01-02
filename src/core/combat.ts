/**
 * Pure TypeScript Wesnoth Combat Engine & Exact Prediction Calculator
 * (Strictly no DOM / window / document / Canvas dependencies)
 *
 * NOTE: Terrain `defense` is EVASION rate (%).
 * E.g. defense = 60 => attacker hitChance = 40%.
 */

import { hexDistance, type OffsetCoord } from './hex';
import { getHitChanceFromDefense } from './map';
import type { PathUnit } from './pathfinding';
import type { Rng } from './rng';

export type WeaponRange = 'melee' | 'ranged';
export type DamageType = 'blade' | 'pierce' | 'impact' | 'fire' | 'cold';
export type WeaponSpecial =
  | 'magical'
  | 'marksman'
  | 'poison'
  | 'berserk'
  | 'slow'
  | 'drain'
  | 'breath';
export type UnitAbility =
  | 'heals'
  | 'heals-8'
  | 'heal-single'
  | 'heal-single-plus'
  | 'cures'
  | 'leadership'
  | 'skirmisher'
  | 'swarm'
  | 'devour'
  | 'runic-power'
  | 'runic-bulwark'
  | 'scout'
  | 'detector';
export type Alignment = 'lawful' | 'neutral' | 'chaotic';
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

export const UNIT_ABILITY_LABELS: Readonly<Record<UnitAbility, string>> = {
  heals: '群補 +6',
  'heals-8': '群補 +8',
  'heal-single': '單補 25%',
  'heal-single-plus': '單補 35%',
  cures: '淨化 +3',
  leadership: '領袖 +25%',
  skirmisher: '游擊(無視ZoC)',
  swarm: '群聚(+10%/友)',
  devour: '吞噬(擊殺習技)',
  'runic-power': '符文符能(攻+15%/防-15%)',
  'runic-bulwark': '鮮血符盾(減傷+25%)',
  scout: '斥候偵查(反潛2格)',
  detector: '反潛偵測(2格)',
};

export const RUNIC_POWER_OFFENSE_BONUS = 15;
export const RUNIC_POWER_DEFENSE_BONUS = 15;
export const RUNIC_BULWARK_DEFENSE_BONUS = 25;

export function getRunicOffenseBonus(unit: Pick<CombatUnit, 'abilities'>): number {
  return unit.abilities?.includes('runic-power') ? RUNIC_POWER_OFFENSE_BONUS : 0;
}

export function getRunicDefenseBonus(unit: Pick<CombatUnit, 'abilities'>): number {
  if (unit.abilities?.includes('runic-bulwark')) {
    return RUNIC_BULWARK_DEFENSE_BONUS;
  }
  if (unit.abilities?.includes('runic-power')) {
    return RUNIC_POWER_DEFENSE_BONUS;
  }
  return 0;
}

export const SWARM_BONUS_PER_ALLY = 10;
export const SWARM_MAX_BONUS = 40;
export const SHRINE_COMBAT_BONUS = 15;

export interface Weapon {
  readonly id: string;
  readonly name: string;
  readonly damage: number;
  readonly strikes: number;
  readonly range: WeaponRange;
  readonly type: DamageType;
  readonly specials?: readonly WeaponSpecial[];
}

export type ResistanceMap = Readonly<Partial<Record<DamageType, number>>>;

export interface CombatUnit extends PathUnit {
  readonly typeId: string;
  readonly alignment: Alignment;
  readonly hp: number;
  readonly maxHp: number;
  readonly hasAttacked: boolean;
  readonly isHybridHero?: boolean;
  readonly weapons: readonly Weapon[];
  readonly resistances?: ResistanceMap;
  readonly abilities?: readonly UnitAbility[];
  readonly poisoned?: boolean;
  readonly slowed?: boolean;
}

export const HYBRID_AFFINITY_DAMAGE_BONUS = 15;

export interface CombatSidePrediction {
  readonly canStrike: boolean;
  readonly weapon: Weapon | null;
  readonly damagePerStrike: number;
  readonly strikes: number;
  /** Hit chance (%) = 100 - opponent terrain defense */
  readonly hitChance: number;
  /** Opponent terrain defense (evasion %) */
  readonly targetDefense: number;
  /** Time of day percentage bonus: -25, 0, or +25 */
  readonly timeOfDayBonus: number;
  /** Leadership aura percentage bonus from an adjacent higher-level leader (0, 25, 50...) */
  readonly leadershipBonus: number;
  /** Hybrid bloodline affinity percentage bonus when fighting adjacent to a parent-race ally (0 or 15) */
  readonly affinityBonus: number;
  /** Swarm pack percentage bonus for Murloc/Gnoll swarm units (+10% per adjacent ally, max +40%) */
  readonly swarmBonus: number;
  /** Ancient Shrine blessing percentage bonus when fighting on a Shrine hex (0 or 15) */
  readonly shrineBonus: number;
  /** Mercenary Guild hatred vengeance percentage bonus when a mercenary fights a hostile faction (0..25) */
  readonly mercHatredBonus: number;
  /** Target resistance percentage against this weapon's damage type */
  readonly targetResistance: number;
  /** Raw expected total damage = damagePerStrike * strikes * (hitChance / 100) */
  readonly expectedTotalDamage: number;
  /** Survival-adjusted expected damage accounting for early death halting strikes */
  readonly expectedEffectiveDamage: number;
  /** Exact probability (0..100%) of killing the opponent during this exchange */
  readonly killChance: number;
}

export interface CombatPrediction {
  readonly timeOfDay: TimeOfDay;
  readonly attacker: CombatSidePrediction;
  readonly defender: CombatSidePrediction;
}

export interface StrikeLog {
  readonly actor: 'attacker' | 'defender';
  readonly actorName: string;
  readonly weaponName: string;
  readonly hit: boolean;
  readonly damage: number;
  readonly drainedHp?: number;
  readonly targetHpAfter: number;
}

export interface CombatResolution {
  readonly prediction: CombatPrediction;
  readonly strikes: readonly StrikeLog[];
  readonly attackerHpBefore: number;
  readonly attackerHpAfter: number;
  readonly defenderHpBefore: number;
  readonly defenderHpAfter: number;
  readonly totalDamageToDefender: number;
  readonly totalDamageToAttacker: number;
  readonly attackerDrainedHp: number;
  readonly defenderDrainedHp: number;
  readonly attackerKilled: boolean;
  readonly defenderKilled: boolean;
  readonly attackerPoisoned: boolean;
  readonly defenderPoisoned: boolean;
  readonly attackerSlowed: boolean;
  readonly defenderSlowed: boolean;
}

export const BERSERK_MAX_ROUNDS = 5;

export const WEAPON_SPECIAL_LABELS: Readonly<Record<WeaponSpecial, string>> = {
  magical: '魔法70%',
  marksman: '神射60%',
  poison: '劇毒',
  berserk: '狂暴',
  slow: '緩速',
  drain: '吸血',
  breath: '吐息AOE',
};

export function hasWeaponSpecial(
  weapon: Weapon | null | undefined,
  special: WeaponSpecial,
): boolean {
  return Boolean(weapon?.specials?.includes(special));
}

/**
 * Compute effective hit chance (%) accounting for terrain defense and weapon specials:
 * - `magical`: always 70% hit chance regardless of terrain defense
 * - `marksman` (on offense): minimum 60% hit chance
 */
export function calculateEffectiveHitChance(
  targetDefense: number,
  weapon: Weapon | null,
  isOffense: boolean,
): number {
  if (!weapon) {
    return 0;
  }
  if (hasWeaponSpecial(weapon, 'magical')) {
    return 70;
  }
  const baseHit = getHitChanceFromDefense(targetDefense);
  if (isOffense && hasWeaponSpecial(weapon, 'marksman')) {
    return Math.max(60, baseHit);
  }
  return baseHit;
}

export const TIME_OF_DAY_ORDER: readonly TimeOfDay[] = [
  'dawn',
  'day',
  'dusk',
  'night',
] as const;

export const TIME_OF_DAY_LABELS: Readonly<Record<TimeOfDay, string>> = {
  dawn: '黎明',
  day: '白天',
  dusk: '黃昏',
  night: '黑夜',
};

export const ALIGNMENT_LABELS: Readonly<Record<Alignment, string>> = {
  lawful: '守序',
  neutral: '中立',
  chaotic: '混亂',
};

export const RANGE_LABELS: Readonly<Record<WeaponRange, string>> = {
  melee: '近戰',
  ranged: '遠程',
};

/**
 * Return Wesnoth time-of-day damage modifier in percent (-25, 0, or +25).
 */
export function getTimeOfDayBonus(
  alignment: Alignment,
  timeOfDay: TimeOfDay,
): number {
  if (alignment === 'neutral' || timeOfDay === 'dawn' || timeOfDay === 'dusk') {
    return 0;
  }
  if (alignment === 'lawful') {
    return timeOfDay === 'day' ? 25 : -25;
  }
  // chaotic
  return timeOfDay === 'night' ? 25 : -25;
}

/**
 * Compute leadership damage bonus (%) for a unit at `unitPosition`:
 * Each adjacent higher-level friendly unit with the `leadership` ability
 * grants +25% per level difference (takes the highest single leader aura).
 */
export function getLeadershipBonus(
  unit: CombatUnit,
  unitPosition: OffsetCoord,
  allUnits: readonly CombatUnit[],
): number {
  let bestBonus = 0;
  for (const other of allUnits) {
    if (
      other.id === unit.id ||
      other.faction !== unit.faction ||
      other.hp <= 0 ||
      other.level <= unit.level ||
      !other.abilities?.includes('leadership')
    ) {
      continue;
    }
    if (hexDistance(other.position, unitPosition) === 1) {
      const bonus = (other.level - unit.level) * 25;
      if (bonus > bestBonus) {
        bestBonus = bonus;
      }
    }
  }
  return bestBonus;
}

/**
 * Compute hybrid bloodline affinity bonus (%) for a unit at `unitPosition`:
 * When an independent Hybrid Hero fights adjacent (distance 1) to a living friendly unit
 * of one of its parent `affinityRaces` (or vice versa), both gain +15% damage resonance.
 */
export function getHybridAffinityBonus(
  unit: CombatUnit,
  unitPosition: OffsetCoord,
  allUnits: readonly CombatUnit[],
): number {
  const unitIsHybrid = Boolean(unit.isHybridHero && unit.affinityRaces?.length);
  for (const other of allUnits) {
    if (
      other.id === unit.id ||
      other.faction !== unit.faction ||
      other.hp <= 0 ||
      hexDistance(other.position, unitPosition) !== 1
    ) {
      continue;
    }
    const otherIsHybrid = Boolean(other.isHybridHero && other.affinityRaces?.length);
    if (
      unitIsHybrid &&
      other.race &&
      unit.affinityRaces!.includes(other.race)
    ) {
      return HYBRID_AFFINITY_DAMAGE_BONUS;
    }
    if (
      otherIsHybrid &&
      unit.race &&
      other.affinityRaces!.includes(unit.race)
    ) {
      return HYBRID_AFFINITY_DAMAGE_BONUS;
    }
    if (
      unitIsHybrid &&
      otherIsHybrid &&
      unit.affinityRaces!.some((r) => other.affinityRaces!.includes(r))
    ) {
      return HYBRID_AFFINITY_DAMAGE_BONUS;
    }
  }
  return 0;
}

/**
 * Compute swarm pack attack bonus (%) for units with the `swarm` ability (Murloc / Gnoll):
 * Each adjacent living friendly unit grants +10% damage, up to +40%.
 */
export function getSwarmBonus(
  unit: CombatUnit,
  unitPosition: OffsetCoord,
  allUnits: readonly CombatUnit[],
): number {
  if (!unit.abilities?.includes('swarm')) {
    return 0;
  }
  let adjacentAllies = 0;
  for (const other of allUnits) {
    if (
      other.id === unit.id ||
      other.faction !== unit.faction ||
      other.hp <= 0
    ) {
      continue;
    }
    if (hexDistance(other.position, unitPosition) === 1) {
      adjacentAllies++;
    }
  }
  return Math.min(SWARM_MAX_BONUS, adjacentAllies * SWARM_BONUS_PER_ALLY);
}

/**
 * Compute mercenary guild vengeance bonus (%) when a mercenary fights a faction
 * that has accumulated Mercenary Guild hatred (+5% per 20 hatred, max +25%).
 */
export function getMercenaryHatredCombatBonus(hatred: number): number {
  const clamped = Math.max(0, Math.min(100, Math.floor(hatred)));
  return Math.floor(clamped / 20) * 5;
}

/**
 * Compute modified damage per strike after Time of Day, Leadership, Hybrid Affinity, Swarm,
 * Shrine, Mercenary Hatred, target resistance, and Slowed penalty (halved damage rounded down, minimum 1).
 * Minimum 1 damage if baseDamage > 0.
 */
export function calculateModifiedDamage(
  baseDamage: number,
  alignment: Alignment,
  timeOfDay: TimeOfDay,
  targetResistance = 0,
  leadershipBonus = 0,
  isSlowed = false,
  affinityBonus = 0,
  swarmBonus = 0,
  shrineBonus = 0,
  mercHatredBonus = 0,
): number {
  if (baseDamage <= 0) {
    return 0;
  }
  const todBonus = getTimeOfDayBonus(alignment, timeOfDay);
  const offenseMultiplier =
    (100 +
      todBonus +
      leadershipBonus +
      affinityBonus +
      swarmBonus +
      shrineBonus +
      mercHatredBonus) /
    100;
  const resistanceMultiplier = (100 - targetResistance) / 100;
  const scaled = Math.round(baseDamage * offenseMultiplier * resistanceMultiplier);
  const finalDamage = isSlowed ? Math.floor(scaled / 2) : scaled;
  return Math.max(1, finalDamage);
}

/**
 * Select the defender's best retaliation weapon matching the attacker's range.
 * Returns null if the defender has no weapon of that range (cannot retaliate).
 */
export function selectDefenderWeapon(
  defender: CombatUnit,
  range: WeaponRange,
): Weapon | null {
  const matching = defender.weapons.filter((w) => w.range === range);
  if (matching.length === 0) {
    return null;
  }
  let best = matching[0];
  for (let i = 1; i < matching.length; i++) {
    if (matching[i].damage * matching[i].strikes > best.damage * best.strikes) {
      best = matching[i];
    }
  }
  return best;
}

function roundToTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Compute exact kill chances & survival-adjusted expected damage via
 * dynamic programming over alternating strikes.
 */
function computeExactExchangeStats(
  attackerHp: number,
  defenderHp: number,
  atkDmg: number,
  atkStrikes: number,
  atkHitPct: number,
  defDmg: number,
  defStrikes: number,
  defHitPct: number,
  exchangeRounds = 1,
): {
  attackerKillChance: number;
  defenderKillChance: number;
  expectedEffectiveDamageToDefender: number;
  expectedEffectiveDamageToAttacker: number;
} {
  const startA = Math.max(0, Math.floor(attackerHp));
  const startD = Math.max(0, Math.floor(defenderHp));

  // State map keyed by (aHp * (startD + 1) + dHp) -> probability
  const stride = startD + 1;
  let dist = new Map<number, number>();
  dist.set(startA * stride + startD, 1);

  const pAtkHit = Math.max(0, Math.min(1, atkHitPct / 100));
  const pDefHit = Math.max(0, Math.min(1, defHitPct / 100));
  const rounds = Math.max(atkStrikes, defStrikes);

  const stepStrike = (
    current: Map<number, number>,
    actor: 'attacker' | 'defender',
    dmg: number,
    pHit: number,
  ): Map<number, number> => {
    const next = new Map<number, number>();
    const add = (key: number, prob: number) => {
      if (prob <= 0) return;
      next.set(key, (next.get(key) ?? 0) + prob);
    };

    for (const [key, prob] of current.entries()) {
      const aHp = Math.floor(key / stride);
      const dHp = key % stride;

      // Exchange already ended if either unit is dead
      if (aHp <= 0 || dHp <= 0) {
        add(key, prob);
        continue;
      }

      if (actor === 'attacker') {
        const nextDHp = Math.max(0, dHp - dmg);
        add(aHp * stride + nextDHp, prob * pHit);
        add(key, prob * (1 - pHit));
      } else {
        const nextAHp = Math.max(0, aHp - dmg);
        add(nextAHp * stride + dHp, prob * pHit);
        add(key, prob * (1 - pHit));
      }
    }
    return next;
  };

  for (let ex = 0; ex < exchangeRounds; ex++) {
    for (let i = 0; i < rounds; i++) {
      if (i < atkStrikes) {
        dist = stepStrike(dist, 'attacker', atkDmg, pAtkHit);
      }
      if (i < defStrikes) {
        dist = stepStrike(dist, 'defender', defDmg, pDefHit);
      }
    }
  }

  let attackerKillProb = 0;
  let defenderKillProb = 0;
  let expectedEndA = 0;
  let expectedEndD = 0;

  for (const [key, prob] of dist.entries()) {
    const aHp = Math.floor(key / stride);
    const dHp = key % stride;
    if (dHp === 0) {
      attackerKillProb += prob;
    }
    if (aHp === 0) {
      defenderKillProb += prob;
    }
    expectedEndA += aHp * prob;
    expectedEndD += dHp * prob;
  }

  return {
    attackerKillChance: roundToTwo(attackerKillProb * 100),
    defenderKillChance: roundToTwo(defenderKillProb * 100),
    expectedEffectiveDamageToDefender: roundToTwo(startD - expectedEndD),
    expectedEffectiveDamageToAttacker: roundToTwo(startA - expectedEndA),
  };
}

export interface PredictCombatParams {
  readonly attacker: CombatUnit;
  readonly defender: CombatUnit;
  readonly attackerWeapon: Weapon;
  /** Attacker's standing terrain defense (evasion %) */
  readonly attackerDefense: number;
  /** Defender's standing terrain defense (evasion %) */
  readonly defenderDefense: number;
  readonly timeOfDay: TimeOfDay;
  readonly attackerLeadershipBonus?: number;
  readonly defenderLeadershipBonus?: number;
  readonly attackerAffinityBonus?: number;
  readonly defenderAffinityBonus?: number;
  readonly attackerSwarmBonus?: number;
  readonly defenderSwarmBonus?: number;
  readonly attackerShrineBonus?: number;
  readonly defenderShrineBonus?: number;
  readonly attackerMercHatredBonus?: number;
  readonly defenderMercHatredBonus?: number;
  /** Racial tech & buff/debuff combat modifiers (%) */
  readonly attackerRacialOffenseBonus?: number;
  readonly defenderRacialOffenseBonus?: number;
  readonly attackerRacialDefenseBonus?: number;
  readonly defenderRacialDefenseBonus?: number;
  readonly attackerHitChanceBonus?: number;
  readonly defenderHitChanceBonus?: number;
  readonly attackerInflictsSlowOverride?: boolean;
  readonly defenderImmuneToSlow?: boolean;
  readonly defenderImmuneToPoison?: boolean;
  readonly attackerImmuneToSlow?: boolean;
  readonly attackerImmuneToPoison?: boolean;
}

/**
 * Predict combat outcomes (per-strike damage, hit chance, expected damage, kill chance)
 * without mutating state or consuming RNG.
 */
export function predictCombat(params: PredictCombatParams): CombatPrediction {
  const {
    attacker,
    defender,
    attackerWeapon,
    attackerDefense,
    defenderDefense,
    timeOfDay,
    attackerLeadershipBonus = 0,
    defenderLeadershipBonus = 0,
    attackerAffinityBonus = 0,
    defenderAffinityBonus = 0,
    attackerSwarmBonus = 0,
    defenderSwarmBonus = 0,
    attackerShrineBonus = 0,
    defenderShrineBonus = 0,
    attackerMercHatredBonus = 0,
    defenderMercHatredBonus = 0,
    attackerRacialOffenseBonus = 0,
    defenderRacialOffenseBonus = 0,
    attackerRacialDefenseBonus = 0,
    defenderRacialDefenseBonus = 0,
    attackerHitChanceBonus = 0,
    defenderHitChanceBonus = 0,
  } = params;

  const defenderWeapon = selectDefenderWeapon(defender, attackerWeapon.range);

  const atkTodBonus = getTimeOfDayBonus(attacker.alignment, timeOfDay);
  const atkRunicBonus = getRunicOffenseBonus(attacker);
  const defResVsAtk = Math.min(
    75,
    (defender.resistances?.[attackerWeapon.type] ?? 0) +
      getRunicDefenseBonus(defender) +
      defenderRacialDefenseBonus,
  );
  const atkDamage = calculateModifiedDamage(
    attackerWeapon.damage,
    attacker.alignment,
    timeOfDay,
    defResVsAtk,
    attackerLeadershipBonus,
    Boolean(attacker.slowed),
    attackerAffinityBonus,
    attackerSwarmBonus + atkRunicBonus + attackerRacialOffenseBonus,
    attackerShrineBonus,
    attackerMercHatredBonus,
  );
  const atkBaseHit = calculateEffectiveHitChance(
    defenderDefense,
    attackerWeapon,
    true,
  );
  const atkHitChance =
    atkBaseHit > 0
      ? Math.max(10, Math.min(95, atkBaseHit + attackerHitChanceBonus))
      : 0;
  const atkRawExpected = roundToTwo(
    atkDamage * attackerWeapon.strikes * (atkHitChance / 100),
  );

  const defTodBonus = getTimeOfDayBonus(defender.alignment, timeOfDay);
  const defRunicBonus = getRunicOffenseBonus(defender);
  const atkResVsDef = defenderWeapon
    ? Math.min(
        75,
        (attacker.resistances?.[defenderWeapon.type] ?? 0) +
          getRunicDefenseBonus(attacker) +
          attackerRacialDefenseBonus,
      )
    : 0;
  const defDamage = defenderWeapon
    ? calculateModifiedDamage(
        defenderWeapon.damage,
        defender.alignment,
        timeOfDay,
        atkResVsDef,
        defenderLeadershipBonus,
        Boolean(defender.slowed),
        defenderAffinityBonus,
        defenderSwarmBonus + defRunicBonus + defenderRacialOffenseBonus,
        defenderShrineBonus,
        defenderMercHatredBonus,
      )
    : 0;
  const defStrikes = defenderWeapon ? defenderWeapon.strikes : 0;
  const defBaseHit = calculateEffectiveHitChance(
    attackerDefense,
    defenderWeapon,
    false,
  );
  const defHitChance =
    defBaseHit > 0
      ? Math.max(10, Math.min(95, defBaseHit + defenderHitChanceBonus))
      : 0;
  const defRawExpected = roundToTwo(
    defDamage * defStrikes * (defHitChance / 100),
  );

  const isBerserk =
    hasWeaponSpecial(attackerWeapon, 'berserk') ||
    hasWeaponSpecial(defenderWeapon, 'berserk');
  const exchangeRounds = isBerserk ? BERSERK_MAX_ROUNDS : 1;

  const exact = computeExactExchangeStats(
    attacker.hp,
    defender.hp,
    atkDamage,
    attackerWeapon.strikes,
    atkHitChance,
    defDamage,
    defStrikes,
    defHitChance,
    exchangeRounds,
  );

  return {
    timeOfDay,
    attacker: {
      canStrike: attackerWeapon.strikes > 0,
      weapon: attackerWeapon,
      damagePerStrike: atkDamage,
      strikes: attackerWeapon.strikes,
      hitChance: atkHitChance,
      targetDefense: defenderDefense,
      timeOfDayBonus: atkTodBonus,
      leadershipBonus: attackerLeadershipBonus,
      affinityBonus: attackerAffinityBonus,
      swarmBonus: attackerSwarmBonus,
      shrineBonus: attackerShrineBonus,
      mercHatredBonus: attackerMercHatredBonus,
      targetResistance: defResVsAtk,
      expectedTotalDamage: atkRawExpected,
      expectedEffectiveDamage: exact.expectedEffectiveDamageToDefender,
      killChance: exact.attackerKillChance,
    },
    defender: {
      canStrike: defenderWeapon !== null && defStrikes > 0,
      weapon: defenderWeapon,
      damagePerStrike: defDamage,
      strikes: defStrikes,
      hitChance: defHitChance,
      targetDefense: attackerDefense,
      timeOfDayBonus: defTodBonus,
      leadershipBonus: defenderLeadershipBonus,
      affinityBonus: defenderAffinityBonus,
      swarmBonus: defenderSwarmBonus,
      shrineBonus: defenderShrineBonus,
      mercHatredBonus: defenderMercHatredBonus,
      targetResistance: atkResVsDef,
      expectedTotalDamage: defRawExpected,
      expectedEffectiveDamage: exact.expectedEffectiveDamageToAttacker,
      killChance: exact.defenderKillChance,
    },
  };
}

/**
 * Resolve a combat exchange using an injectable Seeded RNG.
 * Strikes alternate: attacker -> defender -> attacker -> defender...
 * Combat stops immediately if either unit reaches 0 HP.
 */
export function resolveCombat(
  params: PredictCombatParams,
  rng: Rng,
): CombatResolution {
  const prediction = predictCombat(params);
  const { attacker, defender } = params;

  let attackerHp = attacker.hp;
  let defenderHp = defender.hp;
  let attackerPoisoned = Boolean(attacker.poisoned);
  let defenderPoisoned = Boolean(defender.poisoned);
  let attackerSlowed = Boolean(attacker.slowed);
  let defenderSlowed = Boolean(defender.slowed);
  let attackerDrainedHp = 0;
  let defenderDrainedHp = 0;
  let totalDamageToDefender = 0;
  let totalDamageToAttacker = 0;
  const strikes: StrikeLog[] = [];

  const isBerserk =
    hasWeaponSpecial(prediction.attacker.weapon, 'berserk') ||
    hasWeaponSpecial(prediction.defender.weapon, 'berserk');
  const exchangeRounds = isBerserk ? BERSERK_MAX_ROUNDS : 1;
  const atkInflictsPoison =
    !params.defenderImmuneToPoison &&
    hasWeaponSpecial(prediction.attacker.weapon, 'poison');
  const defInflictsPoison =
    !params.attackerImmuneToPoison &&
    hasWeaponSpecial(prediction.defender.weapon, 'poison');
  const atkInflictsSlow =
    !params.defenderImmuneToSlow &&
    (hasWeaponSpecial(prediction.attacker.weapon, 'slow') ||
      Boolean(params.attackerInflictsSlowOverride));
  const defInflictsSlow =
    !params.attackerImmuneToSlow &&
    hasWeaponSpecial(prediction.defender.weapon, 'slow');
  const atkHasDrain = hasWeaponSpecial(prediction.attacker.weapon, 'drain');
  const defHasDrain = hasWeaponSpecial(prediction.defender.weapon, 'drain');

  const atkDamageSlowed =
    prediction.attacker.weapon
      ? calculateModifiedDamage(
          prediction.attacker.weapon.damage,
          attacker.alignment,
          params.timeOfDay,
          prediction.attacker.targetResistance,
          prediction.attacker.leadershipBonus,
          true,
          prediction.attacker.affinityBonus,
          prediction.attacker.swarmBonus +
            getRunicOffenseBonus(attacker) +
            (params.attackerRacialOffenseBonus ?? 0),
          prediction.attacker.shrineBonus,
          prediction.attacker.mercHatredBonus,
        )
      : 0;
  const defDamageSlowed =
    prediction.defender.weapon
      ? calculateModifiedDamage(
          prediction.defender.weapon.damage,
          defender.alignment,
          params.timeOfDay,
          prediction.defender.targetResistance,
          prediction.defender.leadershipBonus,
          true,
          prediction.defender.affinityBonus,
          prediction.defender.swarmBonus +
            getRunicOffenseBonus(defender) +
            (params.defenderRacialOffenseBonus ?? 0),
          prediction.defender.shrineBonus,
          prediction.defender.mercHatredBonus,
        )
      : 0;

  const totalRounds = Math.max(
    prediction.attacker.strikes,
    prediction.defender.strikes,
  );

  for (let ex = 0; ex < exchangeRounds; ex++) {
    if (attackerHp <= 0 || defenderHp <= 0) {
      break;
    }

    for (let i = 0; i < totalRounds; i++) {
      if (attackerHp <= 0 || defenderHp <= 0) {
        break;
      }

      // Attacker strike
      if (i < prediction.attacker.strikes && prediction.attacker.weapon) {
        const hit = rng.rollPercent(prediction.attacker.hitChance);
        const strikeDamage = attackerSlowed
          ? atkDamageSlowed
          : prediction.attacker.damagePerStrike;
        const damage = hit ? strikeDamage : 0;
        const prevDefenderHp = defenderHp;
        defenderHp = Math.max(0, defenderHp - damage);
        const actualDamage = prevDefenderHp - defenderHp;
        totalDamageToDefender += actualDamage;

        let drainedHp = 0;
        if (hit && atkHasDrain && actualDamage > 0) {
          const heal = Math.floor(actualDamage / 2);
          const nextAtkHp = Math.min(attacker.maxHp, attackerHp + heal);
          drainedHp = nextAtkHp - attackerHp;
          attackerHp = nextAtkHp;
          attackerDrainedHp += drainedHp;
        }
        if (hit && atkInflictsPoison && defenderHp > 0) {
          defenderPoisoned = true;
        }
        if (hit && atkInflictsSlow && defenderHp > 0) {
          defenderSlowed = true;
        }
        strikes.push({
          actor: 'attacker',
          actorName: attacker.name,
          weaponName: prediction.attacker.weapon.name,
          hit,
          damage,
          ...(drainedHp > 0 ? { drainedHp } : {}),
          targetHpAfter: defenderHp,
        });
      }

      if (defenderHp <= 0) {
        break;
      }

      // Defender retaliation (only if same-range weapon exists)
      if (i < prediction.defender.strikes && prediction.defender.weapon) {
        const hit = rng.rollPercent(prediction.defender.hitChance);
        const strikeDamage = defenderSlowed
          ? defDamageSlowed
          : prediction.defender.damagePerStrike;
        const damage = hit ? strikeDamage : 0;
        const prevAttackerHp = attackerHp;
        attackerHp = Math.max(0, attackerHp - damage);
        const actualDamage = prevAttackerHp - attackerHp;
        totalDamageToAttacker += actualDamage;

        let drainedHp = 0;
        if (hit && defHasDrain && actualDamage > 0) {
          const heal = Math.floor(actualDamage / 2);
          const nextDefHp = Math.min(defender.maxHp, defenderHp + heal);
          drainedHp = nextDefHp - defenderHp;
          defenderHp = nextDefHp;
          defenderDrainedHp += drainedHp;
        }
        if (hit && defInflictsPoison && attackerHp > 0) {
          attackerPoisoned = true;
        }
        if (hit && defInflictsSlow && attackerHp > 0) {
          attackerSlowed = true;
        }
        strikes.push({
          actor: 'defender',
          actorName: defender.name,
          weaponName: prediction.defender.weapon.name,
          hit,
          damage,
          ...(drainedHp > 0 ? { drainedHp } : {}),
          targetHpAfter: attackerHp,
        });
      }
    }
  }

  return {
    prediction,
    strikes,
    attackerHpBefore: attacker.hp,
    attackerHpAfter: attackerHp,
    defenderHpBefore: defender.hp,
    defenderHpAfter: defenderHp,
    totalDamageToDefender,
    totalDamageToAttacker,
    attackerDrainedHp,
    defenderDrainedHp,
    attackerKilled: attackerHp <= 0,
    defenderKilled: defenderHp <= 0,
    attackerPoisoned: attackerHp > 0 && attackerPoisoned,
    defenderPoisoned: defenderHp > 0 && defenderPoisoned,
    attackerSlowed: attackerHp > 0 && attackerSlowed,
    defenderSlowed: defenderHp > 0 && defenderSlowed,
  };
}
