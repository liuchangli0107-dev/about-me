import { describe, expect, it } from 'vitest';
import { FACTION_PRESET_IDS } from '../../src/core/factions';
import { createGameUnit } from '../../src/core/state';
import {
  ARCHETYPE_HEIGHT_MULT,
  DRAGON_MAX_WIDTH_HEX_RATIO,
  RACE_3D_SCALE,
  RACE_3D_SIZE_TIER,
  UNIT_3D_SIZE_TIER_SCALES,
  classifyUnit3DArchetype,
  computeUnit3DMetrics,
  getRace3DScale,
  getUnit3DScale,
  resolveDragonVisualTone,
} from '../../src/ui/unit3dScale';

describe('Static 3D Chess Piece Prototype — Scale & Archetype Rules', () => {
  it('covers all 21 playable races with exact Small/Medium/Large/Huge scale tiers', () => {
    expect(Object.keys(RACE_3D_SCALE).sort()).toEqual([...FACTION_PRESET_IDS].sort());
    expect(Object.keys(RACE_3D_SIZE_TIER).sort()).toEqual([...FACTION_PRESET_IDS].sort());

    const smallRaces = ['gnome', 'goblin', 'bilgewater-goblin'] as const;
    const largeRaces = ['tauren', 'ogre'] as const;
    const hugeRaces = ['dragonkin'] as const;

    for (const r of smallRaces) {
      expect(RACE_3D_SIZE_TIER[r]).toBe('small');
      expect(getRace3DScale(r)).toBe(0.82);
    }
    for (const r of largeRaces) {
      expect(RACE_3D_SIZE_TIER[r]).toBe('large');
      expect(getRace3DScale(r)).toBe(1.2);
    }
    for (const r of hugeRaces) {
      expect(RACE_3D_SIZE_TIER[r]).toBe('huge');
      expect(getRace3DScale(r)).toBe(1.35);
    }

    const otherRaces = FACTION_PRESET_IDS.filter(
      (r) =>
        !(smallRaces as readonly string[]).includes(r) &&
        !(largeRaces as readonly string[]).includes(r) &&
        !(hugeRaces as readonly string[]).includes(r),
    );
    expect(otherRaces).toHaveLength(15);
    for (const r of otherRaces) {
      expect(RACE_3D_SIZE_TIER[r]).toBe('medium');
      expect(getRace3DScale(r)).toBe(1.0);
    }
  });

  it('classifies leader, fast, cavalry, and dragon prototypes while leaving standard infantry as 2.5D (null)', () => {
    const infantry = createGameUnit('u-inf', 'warrior', 'player', { col: 0, row: 0 }, { race: 'human' });
    expect(classifyUnit3DArchetype(infantry)).toBeNull();

    const lord = {
      ...createGameUnit('u-lord', 'warrior', 'player', { col: 0, row: 0 }, { race: 'tauren' }),
      isStartingLord: true,
    };
    expect(classifyUnit3DArchetype(lord)).toBe('leader');

    const envoy = createGameUnit('u-envoy', 'envoy', 'player', { col: 1, row: 0 }, {
      race: 'gnome',
      isEnvoy: true,
    });
    expect(classifyUnit3DArchetype(envoy)).toBe('fast');

    const rogue = createGameUnit('u-rogue', 'rogue', 'player', { col: 1, row: 1 }, {
      race: 'undead',
    });
    expect(classifyUnit3DArchetype(rogue)).toBe('fast');

    const cavalry = createGameUnit('u-cav', 'human-cavalry', 'player', { col: 2, row: 0 }, {
      race: 'human',
    });
    expect(classifyUnit3DArchetype(cavalry)).toBe('cavalry');

    const wolfRider = createGameUnit('u-wolf', 'orc-wolf-rider', 'enemy', { col: 2, row: 1 }, {
      race: 'orc',
    });
    expect(classifyUnit3DArchetype(wolfRider)).toBe('cavalry');

    const dragonkinUnit = createGameUnit('u-drk', 'warrior', 'player', { col: 3, row: 0 }, {
      race: 'dragonkin',
    });
    expect(classifyUnit3DArchetype(dragonkinUnit)).toBe('dragon');

    const wildRedDragon = createGameUnit('c-red', 'mini-dragon-red', 'creep', { col: 4, row: 0 }, {
      race: 'creep',
    });
    expect(classifyUnit3DArchetype(wildRedDragon)).toBe('dragon');
    expect(getUnit3DScale(wildRedDragon)).toBe(UNIT_3D_SIZE_TIER_SCALES.huge);
  });

  it('enforces height bounds for leader/cavalry, standard base ring for cavalry, and single-hex width/height bounds with dual-color separation for dragons', () => {
    const hexRadius = 44;
    const hexDiameter = hexRadius * 2;

    expect(ARCHETYPE_HEIGHT_MULT.leader).toBeGreaterThanOrEqual(1.08);
    expect(ARCHETYPE_HEIGHT_MULT.leader).toBeLessThanOrEqual(1.12);
    expect(ARCHETYPE_HEIGHT_MULT.cavalry).toBeGreaterThanOrEqual(1.05);
    expect(ARCHETYPE_HEIGHT_MULT.cavalry).toBeLessThanOrEqual(1.12);
    expect(ARCHETYPE_HEIGHT_MULT.dragon).toBe(1.0);
    expect(DRAGON_MAX_WIDTH_HEX_RATIO).toBeGreaterThanOrEqual(0.85);
    expect(DRAGON_MAX_WIDTH_HEX_RATIO).toBeLessThanOrEqual(0.95);

    // Cavalry keeps standard base diameter (baseRingRatio === 1.0)
    const cav = createGameUnit('u-cav', 'human-cavalry', 'player', { col: 0, row: 0 }, { race: 'human' });
    const cavMetrics = computeUnit3DMetrics(cav, hexRadius)!;
    expect(cavMetrics.archetype).toBe('cavalry');
    expect(cavMetrics.baseRingRatio).toBe(1.0);
    expect(cavMetrics.heightMult).toBe(1.08);

    // Playable dragonkin vs wild red dragon share dragon archetype but separate via isWildDragon & dragonTone
    const playableDragon = {
      ...createGameUnit('p-drk', 'warrior', 'player', { col: 1, row: 0 }, { race: 'dragonkin' }),
      isStartingLord: true,
    };
    const wildDragon = createGameUnit('c-red', 'mini-dragon-red', 'creep', { col: 2, row: 0 }, {
      race: 'creep',
    });

    const pMetrics = computeUnit3DMetrics(playableDragon, hexRadius)!;
    const wMetrics = computeUnit3DMetrics(wildDragon, hexRadius)!;
    expect(pMetrics.archetype).toBe('dragon');
    expect(wMetrics.archetype).toBe('dragon');
    expect(pMetrics.isWildDragon).toBe(false);
    expect(wMetrics.isWildDragon).toBe(true);
    expect(pMetrics.isLeaderCrown).toBe(true);
    expect(resolveDragonVisualTone(playableDragon)).toBe('playable');
    expect(resolveDragonVisualTone(wildDragon)).toBe('red');
    expect(pMetrics.pieceWidthPx).toBeLessThanOrEqual(hexDiameter * 0.95);
    expect(wMetrics.pieceWidthPx).toBeLessThanOrEqual(hexDiameter * 0.95);
    expect(pMetrics.heightMult).toBe(1.0);
    expect(wMetrics.heightMult).toBe(1.0);

    // Gnome leader is noticeably smaller than Tauren leader
    const gnomeLord = {
      ...createGameUnit('g-lord', 'warrior', 'player', { col: 0, row: 1 }, { race: 'gnome' }),
      isStartingLord: true,
    };
    const taurenLord = {
      ...createGameUnit('t-lord', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'tauren' }),
      isStartingLord: true,
    };
    const gMetrics = computeUnit3DMetrics(gnomeLord, hexRadius)!;
    const tMetrics = computeUnit3DMetrics(taurenLord, hexRadius)!;
    expect(gMetrics.raceScale).toBe(0.82);
    expect(tMetrics.raceScale).toBe(1.2);
    expect(gMetrics.pieceHeightPx).toBeLessThan(tMetrics.pieceHeightPx);
  });
});
