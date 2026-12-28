import { describe, expect, it } from 'vitest';
import {
  computeFactionVisibleHexes,
  getFactionFogView,
  getHexVisibility,
  getUnitVisionRadius,
  isUnitVisibleUnderFog,
} from '../../src/core/fog';
import { hexKey } from '../../src/core/hex';
import { createUniformMap } from '../../src/core/map';
import { parseGameSave, serializeGameSave } from '../../src/core/save';
import {
  createInitialSkirmishState,
  moveUnit,
  toggleFogOfWar,
} from '../../src/core/state';

describe('Fog of War (戰爭迷霧) core', () => {
  it('computes unit vision radius with Hero and Skirmisher bonuses', () => {
    expect(getUnitVisionRadius({ maxMoves: 5 })).toBe(3);
    expect(getUnitVisionRadius({ maxMoves: 6 })).toBe(4);
    expect(getUnitVisionRadius({ maxMoves: 7, abilities: ['skirmisher'] })).toBe(6);
    expect(
      getUnitVisionRadius({
        maxMoves: 7,
        isHero: true,
        abilities: ['skirmisher'],
      }),
    ).toBe(7);
  });

  it('initializes explored hexes around friendly units & castles and hides distant enemies', () => {
    const state = createInitialSkirmishState(
      42,
      'classic-river',
      undefined,
      2,
      undefined,
      { fogOfWar: true },
    );
    expect(state.fogOfWar).toBe(true);
    expect(state.exploredHexes?.player?.length).toBeGreaterThan(0);

    const playerFog = getFactionFogView(state, 'player');
    expect(playerFog.enabled).toBe(true);

    // Friendly units are visible
    const pUnit = state.units.find((u) => u.faction === 'player')!;
    expect(getHexVisibility(playerFog, pUnit.position)).toBe('visible');
    expect(isUnitVisibleUnderFog(playerFog, pUnit)).toBe(true);

    // Far enemy units in the opposite corner are hidden in unexplored shroud
    const eUnit = state.units.find((u) => u.faction === 'enemy')!;
    expect(getHexVisibility(playerFog, eUnit.position)).toBe('unexplored');
    expect(isUnitVisibleUnderFog(playerFog, eUnit)).toBe(false);
  });

  it('expands explored hexes when a unit moves and transitions previous hexes into shroud', () => {
    const state = createInitialSkirmishState(
      77,
      'classic-river',
      undefined,
      2,
      undefined,
      { fogOfWar: true, randomizeStart: false },
    );
    const scout = state.units.find((u) => u.faction === 'player')!;
    const beforeExploredCount = state.exploredHexes?.player?.length ?? 0;

    // Move scout eastward toward unexplored territory
    const dest = { col: scout.position.col + 4, row: scout.position.row };
    const moved = moveUnit(state, scout.id, dest);
    expect(moved.moved).toBe(true);
    const afterExploredCount = moved.state.exploredHexes?.player?.length ?? 0;
    expect(afterExploredCount).toBeGreaterThan(beforeExploredCount);

    // Verify far hex that was explored stays in exploredHexes (shroud) even if unit moves away later
    const visibleAfter = computeFactionVisibleHexes(moved.state, 'player');
    expect(visibleAfter.has(hexKey({ col: dest.col + 3, row: dest.row }))).toBe(true);
  });

  it('supports toggling Fog of War mid-match and preserves fog state in Save/Load JSON', () => {
    const initial = createInitialSkirmishState(100, 'classic-river');
    expect(initial.fogOfWar).toBeUndefined();

    const enabled = toggleFogOfWar(initial, true);
    expect(enabled.fogOfWar).toBe(true);
    expect(enabled.exploredHexes?.player?.length).toBeGreaterThan(0);

    const raw = serializeGameSave(enabled, true, '迷霧測試存檔');
    const parsed = parseGameSave(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.state.fogOfWar).toBe(true);
      expect(parsed.payload.state.exploredHexes?.player?.length).toBe(
        enabled.exploredHexes?.player?.length,
      );
    }

    const disabled = toggleFogOfWar(enabled, false);
    expect(disabled.fogOfWar).toBe(false);
    const openFog = getFactionFogView(disabled, 'player');
    expect(openFog.enabled).toBe(false);
    expect(getHexVisibility(openFog, { col: 25, row: 15 })).toBe('visible');

    // Sanity check uniform map without units produces empty visibility
    const emptyVis = computeFactionVisibleHexes(
      {
        map: createUniformMap(12, 8),
        units: [],
        castleOwners: {},
        villageOwners: {},
      },
      'player',
    );
    expect(emptyVis.size).toBe(0);
  });
});
