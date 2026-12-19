/**
 * Pure TypeScript Map & Terrain Core
 * (Strictly no DOM / window / document / Canvas dependencies)
 *
 * NOTE: In Battle for Wesnoth rules, terrain `defense` is EVASION rate (%).
 * For example, defense = 60 means an attacker has a 40% chance to hit.
 */

import rawTerrains from '../data/terrains.json';
import { getNeighbors, hexKey, isInBounds, type MapBounds, type OffsetCoord } from './hex';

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
  | 'twin-castles'
  | 'sixteen-castles';

export interface MapPresetDef {
  readonly id: MapPresetId;
  readonly name: string;
  readonly sizeLabel: string;
  readonly castleCount: number;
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

export const BUILDING_MAX_HP: Readonly<Partial<Record<TerrainId, number>>> = {
  village: 30,
  town: 50,
  castle: 80,
};

export function isBuildingTerrain(id: TerrainId | undefined): id is 'village' | 'town' | 'castle' {
  return id === 'village' || id === 'town' || id === 'castle';
}

export function getBuildingMaxHp(id: TerrainId | undefined): number {
  if (!id) return 0;
  return BUILDING_MAX_HP[id] ?? 0;
}

/**
 * 建構「十六城大遠征」48×32（1,536 格）超大型大陸地圖：
 * - 4×4 均勻配置 16 座等邊三角形 3 格城堡（間距 14×9 格，每座皆有充裕空間升至 Lv7）
 * - 十字大河搭配多處淺灘渡口、林地、丘陵、2 格商業城鎮與 1 格村落
 */
function buildSixteenCastlesAsciiRows(): readonly string[] {
  const cols = 48;
  const rows = 32;
  const grid: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 'G'),
  );

  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };

  // 1. 十字大河（中央縱向 col 23-24 與橫向 row 15-16）並保留多處寬闊淺灘通道
  for (let r = 0; r < rows; r++) {
    const isFord =
      (r >= 4 && r <= 6) ||
      (r >= 13 && r <= 18) ||
      (r >= 25 && r <= 27);
    if (!isFord) {
      setTile(23, r, 'R');
      setTile(24, r, 'R');
    }
  }
  for (let c = 0; c < cols; c++) {
    const isFord =
      (c >= 8 && c <= 10) ||
      (c >= 21 && c <= 26) ||
      (c >= 37 && c <= 39);
    if (!isFord) {
      setTile(c, 15, 'R');
      setTile(c, 16, 'R');
    }
  }

  // 2. 對稱分佈森林（F）與丘陵（H）地貌
  const castleCols = [2, 16, 30, 44] as const;
  const castleRows = [2, 11, 20, 28] as const;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 'G') continue;
      // 避開城堡周圍 2 格以便升等與行軍
      const nearCastle = castleCols.some((cc) =>
        castleRows.some(
          (cr) => Math.abs(c - cc) <= 2 && Math.abs(r - cr) <= 2,
        ),
      );
      if (nearCastle) continue;

      const hash = (c * 17 + r * 31 + (c ^ r) * 7) % 19;
      if (hash === 0 || hash === 4 || hash === 11) {
        grid[r][c] = 'F';
      } else if (hash === 2 || hash === 9) {
        grid[r][c] = 'H';
      }
    }
  }

  // 3. 區域要衝 2 格城鎮（T）與 1 格村落（V）
  const townAnchors: readonly [number, number][] = [
    [9, 2], [37, 2],
    [9, 11], [23, 11], [37, 11],
    [9, 20], [23, 20], [37, 20],
    [9, 28], [37, 28],
    [23, 6], [23, 25],
  ];
  for (const [tc, tr] of townAnchors) {
    setTile(tc, tr, 'T');
    setTile(tc + 1, tr, 'T');
  }

  const villageCoords: readonly [number, number][] = [
    // 四角外圍與中段補給村落
    [6, 5], [12, 6], [20, 4], [27, 4], [35, 6], [41, 5],
    [5, 13], [19, 13], [28, 13], [42, 13],
    [5, 18], [19, 18], [28, 18], [42, 18],
    [6, 26], [12, 25], [20, 27], [27, 27], [35, 25], [41, 26],
    [22, 15], [25, 16],
  ];
  for (const [vc, vr] of villageCoords) {
    setTile(vc, vr, 'V');
  }

  // 4. 最後壓印 4×4 = 16 座等邊三角形 3 格城堡（偶數欄 c 搭配 (c,r), (c,r+1), (c+1,r) 皆兩兩相鄰）
  for (const cc of castleCols) {
    for (const cr of castleRows) {
      setTile(cc, cr, 'C');
      setTile(cc, cr + 1, 'C');
      setTile(cc + 1, cr, 'C');
    }
  }

  return grid.map((row) => row.join(''));
}

