import { describe, expect, it } from 'vitest';
import {
  calculateModifiedDamage,
  getLeadershipBonus,
  getTimeOfDayBonus,
  predictCombat,
  resolveCombat,
  selectDefenderWeapon,
  type CombatUnit,
  type Weapon,
} from '../../src/core/combat';
import { createFixedRng, createSeededRng } from '../../src/core/rng';

const spear: Weapon = {
  id: 'spear',
  name: '長矛',
  damage: 8,
  strikes: 3,
  range: 'melee',
  type: 'pierce',
};

const longbow: Weapon = {
  id: 'longbow',
  name: '長弓',
  damage: 6,
  strikes: 3,
  range: 'ranged',
  type: 'pierce',
};

const greatsword: Weapon = {
  id: 'greatsword',
  name: '巨劍',
  damage: 8,
  strikes: 2,
  range: 'melee',
  type: 'blade',
};

function makeCombatUnit(overrides: Partial<CombatUnit> = {}): CombatUnit {
  return {
    id: 'u1',
    typeId: 'spearman',
    name: '長矛兵',
    faction: 'player',
    level: 1,
    alignment: 'lawful',
    position: { col: 1, row: 1 },
    maxMoves: 5,
    movesLeft: 5,
    hp: 36,
    maxHp: 36,
    hasAttacked: false,
    weapons: [spear],
    ...overrides,
  };
}

