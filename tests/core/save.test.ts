import { describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  parseGameSave,
  serializeGameSave,
} from '../../src/core/save';
import {
  createInitialSkirmishState,
  endTurn,
  moveUnit,
  recruitUnit,
  getRecruitableCastleHexes,
} from '../../src/core/state';

describe('Save/Load serialization and validation', () => {
  it('round-trips a full mid-game state including factions, gold, villages, and recruited units', () => {
    let state = createInitialSkirmishState(12345, undefined, {
      player: 'rebels',
      enemy: 'knalgans',
    });

    // Recruit an Elvish Shaman at blue castle & advance turn
    const castle = getRecruitableCastleHexes(state, 'player')[0];
    const rec = recruitUnit(state, 'elvish-shaman', castle);
    expect(rec.recruitedUnit).not.toBeNull();
    state = rec.state;

    // Move first unit and end turns
    const moved = moveUnit(state, state.units[0].id, { col: 2, row: 1 });
    if (moved.moved) {
      state = moved.state;
    }
    state = endTurn(endTurn(state));

    const json = serializeGameSave(state, true, '森林精靈大戰矮人', '2026-12-18T06:35:00.000Z');
    const parsed = parseGameSave(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.version).toBe(SAVE_SCHEMA_VERSION);
      expect(parsed.payload.label).toBe('森林精靈大戰矮人');
      expect(parsed.payload.vsAi).toBe(true);
      expect(parsed.payload.savedAt).toBe('2026-12-18T06:35:00.000Z');
      expect(parsed.payload.state).toEqual(state);
      expect(parsed.payload.summary.turn).toBe(state.turn);
      expect(parsed.payload.summary.playerUnits).toBe(4);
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
});
