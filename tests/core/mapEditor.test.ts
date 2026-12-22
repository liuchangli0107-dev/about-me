import { describe, expect, it } from 'vitest';
import {
  analyzeCustomMap,
  applyEditorBrush,
  createBlankEditableMap,
  mapToAsciiRows,
  mirrorMapHorizontally,
  mirrorMapPointSymmetry,
  paintCastleCluster,
  paintHexTile,
  paintTownPair,
  parseCustomMap,
  resizeGameMap,
  serializeCustomMap,
} from '../../src/core/mapEditor';
import { createUniformMap, getTerrainAt } from '../../src/core/map';
import { createInitialSkirmishState } from '../../src/core/state';

describe('Custom Hex Map Editor (地圖編輯器) core', () => {
  it('paints single hexes, 7-hex clusters, 3-hex equilateral castles, and 1-hex towns', () => {
    let map = createUniformMap(16, 12, 'grassland');

    // Single tile brush
    map = paintHexTile(map, { col: 5, row: 5 }, 'forest', 0);
    expect(getTerrainAt(map, { col: 5, row: 5 })?.id).toBe('forest');
    expect(getTerrainAt(map, { col: 5, row: 4 })?.id).toBe('grassland');

    // 7-hex cluster brush
    map = applyEditorBrush(map, { col: 8, row: 6 }, 'hills', 'cluster');
    expect(getTerrainAt(map, { col: 8, row: 6 })?.id).toBe('hills');
    expect(getTerrainAt(map, { col: 8, row: 5 })?.id).toBe('hills');
    expect(getTerrainAt(map, { col: 8, row: 7 })?.id).toBe('hills');

    // 3-hex castle stamp & 1-hex town stamp
    map = paintCastleCluster(map, { col: 2, row: 2 });
    map = paintTownPair(map, { col: 10, row: 2 });
    const analysis = analyzeCustomMap(map);
    expect(analysis.castleClusters).toBe(1);
    expect(analysis.castleHexes).toBe(3);
    expect(analysis.townHexes).toBe(1);
    expect(analysis.isPlayable).toBe(false); // Needs >= 2 castles

    // Second castle makes the map playable for 2 players
    map = paintCastleCluster(map, { col: 12, row: 8 });
    const playable = analyzeCustomMap(map);
    expect(playable.castleClusters).toBe(2);
    expect(playable.maxPlayers).toBe(2);
    expect(playable.isPlayable).toBe(true);
  });

  it('supports horizontal mirror, 180-degree point symmetry, and map resizing', () => {
    let map = createUniformMap(16, 12, 'grassland');
    map = paintCastleCluster(map, { col: 2, row: 2 });
    map = paintHexTile(map, { col: 4, row: 3 }, 'village', 0);

    const hMirrored = mirrorMapHorizontally(map);
    expect(getTerrainAt(hMirrored, { col: 11, row: 3 })?.id).toBe('village');
    expect(analyzeCustomMap(hMirrored).castleClusters).toBe(2);

    const pMirrored = mirrorMapPointSymmetry(map);
    expect(getTerrainAt(pMirrored, { col: 11, row: 8 })?.id).toBe('village');
    expect(analyzeCustomMap(pMirrored).castleClusters).toBe(2);

    const resized = resizeGameMap(hMirrored, 24, 16);
    expect(resized.cols).toBe(24);
    expect(resized.rows).toBe(16);
    // Preserves previously painted village
    expect(getTerrainAt(resized, { col: 4, row: 3 })?.id).toBe('village');
  });

  it('serializes, parses, validates custom map JSON, and launches a real skirmish on custom maps', () => {
    const blank = createBlankEditableMap(20, 14);
    const withFeatures = applyEditorBrush(
      paintTownPair(blank, { col: 9, row: 6 }),
      { col: 10, row: 2 },
      'lair',
      'single',
    );
    const json = serializeCustomMap(withFeatures, '雙城峽谷', '測試自訂地圖');
    const parsed = parseCustomMap(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.name).toBe('雙城峽谷');
      expect(parsed.map.cols).toBe(20);
      expect(parsed.map.rows).toBe(14);
      expect(mapToAsciiRows(parsed.map)).toEqual(mapToAsciiRows(withFeatures));

      // Launch skirmish on the custom map with Fog of War enabled
      const state = createInitialSkirmishState(
        2026,
        parsed.map,
        undefined,
        2,
        undefined,
        { fogOfWar: true, customMapName: parsed.payload.name },
      );
      expect(state.mapId).toBeUndefined();
      expect(state.customMapName).toBe('雙城峽谷');
      expect(state.fogOfWar).toBe(true);
      expect(state.units.filter((u) => u.faction === 'player').length).toBe(3);
      expect(state.units.filter((u) => u.faction === 'enemy').length).toBe(3);
      expect(state.log[0]).toContain('雙城峽谷');
      expect(state.log[0]).toContain('戰爭迷霧');
    }

    // Reject malformed JSON and invalid dimensions
    expect(parseCustomMap('{bad json').ok).toBe(false);
    expect(
      parseCustomMap(
        JSON.stringify({ version: 1, cols: 4, rows: 4, asciiRows: ['GGGG'] }),
      ).ok,
    ).toBe(false);
  });
});
