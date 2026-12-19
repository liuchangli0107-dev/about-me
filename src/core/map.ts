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
  | 'village'
  | 'lair';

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
  L: 'lair',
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
  | 'six-kingdoms'
  | 'eight-realms'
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
 * 建構「六國爭霸」36×24（864 格）6 人六角環狀戰場：
 * - 六角環狀配置 6 座等邊三角形 3 格城堡（四角＋左右中翼，每座皆可升至 Lv7）
 * - 雙縱河配寬闊渡口、中央盆地 3 座對稱野怪巢穴、6 座 2 格城鎮與 12 座村落
 */
function buildSixKingdomsAsciiRows(): readonly string[] {
  const cols = 36;
  const rows = 24;
  const grid: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 'G'),
  );
  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };

  // 雙縱向河流（col 11 與 col 24），保留北／中／南寬闊渡口
  for (let r = 0; r < rows; r++) {
    const isFord = (r >= 4 && r <= 6) || (r >= 10 && r <= 13) || (r >= 18 && r <= 19);
    if (!isFord) {
      setTile(11, r, 'R');
      setTile(24, r, 'R');
    }
  }

  // 六角環狀 6 座城堡（偶數欄 c 搭配 (c,r),(c,r+1),(c+1,r)）
  const castleAnchors: readonly [number, number][] = [
    [4, 2], [30, 2],
    [2, 11], [32, 11],
    [4, 20], [30, 20],
  ];

  // 自然林地與丘陵分佈（避開城堡周圍 2 格）
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 'G') continue;
      const nearCastle = castleAnchors.some(
        ([cc, cr]) => Math.abs(c - cc) <= 2 && Math.abs(r - cr) <= 2,
      );
      if (nearCastle) continue;
      const h = (c * 13 + r * 29 + (c ^ r) * 5) % 17;
      if (h === 0 || h === 5 || h === 11) grid[r][c] = 'F';
      else if (h === 2 || h === 8) grid[r][c] = 'H';
    }
  }

  // 6 座 2 格城鎮（環繞中央盆地與六國要道）
  const towns: readonly [number, number][] = [
    [17, 2], [17, 20],
    [8, 7], [26, 7],
    [8, 16], [26, 16],
  ];
  for (const [tc, tr] of towns) {
    setTile(tc, tr, 'T');
    setTile(tc + 1, tr, 'T');
  }

  // 12 座 1 格村落（每國周邊 2 座）
  const villages: readonly [number, number][] = [
    [9, 2], [26, 2],
    [3, 6], [14, 5], [21, 5], [32, 6],
    [7, 11], [28, 11],
    [3, 17], [14, 18], [21, 18], [32, 17],
  ];
  for (const [vc, vr] of villages) {
    setTile(vc, vr, 'V');
  }

  // 中央盆地 3 座對稱野怪巢穴（六家距巢穴距離均衡）
  const lairs: readonly [number, number][] = [
    [17, 7], [14, 14], [21, 14],
  ];
  for (const [lc, lr] of lairs) {
    setTile(lc, lr, 'L');
  }

  for (const [cc, cr] of castleAnchors) {
    setTile(cc, cr, 'C');
    setTile(cc, cr + 1, 'C');
    setTile(cc + 1, cr, 'C');
  }

  return grid.map((row) => row.join(''));
}

/**
 * 建構「八方會戰」42×26（1,092 格）8 人八角環狀戰場：
 * - 八角環狀配置 8 座等邊三角形 3 格城堡（上 3、中左右 2、下 3，每座皆可升至 Lv7）
 * - 中央盆地 4 座對稱野怪巢穴、十字淺灘河道、8 座 2 格城鎮與 16 座村落
 */
