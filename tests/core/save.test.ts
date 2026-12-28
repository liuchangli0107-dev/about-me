import { describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  parseGameSave,
  serializeGameSave,
} from '../../src/core/save';
import {
  createInitialSkirmishState,
  endTurn,
  getTurnOrder,
  moveUnit,
  recruitUnit,
  getRecruitableCastleHexes,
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
});
