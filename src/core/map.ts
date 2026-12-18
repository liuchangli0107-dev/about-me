/**
 * Pure TypeScript Map & Terrain Core
 * (Strictly no DOM / window / document / Canvas dependencies)
 *
 * NOTE: In Battle for Wesnoth rules, terrain `defense` is EVASION rate (%).
 * For example, defense = 60 means an attacker has a 40% chance to hit.
 */

import rawTerrains from '../data/terrains.json';
import { isInBounds, type MapBounds, type OffsetCoord } from './hex';

export type TerrainId =
  | 'grassland'
  | 'forest'
  | 'hills'
  | 'river'
  | 'castle'
  | 'town'
  | 'village';

export interface TerrainDef {
  readonly id: TerrainId;
  readonly name: string;
  readonly moveCost: number;
  /** Evasion percentage (0..100). Higher defense = harder to hit. */
  readonly defense: number;
  /** HP restored at the start of a unit's turn on this terrain. */
  readonly healAmount: number;
  readonly color: string;
  readonly accentColor: string;
}

export interface GameMap extends MapBounds {
  /** Indexed as tiles[row][col] */
  readonly tiles: readonly (readonly TerrainId[])[];
}

export const TERRAINS: Readonly<Record<TerrainId, TerrainDef>> =
  rawTerrains as Record<TerrainId, TerrainDef>;

export function getTerrainDef(id: TerrainId): TerrainDef {
  return TERRAINS[id];
}

export function getTerrainAt(
  map: GameMap,
  coord: OffsetCoord,
): TerrainDef | null {
  if (!isInBounds(coord, map)) {
    return null;
  }
  const terrainId = map.tiles[coord.row][coord.col];
  return TERRAINS[terrainId];
}

export function getMoveCost(map: GameMap, coord: OffsetCoord): number {
  const terrain = getTerrainAt(map, coord);
  return terrain ? terrain.moveCost : Number.POSITIVE_INFINITY;
}

/**
 * Returns Wesnoth terrain defense (evasion %).
 */
export function getTerrainDefense(map: GameMap, coord: OffsetCoord): number {
  const terrain = getTerrainAt(map, coord);
  return terrain ? terrain.defense : 0;
}

/**
 * Converts Wesnoth terrain defense (evasion %) into attacker hit chance (%).
 */
export function getHitChanceFromDefense(defense: number): number {
  return Math.max(0, Math.min(100, 100 - defense));
}

export function createUniformMap(
  cols: number,
  rows: number,
  fill: TerrainId = 'grassland',
): GameMap {
  const tiles: TerrainId[][] = [];
  for (let row = 0; row < rows; row++) {
    tiles.push(Array.from({ length: cols }, () => fill));
  }
  return { cols, rows, tiles };
}

/**
 * Create a map from compact single-character rows for readable tests & presets.
 * Legend: G=grassland, F=forest, H=hills, R=river, C=castle(3 hexes), T=town(2 hexes), V=village(1 hex)
 */
const CHAR_TO_TERRAIN: Readonly<Record<string, TerrainId>> = {
  G: 'grassland',
  F: 'forest',
  H: 'hills',
  R: 'river',
  C: 'castle',
  T: 'town',
  V: 'village',
};

export function createMapFromAscii(rows: readonly string[]): GameMap {
  if (rows.length === 0) {
    throw new RangeError('Map must have at least 1 row');
  }
  const cols = rows[0].length;
  const tiles: TerrainId[][] = rows.map((line, rowIdx) => {
    if (line.length !== cols) {
      throw new RangeError(`Row ${rowIdx} length ${line.length} !== ${cols}`);
    }
    return Array.from(line, (ch) => {
      const terrain = CHAR_TO_TERRAIN[ch];
      if (!terrain) {
        throw new RangeError(`Unknown terrain code "${ch}"`);
      }
      return terrain;
    });
  });

  return { cols, rows: tiles.length, tiles };
}

export type MapPresetId =
  | 'classic-river'
  | 'bridge-crossing'
  | 'forest-ambush'
  | 'twin-castles';

