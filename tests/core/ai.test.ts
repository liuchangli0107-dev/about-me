import { describe, expect, it } from 'vitest';
import { chooseBestUnitAction, runAiTurn, stepAiRecruit } from '../../src/core/ai';
import { hexKey } from '../../src/core/hex';
import { createMapFromAscii } from '../../src/core/map';
import { createFixedRng } from '../../src/core/rng';
import {
  DEFAULT_FACTION_MATCHUP,
  buildDefaultCastleOwners,
  createGameUnit,
  createGoldMap,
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
});