export const MAP_PRESETS: Readonly<Record<MapPresetId, MapPresetDef>> = {
  'classic-river': {
    id: 'classic-river',
    name: '經典河谷對峙',
    sizeLabel: '26×16 · 標準',
    castleCount: 2,
    description: '416 格寬廣河谷戰場分隔東西雙城，配置 2 座三角形 3 格城堡（最多 2 人）、中翼 2 格城鎮與 1 格村落。',
    asciiRows: [
      'GGFFGGGHGGGGRRGGGGHGGGFFGG',
      'GCVGGFGGFGGGRRGGGFGGFGVGGG',
      'GCCGGFGGVGGGRRGGGVGGFGGGGG',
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
      'GGVGGFGGVGGGRRGGGVGGFGGCCG',
      'GGGGGFGGFGGGRRGGGFGGFGVGCG',
      'GGFFGGGHGGGGRRGGGGHGGGFFGG',
    ],
    westStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    eastStarters: [
      { col: 24, row: 13 },
      { col: 23, row: 13 },
      { col: 24, row: 12 },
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
    castleCount: 2,
    description: '640 格大河縱貫南北，東西 2 座三角形 3 格城堡對峙（最多 2 人），橋頭與兩翼設有 2 格城鎮與 1 格村落要衝。',
    asciiRows: [
      'GGFFGGHGGGFGGGGRRGGGGFGGGHGGFFGG',
      'GCVGGFGGGGVGGFGRRGFGGVGGGGFGVGGG',
      'GCCGGGHGGGFGGGGRRGGGGFGGGHGGGGGG',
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
      'GGVGGGHGGGFGGGGRRGGGGFGGGHGGGCCG',
      'GGGGGFGGGGVGGFGRRGFGGVGGGGFGVGCG',
      'GGFFGGHGGGFGGGGRRGGGGFGGGHGGFFGG',
    ],
    westStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    eastStarters: [
      { col: 30, row: 17 },
      { col: 29, row: 17 },
      { col: 30, row: 16 },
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
    castleCount: 2,
    description: '384 格遼闊高密度古林戰場，林間散落 1 格村落、2 格林中城鎮與東西 2 座三角形 3 格城堡（最多 2 人）。',
    asciiRows: [
      'GFFVFFGFFGGFFGGFFGFFVFFG',
      'GCFFGGVFFGFFFFGFFVGGFFFG',
      'GCCFFGFFFGFFFFGFFFGFFGFG',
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
      'GFFFGGFFFGFFFFGFFFGFFCCG',
      'GFFFGGVFFGFFFFGFFVGGFGCG',
      'GFFVFFGFFGGFFGGFFGFFVFFG',
    ],
    westStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    eastStarters: [
      { col: 22, row: 13 },
      { col: 21, row: 13 },
      { col: 22, row: 12 },
    ],
    northWestStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    northEastStarters: [
      { col: 22, row: 2 },
      { col: 21, row: 2 },
      { col: 22, row: 3 },
    ],
    southWestStarters: [
      { col: 1, row: 13 },
      { col: 2, row: 13 },
      { col: 1, row: 12 },
    ],
    southEastStarters: [
      { col: 22, row: 13 },
      { col: 21, row: 13 },
      { col: 22, row: 12 },
    ],
  },
  'twin-castles': {
    id: 'twin-castles',
    name: '雙城堡攻防',
    sizeLabel: '34×22 · 史詩',
    castleCount: 4,
    description: '748 格超大型三線會戰！四角三角形 3 格要塞城堡、6 座 2 格商業城鎮與豐富 1 格村落經濟網。',
    asciiRows: [
      'GGCCGGGFGGHHGGHHHHGGHHGGFGGGVCCGGG',
      'GGCGFFGGHGGFGGGGGGGGFGGHGGFGGGCGGG',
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
      'GGCCGFGGHGGFGGGGGGGGFGGHGGFGGCCGGG',
      'GGCGGGGFGGHHGGHHHHGGHHGGFGGGVGCGGG',
    ],
    westStarters: [
      { col: 2, row: 1 },
      { col: 3, row: 1 },
      { col: 2, row: 2 },
    ],
    eastStarters: [
      { col: 29, row: 20 },
      { col: 28, row: 20 },
      { col: 29, row: 19 },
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
  'sixteen-castles': {
    id: 'sixteen-castles',
    name: '十六城大遠征',
    sizeLabel: '48×32 · 超大',
    castleCount: 16,
    description: '1,536 格超大型大陸戰場！均勻配置 16 座等邊三角形 3 格城堡（每座皆可升至 Lv7）、12 座 2 格城鎮與 22 座村落，開局各方據守一角展開爭霸。',
    asciiRows: buildSixteenCastlesAsciiRows(),
    westStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    eastStarters: [
      { col: 44, row: 28 },
      { col: 45, row: 28 },
      { col: 44, row: 27 },
    ],
    northWestStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    northEastStarters: [
      { col: 44, row: 3 },
      { col: 45, row: 2 },
      { col: 44, row: 4 },
    ],
    southWestStarters: [
      { col: 2, row: 28 },
      { col: 3, row: 28 },
      { col: 3, row: 27 },
    ],
    southEastStarters: [
      { col: 44, row: 28 },
      { col: 45, row: 28 },
      { col: 44, row: 27 },
    ],
  },
};

export const MAP_PRESET_IDS: readonly MapPresetId[] = [
  'classic-river',
  'bridge-crossing',
  'forest-ambush',
  'twin-castles',
  'sixteen-castles',
] as const;

export function getMapPreset(id: MapPresetId): MapPresetDef {
  return MAP_PRESETS[id];
}

export function createMapFromPreset(id: MapPresetId): GameMap {
  return createMapFromAscii(MAP_PRESETS[id].asciiRows);
}

/**
 * 計算地圖上獨立連通城堡群組的數量。
 */
export function countMapCastles(map: GameMap): number {
  const visited = new Set<string>();
  let count = 0;
  for (let col = 0; col < map.cols; col++) {
    for (let row = 0; row < map.rows; row++) {
      const startKey = hexKey({ col, row });
      if (visited.has(startKey) || getTerrainAt(map, { col, row })?.id !== 'castle') {
        continue;
      }
      count++;
      const queue: OffsetCoord[] = [{ col, row }];
      visited.add(startKey);
      while (queue.length > 0) {
        const curr = queue.shift()!;
        for (const nb of getNeighbors(curr, map)) {
          const nk = hexKey(nb);
          if (!visited.has(nk) && getTerrainAt(map, nb)?.id === 'castle') {
            visited.add(nk);
            queue.push(nb);
          }
        }
      }
    }
  }
  return count;
}

/**
 * 取得地圖可容納的最多玩家人數（不得大於地圖城堡數量，上限 16、下限 2）。
 */
export function getMapMaxPlayers(mapOrPreset: GameMap | MapPresetId): number {
  const castles =
    typeof mapOrPreset === 'string'
      ? MAP_PRESETS[mapOrPreset].castleCount
      : countMapCastles(mapOrPreset);
  return Math.max(2, Math.min(16, castles));
}

/**
 * Deterministic 12x10 Stage 2 test map featuring all 6 terrains:
 * - Western & eastern castles + nearby villages
 * - Central winding river, forested flanks, and rocky hills
 */
export function createStage2TestMap(): GameMap {
  return createMapFromPreset('classic-river');
}