export interface MapPresetDef {
  readonly id: MapPresetId;
  readonly name: string;
  readonly sizeLabel: string;
  readonly description: string;
  readonly asciiRows: readonly string[];
  readonly westStarters: readonly OffsetCoord[];
  readonly eastStarters: readonly OffsetCoord[];
  readonly northWestStarters: readonly OffsetCoord[];
  readonly northEastStarters: readonly OffsetCoord[];
  readonly southWestStarters: readonly OffsetCoord[];
  readonly southEastStarters: readonly OffsetCoord[];
}

export const DEFAULT_MAP_PRESET_ID: MapPresetId = 'classic-river';

export const MAP_PRESETS: Readonly<Record<MapPresetId, MapPresetDef>> = {
  'classic-river': {
    id: 'classic-river',
    name: '經典河谷對峙',
    sizeLabel: '26×16 · 標準',
    description: '416 格寬廣河谷戰場，配置四角 3 格城堡、中翼 2 格城鎮與 1 格村落，適合中大型多線對抗。',
    asciiRows: [
      'GGFFGGGHGGGGRRGGGGHGGGFFGG',
      'GCVGGFGGFGGGRRGGGFGGFGGVCG',
      'CCGGGFGGVGGGRRGGGVGGFGGGCC',
      'GGGHGGFGFFGGRRGGFFGFGGHGGG',
      'GGVGGGHHGGGGRRGGGGHHGGGVGG',
      'GGFGGTTGGFGGRRGGFGGTTGGFGG',
      'GGFGGGGGHGGGRRGGGHGGGGGFGG',
      'GGHGGGFGGGGGGGGGGGGFGGGHGG',
      'GGHGGGFGGGVGGGGVGGGFGGGHGG',
      'GGFGGGGGHGGGRRGGGHGGGGGFGG',
      'GGFGGTTGGFGGRRGGFGGTTGGFGG',
      'GGVGGGHHGGGGRRGGGGHHGGGVGG',
      'GGGHGGFGFFGGRRGGFFGFGGHGGG',
      'CCGGGFGGVGGGRRGGGVGGFGGGCC',
      'GCVGGFGGFGGGRRGGGFGGFGGVCG',
      'GGFFGGGHGGGGRRGGGGHGGGFFGG',
    ],
    westStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 13 },
    ],
    eastStarters: [
      { col: 24, row: 2 },
      { col: 23, row: 2 },
      { col: 24, row: 13 },
    ],
    northWestStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    northEastStarters: [
      { col: 24, row: 2 },
      { col: 23, row: 2 },
      { col: 24, row: 3 },
    ],
    southWestStarters: [
      { col: 1, row: 13 },
      { col: 2, row: 13 },
      { col: 1, row: 12 },
    ],
    southEastStarters: [
      { col: 24, row: 13 },
      { col: 23, row: 13 },
      { col: 24, row: 12 },
    ],
  },
  'bridge-crossing': {
    id: 'bridge-crossing',
    name: '橋頭爭奪戰',
    sizeLabel: '32×20 · 咽喉',
    description: '640 格大河縱貫南北，四角 3 格城堡對峙，橋頭與兩翼設有 2 格城鎮與 1 格村落要衝。',
    asciiRows: [
      'GGFFGGHGGGFGGGGRRGGGGFGGGHGGFFGG',
      'GCVGGFGGGGVGGFGRRGFGGVGGGGFGGVCG',
      'CCGGGGHGGGFGGGGRRGGGGFGGGHGGGGCC',
      'GGGFGGVFGGHGGGGRRGGGGHGGFVGGFGGG',
      'GGHGGGGGGGGFFGGRRGGFFGGGGGGGGHGG',
      'GGVGGFGGHGGVGGGRRGGGVGGHGGFGGVGG',
      'GGFGGTTGHGGFGGGRRGGGFGGHGTTGGFGG',
      'GGFGGGGGGGHGGGGRRGGGGHGGGGGGGFGG',
      'GGHGGGFGGGVHGGGGGGGGHVGGGFGGGHGG',
      'GGFGGGGGGHGGTTGGGGTTGGHGGGGGGFGG',
      'GGFGGGGGGHGGGGGGGGGGGGHGGGGGGFGG',
      'GGHGGGFGGGVHGGGGGGGGHVGGGFGGGHGG',
      'GGFGGGGGGGHGGGGRRGGGGHGGGGGGGFGG',
      'GGFGGTTGHGGFGGGRRGGGFGGHGTTGGFGG',
      'GGVGGFGGHGGVGGGRRGGGVGGHGGFGGVGG',
      'GGHGGGGGGGGFFGGRRGGFFGGGGGGGGHGG',
      'GGGFGGVFGGHGGGGRRGGGGHGGFVGGFGGG',
      'CCGGGGHGGGFGGGGRRGGGGFGGGHGGGGCC',
      'GCVGGFGGGGVGGFGRRGFGGVGGGGFGGVCG',
      'GGFFGGHGGGFGGGGRRGGGGFGGGHGGFFGG',
    ],
    westStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 17 },
    ],
    eastStarters: [
      { col: 30, row: 2 },
      { col: 29, row: 2 },
      { col: 30, row: 17 },
    ],
    northWestStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    northEastStarters: [
      { col: 30, row: 2 },
      { col: 29, row: 2 },
      { col: 30, row: 3 },
    ],
    southWestStarters: [
      { col: 1, row: 17 },
      { col: 2, row: 17 },
      { col: 1, row: 16 },
    ],
    southEastStarters: [
      { col: 30, row: 17 },
      { col: 29, row: 17 },
      { col: 30, row: 16 },
    ],
  },
  'forest-ambush': {
    id: 'forest-ambush',
    name: '森林伏擊戰',
    sizeLabel: '24×16 · 密林',
    description: '384 格遼闊高密度古林戰場，林間散落 1 格村落、2 格林中城鎮與四角 3 格城堡。',
    asciiRows: [
      'GFFVFFGFFGGFFGGFFGFFVFFG',
      'CCFFGGVFFGFFFFGFFVGGFFCC',
      'CGGFFGFFFGFFFFGFFFGFFGGC',
      'FFGHFFGTTGFVGFGTTGFFHGFF',
      'GFGFFGHFFHGFFGHFFHGFFGFG',
      'FFVFFGFFFFGFFGFFFFGFFVFF',
      'GGFFGFFHGFFGGFFGHFFGFFGG',
      'FFGFFVFFGGFTTFGGFFVFFGFF',
      'FFGFFGFFGGFFFFGGFFGFFGFF',
      'GGFFGFFHGFFGGFFGHFFGFFGG',
      'FFVFFGFFFFGFFGFFFFGFFVFF',
      'GFGFFGHFFHGFFGHFFHGFFGFG',
      'FFGHFFGTTGFVGFGTTGFFHGFF',
      'CGGFFGFFFGFFFFGFFFGFFGGC',
      'CCFFGGVFFGFFFFGFFVGGFFCC',
      'GFFVFFGFFGGFFGGFFGFFVFFG',
    ],
    westStarters: [
      { col: 1, row: 1 },
      { col: 2, row: 1 },
      { col: 1, row: 14 },
    ],
    eastStarters: [
      { col: 22, row: 1 },
      { col: 21, row: 1 },
      { col: 22, row: 14 },
    ],
    northWestStarters: [
      { col: 1, row: 1 },
      { col: 2, row: 1 },
      { col: 1, row: 2 },
    ],
    northEastStarters: [
      { col: 22, row: 1 },
      { col: 21, row: 1 },
      { col: 22, row: 2 },
    ],
    southWestStarters: [
      { col: 1, row: 14 },
      { col: 2, row: 14 },
      { col: 1, row: 13 },
    ],
    southEastStarters: [
      { col: 22, row: 14 },
      { col: 21, row: 14 },
      { col: 22, row: 13 },
    ],
  },
  'twin-castles': {
    id: 'twin-castles',
    name: '雙城堡攻防',
    sizeLabel: '34×22 · 史詩',
    description: '748 格超大型三線會戰！四角 3 格要塞城堡、6 座 2 格商業城鎮與豐富 1 格村落經濟網。',
    asciiRows: [
      'GGCCVGGFGGHHGGHHHHGGHHGGFGGVCCGGGG',
      'GGCGGFGGHGGFGGGGGGGGFGGHGGFGGCGVGG',
      'GGGGVFFGGGGGGGRRRRGGGGGGGFFVGGGGGG',
      'GGGHGGFGGVGGFGRRRRGFGGVGGFGGHGGGGG',
      'GGFGGVGHGGGGGGGGGGGGGGGGHGVGGFGGGG',
      'GGVGHGGTTGVGGFGGGGFGGVGTTGGHGVGGGG',
      'GGFGGGFFGHHGGGHHHHGGGHHGFFGGGFGGGG',
      'GGHGGVGGRGGFGGVFFVGGFGGRGGVGGHGGGG',
      'GGFGGGGGRGGHGGGGGGGGHGGRGGGGGFGGGG',
      'GGVGGFGGHGGVGGGFFGGGVGGHGGFGGVGGGG',
      'GGHGGGFFGGGGGHFTTFGGGGGGFFGGGHGGGG',
      'GGHGGGFFGGGGGHGGGGHGGGGGFFGGGHGGGG',
      'GGVGGFGGHGGVGGGFFGGGVGGHGGFGGVGGGG',
      'GGFGGGGGRGGHGGGGGGGGHGGRGGGGGFGGGG',
      'GGHGGVGGRGGFGGVFFVGGFGGRGGVGGHGGGG',
      'GGFGGGFFGHHGGGHHHHGGGHHGFFGGGFGGGG',
      'GGVGHGGTTGVGGFGGGGFGGVGTTGGHGVGGGG',
      'GGFGGVGHGGGGGGGGGGGGGGGGHGVGGFGGGG',
      'GGGHGGFGGVGGFGRRRRGFGGVGGFGGHGGGGG',
      'GGGGVFFGGGGGGGRRRRGGGGGGGFFVGGGGGG',
      'GGCGGFGGHGGFGGGGGGGGFGGHGGFGGCGVGG',
      'GGCCVGGFGGHHGGHHHHGGHHGGFGGVCCGGGG',
    ],
    westStarters: [
      { col: 2, row: 1 },
      { col: 2, row: 20 },
      { col: 3, row: 10 },
    ],
    eastStarters: [
      { col: 29, row: 1 },
      { col: 29, row: 20 },
      { col: 30, row: 10 },
    ],
    northWestStarters: [
      { col: 2, row: 1 },
      { col: 3, row: 1 },
      { col: 2, row: 2 },
    ],
    northEastStarters: [
      { col: 29, row: 1 },
      { col: 28, row: 1 },
      { col: 29, row: 2 },
    ],
    southWestStarters: [
      { col: 2, row: 20 },
      { col: 3, row: 20 },
      { col: 2, row: 19 },
    ],
    southEastStarters: [
      { col: 29, row: 20 },
      { col: 28, row: 20 },
      { col: 29, row: 19 },
    ],
  },
};

export const MAP_PRESET_IDS: readonly MapPresetId[] = [
  'classic-river',
  'bridge-crossing',
  'forest-ambush',
  'twin-castles',
] as const;

export function getMapPreset(id: MapPresetId): MapPresetDef {
  return MAP_PRESETS[id];
}

export function createMapFromPreset(id: MapPresetId): GameMap {
  return createMapFromAscii(MAP_PRESETS[id].asciiRows);
}

/**
 * Deterministic 12x10 Stage 2 test map featuring all 6 terrains:
 * - Western & eastern castles + nearby villages
 * - Central winding river, forested flanks, and rocky hills
 */
export function createStage2TestMap(): GameMap {
  return createMapFromPreset('classic-river');
}