function buildEightRealmsAsciiRows(): readonly string[] {
  const cols = 42;
  const rows = 26;
  const grid: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 'G'),
  );
  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };

  // 中央東西橫河（row 12-13），開闢 4 處寬闊淺灘通道
  for (let c = 0; c < cols; c++) {
    const isFord =
      (c >= 6 && c <= 8) ||
      (c >= 16 && c <= 18) ||
      (c >= 23 && c <= 25) ||
      (c >= 33 && c <= 35);
    if (!isFord) {
      setTile(c, 12, 'R');
      setTile(c, 13, 'R');
    }
  }

  // 八角環狀 8 座城堡（上 3、中左右 2、下 3）
  const castleAnchors: readonly [number, number][] = [
    [2, 2], [20, 2], [38, 2],
    [2, 12], [38, 12],
    [2, 22], [20, 22], [38, 22],
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 'G') continue;
      const nearCastle = castleAnchors.some(
        ([cc, cr]) => Math.abs(c - cc) <= 2 && Math.abs(r - cr) <= 2,
      );
      if (nearCastle) continue;
      const h = (c * 19 + r * 23 + (c ^ r) * 7) % 19;
      if (h === 0 || h === 6 || h === 12) grid[r][c] = 'F';
      else if (h === 3 || h === 10) grid[r][c] = 'H';
    }
  }

  // 8 座 2 格城鎮（環繞中央與八方要道）
  const towns: readonly [number, number][] = [
    [11, 4], [29, 4],
    [7, 8], [33, 8],
    [7, 17], [33, 17],
    [11, 21], [29, 21],
  ];
  for (const [tc, tr] of towns) {
    setTile(tc, tr, 'T');
    setTile(tc + 1, tr, 'T');
  }

  // 16 座 1 格村落（每方周邊 2 座）
  const villages: readonly [number, number][] = [
    [7, 2], [15, 2], [25, 2], [33, 2],
    [3, 7], [20, 7], [38, 7],
    [9, 12], [20, 12], [32, 13],
    [3, 18], [20, 18], [38, 18],
    [7, 23], [15, 23], [25, 23],
  ];
  for (const [vc, vr] of villages) {
    setTile(vc, vr, 'V');
  }

  // 中央盆地 4 座對稱野怪巢穴（與八方城堡距離均衡）
  const lairs: readonly [number, number][] = [
    [14, 9], [26, 9],
    [14, 16], [26, 16],
  ];
  for (const [lc, lr] of lairs) {
    setTile(lc, lr, 'L');
  }

  for (const [cc, cr] of castleAnchors) {
    setTile(cc, cr, 'C');
    setTile(cc, cr + 1, 'C');
    setTile(cc + 1, cr, 'C');
  }

  return grid.map((row) => row.join(''));
}

