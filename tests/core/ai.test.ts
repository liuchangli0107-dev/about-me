import { describe, expect, it } from 'vitest';
import {
  AI_DIFFICULTY_WEIGHTS,
  chooseBestUnitAction,
  runAiTurn,
  stepAiDiplomacyAndEconomy,
  stepAiRacialResearch,
  stepAiRecruit,
  stepAiUnit,
} from '../../src/core/ai';
import { hexKey } from '../../src/core/hex';
import { createMapFromAscii } from '../../src/core/map';
import { createFixedRng } from '../../src/core/rng';
import {
  DEFAULT_FACTION_MATCHUP,
  ENVOY_TEMPLATE_ID,
  buildDefaultCastleOwners,
  buildInitialBuildingHp,
  createGameUnit,
  createGoldMap,
  getResearchedRacialTechs,
  hasNonAggressionTreaty,
  type AiDifficulty,
  type GameState,
} from '../../src/core/state';
import { parseWmlUnits } from '../../src/core/wml';

function makeAiState(overrides: Partial<GameState> & Pick<GameState, 'map' | 'units'>): GameState {
  return {
    fallenUnits: [],
    turn: 1,
    activeFaction: 'enemy',
    factions: DEFAULT_FACTION_MATCHUP,
    timeOfDay: 'night',
    villageOwners: {},
    castleOwners: buildDefaultCastleOwners(overrides.map),
    gold: createGoldMap({ player: 20, enemy: 0 }),
    nextUnitSeq: 1,
    winner: null,
    rngSeed: 10,
    log: [],
    ...overrides,
  };
}