describe('Seeded RNG reproducibility', () => {
  it('produces identical sequences for the same seed and differs for different seeds', () => {
    const rngA = createSeededRng(20261218);
    const rngB = createSeededRng(20261218);
    const rngC = createSeededRng(999999);

    const seqA = Array.from({ length: 10 }, () => rngA.next());
    const seqB = Array.from({ length: 10 }, () => rngB.next());
    const seqC = Array.from({ length: 10 }, () => rngC.next());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('Time of day and resistance damage modifiers', () => {
  it('applies authentic Wesnoth alignment bonuses across dawn, day, dusk, and night', () => {
    // Lawful: +25% day, -25% night, 0% dawn/dusk
    expect(getTimeOfDayBonus('lawful', 'day')).toBe(25);
    expect(getTimeOfDayBonus('lawful', 'night')).toBe(-25);
    expect(getTimeOfDayBonus('lawful', 'dawn')).toBe(0);
    expect(getTimeOfDayBonus('lawful', 'dusk')).toBe(0);

    // Chaotic: +25% night, -25% day, 0% dawn/dusk
    expect(getTimeOfDayBonus('chaotic', 'night')).toBe(25);
    expect(getTimeOfDayBonus('chaotic', 'day')).toBe(-25);
    expect(getTimeOfDayBonus('chaotic', 'dawn')).toBe(0);
    expect(getTimeOfDayBonus('chaotic', 'dusk')).toBe(0);

    // Neutral: always 0%
    expect(getTimeOfDayBonus('neutral', 'day')).toBe(0);
    expect(getTimeOfDayBonus('neutral', 'night')).toBe(0);
    expect(getTimeOfDayBonus('neutral', 'dawn')).toBe(0);
    expect(getTimeOfDayBonus('neutral', 'dusk')).toBe(0);
  });

  it('computes modified damage with ToD bonus, resistance, and min-1 clamp', () => {
    expect(calculateModifiedDamage(8, 'lawful', 'day', 0)).toBe(10);
    expect(calculateModifiedDamage(8, 'lawful', 'night', 0)).toBe(6);
    expect(calculateModifiedDamage(8, 'chaotic', 'night', 0)).toBe(10);
    expect(calculateModifiedDamage(8, 'chaotic', 'day', 0)).toBe(6);
    expect(calculateModifiedDamage(8, 'neutral', 'night', 0)).toBe(8);

    // Resistance: +20% reduces damage, -20% increases damage
    expect(calculateModifiedDamage(10, 'neutral', 'dawn', 20)).toBe(8);
    expect(calculateModifiedDamage(10, 'neutral', 'dawn', -20)).toBe(12);

    // Min 1 damage floor
    expect(calculateModifiedDamage(1, 'lawful', 'night', 90)).toBe(1);
  });
});

describe('predictCombat and retaliation rules', () => {
  it('converts terrain defense (evasion) into hit chance and computes expected damage accurately', () => {
    const attacker = makeCombatUnit({
      id: 'p1',
      alignment: 'lawful',
      hp: 36,
      weapons: [spear], // 8x3 melee
    });
    const defender = makeCombatUnit({
      id: 'e1',
      faction: 'enemy',
      alignment: 'chaotic',
      hp: 40,
      weapons: [greatsword], // 8x2 melee
    });

    // Daytime: lawful 8 -> 10, chaotic 8 -> 6
    // Defender on forest (defense 60% -> attacker hitChance 40%)
    // Attacker on grassland (defense 40% -> defender hitChance 60%)
    const pred = predictCombat({
      attacker,
      defender,
      attackerWeapon: spear,
      attackerDefense: 40,
      defenderDefense: 60,
      timeOfDay: 'day',
    });

    expect(pred.attacker.damagePerStrike).toBe(10);
    expect(pred.attacker.hitChance).toBe(40);
    expect(pred.attacker.expectedTotalDamage).toBe(12); // 10 * 3 * 0.4

    expect(pred.defender.canStrike).toBe(true);
    expect(pred.defender.damagePerStrike).toBe(6);
    expect(pred.defender.hitChance).toBe(60);
    expect(pred.defender.expectedTotalDamage).toBe(7.2); // 6 * 2 * 0.6
  });

  it('prevents retaliation when defender lacks a weapon of the same range', () => {
    const archer = makeCombatUnit({
      id: 'p-bow',
      name: '弓箭手',
      alignment: 'neutral',
      weapons: [longbow], // ranged only
    });
    const orc = makeCombatUnit({
      id: 'e-orc',
      faction: 'enemy',
      name: '獸人衛兵',
      alignment: 'chaotic',
      weapons: [greatsword], // melee only
    });

    expect(selectDefenderWeapon(orc, 'ranged')).toBeNull();

    const pred = predictCombat({
      attacker: archer,
      defender: orc,
      attackerWeapon: longbow,
      attackerDefense: 40,
      defenderDefense: 50,
      timeOfDay: 'night',
    });

    expect(pred.attacker.hitChance).toBe(50);
    expect(pred.defender.canStrike).toBe(false);
    expect(pred.defender.weapon).toBeNull();
    expect(pred.defender.strikes).toBe(0);
    expect(pred.defender.expectedTotalDamage).toBe(0);
    expect(pred.defender.killChance).toBe(0);
  });
});

describe('resolveCombat execution', () => {
  it('alternates strikes and terminates immediately when defender is killed', () => {
    const attacker = makeCombatUnit({
      id: 'p1',
      hp: 30,
      alignment: 'lawful',
      weapons: [spear], // at day: 10 dmg x 3
    });
    const defender = makeCombatUnit({
      id: 'e1',
      faction: 'enemy',
      hp: 10, // dies on the very first hit!
      alignment: 'chaotic',
      weapons: [greatsword],
    });

    // All rolls 0.05 => guaranteed hit (< 40% and < 60%)
    const res = resolveCombat(
      {
        attacker,
        defender,
        attackerWeapon: spear,
        attackerDefense: 40,
        defenderDefense: 60,
        timeOfDay: 'day',
      },
      createFixedRng([0.05]),
    );

    expect(res.defenderKilled).toBe(true);
    expect(res.defenderHpAfter).toBe(0);
    expect(res.attackerHpAfter).toBe(30); // Defender died before retaliating!
    expect(res.strikes).toHaveLength(1);
    expect(res.strikes[0].actor).toBe('attacker');
  });

  it('reproduces identical combat results with the same RNG seed', () => {
    const attacker = makeCombatUnit({ id: 'p1', hp: 36, weapons: [spear] });
    const defender = makeCombatUnit({
      id: 'e1',
      faction: 'enemy',
      hp: 42,
      alignment: 'chaotic',
      weapons: [greatsword],
    });
    const params = {
      attacker,
      defender,
      attackerWeapon: spear,
      attackerDefense: 40,
      defenderDefense: 50,
      timeOfDay: 'night' as const,
    };

    const res1 = resolveCombat(params, createSeededRng(1337));
    const res2 = resolveCombat(params, createSeededRng(1337));

    expect(res1).toEqual(res2);
  });
});

describe('Faction-unique weapon specials (magical, marksman, poison, berserk)', () => {
  it('magical fixes hit chance at 70% even against 70% forest defense, and marksman enforces 60% floor', () => {
    const fireball: Weapon = {
      id: 'fireball',
      name: '火球術',
      damage: 7,
      strikes: 3,
      range: 'ranged',
      type: 'fire',
      specials: ['magical'],
    };
    const poisonKnives: Weapon = {
      id: 'knives',
      name: '毒飛刀',
      damage: 3,
      strikes: 3,
      range: 'ranged',
      type: 'blade',
      specials: ['marksman', 'poison'],
    };
    const elfInForest = makeCombatUnit({
      id: 'e-elf',
      faction: 'enemy',
      alignment: 'neutral',
      hp: 30,
      weapons: [],
    });

    const magePred = predictCombat({
      attacker: makeCombatUnit({ alignment: 'neutral', weapons: [fireball] }),
      defender: elfInForest,
      attackerWeapon: fireball,
      attackerDefense: 40,
      defenderDefense: 70, // Normally 30% hit chance!
      timeOfDay: 'dawn',
    });
    expect(magePred.attacker.hitChance).toBe(70);

    const assassinPred = predictCombat({
      attacker: makeCombatUnit({ alignment: 'neutral', weapons: [poisonKnives] }),
      defender: elfInForest,
      attackerWeapon: poisonKnives,
      attackerDefense: 40,
      defenderDefense: 70, // Normally 30% hit chance -> marksman lifts to 60%!
      timeOfDay: 'dawn',
    });
    expect(assassinPred.attacker.hitChance).toBe(60);

    const poisonRes = resolveCombat(
      {
        attacker: makeCombatUnit({ alignment: 'neutral', weapons: [poisonKnives] }),
        defender: elfInForest,
        attackerWeapon: poisonKnives,
        attackerDefense: 40,
        defenderDefense: 70,
        timeOfDay: 'dawn',
      },
      createFixedRng([0.1]),
    );
    expect(poisonRes.defenderPoisoned).toBe(true);
  });

  it('berserk fights multiple consecutive rounds until one side dies', () => {
    const frenzyAxe: Weapon = {
      id: 'berserker-frenzy',
      name: '狂暴戰斧',
      damage: 4,
      strikes: 4,
      range: 'melee',
      type: 'blade',
      specials: ['berserk'],
    };
    const berserker = makeCombatUnit({
      id: 'd-berserk',
      alignment: 'neutral',
      hp: 34,
      weapons: [frenzyAxe],
    });
    const tank = makeCombatUnit({
      id: 'e-tank',
      faction: 'enemy',
      alignment: 'neutral',
      hp: 32, // 1 round of 4x4=16 dmg isn't enough; berserk continues to round 2 and kills!
      weapons: [],
    });

    const res = resolveCombat(
      {
        attacker: berserker,
        defender: tank,
        attackerWeapon: frenzyAxe,
        attackerDefense: 50,
        defenderDefense: 40,
        timeOfDay: 'dawn',
      },
      createFixedRng([0.05]),
    );

    expect(res.defenderKilled).toBe(true);
    expect(res.strikes.length).toBe(8); // 2 full rounds of 4 strikes
  });

  it('slow halves defender counter-attack damage immediately upon hit and marks defenderSlowed', () => {
    const frostbolt: Weapon = {
      id: 'frostbolt',
      name: '寒冰箭',
      damage: 6,
      strikes: 2,
      range: 'ranged',
      type: 'fire',
      specials: ['magical', 'slow'],
    };
    const enemyBow: Weapon = {
      id: 'bow',
      name: '長弓',
      damage: 10,
      strikes: 2,
      range: 'ranged',
      type: 'pierce',
    };
    const mage = makeCombatUnit({
      id: 'p-mage',
      alignment: 'neutral',
      hp: 30,
      weapons: [frostbolt],
    });
    const archer = makeCombatUnit({
      id: 'e-archer',
      faction: 'enemy',
      alignment: 'neutral',
      hp: 30,
      weapons: [enemyBow],
    });

    // All rolls hit (0.05 < 60% and 70%): mage hits first -> defender slowed -> defender counter deals 5 instead of 10!
    const res = resolveCombat(
      {
        attacker: mage,
        defender: archer,
        attackerWeapon: frostbolt,
        attackerDefense: 40,
        defenderDefense: 40,
        timeOfDay: 'dawn',
      },
      createFixedRng([0.05]),
    );

    expect(res.defenderSlowed).toBe(true);
    expect(res.totalDamageToDefender).toBe(12); // 6 * 2
    expect(res.totalDamageToAttacker).toBe(10); // 5 * 2 (halved from 10!)
  });

  it('drain heals the striker for 50% of actual damage dealt, capped at maxHp', () => {
    const drainLife: Weapon = {
      id: 'drain-life',
      name: '吸取生命',
      damage: 8,
      strikes: 2,
      range: 'ranged',
      type: 'fire',
      specials: ['magical', 'drain'],
    };
    const warlock = makeCombatUnit({
      id: 'p-lock',
      alignment: 'neutral',
      hp: 20,
      maxHp: 30,
      weapons: [drainLife],
    });
    const dummy = makeCombatUnit({
      id: 'e-dummy',
      faction: 'enemy',
      alignment: 'neutral',
      hp: 30,
      weapons: [],
    });

    const res = resolveCombat(
      {
        attacker: warlock,
        defender: dummy,
        attackerWeapon: drainLife,
        attackerDefense: 40,
        defenderDefense: 40,
        timeOfDay: 'dawn',
      },
      createFixedRng([0.05]),
    );

    expect(res.totalDamageToDefender).toBe(16); // 8 * 2
    expect(res.attackerDrainedHp).toBe(8); // floor(8/2) * 2 = 8
    expect(res.attackerHpAfter).toBe(28); // 20 + 8 <= 30
  });

  it('applies +25% leadership damage bonus to adjacent lower-level allies only', () => {
    const captain = makeCombatUnit({
      id: 'p-cap',
      level: 2,
      alignment: 'neutral',
      position: { col: 1, row: 1 },
      abilities: ['leadership'],
    });
    const lv1Ally = makeCombatUnit({
      id: 'p-lv1',
      level: 1,
      alignment: 'neutral',
      position: { col: 2, row: 1 },
      weapons: [spear], // base 8
    });
    const lv2Ally = makeCombatUnit({
      id: 'p-lv2',
      level: 2,
      alignment: 'neutral',
      position: { col: 1, row: 2 },
    });
    const defender = makeCombatUnit({
      id: 'e1',
      faction: 'enemy',
      alignment: 'neutral',
      position: { col: 3, row: 1 },
      weapons: [],
    });

    const all = [captain, lv1Ally, lv2Ally, defender];
    expect(getLeadershipBonus(lv1Ally, lv1Ally.position, all)).toBe(25);
    expect(getLeadershipBonus(lv2Ally, lv2Ally.position, all)).toBe(0);
    expect(getLeadershipBonus(captain, captain.position, all)).toBe(0);

    const pred = predictCombat({
      attacker: lv1Ally,
      defender,
      attackerWeapon: spear,
      attackerDefense: 40,
      defenderDefense: 40,
      timeOfDay: 'dawn',
      attackerLeadershipBonus: 25,
    });
    expect(pred.attacker.leadershipBonus).toBe(25);
    expect(pred.attacker.damagePerStrike).toBe(10); // 8 * 1.25 = 10
  });
});