/**
 * 建構「十六城大遠征」48×32（1,536 格）超大型大陸地圖：
 * - 4×4 均勻配置 16 座等邊三角形 3 格城堡（間距 14×9 格，每座皆有充裕空間升至 Lv7）
 * - 16 座 2 格城鎮、32 座村落（確保滿編 16 人局人均 1 鎮 2 村）與 9 座對稱荒越野怪巢穴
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
      (r >= 4 && r <= 7) ||
      (r >= 13 && r <= 18) ||
      (r >= 24 && r <= 27);
    if (!isFord) {
      setTile(23, r, 'R');
      setTile(24, r, 'R');
    }
  }
  for (let c = 0; c < cols; c++) {
    const isFord =
      (c >= 8 && c <= 10) ||
      (c >= 21 && c <= 26) ||
      (c >= 36 && c <= 39);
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

  // 3. 16 座 2 格商業城鎮（人均 1 鎮）與 32 座 1 格村落（人均 2 村）
  const townAnchors: readonly [number, number][] = [
    [9, 2], [23, 2], [37, 2],
    [9, 11], [23, 11], [37, 11],
    [9, 20], [23, 20], [37, 20],
    [9, 28], [23, 28], [37, 28],
    [2, 7], [44, 7], [2, 24], [44, 24],
  ];
  for (const [tc, tr] of townAnchors) {
    setTile(tc, tr, 'T');
    setTile(tc + 1, tr, 'T');
  }

  const villageCoords: readonly [number, number][] = [
    [6, 4], [13, 4], [20, 4], [27, 4], [34, 4], [41, 4],
    [6, 9], [13, 9], [20, 9], [27, 9], [34, 9], [41, 9],
    [5, 14], [19, 14], [28, 14], [42, 14],
    [5, 18], [19, 18], [28, 18], [42, 18],
    [6, 22], [13, 22], [20, 22], [27, 22], [34, 22], [41, 22],
    [6, 27], [13, 27], [20, 27], [27, 27], [34, 27], [41, 27],
  ];
  for (const [vc, vr] of villageCoords) {
    setTile(vc, vr, 'V');
  }

  // 9 座對稱荒越野怪巢穴（置於每個 2×2 城堡區塊正中心，內外圈距離完全均等）
  const lairCoords: readonly [number, number][] = [
    [9, 6], [23, 6], [37, 6],
    [9, 15], [23, 15], [37, 15],
    [9, 24], [23, 24], [37, 24],
  ];
  for (const [lc, lr] of lairCoords) {
    setTile(lc, lr, 'L');
  }

  // 4. 最後壓印 4×4 = 16 座等邊三角形 3 格城堡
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
      'GGGHGGFGFFGGRRGGFFGFLGHGGG',
      'GGVGGGHHGGGGRRGGGGHHGGGVGG',
      'GGFGGTTGGFGGRRGGFGGTTGGFGG',
      'GGFGGGGGHGGGRRGGGHGGGGGFGG',
      'GGHGGGFGGGGGGGGGGGGFGGGHGG',
      'GGHGGGFGGGVGGGGVGGGFGGGHGG',
      'GGFGGGGGHGGGRRGGGHGGGGGFGG',
      'GGFGGTTGGFGGRRGGFGGTTGGFGG',
      'GGVGGGHHGGGGRRGGGGHHGGGVGG',
      'GGGHGLFGFFGGRRGGFFGFGGHGGG',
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
    sizeLabel: '28×18 · 咽喉',
    castleCount: 2,
    description: '504 格大河縱貫南北，東西 2 座三角形 3 格城堡對峙（最多 2 人），橋頭與兩翼設有 4 座城鎮、12 座村落與 2 座野怪巢穴。',
    asciiRows: [
      'GGFFGGHGGGFGGRRGGGFGGHGGFFGG',
      'GCVGGFGGVGGFGRRGFGGVGGFGVGGG',
      'GCCGGGHGGGFGGRRGGGFGGHGGGGGG',
      'GGGFGGVFGHHGGRRGGHHGFVGGFGGG',
      'GGHGGGGGGFFGGRRGGFFGLGGGGHGG',
      'GGVGGFGGHGGGGRRGGGGHGGFGGVGG',
      'GGFGGTTGHGFGGRRGGFGHGTTGGFGG',
      'GGHGGGFGGVHGGGGGGHVGGGFGGHGG',
      'GGFGGGGGGHGGTTGGHGGGGGGGGFGG',
      'GGFGGGGGGHGGGGGTTGGHGGGGGFGG',
      'GGHGGGFGGVHGGGGGGHVGGGFGGHGG',
      'GGFGGTTGHGFGGRRGGFGHGTTGGFGG',
      'GGVGGFGGHGGGGRRGGGGHGGFGGVGG',
      'GGHGGGLGGFFGGRRGGFFGGGGGGHGG',
      'GGGFGGVFGHHGGRRGGHHGFVGGFGGG',
      'GGVGGGHGGGFGGRRGGGFGGHGGGCCG',
      'GGGGGFGGVGGFGRRGFGGVGGFGVGCG',
      'GGFFGGHGGGFGGRRGGGFGGHGGFFGG',
    ],
    westStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    eastStarters: [
      { col: 26, row: 15 },
      { col: 25, row: 15 },
      { col: 26, row: 14 },
    ],
    northWestStarters: [
      { col: 1, row: 2 },
      { col: 2, row: 2 },
      { col: 1, row: 3 },
    ],
    northEastStarters: [
      { col: 26, row: 2 },
      { col: 25, row: 2 },
      { col: 26, row: 3 },
    ],
    southWestStarters: [
      { col: 1, row: 15 },
      { col: 2, row: 15 },
      { col: 1, row: 14 },
    ],
    southEastStarters: [
      { col: 26, row: 15 },
      { col: 25, row: 15 },
      { col: 26, row: 14 },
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
      'GFGFFGHFFHGFFGHFFHGLFGFG',
      'FFVFFGFFFFGFFGFFFFGFFVFF',
      'GGFFGFFHGFFGGFFGHFFGFFGG',
      'FFGFFVFFGGFTTFGGFFVFFGFF',
      'FFGFFGFFGGFFFFGGFFGFFGFF',
      'GGFFGFFHGFFGGFFGHFFGFFGG',
      'FFVFFGFFFFGFFGFFFFGFFVFF',
      'GFGFLGHFFHGFFGHFFHGFFGFG',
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
    name: '四城攻防戰',
    sizeLabel: '34×22 · 四方',
    castleCount: 4,
    description: '748 格四方三線會戰！四角三角形 3 格要塞城堡（最多 4 人）、5 座商業城鎮、16 座村落與 4 座野怪巢穴。',
    asciiRows: [
      'GGCCGGGFGGHHGGHHHHGGHHGGFGGGVCCGGG',
      'GGCGFFGGHGGFGGGGGGGGFGGHGGFGGGCGGG',
      'GGGGVFFGGGGGGGRRRRGGGGGGGFFVGGGGGG',
      'GGGHGGFGGVGGFGRRRRGFGGVGGFGGHGGGGG',
      'GGFGGVGHGGGLGGGGGGGGGLGGHGVGGFGGGG',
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
      'GGFGGVGHGGGLGGGGGGGGGLGGHGVGGFGGGG',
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
  'six-kingdoms': {
    id: 'six-kingdoms',
    name: '六國爭霸',
    sizeLabel: '36×24 · 六角',
    castleCount: 6,
    description: '864 格六角環狀對稱戰場！6 座三角形城堡環繞中央盆地（最多 6 人）、6 座城鎮、12 座村落與 3 座中央野怪巢穴。',
    asciiRows: buildSixKingdomsAsciiRows(),
    westStarters: [
      { col: 4, row: 3 },
      { col: 5, row: 2 },
      { col: 5, row: 3 },
    ],
    eastStarters: [
      { col: 30, row: 20 },
      { col: 31, row: 20 },
      { col: 30, row: 19 },
    ],
    northWestStarters: [
      { col: 4, row: 3 },
      { col: 5, row: 2 },
      { col: 5, row: 3 },
    ],
    northEastStarters: [
      { col: 30, row: 3 },
      { col: 31, row: 2 },
      { col: 30, row: 4 },
    ],
    southWestStarters: [
      { col: 4, row: 20 },
      { col: 5, row: 20 },
      { col: 5, row: 19 },
    ],
    southEastStarters: [
      { col: 30, row: 20 },
      { col: 31, row: 20 },
      { col: 30, row: 19 },
    ],
  },
  'eight-realms': {
    id: 'eight-realms',
    name: '八方會戰',
    sizeLabel: '42×26 · 八角',
    castleCount: 8,
    description: '1,092 格八角環狀大陸！8 座三角形城堡均勻環布（最多 8 人）、中央盆地 4 座對稱野怪巢穴、8 座城鎮與 16 座村落。',
    asciiRows: buildEightRealmsAsciiRows(),
    westStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    eastStarters: [
      { col: 38, row: 22 },
      { col: 39, row: 22 },
      { col: 38, row: 21 },
    ],
    northWestStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    northEastStarters: [
      { col: 38, row: 3 },
      { col: 39, row: 2 },
      { col: 38, row: 4 },
    ],
    southWestStarters: [
      { col: 2, row: 22 },
      { col: 3, row: 22 },
      { col: 3, row: 21 },
    ],
    southEastStarters: [
      { col: 38, row: 22 },
      { col: 39, row: 22 },
      { col: 38, row: 21 },
    ],
  },
  'sixteen-castles': {
    id: 'sixteen-castles',
    name: '十六城大遠征',
    sizeLabel: '48×32 · 超大',
    castleCount: 16,
    description: '1,536 格超大型大陸戰場！4×4 均勻配置 16 座三角形城堡（最多 16 人）、16 座城鎮、32 座村落與 9 座對稱野怪巢穴。',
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
  'six-kingdoms',
  'eight-realms',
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