describe('Scoring AI decision making', () => {
  it('prioritizes capturing a reachable unowned village when no enemy is in attack range', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGVGGG',
      'GGGGGG',
    ]);
    const aiUnit = createGameUnit('e1', 'warrior', 'enemy', { col: 0, row: 1 }, {
      race: 'orc',
      alignment: 'chaotic',
    });
    const farPlayer = createGameUnit('p1', 'warrior', 'player', { col: 5, row: 1 });

    const state = makeAiState({ map, units: [aiUnit, farPlayer] });

    const action = chooseBestUnitAction(state, 'e1');
    expect(action).not.toBeNull();
    expect(action?.kind).toBe('move');
    if (action?.kind === 'move') {
      expect(action.moveTo).toEqual({ col: 2, row: 1 });
    }
  });

  it('prioritizes killing a low-HP target and prefers unretaliated ranged attacks', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const aiArcher = createGameUnit('e-bow', 'hunter', 'enemy', { col: 2, row: 0 }, {
      race: 'orc',
      alignment: 'chaotic',
    });
    const lowHpCavalry = createGameUnit('p-low', 'warrior', 'player', { col: 3, row: 0 }, {
      hp: 6,
    });
    const healthyBowman = createGameUnit('p-full', 'hunter', 'player', { col: 1, row: 0 }, {
      hp: 32,
    });

    const state = makeAiState({
      map,
      units: [aiArcher, lowHpCavalry, healthyBowman],
      rngSeed: 20,
    });

    const action = chooseBestUnitAction(state, 'e-bow');
    expect(action?.kind).toBe('move_and_attack');
    if (action?.kind === 'move_and_attack') {
      expect(action.targetId).toBe('p-low');
      expect(action.weaponId).toBe('concussive-shot');
    }
  });

  it('retreats a critically wounded AI unit onto a healing village/castle instead of idling', () => {
    const map = createMapFromAscii([
      'CGGGGG',
      'GGGGGG',
    ]);
    const woundedAi = createGameUnit('e1', 'warrior', 'enemy', { col: 2, row: 0 }, {
      race: 'orc',
      hp: 8,
      alignment: 'chaotic',
    });
    const healthyPlayer = createGameUnit('p1', 'warrior', 'player', { col: 5, row: 1 }, {
      hp: 38,
    });

    const state = makeAiState({
      map,
      units: [woundedAi, healthyPlayer],
      timeOfDay: 'day',
      rngSeed: 30,
    });

    const action = chooseBestUnitAction(state, 'e1');
    expect(action?.kind).toBe('move');
    if (action?.kind === 'move') {
      expect(action.moveTo).toEqual({ col: 0, row: 0 });
    }
  });

  it('recruits reinforcements at empty friendly castle when AI has sufficient gold', () => {
    const map = createMapFromAscii([
      'CGGGGC',
      'GGGGGG',
    ]);
    const aiUnit = createGameUnit('e1', 'warrior', 'enemy', { col: 4, row: 0 }, {
      race: 'orc',
      alignment: 'chaotic',
    });
    const playerUnit = createGameUnit('p1', 'warrior', 'player', { col: 1, row: 1 });

    const state = makeAiState({
      map,
      units: [aiUnit, playerUnit],
      gold: createGoldMap({ player: 20, enemy: 18 }),
    });

    const step = stepAiRecruit(state);
    expect(step.action?.kind).toBe('recruit');
    expect(step.state.units.filter((u) => u.faction === 'enemy')).toHaveLength(2);
    expect(step.state.gold.enemy).toBeLessThan(18);
  });

  it('executes full AI turn and automatically ends turn back to player', () => {
    const map = createMapFromAscii([
      'GGVGGG',
      'GGGGGG',
    ]);
    const aiUnit = createGameUnit('e1', 'warrior', 'enemy', { col: 0, row: 0 }, {
      race: 'orc',
      alignment: 'chaotic',
    });
    const playerUnit = createGameUnit('p1', 'warrior', 'player', { col: 5, row: 1 });

    const state = makeAiState({
      map,
      units: [aiUnit, playerUnit],
      turn: 2,
      timeOfDay: 'dawn',
      gold: createGoldMap({ enemy: 0 }),
      rngSeed: 40,
    });

    const res = runAiTurn(state, createFixedRng([0.1]));
    expect(res.actions).toHaveLength(1);
    expect(res.state.villageOwners[hexKey({ col: 2, row: 0 })]).toBe('enemy');
    expect(res.state.activeFaction).toBe('player');
    expect(res.state.turn).toBe(3);
    expect(res.state.timeOfDay).toBe('day');
  });

  it('supports running AI for the blue (player) side as well as full AI vs AI turn cycles', () => {
    const map = createMapFromAscii([
      'CGVGGGVC',
      'GGGGGGGG',
    ]);
    const blueUnit = createGameUnit('p1', 'warrior', 'player', { col: 1, row: 0 });
    const redUnit = createGameUnit('e1', 'warrior', 'enemy', { col: 6, row: 0 }, {
      race: 'orc',
      alignment: 'chaotic',
    });

    const initial = makeAiState({
      map,
      units: [blueUnit, redUnit],
      activeFaction: 'player',
      gold: createGoldMap({ player: 20, enemy: 20 }),
    });

    // Blue AI takes turn -> moves/captures, recruits at blue castle (0,0), hands turn to enemy
    const afterBlueAi = runAiTurn(initial, createFixedRng([0.2]));
    expect(afterBlueAi.actions.length).toBeGreaterThan(0);
    expect(afterBlueAi.state.activeFaction).toBe('enemy');
    expect(afterBlueAi.state.units.filter((u) => u.faction === 'player').length).toBe(2);

    // Red AI takes turn -> recruits & moves on Turn 1, advances to Turn 2
    const afterRedAi = runAiTurn(afterBlueAi.state, createFixedRng([0.2]));
    expect(afterRedAi.actions.length).toBeGreaterThan(0);
    expect(afterRedAi.state.activeFaction).toBe('player');
    expect(afterRedAi.state.turn).toBe(2);
    expect(afterRedAi.state.units.filter((u) => u.faction === 'enemy').length).toBeGreaterThanOrEqual(2);
  });

  it('prevents same-camp Alliance and Horde AI races from attacking each other', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const humanAi = createGameUnit('p1', 'warrior', 'player', { col: 1, row: 0 }, {
      race: 'human',
    });
    const nightElf = createGameUnit('s3', 'warrior', 'side3', { col: 2, row: 0 }, {
      race: 'night-elf',
      hp: 1,
    });
    const allianceState = makeAiState({
      map,
      units: [humanAi, nightElf],
      activeFaction: 'player',
    });
    expect(chooseBestUnitAction(allianceState, 'p1')?.kind).not.toBe('move_and_attack');

    const orcAi = createGameUnit('e1', 'warrior', 'enemy', { col: 1, row: 0 }, {
      race: 'orc',
      alignment: 'chaotic',
    });
    const tauren = createGameUnit('s6', 'warrior', 'side6', { col: 2, row: 0 }, {
      race: 'tauren',
      hp: 1,
    });
    const hordeState = makeAiState({
      map,
      units: [orcAi, tauren],
      activeFaction: 'enemy',
    });
    expect(chooseBestUnitAction(hordeState, 'e1')?.kind).not.toBe('move_and_attack');
  });

  it('respects custom racial friendliness (-100..+100) priority and >=0 ceasefire for AI targeting', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const pandaren = createGameUnit('s4', 'warrior', 'side4', { col: 2, row: 0 }, {
      race: 'pandaren',
      alignment: 'neutral',
    });
    const human = createGameUnit('p1', 'warrior', 'player', { col: 1, row: 0 }, {
      race: 'human',
      alignment: 'neutral',
      hp: 25,
    });
    const orc = createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 0 }, {
      race: 'orc',
      alignment: 'neutral',
      hp: 25,
    });

    const preferOrc = makeAiState({
      map,
      units: [pandaren, human, orc],
      activeFaction: 'side4',
      timeOfDay: 'day',
      racialHatred: {
        'pandaren->orc': -100,
        'pandaren->human': -10,
      },
    });
    const atkOrc = chooseBestUnitAction(preferOrc, 's4');
    expect(atkOrc?.kind).toBe('move_and_attack');
    if (atkOrc?.kind === 'move_and_attack') {
      expect(atkOrc.targetId).toBe('e1');
    }

    const ceasefire = makeAiState({
      map,
      units: [pandaren, human, orc],
      activeFaction: 'side4',
      racialHatred: {
        'pandaren->orc': 0,
        'pandaren->human': 25,
      },
    });
    expect(chooseBestUnitAction(ceasefire, 's4')?.kind).not.toBe('move_and_attack');
  });

  it('deprioritizes rushing shared hybrid heroes in early turns (turn <= 4) so AI recruits core units first', () => {
    const map = createMapFromAscii([
      'CGGGG',
      'GGGGG',
      'GGGGC',
    ]);
    const state = makeAiState({
      map,
      turn: 1,
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
      castleOwners: { '0,0': 'player', '4,2': 'enemy' },
      gold: createGoldMap({ player: 100, enemy: 100 }),
      units: [
        createGameUnit('p1', 'warrior', 'player', { col: 1, row: 0 }, { race: 'human' }),
        createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 2 }, { race: 'orc' }),
      ],
    });
    const rec = stepAiRecruit(state);
    expect(rec.action?.kind).toBe('recruit');
    if (rec.action?.kind === 'recruit') {
      expect(rec.action.templateId).not.toBe('hero-hybrid-rexxar');
      expect(rec.action.templateId).not.toBe('hero-hybrid-garona');
    }
  });

  it('never targets friendly/neutral envoys in AI decisions while hostile AI still targets visible envoys', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
    ]);
    const envoy = {
      ...createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', { col: 2, row: 0 }, {
        race: 'human',
        alignment: 'lawful',
      }),
      isEnvoy: true,
      stealth: false,
    };
    const neutralAi = createGameUnit('s3', 'warrior', 'side3', { col: 1, row: 0 }, { race: 'pandaren' });
    const hostileAi = createGameUnit('e1', 'warrior', 'enemy', { col: 3, row: 0 }, { race: 'orc' });

    const neutralState = makeAiState({
      map,
      activeSides: ['player', 'enemy', 'side3'],
      activeFaction: 'side3',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'pandaren' },
      units: [envoy, neutralAi, hostileAi],
    });
    expect(chooseBestUnitAction(neutralState, 's3')?.kind).not.toBe('move_and_attack');

    const hostileState = makeAiState({
      map,
      activeSides: ['player', 'enemy', 'side3'],
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'pandaren' },
      units: [envoy, neutralAi, hostileAi],
    });
    const hostileAction = chooseBestUnitAction(hostileState, 'e1');
    expect(hostileAction?.kind).toBe('move_and_attack');
    if (hostileAction?.kind === 'move_and_attack') {
      expect(hostileAction.targetId).toBe('p-envoy');
    }
  });

  it('prevents friendly/neutral/treaty AI from attacking allied units (including hired mercenaries) or sieging allied castles/villages', () => {
    const map = createMapFromAscii([
      'CGVGGG',
      'GGGGGG',
      'GGCGGE',
    ].map((r) => r.replace('E', 'C')));
    // Player = human (Alliance), Side3 = night-elf (Alliance, friendly +50), Enemy = orc (Hostile -60)
    // Player owns castle (0,0), village (2,0), and has a hired mercenary with race='creep' at (1,0)
    const pMerc = createGameUnit('p-merc', 'merc-centaur-raider', 'player', { col: 1, row: 0 }, { race: 'creep' });
    const allyAi = createGameUnit('s3-1', 'warrior', 'side3', { col: 1, row: 1 }, { race: 'night-elf' });
    const allyAiMerc = createGameUnit('s3-merc', 'merc-centaur-raider', 'side3', { col: 2, row: 1 }, { race: 'creep' });
    const hostileOrc = createGameUnit('e1', 'warrior', 'enemy', { col: 5, row: 2 }, { race: 'orc' });

    const state = makeAiState({
      map,
      activeSides: ['player', 'enemy', 'side3'],
      activeFaction: 'side3',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc', side3: 'night-elf' },
      castleOwners: { '0,0': 'player', '2,2': 'side3', '5,2': 'enemy' },
      villageOwners: { '2,0': 'player' },
      buildingHp: buildInitialBuildingHp(map),
      units: [pMerc, allyAi, allyAiMerc, hostileOrc],
    });

    // Neither night-elf warrior nor night-elf's hired mercenary should attack player's mercenary or siege player's castle/village!
    const act1 = chooseBestUnitAction(state, 's3-1');
    expect(act1?.kind).not.toBe('move_and_siege');
    if (act1?.kind === 'move_and_attack') {
      expect(act1.targetId).not.toBe('p-merc');
    }
    const actMerc = chooseBestUnitAction(state, 's3-merc');
    expect(actMerc?.kind).not.toBe('move_and_siege');
    if (actMerc?.kind === 'move_and_attack') {
      expect(actMerc.targetId).not.toBe('p-merc');
    }

    // Even when orc is hostile to player, signing a non-aggression treaty blocks orc from sieging player's castle/village or attacking player,
    // while orc STILL legally sieges hostile side3's castle (2,2)
    const orcNextToPlayer: GameState = {
      ...state,
      activeFaction: 'enemy',
      treaties: [{ id: 'nap-1', type: 'non_aggression', sideA: 'player', sideB: 'enemy', signedTurn: 1 }],
      units: [
        pMerc,
        createGameUnit('e-adj', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'orc' }),
        createGameUnit('s3-far', 'warrior', 'side3', { col: 5, row: 1 }, { race: 'night-elf' }),
      ],
    };
    const orcWithTreatyAct = chooseBestUnitAction(orcNextToPlayer, 'e-adj');
    expect(orcWithTreatyAct?.kind).toBe('move_and_siege');
    if (orcWithTreatyAct?.kind === 'move_and_siege') {
      // Must target hostile side3 castle (2,2), never treaty-partner player's castle (0,0) or village (2,0)
      expect(orcWithTreatyAct.targetCoord).toEqual({ col: 2, row: 2 });
    }

    // With treaty signed with BOTH player and side3 (or only player buildings reachable), orc must not siege player or attack pMerc
    const orcAllTreaty: GameState = {
      ...orcNextToPlayer,
      treaties: [
        { id: 'nap-1', type: 'non_aggression', sideA: 'player', sideB: 'enemy', signedTurn: 1 },
        { id: 'nap-2', type: 'mutual_defense', sideA: 'side3', sideB: 'enemy', signedTurn: 1 },
      ],
    };
    const orcAllTreatyAct = chooseBestUnitAction(orcAllTreaty, 'e-adj');
    expect(orcAllTreatyAct?.kind).not.toBe('move_and_siege');
    expect(orcAllTreatyAct?.kind).not.toBe('move_and_attack');
  });

  it('tunes pure tactical weights across casual / normal / hard without breaking hero quota or envoy/treaty protection', () => {
    // Hard prioritizes high-threat & wild-nest targets more aggressively than casual
    expect(AI_DIFFICULTY_WEIGHTS.hard.killFocusWeight).toBeGreaterThan(
      AI_DIFFICULTY_WEIGHTS.normal.killFocusWeight,
    );
    expect(AI_DIFFICULTY_WEIGHTS.normal.killFocusWeight).toBeGreaterThan(
      AI_DIFFICULTY_WEIGHTS.casual.killFocusWeight,
    );
    expect(AI_DIFFICULTY_WEIGHTS.hard.nestClearBonus).toBeGreaterThan(
      AI_DIFFICULTY_WEIGHTS.casual.nestClearBonus,
    );

    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
      'GGGGGG',
    ]);
    const aiAttacker = createGameUnit('e1', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'orc' });
    const wildBoss = createGameUnit('w-boss', 'gnoll-warlord', 'creep', { col: 2, row: 1 }, {
      race: 'creep',
      nestId: 'nest-1',
      isElite: true,
    });
    // Against a full-HP Lv2 elite boss, cautious casual AI holds back while hard AI commits to clearing the nest
    const casualVsBoss = chooseBestUnitAction(
      makeAiState({ map, aiDifficulty: 'casual', units: [aiAttacker, wildBoss] }),
      'e1',
    );
    const hardVsBoss = chooseBestUnitAction(
      makeAiState({ map, aiDifficulty: 'hard', units: [aiAttacker, wildBoss] }),
      'e1',
    );
    expect(hardVsBoss?.kind).toBe('move_and_attack');
    expect(hardVsBoss!.score).toBeGreaterThan(casualVsBoss!.score);

    // Against a wounded wild patrol unit, both attack and hard gives a markedly higher focus-fire + nest-clear score
    const woundedPatrol = createGameUnit('w-patrol', 'gnoll-raider', 'creep', { col: 2, row: 1 }, {
      race: 'creep',
      nestId: 'nest-1',
      hp: 12,
    });
    const casualAct = chooseBestUnitAction(
      makeAiState({ map, aiDifficulty: 'casual', units: [aiAttacker, woundedPatrol] }),
      'e1',
    );
    const hardAct = chooseBestUnitAction(
      makeAiState({ map, aiDifficulty: 'hard', units: [aiAttacker, woundedPatrol] }),
      'e1',
    );
    expect(casualAct?.kind).toBe('move_and_attack');
    expect(hardAct?.kind).toBe('move_and_attack');
    expect(hardAct!.score).toBeGreaterThan(casualAct!.score);

    // Even on hard difficulty, AI still obeys 3-track hero quota and never attacks friendly envoys or treaty partners
    const castleMap = createMapFromAscii([
      'CGGGGG',
      'GGGGGG',
      'GGGGGC',
    ]);
    const alreadyHasExtraHero = createGameUnit('e-h1', 'hero-hybrid-rexxar', 'enemy', { col: 0, row: 1 }, {
      race: 'orc',
      isHero: true,
      isHybridHero: true,
    });
    const alreadyHasRacialHero1 = createGameUnit('e-rh1', 'hero-orc', 'enemy', { col: 1, row: 0 }, {
      race: 'orc',
      isHero: true,
    });
    const alreadyHasRacialHero2 = createGameUnit('e-rh2', 'hero-orc-grommash', 'enemy', { col: 1, row: 1 }, {
      race: 'orc',
      isHero: true,
    });
    const quotaState = makeAiState({
      map: castleMap,
      aiDifficulty: 'hard',
      turn: 6,
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
      castleOwners: { '0,0': 'enemy', '5,2': 'player' },
      gold: createGoldMap({ enemy: 200, player: 100 }),
      units: [
        alreadyHasExtraHero,
        alreadyHasRacialHero1,
        alreadyHasRacialHero2,
        createGameUnit('p1', 'warrior', 'player', { col: 5, row: 2 }, { race: 'human' }),
      ],
    });
    const recruitStep = stepAiRecruit(quotaState);
    expect(recruitStep.action?.kind).toBe('recruit');
    if (recruitStep.action?.kind === 'recruit') {
      // Must NOT recruit another hero once racial & extra hero quotas are filled
      expect(recruitStep.action.templateId.startsWith('hero-')).toBe(false);
    }

    const friendlyEnvoyState = makeAiState({
      map: castleMap,
      aiDifficulty: 'hard',
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'night-elf' },
      castleOwners: { '0,0': 'enemy', '5,2': 'player' },
      units: [
        createGameUnit('e-w', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'night-elf' }),
        createGameUnit('p-envoy', ENVOY_TEMPLATE_ID, 'player', { col: 2, row: 1 }, {
          race: 'human',
          isEnvoy: true,
          stealth: true,
          revealedToSides: ['enemy'],
        }),
      ],
    });
    const hardVsFriendlyEnvoy = chooseBestUnitAction(friendlyEnvoyState, 'e-w');
    expect(hardVsFriendlyEnvoy?.kind).not.toBe('move_and_attack');
  });

  it('executes caravan trade, diplomatic treaties, and prisoner rescue/exchange for both normal and hard AI', () => {
    const difficulties: readonly AiDifficulty[] = ['normal', 'hard'];

    for (const diff of difficulties) {
      // 1. Caravan trade: caravan moves toward friendly castle >= 3 hexes from origin and completes tradeWithCastle
      const tradeMap = createMapFromAscii([
        'CGGGGC',
        'GGGGGG',
      ]);
      const caravan = createGameUnit('e-caravan', 'kodo-caravan', 'enemy', { col: 3, row: 0 }, {
        race: 'goblin',
        isCaravan: true,
        caravanOrigin: { col: 0, row: 0 },
      });
      const tradeState = makeAiState({
        map: tradeMap,
        aiDifficulty: diff,
        turn: 2,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'goblin' },
        castleOwners: { '0,0': 'enemy', '5,0': 'player' },
        gold: createGoldMap({ enemy: 30, player: 30 }),
        units: [
          caravan,
          createGameUnit('p-guard', 'warrior', 'player', { col: 5, row: 1 }, { race: 'human' }),
        ],
      });
      const afterTrade = stepAiUnit(tradeState, 'e-caravan');
      expect(afterTrade.state.gold.enemy).toBeGreaterThan(30);

      // 2. Diplomacy: friendly gnome AI recruits an envoy and signs non-aggression treaty with dwarf (+50 friendliness)
      const dipMap = createMapFromAscii([
        'CGGGC',
        'GGGGG',
      ]);
      const dipState = makeAiState({
        map: dipMap,
        aiDifficulty: diff,
        turn: 1,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'dwarf', enemy: 'gnome' },
        castleOwners: { '0,0': 'enemy', '4,0': 'player' },
        gold: createGoldMap({ enemy: 80, player: 80 }),
        units: [
          createGameUnit('e-lord', 'warrior', 'enemy', { col: 0, row: 1 }, { race: 'gnome' }),
          createGameUnit('p-lord', 'warrior', 'player', { col: 4, row: 1 }, { race: 'dwarf' }),
        ],
      });
      const afterDipPrep = stepAiDiplomacyAndEconomy(dipState);
      const spawnedEnvoy = afterDipPrep.units.find(
        (u) => u.faction === 'enemy' && u.isEnvoy,
      );
      expect(spawnedEnvoy).toBeDefined();
      const afterEnvoyAct = stepAiUnit(afterDipPrep, spawnedEnvoy!.id);
      expect(hasNonAggressionTreaty(afterEnvoyAct.state, 'enemy', 'player')).toBe(true);

      // 3. Prisoners: AI dispatches a ransom envoy for its captured unit, moves adjacent to captor castle, and completes rescue
      const prisonerState = makeAiState({
        map: dipMap,
        aiDifficulty: diff,
        turn: 2,
        activeFaction: 'enemy',
        factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'orc' },
        castleOwners: { '0,0': 'enemy', '4,0': 'player' },
        gold: createGoldMap({ enemy: 100, player: 50 }),
        prisoners: [
          {
            id: 'pris-1',
            originalSide: 'enemy',
            captorSide: 'player',
            capturedTurn: 1,
            ransomCost: 20,
            unitSnapshot: {
              templateId: 'warrior',
              name: '被俘獸人戰士',
              race: 'orc',
              level: 2,
              xp: 0,
              maxXp: 35,
              maxHp: 40,
              maxMoves: 5,
              alignment: 'chaotic',
              weapons: [
                { id: 'axe', name: '戰斧', range: 'melee', type: 'blade', damage: 8, strikes: 3 },
              ],
            },
          },
        ],
        units: [
          createGameUnit('e-lord', 'warrior', 'enemy', { col: 0, row: 1 }, { race: 'orc' }),
          createGameUnit('p-lord', 'warrior', 'player', { col: 4, row: 1 }, { race: 'human' }),
        ],
      });
      const afterPrisonerDispatch = stepAiDiplomacyAndEconomy(prisonerState);
      const ransomEnvoy = afterPrisonerDispatch.units.find(
        (u) => u.faction === 'enemy' && u.isEnvoy && u.envoyMission?.type === 'ransom',
      );
      expect(ransomEnvoy).toBeDefined();
      const afterEnvoyMove = stepAiUnit(afterPrisonerDispatch, ransomEnvoy!.id);
      // Envoy moves within 1 hex of player's castle (4,0) and immediately completes ransom, restoring the prisoner!
      expect(afterEnvoyMove.state.prisoners?.length ?? 0).toBe(0);
      expect(
        afterEnvoyMove.state.units.some(
          (u) => u.faction === 'enemy' && u.name === '被俘獸人戰士',
        ),
      ).toBe(true);
    }
  });

  it('skips high-altitude trade airships for ground AI attackers, targets them at low altitude, and assigns caravan escorts when guards are plentiful', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
      'GGGGGG',
    ]);
    const groundOrc = createGameUnit('e1', 'warrior', 'enemy', { col: 1, row: 1 }, { race: 'orc' });
    const highAirship = createGameUnit('p-ship', 'trade-airship', 'player', { col: 2, row: 1 }, {
      race: 'goblin',
      flying: true,
      highAltitudeCapable: true,
      isLowAltitude: false,
    });
    const highState = makeAiState({
      map,
      aiDifficulty: 'hard',
      units: [groundOrc, highAirship],
    });
    expect(chooseBestUnitAction(highState, 'e1')?.kind).not.toBe('move_and_attack');

    const lowState = makeAiState({
      map,
      aiDifficulty: 'hard',
      units: [groundOrc, { ...highAirship, isLowAltitude: true }],
    });
    const lowAct = chooseBestUnitAction(lowState, 'e1');
    expect(lowAct?.kind).toBe('move_and_attack');
    if (lowAct?.kind === 'move_and_attack') {
      expect(lowAct.targetId).toBe('p-ship');
    }

    // AI caravan assigns an adjacent guard as escort when AI has >= 3 combat units
    const escortState = makeAiState({
      map,
      aiDifficulty: 'normal',
      activeFaction: 'enemy',
      units: [
        createGameUnit('e-car', 'kodo-caravan', 'enemy', { col: 1, row: 1 }, { race: 'goblin' }),
        createGameUnit('e-g1', 'warrior', 'enemy', { col: 2, row: 1 }, { race: 'orc' }),
        createGameUnit('e-g2', 'warrior', 'enemy', { col: 4, row: 1 }, { race: 'orc' }),
        createGameUnit('e-g3', 'warrior', 'enemy', { col: 5, row: 1 }, { race: 'orc' }),
      ],
    });
    const afterEscort = stepAiDiplomacyAndEconomy(escortState);
    expect(afterEscort.units.find((u) => u.id === 'e-car')?.escorts?.length).toBe(1);
  });

  it('forms a global AI dragon-bloodline alliance and prioritizes attacking Dragon Riders even across treaties once feud is triggered', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
      'GGGGGG',
    ]);
    // Side3 (enemy, dragonkin AI) has a non-aggression treaty with player (human with Dragon Rider),
    // AND is adjacent to another faction's dragonkin unit (side3 -> enemy dragonkin).
    // Once dragonRiderFeudTriggered is active:
    // 1) AI dragonkin does NOT attack another dragon-bloodline unit (global AI dragon alliance)
    // 2) AI dragonkin overrides treaty and prioritizes attacking the Dragon Rider!
    const aiDragon = createGameUnit('e-dk', 'dragonkin-vanguard', 'enemy', { col: 2, row: 1 }, { race: 'dragonkin' });
    const otherDragon = createGameUnit('s3-dk', 'dragonkin-vanguard', 'side3', { col: 3, row: 1 }, { race: 'dragonkin' });
    const dragonRider = createGameUnit('p-dr', 'dragon-rider', 'player', { col: 1, row: 1 }, { race: 'human', flying: true });

    const feudState = makeAiState({
      map,
      dragonRiderFeudTriggered: true,
      activeSides: ['player', 'enemy', 'side3'],
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'dragonkin', side3: 'dragonkin' },
      treaties: [{ id: 'nap-1', type: 'non_aggression', sideA: 'player', sideB: 'enemy', signedTurn: 1 }],
      units: [aiDragon, otherDragon, dragonRider],
    });
    const act = chooseBestUnitAction(feudState, 'e-dk');
    expect(act?.kind).toBe('move_and_attack');
    if (act?.kind === 'move_and_attack') {
      expect(act.targetId).toBe('p-dr');
    }

    // Even when ONLY another dragon-bloodline unit is present (and no Dragon Rider alive anymore),
    // permanent feud lock keeps AI dragon-bloodline units allied (never attacking each other)
    const alliedOnlyState = makeAiState({
      map,
      dragonRiderFeudTriggered: true,
      activeSides: ['enemy', 'side3'],
      activeFaction: 'enemy',
      factions: { ...DEFAULT_FACTION_MATCHUP, enemy: 'dragonkin', side3: 'orc' },
      units: [
        aiDragon,
        createGameUnit('s3-whelp', 'whelp-red', 'side3', { col: 3, row: 1 }, { race: 'creep', isRaidAlly: true }),
      ],
    });
    const alliedAct = chooseBestUnitAction(alliedOnlyState, 'e-dk');
    expect(alliedAct?.kind).not.toBe('move_and_attack');
  });
});

