import { describe, expect, it } from 'vitest';
import { FACTION_PRESETS, FACTION_PRESET_IDS } from '../../src/core/factions';
import { createInitialSkirmishState, createGameUnit, createStartingLordUnit } from '../../src/core/state';
import {
  ARCHETYPE_HEIGHT_MULT,
  DEFAULT_UNIT_3D_RACE_COLOR_MODE,
  DRAGON_MAX_WIDTH_HEX_RATIO,
  RACE_3D_ACCENT_COLORS,
  RACE_3D_SCALE,
  RACE_3D_SIZE_TIER,
  UNIT_3D_OVERLAY_ANCHOR_Y_RATIO,
  UNIT_3D_OVERLAY_DISPLAY_SCALE,
  UNIT_3D_SIZE_TIER_SCALES,
  UNIT_3D_TRI_GROUP_ACCENTS,
  classifyUnit3DArchetype,
  computeUnit3DMetrics,
  filterCanvasUnitsFor3DMode,
  getRace3DScale,
  getUnit3DScale,
  projectUnitsFor3DOverlay,
  resolveDragonVisualTone,
  resolveRace3DAccent,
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

  it('separates non-mounted Ogre Raider (including Starting Lord) into heavy raider silhouette while keeping true Ogre Cavalry mounted with Large (1.2) scale', () => {
    const hexRadius = 44;

    // 1. Canonical Ogre Raider (食人魔掠奪者, ogre-raider) is bipedal heavy raider (NOT mounted cavalry, NOT slim fast)
    const ogreRaider = createGameUnit('u-ogre-raider', 'ogre-raider', 'player', { col: 0, row: 0 }, {
      race: 'ogre',
    });
    expect(classifyUnit3DArchetype(ogreRaider)).toBe('raider');
    expect(getUnit3DScale(ogreRaider)).toBe(UNIT_3D_SIZE_TIER_SCALES.large);

    const raiderMetrics = computeUnit3DMetrics(ogreRaider, hexRadius)!;
    expect(raiderMetrics.archetype).toBe('raider');
    expect(raiderMetrics.raceScale).toBe(1.2);
    expect(raiderMetrics.heightMult).toBe(ARCHETYPE_HEIGHT_MULT.raider);
    expect(raiderMetrics.isLeaderCrown).toBe(false);

    // 2. Starting Lord Ogre Raider (食人魔領主·食人魔掠奪者) keeps heavy raider silhouette + royal crown + Large (1.2) scale
    const ogreLordRaider = createStartingLordUnit(
      'u-ogre-lord-raider',
      'ogre-raider',
      'player',
      { col: 0, row: 1 },
      FACTION_PRESETS.ogre,
    );
    expect(ogreLordRaider.name).toBe('食人魔領主·食人魔掠奪者');
    expect(classifyUnit3DArchetype(ogreLordRaider)).toBe('raider');
    const lordRaiderMetrics = computeUnit3DMetrics(ogreLordRaider, hexRadius)!;
    expect(lordRaiderMetrics.archetype).toBe('raider');
    expect(lordRaiderMetrics.isLeaderCrown).toBe(true);
    expect(lordRaiderMetrics.raceScale).toBe(1.2);

    // 3. True Ogre Cavalry variants (Chinese/English names, role, tags, unitId) hit mounted cavalry group with Large (1.2) scale
    const baseOgre = createGameUnit('u-ogre-base', 'warrior', 'player', { col: 2, row: 0 }, {
      race: 'ogre',
    });
    expect(classifyUnit3DArchetype({ ...baseOgre, name: '食人魔騎兵' })).toBe('cavalry');
    expect(classifyUnit3DArchetype({ ...baseOgre, name: 'Ogre Cavalry' })).toBe('cavalry');
    expect(classifyUnit3DArchetype({ ...baseOgre, role: 'cavalry' })).toBe('cavalry');
    expect(classifyUnit3DArchetype({ ...baseOgre, role: '騎兵' })).toBe('cavalry');
    expect(classifyUnit3DArchetype({ ...baseOgre, tag: 'cavalry' })).toBe('cavalry');
    expect(classifyUnit3DArchetype({ ...baseOgre, tags: ['ogre', 'mounted'] })).toBe('cavalry');
    expect(classifyUnit3DArchetype({ ...baseOgre, unitId: 'ogre-cavalry' })).toBe('cavalry');

    // Raider name / tag / unitId variants route to heavy raider (not cavalry)
    expect(classifyUnit3DArchetype({ ...baseOgre, name: '食人魔掠奪者' })).toBe('raider');
    expect(classifyUnit3DArchetype({ ...baseOgre, name: 'Ogre Raider' })).toBe('raider');
    expect(classifyUnit3DArchetype({ ...baseOgre, tags: ['ogre', 'raider'] })).toBe('raider');
    expect(classifyUnit3DArchetype({ ...baseOgre, unitId: 'ogre-raider' })).toBe('raider');

    // Ogre Cavalry scales larger than Medium Human Cavalry while keeping standard cavalry base ring
    const ogreCav = { ...baseOgre, typeId: 'ogre-cavalry', name: '食人魔騎兵' };
    const ogreCavMetrics = computeUnit3DMetrics(ogreCav, hexRadius)!;
    const humanCav = createGameUnit('u-human-cav', 'human-cavalry', 'player', { col: 1, row: 0 }, {
      race: 'human',
    });
    const humanCavMetrics = computeUnit3DMetrics(humanCav, hexRadius)!;
    expect(ogreCavMetrics.archetype).toBe('cavalry');
    expect(ogreCavMetrics.raceScale).toBe(1.2);
    expect(ogreCavMetrics.heightMult).toBe(ARCHETYPE_HEIGHT_MULT.cavalry);
    expect(ogreCavMetrics.baseRingRatio).toBe(1.0);
    expect(ogreCavMetrics.pieceWidthPx).toBeGreaterThan(humanCavMetrics.pieceWidthPx);
    expect(ogreCavMetrics.pieceHeightPx).toBeGreaterThan(humanCavMetrics.pieceHeightPx);
    expect(ogreCavMetrics.pieceWidthPx).toBeLessThanOrEqual(hexRadius * 2 * 0.9);

    // 4. Creep ogre cavalry still receives Large (1.2) scale
    const creepOgreCavalry = {
      ...createGameUnit('c-ogre-cav', 'wild-ogre-bruiser', 'creep', { col: 3, row: 0 }, { race: 'creep' }),
      name: '荒野食人魔騎兵',
    };
    expect(classifyUnit3DArchetype(creepOgreCavalry)).toBe('cavalry');
    expect(getUnit3DScale(creepOgreCavalry)).toBe(1.2);

    // 5. Non-cavalry/non-raider ogres and non-ogre raiders must not falsely classify
    const ogreWarrior = createGameUnit('u-ogre-war', 'warrior', 'player', { col: 0, row: 2 }, {
      race: 'ogre',
    });
    expect(classifyUnit3DArchetype(ogreWarrior)).toBeNull();

    const twoHeadedOgre = createGameUnit('u-ogre-2h', 'two-headed-ogre', 'player', { col: 1, row: 2 }, {
      race: 'ogre',
    });
    expect(classifyUnit3DArchetype(twoHeadedOgre)).toBeNull();

    const wildOgre = createGameUnit('c-ogre', 'wild-ogre-bruiser', 'creep', { col: 2, row: 2 }, {
      race: 'creep',
    });
    expect(classifyUnit3DArchetype(wildOgre)).toBeNull();

    const gnollRaider = createGameUnit('c-gnoll', 'gnoll-raider', 'creep', { col: 3, row: 2 }, {
      race: 'creep',
    });
    expect(classifyUnit3DArchetype(gnollRaider)).toBeNull();
  });

  it('classifies cavalry starting lords (Orc Wolf Rider Lord & Human Cavalry Lord) as mounted cavalry with leader crown enabled', () => {
    const hexRadius = 44;

    // 獸人領主·獸人狼騎兵
    const orcWolfRiderLord = createStartingLordUnit(
      'u-orc-wolf-lord',
      'orc-wolf-rider',
      'player',
      { col: 45, row: 36 },
      FACTION_PRESETS.orc,
    );
    expect(orcWolfRiderLord.name).toBe('獸人領主·獸人狼騎兵');
    expect(classifyUnit3DArchetype(orcWolfRiderLord)).toBe('cavalry');
    // Even if an explicit role: 'leader' metadata is attached, cavalry still takes priority over upright leader
    expect(classifyUnit3DArchetype({ ...orcWolfRiderLord, role: 'leader' })).toBe('cavalry');

    const orcMetrics = computeUnit3DMetrics(orcWolfRiderLord, hexRadius)!;
    expect(orcMetrics.archetype).toBe('cavalry');
    expect(orcMetrics.isLeaderCrown).toBe(true);
    expect(orcMetrics.raceScale).toBe(1.0);
    expect(orcMetrics.baseRingRatio).toBe(1.0);

    // 人類領主·人類騎兵
    const humanCavalryLord = createStartingLordUnit(
      'u-human-cav-lord',
      'human-cavalry',
      'player',
      { col: 10, row: 10 },
      FACTION_PRESETS.human,
    );
    expect(humanCavalryLord.name).toBe('人類領主·人類騎兵');
    expect(classifyUnit3DArchetype(humanCavalryLord)).toBe('cavalry');
    expect(classifyUnit3DArchetype({ ...humanCavalryLord, role: 'leader' })).toBe('cavalry');

    const humanMetrics = computeUnit3DMetrics(humanCavalryLord, hexRadius)!;
    expect(humanMetrics.archetype).toBe('cavalry');
    expect(humanMetrics.isLeaderCrown).toBe(true);
    expect(humanMetrics.raceScale).toBe(1.0);
    expect(humanMetrics.baseRingRatio).toBe(1.0);
  });

  it('excludes 3D-rendered cavalry/raider lords from 2.5D canvas while projecting them cleanly into Unit3DOverlay at 100% and 280% zoom', () => {
    const baseState = createInitialSkirmishState({
      seed: 42,
      mapId: 'twin-castles',
      playerFaction: 'human',
      enemyFaction: 'orc',
    });

    const centerCol = Math.floor(baseState.map.cols / 2);
    const centerRow = Math.floor(baseState.map.rows / 2);

    const humanCavLord = createStartingLordUnit(
      'test-human-cav-lord',
      'human-cavalry',
      'player',
      { col: centerCol - 1, row: centerRow },
      FACTION_PRESETS.human,
    );
    const orcWolfLord = createStartingLordUnit(
      'test-orc-wolf-lord',
      'orc-wolf-rider',
      'player',
      { col: centerCol, row: centerRow },
      FACTION_PRESETS.orc,
    );
    const ogreRaiderLord = createStartingLordUnit(
      'test-ogre-raider-lord',
      'ogre-raider',
      'player',
      { col: centerCol + 1, row: centerRow },
      FACTION_PRESETS.ogre,
    );
    const infantry = createGameUnit(
      'test-human-infantry',
      'warrior',
      'player',
      { col: centerCol, row: centerRow + 1 },
      { race: 'human' },
    );

    const testUnits = [humanCavLord, orcWolfLord, ogreRaiderLord, infantry];
    const testState = {
      ...baseState,
      fogOfWar: false,
      units: testUnits,
    };

    // 1. When 3D mode is OFF, all units remain on the 2.5D canvas
    expect(filterCanvasUnitsFor3DMode(testUnits, false).map((u) => u.id)).toEqual([
      'test-human-cav-lord',
      'test-orc-wolf-lord',
      'test-ogre-raider-lord',
      'test-human-infantry',
    ]);

    // 2. When 3D mode is ON, 3D-rendered lords/cavalry/raider are removed from 2.5D canvas (no double-render/occlusion) while standard infantry stays 2.5D
    expect(filterCanvasUnitsFor3DMode(testUnits, true).map((u) => u.id)).toEqual([
      'test-human-infantry',
    ]);

    // 3. Unit3DOverlay projects all 3D units at both 100% and 280% zoom with 1.6x display scale, centered hex anchor, crowns, and racial tiers
    expect(UNIT_3D_OVERLAY_DISPLAY_SCALE).toBe(1.6);
    expect(UNIT_3D_OVERLAY_ANCHOR_Y_RATIO).toBe(0.8);

    for (const zoomScale of [1.0, 2.8]) {
      const projected = projectUnitsFor3DOverlay({
        state: testState,
        hexSize: 44,
        viewportWidth: 1280,
        viewportHeight: 800,
        zoomScale,
        panX: 0,
        panY: 0,
        fogView: null,
        viewerSides: ['player'],
      });

      const byId = new Map(projected.map((item) => [item.unit.id, item]));
      expect(byId.has('test-human-infantry')).toBe(false);

      const hItem = byId.get('test-human-cav-lord')!;
      expect(hItem).toBeDefined();
      expect(hItem.metrics.archetype).toBe('cavalry');
      expect(hItem.metrics.isLeaderCrown).toBe(true);
      expect(hItem.metrics.raceScale).toBe(1.0);
      expect(hItem.displayWidthPx).toBe(
        Math.round(hItem.metrics.pieceWidthPx * UNIT_3D_OVERLAY_DISPLAY_SCALE * 10) / 10,
      );
      expect(hItem.displayHeightPx).toBe(
        Math.round(hItem.metrics.pieceHeightPx * UNIT_3D_OVERLAY_DISPLAY_SCALE * 10) / 10,
      );
      expect(hItem.left).toBeCloseTo(hItem.x - hItem.displayWidthPx / 2, 5);
      expect(hItem.top).toBeCloseTo(
        hItem.y - hItem.displayHeightPx * UNIT_3D_OVERLAY_ANCHOR_Y_RATIO,
        5,
      );

      const oItem = byId.get('test-orc-wolf-lord')!;
      expect(oItem).toBeDefined();
      expect(oItem.metrics.archetype).toBe('cavalry');
      expect(oItem.metrics.isLeaderCrown).toBe(true);
      expect(oItem.metrics.raceScale).toBe(1.0);
      expect(oItem.displayWidthPx).toBe(hItem.displayWidthPx);

      const ogreItem = byId.get('test-ogre-raider-lord')!;
      expect(ogreItem).toBeDefined();
      expect(ogreItem.metrics.archetype).toBe('raider');
      expect(ogreItem.metrics.isLeaderCrown).toBe(true);
      expect(ogreItem.metrics.raceScale).toBe(1.2);
      expect(ogreItem.displayWidthPx).toBe(
        Math.round(ogreItem.metrics.pieceWidthPx * UNIT_3D_OVERLAY_DISPLAY_SCALE * 10) / 10,
      );
      expect(ogreItem.displayHeightPx).toBe(
        Math.round(ogreItem.metrics.pieceHeightPx * UNIT_3D_OVERLAY_DISPLAY_SCALE * 10) / 10,
      );
    }
  });

  it('provides distinct representative accent colors for all 21 playable races, keeps creeps null, and supports tri-group warm/cool/earth fallback', () => {
    expect(DEFAULT_UNIT_3D_RACE_COLOR_MODE).toBe('per-race');
    expect(Object.keys(RACE_3D_ACCENT_COLORS).sort()).toEqual([...FACTION_PRESET_IDS].sort());

    const hexPattern = /^#[0-9a-f]{6}$/i;
    const uniqueInnerRings = new Set<string>();
    const uniqueSashes = new Set<string>();
    const seenGroups = new Set<string>();

    for (const raceId of FACTION_PRESET_IDS) {
      const perRace = resolveRace3DAccent(raceId, 'per-race');
      expect(perRace).not.toBeNull();
      expect(perRace!.innerRing).toMatch(hexPattern);
      expect(perRace!.sash).toMatch(hexPattern);
      expect(perRace!.sashHighlight).toMatch(hexPattern);
      expect(['warm', 'cool', 'earth']).toContain(perRace!.group);

      uniqueInnerRings.add(perRace!.innerRing.toLowerCase());
      uniqueSashes.add(perRace!.sash.toLowerCase());
      seenGroups.add(perRace!.group);

      // Default mode resolves identically to explicit 'per-race'
      expect(resolveRace3DAccent(raceId)).toEqual(perRace);

      // Tri-group fallback converges to the exact warm / cool / earth group palette
      const triGroup = resolveRace3DAccent(raceId, 'tri-group');
      expect(triGroup).toEqual(UNIT_3D_TRI_GROUP_ACCENTS[perRace!.group]);
    }

    // All 21 races have distinct inner-ring and sash colors, and cover all 3 fallback groups
    expect(uniqueInnerRings.size).toBe(21);
    expect(uniqueSashes.size).toBe(21);
    expect(seenGroups).toEqual(new Set(['warm', 'cool', 'earth']));

    // Creeps return null in both modes so wild/neutral visual separation is preserved
    expect(resolveRace3DAccent('creep', 'per-race')).toBeNull();
    expect(resolveRace3DAccent('creep', 'tri-group')).toBeNull();
  });
});
