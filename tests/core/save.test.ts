import { describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  parseGameSave,
  serializeGameSave,
} from '../../src/core/save';
import {
  clearWildNest,
  createGameUnit,
  createInitialSkirmishState,
  endTurn,
  getFactionIncome,
  getSideHeroCounts,
  getTurnOrder,
  moveUnit,
  recruitUnit,
  getRecruitableCastleHexes,
  upgradeBuilding,
} from '../../src/core/state';

describe('Save/Load serialization and validation', () => {
  it('round-trips a full mid-game state including factions, gold, villages, and recruited units', () => {
    let state = createInitialSkirmishState(
      12345,
      undefined,
      {
        player: 'night-elf',
        enemy: 'tauren',
      },
      2,
      undefined,
      { randomizeStart: false },
    );

    // Recruit a Druid at blue castle & advance turn
    const castle = getRecruitableCastleHexes(state, 'player')[0];
    const rec = recruitUnit(state, 'druid', castle);
    expect(rec.recruitedUnit).not.toBeNull();
    state = rec.state;

    // Move first unit and end turns
    const moved = moveUnit(state, state.units[0].id, { col: 2, row: 1 });
    if (moved.moved) {
      state = moved.state;
    }
    state = endTurn(endTurn(state));

    const json = serializeGameSave(
      state,
      { player: 'ai', enemy: 'manual' },
      '森林精靈大戰矮人',
      '2026-12-18T06:35:00.000Z',
    );
    const parsed = parseGameSave(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.version).toBe(SAVE_SCHEMA_VERSION);
      expect(parsed.payload.label).toBe('森林精靈大戰矮人');
      expect(parsed.payload.sideControl).toMatchObject({
        player: 'ai',
        enemy: 'manual',
        side3: 'ai',
        side4: 'ai',
      });
      expect(parsed.payload.summary.modeLabel).toBe('藍自動 vs 紅手動');
      expect(parsed.payload.savedAt).toBe('2026-12-18T06:35:00.000Z');
      expect(parsed.payload.state).toEqual(state);
      expect(parsed.payload.summary.turn).toBe(state.turn);
      expect(parsed.payload.summary.playerUnits).toBe(2); // 1 starter hero + 1 recruited druid
    }
  });

  it('remains backward-compatible with legacy v1 saves containing only vsAi boolean', () => {
    const state = createInitialSkirmishState(7);
    const legacy = JSON.parse(serializeGameSave(state, false));
    delete legacy.sideControl;
    delete legacy.state.fallenUnits;
    legacy.vsAi = false;

    const parsed = parseGameSave(JSON.stringify(legacy));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.sideControl).toMatchObject({
        player: 'manual',
        enemy: 'manual',
        side3: 'ai',
        side4: 'ai',
      });
      expect(parsed.payload.summary.modeLabel).toBe('雙方手動（熱座）');
      expect(parsed.payload.state.fallenUnits).toEqual([]);
    }
  });

  it('rejects invalid JSON, unsupported versions, and corrupted unit coordinates cleanly', () => {
    expect(parseGameSave('{not-json').ok).toBe(false);
    expect(parseGameSave(JSON.stringify({ version: 999, state: {} })).ok).toBe(false);

    const state = createInitialSkirmishState(1);
    const corrupted = JSON.parse(serializeGameSave(state, true));
    // Push unit out of map bounds
    corrupted.state.units[0].position = { col: 999, row: 999 };
    const result = parseGameSave(JSON.stringify(corrupted));
    expect(result.ok).toBe(false);
  });

  it('preserves turnOrder on round-trip and cleanly deserializes legacy saves missing turnOrder', () => {
    const state = createInitialSkirmishState(20261228, 'twin-castles', undefined, 4);
    expect(state.turnOrder).toHaveLength(4);

    // Round-trip preserves turnOrder
    const rawJson = serializeGameSave(state, true);
    const roundTripped = parseGameSave(rawJson);
    expect(roundTripped.ok).toBe(true);
    if (roundTripped.ok) {
      expect(roundTripped.payload.state.turnOrder).toEqual(state.turnOrder);
      expect(getTurnOrder(roundTripped.payload.state)).toEqual(state.turnOrder);
    }

    // Legacy save without turnOrder falls back to activeSides
    const legacyObj = JSON.parse(rawJson);
    delete legacyObj.state.turnOrder;
    const legacyParsed = parseGameSave(JSON.stringify(legacyObj));
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.payload.state.turnOrder).toBeUndefined();
      expect(getTurnOrder(legacyParsed.payload.state)).toEqual(
        legacyParsed.payload.state.activeSides,
      );
    }
  });

  it('preserves caravan escorts, trade airship altitude state, and startingKeepCoords on round-trip and defaults legacy escorts safely', () => {
    const base = createInitialSkirmishState(20261230, 'twin-castles', { player: 'goblin', enemy: 'orc' }, 2);
    const escortSnap = createGameUnit('esc-1', 'warrior', 'player', { col: 2, row: 2 }, { race: 'goblin', level: 2 });
    const airship = createGameUnit('ship-1', 'trade-airship', 'player', { col: 3, row: 3 }, {
      race: 'goblin',
      flying: true,
      highAltitudeCapable: true,
      isLowAltitude: true,
      escorts: [escortSnap],
    });
    const customState = {
      ...base,
      units: [...base.units, airship],
    };
    const raw = serializeGameSave(customState, true);
    const parsed = parseGameSave(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const loadedShip = parsed.payload.state.units.find((u) => u.id === 'ship-1')!;
      expect(loadedShip.highAltitudeCapable).toBe(true);
      expect(loadedShip.isLowAltitude).toBe(true);
      expect(loadedShip.escorts).toHaveLength(1);
      expect(loadedShip.escorts![0].id).toBe('esc-1');
      expect(parsed.payload.state.startingKeepCoords?.player).toEqual(
        base.startingKeepCoords?.player,
      );
    }

    // Legacy save without escorts field treats unit.escorts ?? [] safely
    const legacyObj = JSON.parse(raw);
    const shipObj = legacyObj.state.units.find((u: { id: string }) => u.id === 'ship-1');
    delete shipObj.escorts;
    const legacyParsed = parseGameSave(JSON.stringify(legacyObj));
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      const loadedLegacyShip = legacyParsed.payload.state.units.find((u) => u.id === 'ship-1')!;
      expect(loadedLegacyShip.escorts ?? []).toEqual([]);
    }

    // Goblin Zeppelin passengers (incl. ranged hero), altitude & empowerment cooldowns round-trip + legacy save compatibility
    const passengerSnap = createGameUnit('pass-1', 'goblin-engineer', 'player', { col: 1, row: 1 }, { race: 'goblin' });
    const heroPassengerSnap = createGameUnit('pass-hero', 'hero-goblin', 'player', { col: 1, row: 1 }, { race: 'goblin' });
    const zeppelin = createGameUnit('zep-1', 'goblin-zeppelin', 'player', { col: 4, row: 4 }, {
      race: 'goblin',
      altitude: 'low',
      passengers: [passengerSnap, heroPassengerSnap],
      airshipSkillCooldowns: { 'emergency-repair': 2, 'high-altitude-bombard': 1 },
    });
    const zepRaw = serializeGameSave({ ...base, units: [...base.units, zeppelin] }, true);
    const zepParsed = parseGameSave(zepRaw);
    expect(zepParsed.ok).toBe(true);
    if (zepParsed.ok) {
      const loadedZep = zepParsed.payload.state.units.find((u) => u.id === 'zep-1')!;
      expect(loadedZep.altitude).toBe('low');
      expect(loadedZep.passengers).toHaveLength(2);
      expect(loadedZep.passengers![0].id).toBe('pass-1');
      expect(loadedZep.passengers![1].isHero).toBe(true);
      expect(loadedZep.passengers![1].typeId).toBe('hero-goblin');
      expect(loadedZep.airshipSkillCooldowns).toEqual({
        'emergency-repair': 2,
        'high-altitude-bombard': 1,
      });
    }
    const legacyZepObj = JSON.parse(zepRaw);
    const rawZep = legacyZepObj.state.units.find((u: { id: string }) => u.id === 'zep-1');
    delete rawZep.passengers;
    delete rawZep.altitude;
    delete rawZep.transportCapacity;
    delete rawZep.airshipSkillCooldowns;
    const legacyZepParsed = parseGameSave(JSON.stringify(legacyZepObj));
    expect(legacyZepParsed.ok).toBe(true);
    if (legacyZepParsed.ok) {
      const loadedLegacyZep = legacyZepParsed.payload.state.units.find((u) => u.id === 'zep-1')!;
      expect(loadedLegacyZep.passengers ?? []).toEqual([]);
      expect(loadedLegacyZep.airshipSkillCooldowns).toBeUndefined();
    }

    // Diplomatic gift cooldown, caravan trade friendliness cap, trade-airship/APC passengers & multi-stop tradeRoute round-trip + legacy compatibility
    const apcPassenger = createGameUnit('apc-p1', 'hero-dwarf', 'player', { col: 1, row: 1 }, { race: 'dwarf' });
    const armoredApc = createGameUnit('apc-1', 'armored-apc', 'player', { col: 3, row: 2 }, {
      race: 'dwarf',
      passengers: [apcPassenger],
    });
    const routedCaravan = {
      ...createGameUnit('car-multi', 'kodo-caravan', 'player', { col: 2, row: 2 }, { race: 'goblin' }),
      tradeRoute: {
        stops: [{ col: 1, row: 1 }, { col: 3, row: 3 }, { col: 5, row: 5 }],
        currentIndex: 1,
        loop: true,
      },
    };
    const giftState = {
      ...base,
      units: [...base.units, routedCaravan, armoredApc],
      diplomaticGiftCooldownUntil: { 'player->enemy': 5 },
      caravanTradeFriendlinessTurn: { 'player->enemy@1': 30 },
    };
    const giftRaw = serializeGameSave(giftState, true);
    const giftParsed = parseGameSave(giftRaw);
    expect(giftParsed.ok).toBe(true);
    if (giftParsed.ok) {
      expect(giftParsed.payload.state.diplomaticGiftCooldownUntil).toEqual({ 'player->enemy': 5 });
      expect(giftParsed.payload.state.caravanTradeFriendlinessTurn).toEqual({ 'player->enemy@1': 30 });
      const loadedCar = giftParsed.payload.state.units.find((u) => u.id === 'car-multi')!;
      expect(loadedCar.tradeRoute?.stops).toHaveLength(3);
      expect(loadedCar.tradeRoute?.loop).toBe(true);
      const loadedApc = giftParsed.payload.state.units.find((u) => u.id === 'apc-1')!;
      expect(loadedApc.isMechanical).toBe(true);
      expect(loadedApc.transportCapacity).toBe(3);
      expect(loadedApc.passengers).toHaveLength(1);
      expect(loadedApc.passengers![0].isHero).toBe(true);
    }
    const legacyGiftObj = JSON.parse(giftRaw);
    delete legacyGiftObj.state.diplomaticGiftCooldownUntil;
    delete legacyGiftObj.state.caravanTradeFriendlinessTurn;
    const rawCar = legacyGiftObj.state.units.find((u: { id: string }) => u.id === 'car-multi');
    delete rawCar.tradeRoute;
    const rawApc = legacyGiftObj.state.units.find((u: { id: string }) => u.id === 'apc-1');
    delete rawApc.isMechanical;
    const legacyGiftParsed = parseGameSave(JSON.stringify(legacyGiftObj));
    expect(legacyGiftParsed.ok).toBe(true);
    if (legacyGiftParsed.ok) {
      expect(legacyGiftParsed.payload.state.diplomaticGiftCooldownUntil).toBeUndefined();
      expect(legacyGiftParsed.payload.state.caravanTradeFriendlinessTurn).toBeUndefined();
      expect(legacyGiftParsed.payload.state.units.find((u) => u.id === 'car-multi')?.tradeRoute).toBeUndefined();
      expect(legacyGiftParsed.payload.state.units.find((u) => u.id === 'apc-1')?.isMechanical).toBeUndefined();
    }

    // Legacy save containing a dwarf-race shaman & new artisan unit both load cleanly
    const legacyDwarfShaman = createGameUnit('old-dw-shaman', 'shaman', 'player', { col: 2, row: 1 }, { race: 'dwarf' });
    const newArtisan = createGameUnit('new-artisan', 'artisan', 'player', { col: 2, row: 2 }, { race: 'dwarf' });
    const dwarfRaw = serializeGameSave({ ...base, units: [...base.units, legacyDwarfShaman, newArtisan] }, true);
    const dwarfParsed = parseGameSave(dwarfRaw);
    expect(dwarfParsed.ok).toBe(true);
    if (dwarfParsed.ok) {
      expect(dwarfParsed.payload.state.units.find((u) => u.id === 'old-dw-shaman')?.typeId).toBe('shaman');
      expect(dwarfParsed.payload.state.units.find((u) => u.id === 'new-artisan')?.typeId).toBe('artisan');
    }
  });

  it('preserves dragonRiderFeudTriggered on round-trip and defaults legacy saves to false', () => {
    const base = createInitialSkirmishState(20261231, 'twin-castles', { player: 'human', enemy: 'dragonkin' }, 2);
    const feudState = {
      ...base,
      dragonRiderFeudTriggered: true,
    };
    const raw = serializeGameSave(feudState, true);
    const parsed = parseGameSave(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.state.dragonRiderFeudTriggered).toBe(true);
    }

    const legacyObj = JSON.parse(raw);
    delete legacyObj.state.dragonRiderFeudTriggered;
    const legacyParsed = parseGameSave(JSON.stringify(legacyObj));
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(Boolean(legacyParsed.payload.state.dragonRiderFeudTriggered)).toBe(false);
    }
  });

  it('preserves researchedRacialTechs on round-trip, defaults legacy saves to {}, and safely loads legacy saves containing hero-gobrou', () => {
    const base = createInitialSkirmishState(20261230, 'twin-castles', { player: 'tauren', enemy: 'goblin' }, 2);
    const techState = {
      ...base,
      researchedRacialTechs: {
        player: ['tauren-t1', 'tauren-t2'],
        enemy: ['goblin-t1'],
      },
    };
    const raw = serializeGameSave(techState, true);
    const parsed = parseGameSave(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.state.researchedRacialTechs?.player).toEqual([
        'tauren-t1',
        'tauren-t2',
      ]);
      expect(parsed.payload.state.researchedRacialTechs?.enemy).toEqual(['goblin-t1']);
    }

    // 舊存檔缺少 researchedRacialTechs 且場上殘留舊版 hero-gobrou 單位時，仍可安全讀取不報錯
    const legacyObj = JSON.parse(raw);
    delete legacyObj.state.researchedRacialTechs;
    legacyObj.state.units.push({
      id: 'legacy-gobrou',
      typeId: 'hero-gobrou',
      name: '哥布朗',
      faction: 'enemy',
      race: 'goblin',
      alignment: 'chaotic',
      level: 2,
      hp: 38,
      maxHp: 38,
      movesLeft: 5,
      maxMoves: 5,
      xp: 0,
      maxXp: 40,
      hasMoved: false,
      hasAttacked: false,
      isHero: true,
      position: { col: 0, row: 0 },
      weapons: [
        { id: 'goblin-blade', name: '哥布林短劍', damage: 7, strikes: 3, range: 'melee', type: 'blade' },
      ],
    });
    const legacyParsed = parseGameSave(JSON.stringify(legacyObj));
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.payload.state.researchedRacialTechs).toEqual({});
      expect(
        legacyParsed.payload.state.units.some((u) => u.typeId === 'hero-gobrou'),
      ).toBe(true);
    }
  });

  it('round-trips 6-player (beast-tide-pass-6p), 8-player (beast-tide-pass-8p), and 12-player (beast-tide-pass-12p) states with all nests intact', () => {
    for (const { mapId, count, expectedWild } of [
      { mapId: 'beast-tide-pass-6p' as const, count: 6 as const, expectedWild: 8 },
      { mapId: 'beast-tide-pass-8p' as const, count: 8 as const, expectedWild: 7 },
      { mapId: 'beast-tide-pass-12p' as const, count: 12 as const, expectedWild: 9 },
    ]) {
      const state = createInitialSkirmishState(20261230, mapId, undefined, count, undefined, {
        sideControl: { player: 'manual', side3: 'manual' },
      });
      const raw = serializeGameSave(state, { player: 'manual', side3: 'manual' });
      const parsed = parseGameSave(raw);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const loaded = parsed.payload.state;
        expect(loaded.mapId).toBe(mapId);
        expect(loaded.activeSides).toHaveLength(count);
        expect(loaded.turnOrder).toHaveLength(count);
        expect(loaded.nests).toHaveLength(expectedWild + 5);
        expect(loaded.nests?.filter((n) => n.nestKind === 'wild')).toHaveLength(expectedWild);
        expect(loaded.nests?.filter((n) => n.nestKind === 'raid')).toHaveLength(5);
        expect(Object.keys(loaded.startingKeepCoords ?? {})).toHaveLength(count);
      }
    }
  });

  it('preserves 21-player All-Race Grand Brawl state (allRaceBrawl flag, 12 merc camps, 7 wild + 5 mini dragons + 1 Onyxia) on round-trip', () => {
    const brawl = createInitialSkirmishState(20261230, 'azeroth-grand-war', undefined, 21, undefined, {
      sideControl: { player: 'manual' },
    });
    const raw = serializeGameSave(brawl, { player: 'manual' });
    const parsed = parseGameSave(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const loaded = parsed.payload.state;
      expect(loaded.allRaceBrawl).toBe(true);
      expect(loaded.activeSides).toHaveLength(21);
      expect(loaded.nests?.filter((n) => n.nestKind === 'wild')).toHaveLength(7);
      expect(loaded.nests?.filter((n) => n.nestKind === 'raid' && n.raidTier === 'mini')).toHaveLength(5);
      expect(loaded.nests?.filter((n) => n.nestKind === 'raid' && n.raidTier === 'major')).toHaveLength(1);
    }
  });

  it('preserves classic elite / rare-elite, new wild poolFamily, and Beast Tide wave leader fields across save/load round-trip', () => {
    const base = createInitialSkirmishState(20261230, 'beast-tide-pass-12p', undefined, 12);
    const waveLeader = createGameUnit('wl-1', 'rare-elite', 'creep', { col: 43, row: 24 }, {
      race: 'creep',
      nestId: base.nests?.find((n) => n.nestKind === 'wild')?.id,
      wildRole: 'wandering',
      isElite: true,
      eliteTier: 'rare-elite',
      isWaveLeader: true,
      isDetectorElite: true,
    });
    const devilsaurLeader = createGameUnit('wl-dino', 'devilsaur', 'creep', { col: 44, row: 24 }, {
      race: 'creep',
      nestId: base.nests?.find((n) => n.nestKind === 'wild')?.id,
      wildRole: 'wandering',
      isElite: true,
      eliteTier: 'rare-elite',
      isWaveLeader: true,
      isDetectorElite: true,
    });
    const moltenGiant = createGameUnit('wl-molten', 'molten-giant', 'creep', { col: 45, row: 24 }, {
      race: 'creep',
      wildRole: 'wandering',
      isElite: true,
      eliteTier: 'elite',
    });
    const withLeader = {
      ...base,
      units: [...base.units, waveLeader, devilsaurLeader, moltenGiant],
    };
    const raw = serializeGameSave(withLeader, true);
    const parsed = parseGameSave(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const loadedLeader = parsed.payload.state.units.find((u) => u.id === 'wl-1')!;
      expect(loadedLeader.eliteTier).toBe('rare-elite');
      expect(loadedLeader.isWaveLeader).toBe(true);
      expect(loadedLeader.isDetectorElite).toBe(true);

      const loadedDino = parsed.payload.state.units.find((u) => u.id === 'wl-dino')!;
      expect(loadedDino.typeId).toBe('devilsaur');
      expect(loadedDino.eliteTier).toBe('rare-elite');
      expect(loadedDino.isWaveLeader).toBe(true);

      const loadedMolten = parsed.payload.state.units.find((u) => u.id === 'wl-molten')!;
      expect(loadedMolten.typeId).toBe('molten-giant');
      expect(loadedMolten.eliteTier).toBe('elite');

      // WildNest poolFamily is preserved across save/load
      const wildPoolFamilies = (parsed.payload.state.nests ?? [])
        .filter((n) => n.nestKind === 'wild')
        .map((n) => n.poolFamily);
      expect(wildPoolFamilies.length).toBe(9);
      expect(wildPoolFamilies.every((f) => Boolean(f))).toBe(true);

      // Opening rare spawns are also preserved (excluding our injected wl-molten)
      const openingRares = parsed.payload.state.units.filter(
        (u) =>
          u.faction === 'creep' &&
          !u.isWaveLeader &&
          u.id !== 'wl-molten' &&
          Boolean(u.eliteTier),
      );
      expect(openingRares).toHaveLength(2);

      // territoryRings are preserved across save/load round-trip
      expect(parsed.payload.state.territoryRings).toEqual(base.territoryRings);
      expect(Object.keys(parsed.payload.state.territoryRings ?? {}).length).toBeGreaterThan(0);
    }

    // Legacy save with corrupted cross-family guardian (murloc nest guarded by gnoll-warlord) is auto-repaired on load
    const baseRaw = JSON.parse(serializeGameSave(base, true));
    const murlocNest = {
      id: 'nest-murloc-legacy',
      family: 'murloc',
      poolFamily: 'murloc',
      center: { col: 10, row: 10 },
      level: 1,
      guardianUnitId: 'legacy-bad-guard',
      nextUpgradeTurn: 8,
      nextSpawnTurn: 5,
      alive: true,
      nestKind: 'wild',
    };
    const badGuard = createGameUnit('legacy-bad-guard', 'gnoll-warlord', 'creep', { col: 10, row: 10 }, {
      race: 'creep',
      nestId: 'nest-murloc-legacy',
      wildRole: 'guardian',
      isElite: true,
    });
    baseRaw.state.nests = [...(baseRaw.state.nests ?? []), murlocNest];
    baseRaw.state.units = [...baseRaw.state.units, badGuard];
    delete baseRaw.state.territoryRings;
    const repaired = parseGameSave(JSON.stringify(baseRaw));
    expect(repaired.ok).toBe(true);
    if (repaired.ok) {
      const fixed = repaired.payload.state.units.find((u) => u.id === 'legacy-bad-guard')!;
      expect(fixed.typeId).toBe('murloc-oracle');
      expect(repaired.payload.state.territoryRings).toBeUndefined();
    }
  });

  it('preserves cleared wild nest respawnTurn, expanded castle territoryRings, and territory income across save/load', () => {
    let st = createInitialSkirmishState(20270101, 'beast-tide-pass-6p', undefined, 6, undefined, {
      sideControl: { player: 'manual' },
    });
    const keepCoord = st.startingKeepCoords!.player!;
    st = {
      ...st,
      activeFaction: 'player',
      gold: { ...st.gold, player: 3000 },
    };
    // Upgrade player castle Lv1 -> Lv6 (R7)
    for (let lv = 2; lv <= 6; lv++) {
      const upg = upgradeBuilding(st, keepCoord);
      expect(upg.upgraded).toBe(true);
      st = upg.state;
    }

    // Clear one wild nest so respawnTurn is recorded
    const wildNest = (st.nests ?? []).find((n) => n.nestKind === 'wild' && n.alive)!;
    const cleared = clearWildNest(
      { ...st, units: st.units.filter((u) => u.id !== wildNest.guardianUnitId) },
      wildNest.id,
      'player',
    );
    const clearedNestBefore = (cleared.nests ?? []).find((n) => n.id === wildNest.id)!;
    expect(clearedNestBefore.respawnTurn).toBeGreaterThan(cleared.turn);
    const incomeBefore = getFactionIncome(cleared, 'player');
    expect(incomeBefore.territoryIncome).toBeGreaterThan(0);

    const raw = serializeGameSave(cleared, { player: 'manual' });
    const parsed = parseGameSave(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const loaded = parsed.payload.state;
      const loadedNest = (loaded.nests ?? []).find((n) => n.id === wildNest.id)!;
      expect(loadedNest.alive).toBe(false);
      expect(loadedNest.respawnTurn).toBe(clearedNestBefore.respawnTurn);
      expect(loaded.territoryRings).toEqual(cleared.territoryRings);
      const incomeAfter = getFactionIncome(loaded, 'player');
      expect(incomeAfter.territoryTileCount).toBe(incomeBefore.territoryTileCount);
      expect(incomeAfter.territoryIncomeCap).toBe(incomeBefore.territoryIncomeCap);
      expect(incomeAfter.territoryIncome).toBe(incomeBefore.territoryIncome);
      expect(incomeAfter.totalIncome).toBe(incomeBefore.totalIncome);
      expect(getSideHeroCounts(loaded, 'player')).toEqual(getSideHeroCounts(cleared, 'player'));
    }
  });
});