describe('WML (.cfg) unit parser', () => {
  it('parses Wesnoth [unit_type] blocks with attacks and resistance conversion', () => {
    const sampleCfg = `
[unit_type]
    id=Heavy Infantryman
    name= _ "Heavy Infantryman"
    level=1
    alignment=lawful
    hitpoints=38
    movement=4
    [resistance]
        blade=60
        pierce=70
        impact=90
    [/resistance]
    [attack]
        name=mace
        description=_"mace"
        type=impact
        range=melee
        damage=11
        number=2
    [/attack]
[/unit_type]
`;

    const parsed = parseWmlUnits(sampleCfg);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      typeId: 'heavy-infantryman',
      name: 'Heavy Infantryman',
      level: 1,
      alignment: 'lawful',
      maxHp: 38,
      maxMoves: 4,
      weapons: [
        {
          id: 'mace',
          name: 'mace',
          damage: 11,
          strikes: 2,
          range: 'melee',
          type: 'impact',
        },
      ],
      resistances: {
        blade: 40,
        pierce: 30,
        impact: 10,
      },
    });
  });

  it('AI automatically researches unlocked Lv3 racial tech and casts Tauren War Stomp after moving without skipping normal attack', () => {
    const map = createMapFromAscii([
      'GGGGGG',
      'GGGGGG',
      'CGGGGC',
    ]);
    const aiTauren = createGameUnit('e-tau', 'warrior', 'enemy', { col: 3, row: 1 }, {
      race: 'tauren',
    });
    const playerTarget = createGameUnit('p-tgt', 'warrior', 'player', { col: 1, row: 1 }, {
      race: 'human',
      hp: 40,
      maxHp: 40,
    });
    const st = makeAiState({
      map,
      factions: { ...DEFAULT_FACTION_MATCHUP, player: 'human', enemy: 'tauren' },
      castleOwners: { '0,2': 'player', '5,2': 'enemy' },
      castleLevels: { '0,2': 1, '5,2': 3 },
      gold: createGoldMap({ player: 20, enemy: 50 }),
      units: [aiTauren, playerTarget],
    });

    // AI 自動研發 Lv3 牛頭人戰爭踐踏
    const afterResearch = stepAiRacialResearch(st);
    expect(getResearchedRacialTechs(afterResearch, 'enemy')).toContain('tauren-t1');

    // AI 牛頭人移動靠近目標後施放戰爭踐踏（不耗普攻）並接著發動普通攻擊
    const step = stepAiUnit(afterResearch, 'e-tau', createFixedRng([0.01]));
    const tauAfter = step.state.units.find((u) => u.id === 'e-tau')!;
    const tgtAfter = step.state.units.find((u) => u.id === 'p-tgt');
    expect(tauAfter.racialSkillCooldowns?.['tauren-war-stomp']).toBe(3);
    expect(tauAfter.hasAttacked).toBe(true);
    // 戰爭踐踏 (-10) + 普通攻擊傷害，目標血量顯著低於 30
    expect(tgtAfter ? tgtAfter.hp : 0).toBeLessThan(30);
  });
});
