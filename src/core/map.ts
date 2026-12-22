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
  | 'lair'
  | 'merc-camp'
  | 'mountain'
  | 'bridge'
  | 'desert'
  | 'snow'
  | 'shrine';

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
 * Legend: G=grassland, F=forest, H=hills, R=river, C=castle(3 hexes), T=town(1 hex), V=village(1 hex)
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
  M: 'merc-camp',
  X: 'mountain',
  B: 'bridge',
  D: 'desert',
  S: 'snow',
  A: 'shrine',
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
  | 'northrend-tundra'
  | 'uldum-canyon'
  | 'maelstrom-islands'
  | 'six-kingdoms'
  | 'mercenary-citadel'
  | 'eight-realms'
  | 'sixteen-castles'
  | 'azeroth-grand-war';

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
  'merc-camp': 45,
  town: 50,
  castle: 80,
};

export const CASTLE_HP_PER_LEVEL = 15;

export const BUILDING_REGEN_PER_TURN: Readonly<Partial<Record<TerrainId, number>>> = {
  village: 4,
  'merc-camp': 6,
  town: 8,
  castle: 10,
};

export const CASTLE_REGEN_PER_LEVEL = 3;

export function isBuildingTerrain(
  id: TerrainId | undefined,
): id is 'village' | 'town' | 'castle' | 'merc-camp' {
  return id === 'village' || id === 'town' || id === 'castle' || id === 'merc-camp';
}

export function isInspectableBuildingTerrain(
  id: TerrainId | undefined,
): id is 'village' | 'town' | 'castle' | 'merc-camp' | 'lair' | 'shrine' {
  return isBuildingTerrain(id) || id === 'lair' || id === 'shrine';
}

export function getBuildingMaxHp(
  id: TerrainId | undefined,
  castleLevel = 1,
): number {
  if (!id) return 0;
  const base = BUILDING_MAX_HP[id] ?? 0;
  if (id === 'castle') {
    return base + Math.max(0, castleLevel - 1) * CASTLE_HP_PER_LEVEL;
  }
  return base;
}

export function getBuildingRegenPerTurn(
  id: TerrainId | undefined,
  castleLevel = 1,
): number {
  if (!id) return 0;
  const base = BUILDING_REGEN_PER_TURN[id] ?? 0;
  if (id === 'castle') {
    return base + Math.max(0, castleLevel - 1) * CASTLE_REGEN_PER_LEVEL;
  }
  return base;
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

  // 3 座對稱中立傭兵營地＋中央遠古神殿＋跨河石橋
  const mercCamps: readonly [number, number][] = [
    [17, 11], [11, 5], [24, 18],
  ];
  for (const [mc, mr] of mercCamps) {
    setTile(mc, mr, 'M');
  }
  setTile(11, 11, 'B');
  setTile(24, 11, 'B');
  setTile(18, 11, 'A');

  for (const [cc, cr] of castleAnchors) {
    setTile(cc, cr, 'C');
    setTile(cc, cr + 1, 'C');
    setTile(cc + 1, cr, 'C');
  }

  return grid.map((row) => row.join(''));
}

/**
 * 建構「北裂境冰原」30×20（600 格）4 人極地雪原戰場：
 * - 大面積雪原（S）與山脈（X）脊線分隔四方冰堡，冰河由石橋（B）串聯
 * - 中央遠古神殿（A）、4 座對稱中立傭兵營地（M）、4 座城鎮、8 座村落與 2 座野怪巢穴
 */
function buildNorthrendTundraAsciiRows(): readonly string[] {
  const cols = 30;
  const rows = 20;
  const grid: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 'S'),
  );
  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };

  // 中央縱向冰河（col 14-15）配北／中／南石橋
  for (let r = 0; r < rows; r++) {
    setTile(14, r, 'R');
    setTile(15, r, 'R');
  }
  for (const br of [4, 9, 10, 15]) {
    setTile(14, br, 'B');
    setTile(15, br, 'B');
  }

  // 東西兩翼山脈隘口（地面阻擋、飛行可越）
  for (const [mc, mr] of [
    [9, 6], [9, 7], [20, 6], [20, 7],
    [9, 12], [9, 13], [20, 12], [20, 13],
  ] as const) {
    setTile(mc, mr, 'X');
  }

  // 四角 4 座等邊三角形 3 格城堡
  const castleAnchors: readonly [number, number][] = [
    [2, 2], [26, 2], [2, 16], [26, 16],
  ];

  // 雪松林（F）與凍土丘陵（H）點綴
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 'S') continue;
      const nearCastle = castleAnchors.some(
        ([cc, cr]) => Math.abs(c - cc) <= 2 && Math.abs(r - cr) <= 2,
      );
      if (nearCastle) continue;
      const h = (c * 11 + r * 17 + (c ^ r) * 3) % 13;
      if (h === 0 || h === 5) grid[r][c] = 'F';
      else if (h === 2 || h === 8) grid[r][c] = 'H';
    }
  }

  // 4 座 1 格城鎮、8 座村落、4 座中立傭兵營地、2 座神殿與 2 座野怪巢穴
  for (const [tc, tr] of [[7, 3], [21, 3], [7, 16], [21, 16]] as const) {
    setTile(tc, tr, 'T');
  }
  for (const [vc, vr] of [
    [4, 7], [11, 2], [18, 2], [25, 7],
    [4, 12], [11, 17], [18, 17], [25, 12],
  ] as const) {
    setTile(vc, vr, 'V');
  }
  for (const [mc, mr] of [[6, 9], [23, 9], [12, 5], [17, 14]] as const) {
    setTile(mc, mr, 'M');
  }
  setTile(13, 9, 'A');
  setTile(16, 10, 'A');
  setTile(11, 12, 'L');
  setTile(18, 7, 'L');

  for (const [cc, cr] of castleAnchors) {
    setTile(cc, cr, 'C');
    setTile(cc, cr + 1, 'C');
    setTile(cc + 1, cr, 'C');
  }
  return grid.map((row) => row.join(''));
}

/**
 * 建構「奧丹姆大峽谷」32×20（640 格）4 人沙漠峽谷戰場：
 * - 金黃沙漠（D）配山脈峽谷岩壁（X）、綠洲河道與石橋（B）
 * - 中央雙太陽遠古神殿（A）、4 座對稱傭兵營地（M）、4 座城鎮、8 座村落與 2 座野怪巢穴
 */
function buildUldumCanyonAsciiRows(): readonly string[] {
  const cols = 32;
  const rows = 20;
  const grid: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 'D'),
  );
  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };

  // 中央綠洲橫河（row 9-10）配三處石橋通道
  for (let c = 0; c < cols; c++) {
    setTile(c, 9, 'R');
    setTile(c, 10, 'R');
  }
  for (const bc of [6, 7, 15, 16, 24, 25]) {
    setTile(bc, 9, 'B');
    setTile(bc, 10, 'B');
  }

  // 峽谷山脈岩壁（X）形成三線走廊
  for (const [mc, mr] of [
    [11, 3], [11, 4], [11, 5], [20, 3], [20, 4], [20, 5],
    [11, 14], [11, 15], [11, 16], [20, 14], [20, 15], [20, 16],
  ] as const) {
    setTile(mc, mr, 'X');
  }

  const castleAnchors: readonly [number, number][] = [
    [2, 2], [28, 2], [2, 16], [28, 16],
  ];

  // 綠洲草地（G）與岩石丘陵（H）
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 'D') continue;
      if (r === 8 || r === 11) {
        grid[r][c] = 'G';
        continue;
      }
      const nearCastle = castleAnchors.some(
        ([cc, cr]) => Math.abs(c - cc) <= 2 && Math.abs(r - cr) <= 2,
      );
      if (nearCastle) continue;
      const h = (c * 13 + r * 19 + (c ^ r) * 5) % 15;
      if (h === 1 || h === 7) grid[r][c] = 'H';
      else if (h === 4) grid[r][c] = 'G';
    }
  }

  for (const [tc, tr] of [[7, 3], [23, 3], [7, 16], [23, 16]] as const) {
    setTile(tc, tr, 'T');
  }
  for (const [vc, vr] of [
    [3, 7], [14, 2], [17, 2], [28, 7],
    [3, 12], [14, 17], [17, 17], [28, 12],
  ] as const) {
    setTile(vc, vr, 'V');
  }
  for (const [mc, mr] of [[8, 7], [23, 7], [8, 12], [23, 12]] as const) {
    setTile(mc, mr, 'M');
  }
  setTile(15, 6, 'A');
  setTile(16, 13, 'A');
  setTile(15, 3, 'L');
  setTile(16, 16, 'L');

  for (const [cc, cr] of castleAnchors) {
    setTile(cc, cr, 'C');
    setTile(cc, cr + 1, 'C');
    setTile(cc + 1, cr, 'C');
  }
  return grid.map((row) => row.join(''));
}

/**
 * 建構「大漩渦群島」36×24（864 格）6 人環海群島戰場：
 * - 水道環繞中央漩渦聖島與外圍 6 座島嶼要塞，多座石橋（B）連接各島
 * - 飛行單位與涉水種族極具優勢；中央設 2 座神殿（A）、3 座傭兵營地（M）與 3 座野怪巢穴
 */
function buildMaelstromIslandsAsciiRows(): readonly string[] {
  const cols = 36;
  const rows = 24;
  const grid: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 'R'),
  );
  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };
  const paintIsland = (cx: number, cy: number, rx: number, ry: number, base: string) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const dx = (c - cx) / rx;
        const dy = (r - cy) / ry;
        if (dx * dx + dy * dy <= 1) {
          grid[r][c] = base;
        }
      }
    }
  };

  // 中央漩渦聖島 + 外圍 6 座主島
  paintIsland(17.5, 11.5, 6.2, 5.2, 'G');
  paintIsland(5, 4, 4.4, 3.6, 'G');
  paintIsland(30, 4, 4.4, 3.6, 'G');
  paintIsland(4, 12, 3.8, 3.6, 'G');
  paintIsland(31, 12, 3.8, 3.6, 'G');
  paintIsland(5, 20, 4.4, 3.6, 'G');
  paintIsland(30, 20, 4.4, 3.6, 'G');

  // 島嶼地形點綴（森林與丘陵）
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 'G') continue;
      const h = (c * 17 + r * 13 + (c ^ r) * 5) % 13;
      if (h === 1 || h === 6) grid[r][c] = 'F';
      else if (h === 3 || h === 9) grid[r][c] = 'H';
    }
  }

  // 石橋通道連接外圍 6 島與中央聖島
  for (const [bc, br] of [
    [9, 6], [10, 7], [11, 7], [12, 8],
    [26, 6], [25, 7], [24, 7], [23, 8],
    [8, 12], [9, 12], [10, 12], [11, 12],
    [24, 12], [25, 12], [26, 12], [27, 12],
    [9, 17], [10, 16], [11, 16], [12, 15],
    [26, 17], [25, 16], [24, 16], [23, 15],
    [10, 3], [11, 3], [12, 3], [13, 3], [14, 3], [15, 3], [16, 3], [17, 3], [18, 3], [19, 3], [20, 3], [21, 3], [22, 3], [23, 3], [24, 3], [25, 3],
    [10, 20], [11, 20], [12, 20], [13, 20], [14, 20], [15, 20], [16, 20], [17, 20], [18, 20], [19, 20], [20, 20], [21, 20], [22, 20], [23, 20], [24, 20], [25, 20],
  ] as const) {
    if (grid[br][bc] === 'R') {
      setTile(bc, br, 'B');
    }
  }

  // 6 座城堡、6 座城鎮、12 座村落、3 座傭兵營地、2 座遠古神殿與 3 座野怪巢穴
  const castleAnchors: readonly [number, number][] = [
    [4, 2], [30, 2],
    [2, 11], [32, 11],
    [4, 20], [30, 20],
  ];
  for (const [tc, tr] of [
    [16, 8], [18, 14],
    [6, 5], [28, 5], [6, 18], [28, 18],
  ] as const) {
    setTile(tc, tr, 'T');
  }
  for (const [vc, vr] of [
    [2, 5], [7, 2], [28, 2], [33, 5],
    [5, 10], [5, 14], [30, 10], [30, 14],
    [2, 19], [7, 21], [28, 21], [33, 19],
  ] as const) {
    setTile(vc, vr, 'V');
  }
  for (const [mc, mr] of [[14, 11], [21, 11], [17, 15]] as const) {
    setTile(mc, mr, 'M');
  }
  setTile(17, 11, 'A');
  setTile(18, 11, 'A');
  for (const [lc, lr] of [[17, 7], [14, 14], [21, 14]] as const) {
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
 * 建構「中央傭兵要塞」34×22（748 格）8 人傭兵爭霸戰場：
 * - 八方 8 座城堡環繞中央巨型中立傭兵貿易城（內含 8 座中立傭兵營地 M 與 4 座遠古神殿 A）
 * - 外圍山脈隘口（X）與 4 座野怪巢穴，專為高張力傭兵經濟與巨龍會戰打造！
 */
function buildMercenaryCitadelAsciiRows(): readonly string[] {
  const cols = 34;
  const rows = 22;
  const grid: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => 'G'),
  );
  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };

  const castleAnchors: readonly [number, number][] = [
    [2, 2], [16, 2], [30, 2],
    [2, 10], [30, 10],
    [2, 18], [16, 18], [30, 18],
  ];

  // 外圍自然森林、丘陵與戰略山脈
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const nearCastle = castleAnchors.some(
        ([cc, cr]) => Math.abs(c - cc) <= 2 && Math.abs(r - cr) <= 2,
      );
      const inCenter = c >= 11 && c <= 22 && r >= 7 && r <= 14;
      if (nearCastle || inCenter) continue;
      const h = (c * 13 + r * 23 + (c ^ r) * 7) % 17;
      if (h === 0 || h === 5) grid[r][c] = 'F';
      else if (h === 2 || h === 9) grid[r][c] = 'H';
    }
  }

  for (const [mc, mr] of [
    [9, 6], [24, 6], [9, 15], [24, 15],
  ] as const) {
    setTile(mc, mr, 'X');
  }

  // 8 座 2 格城鎮、16 座村落、8 座中央環狀傭兵營地（M）、4 座遠古神殿（A）與 4 座巢穴（L）
  for (const [tc, tr] of [
    [8, 2], [24, 2], [6, 7], [26, 7],
    [6, 14], [26, 14], [8, 19], [24, 19],
  ] as const) {
    setTile(tc, tr, 'T');
  }
  for (const [vc, vr] of [
    [5, 3], [12, 2], [21, 2], [28, 3],
    [3, 6], [10, 9], [23, 9], [30, 6],
    [3, 15], [10, 12], [23, 12], [30, 15],
    [5, 18], [12, 19], [21, 19], [28, 18],
  ] as const) {
    setTile(vc, vr, 'V');
  }
  // 8 座中央中立傭兵營地環繞核心廣場
  for (const [mc, mr] of [
    [13, 8], [16, 7], [20, 8],
    [12, 11], [21, 11],
    [13, 14], [17, 14], [20, 14],
  ] as const) {
    setTile(mc, mr, 'M');
  }
  // 4 座核心遠古神殿
  for (const [sc, sr] of [[15, 10], [18, 10], [15, 12], [18, 12]] as const) {
    setTile(sc, sr, 'A');
  }
  for (const [lc, lr] of [[11, 5], [22, 5], [11, 16], [22, 16]] as const) {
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

  // 4 座對稱中立傭兵營地＋跨河石橋＋2 座神殿
  const mercCamps: readonly [number, number][] = [
    [14, 5], [26, 5],
    [14, 20], [26, 20],
  ];
  for (const [mc, mr] of mercCamps) {
    setTile(mc, mr, 'M');
  }
  for (const bc of [7, 17, 24, 34]) {
    setTile(bc, 12, 'B');
    setTile(bc, 13, 'B');
  }
  setTile(19, 10, 'A');
  setTile(22, 15, 'A');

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

  // 8 座對稱大陸中立傭兵營地＋十字石橋＋4 座遠古神殿
  const mercCampCoords: readonly [number, number][] = [
    [16, 6], [30, 6],
    [9, 12], [37, 12],
    [16, 15], [30, 15],
    [16, 24], [30, 24],
  ];
  for (const [mc, mr] of mercCampCoords) {
    setTile(mc, mr, 'M');
  }
  for (const br of [5, 16, 25]) {
    setTile(23, br, 'B');
    setTile(24, br, 'B');
  }
  for (const bc of [9, 37]) {
    setTile(bc, 15, 'B');
    setTile(bc, 16, 'B');
  }
  for (const [sc, sr] of [[13, 10], [34, 10], [13, 21], [34, 21]] as const) {
    setTile(sc, sr, 'A');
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

/**
 * 建構「艾澤拉斯全種族大戰」56×38（2,128 格）21 城全種族超大型戰場：
 * - 7×3 均勻配置 21 座等邊三角形 3 格城堡（支援全 21 大種族同場參戰！每座皆可升至 Lv7）
 * - 三大生態帶：北裂境冰原（雪原＋山嶺）、中央核心大陸（森林／丘陵／雙大河石橋）、南方奧丹姆大沙漠（沙漠＋峽谷山脈）
 * - 21 座 2 格城鎮、42 座 1 格村落（滿編 21 人局人均 1 鎮 2 村）、6 座遠古神殿、12 座中立傭兵營地與 12 座對稱野怪巢穴
 */
function buildAzerothGrandWarAsciiRows(): readonly string[] {
  const cols = 56;
  const rows = 38;
  const grid: string[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, () => (r <= 10 ? 'S' : r >= 27 ? 'D' : 'G')),
  );
  const setTile = (c: number, r: number, ch: string) => {
    if (c >= 0 && c < cols && r >= 0 && r < rows) {
      grid[r][c] = ch;
    }
  };

  // 7×3 = 21 座城堡基準點（偶數欄 c 確保 (c,r), (c,r+1), (c+1,r) 為嚴格等邊三角形）
  const castleCols = [2, 10, 18, 26, 34, 42, 50] as const;
  const castleRows = [3, 18, 33] as const;

  const isNearCastle = (c: number, r: number, pad = 2): boolean =>
    castleCols.some((cc) =>
      castleRows.some((cr) => Math.abs(c - cc) <= pad && Math.abs(r - cr) <= pad),
    );

  // 1. 貫穿大陸的南北兩道大河（row 12 與 row 25）＋石橋通道（每座城堡縱軸皆設石橋）
  for (let c = 0; c < cols; c++) {
    setTile(c, 12, 'R');
    setTile(c, 25, 'R');
  }
  for (const bc of castleCols) {
    setTile(bc, 12, 'B');
    setTile(bc + 1, 12, 'B');
    setTile(bc, 25, 'B');
    setTile(bc + 1, 25, 'B');
  }

  // 2. 自然森林、丘陵與點綴山脈（嚴格避開城堡周邊 2 格與河道）
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 'R' || grid[r][c] === 'B') continue;
      if (isNearCastle(c, r, 2)) continue;
      const h = (c * 17 + r * 31 + (c ^ r) * 7) % 23;
      if (r <= 10) {
        if (h === 0 || h === 7) grid[r][c] = 'F';
        else if (h === 3 || h === 11) grid[r][c] = 'H';
        else if (h === 19 && r >= 2 && r <= 7 && c % 4 === 0) grid[r][c] = 'X';
      } else if (r >= 27) {
        if (h === 2 || h === 9) grid[r][c] = 'H';
        else if (h === 17 && r >= 30 && r <= 35 && c % 4 === 0) grid[r][c] = 'X';
      } else {
        if (h === 0 || h === 5 || h === 12 || h === 18) grid[r][c] = 'F';
        else if (h === 2 || h === 8 || h === 15) grid[r][c] = 'H';
        else if (h === 21 && (r === 17 || r === 20) && (c === 7 || c === 23 || c === 39)) {
          grid[r][c] = 'X';
        }
      }
    }
  }

  // 3. 21 座 2 格商業城鎮（人均 1 鎮）與 42 座 1 格村落（人均 2 村）— 嚴格互不相鄰
  for (const cc of castleCols) {
    for (const tr of [8, 15, 29] as const) {
      setTile(cc + 2, tr, 'T');
    }
    for (const vr of [2, 6, 18, 22, 32, 36] as const) {
      setTile(cc + 4, vr, 'V');
    }
  }

  // 4. 6 座遠古神殿（A）、12 座中立傭兵營地（M）與 12 座對稱荒越野怪巢穴（L）
  const shrines: readonly [number, number][] = [
    [6, 10], [26, 10], [46, 10],
    [6, 27], [26, 27], [46, 27],
  ];
  for (const [sc, sr] of shrines) {
    setTile(sc, sr, 'A');
  }

  const mercCamps: readonly [number, number][] = [
    [10, 10], [18, 10], [34, 10], [42, 10],
    [14, 14], [30, 14], [14, 21], [30, 21],
    [10, 27], [18, 27], [34, 27], [42, 27],
  ];
  for (const [mc, mr] of mercCamps) {
    setTile(mc, mr, 'M');
  }

  const lairs: readonly [number, number][] = [
    [14, 11], [30, 11], [46, 11],
    [6, 13], [22, 13], [38, 13], [52, 13],
    [6, 24], [22, 24], [38, 24], [52, 24],
    [30, 26],
  ];
  for (const [lc, lr] of lairs) {
    setTile(lc, lr, 'L');
  }

  // 5. 最後壓印 7×3 = 21 座等邊三角形 3 格城堡（確保所有出生點周圍安全暢通）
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
    description: '416 格寬廣河谷戰場分隔東西雙城，配置 2 座三角形城堡（最多 2 人）、跨河石橋、中央神殿、2 座中立傭兵營地與 2 座野怪巢穴。',
    asciiRows: [
      'GGFFGGGHGGGGRRGGGGHGGGFFGG',
      'GCVGGFGGFGGGRRGGGFGGFGVGGG',
      'GCCGGFGGVGGGRRGGGVGGFGGGGG',
      'GGGHGGFGFFGGRRGGFFGFLGHGGG',
      'GGVGGGHHGGGGRRGGGGHHGGGVGG',
      'GGFGGTGGGFGGRRGGFGGTGGGFGG',
      'GGFGGGGGHGGGRRGGGHGGGGGFGG',
      'GGHGGGFMGGGGBBGGGGGFGGGHGG',
      'GGHGGGFGGGVGAGGVGGMFGGGHGG',
      'GGFGGGGGHGGGRRGGGHGGGGGFGG',
      'GGFGGTGGGFGGRRGGFGGTGGGFGG',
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
    description: '504 格大河縱貫南北，東西雙城對峙（最多 2 人），雙石橋咽喉＋神殿＋4 座城鎮、12 座村落、2 座傭兵營地與 2 座野怪巢穴。',
    asciiRows: [
      'GGFFGGHGGGFGGRRGGGFGGHGGFFGG',
      'GCVGGFGGVGGFGRRGFGGVGGFGVGGG',
      'GCCGGGHGGGFGGRRGGGFGGHGGGGGG',
      'GGGFGGVFGHHGGRRGGHHGFVGGFGGG',
      'GGHGGGGGGFFGGRRGGFFGLGGGGHGG',
      'GGVGGFGGHGGGGRRGGGGHGGFGGVGG',
      'GGFGGTGGHGFGGRRGGFGHGTGGGFGG',
      'GGHGGGFGGVHGGBBGGHVGGGFGGHGG',
      'GGFGGGMGGHGGTGGGHGAGGGGGGFGG',
      'GGFGGGGGGHGGGGGTGGGHGMGGGFGG',
      'GGHGGGFGGVHGGBBGGHVGGGFGGHGG',
      'GGFGGTGGHGFGGRRGGFGHGTGGGFGG',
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
    description: '384 格遼闊高密度古林戰場，配置古林神殿、2 座林間傭兵營地、林中城鎮與東西雙城（最多 2 人）。',
    asciiRows: [
      'GFFVFFGFFGGFFGGFFGFFVFFG',
      'GCFFGGVFFGFFFFGFFVGGFFFG',
      'GCCFFGFFFGFFFFGFFFGFFGFG',
      'FFGHFFGTGGFVGFGTGGFFHGFF',
      'GFGFFGHFFHGFFGHFFHGLFGFG',
      'FFVFFGFFFFGFFGFFFFGFFVFF',
      'GGFFGFFHGFFGGFFGHFFGFFGG',
      'FFGFFVFFMGFTGFGGFFVFFGFF',
      'FFGFFGFFGGFAFFGMFFGFFGFF',
      'GGFFGFFHGFFGGFFGHFFGFFGG',
      'FFVFFGFFFFGFFGFFFFGFFVFF',
      'GFGFLGHFFHGFFGHFFHGFFGFG',
      'FFGHFFGTGGFVGFGTGGFFHGFF',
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
    description: '748 格四方三線會戰！四角要塞城堡（最多 4 人）、5 座城鎮、16 座村落、4 座傭兵營地、中央神殿與 4 座野怪巢穴。',
    asciiRows: [
      'GGCCGGGFGGHHGGHHHHGGHHGGFGGGVCCGGG',
      'GGCGFFGGHGGFGGGGGGGGFGGHGGFGGGCGGG',
      'GGGGVFFGGGGGGGRRRRGGGGGGGFFVGGGGGG',
      'GGGHGGFGGVGGFGRRRRGFGGVGGFGGHGGGGG',
      'GGFGGVGHGGGLGGGGMGGGGLGGHGVGGFGGGG',
      'GGVGHGGTGGVGGFGGGGFGGVGTGGGHGVGGGG',
      'GGFGGGFFGHHGGGHHHHGGGHHGFFGGGFGGGG',
      'GGHGGVGGRGGFGGVFFVGGFGGRGGVGGHGGGG',
      'GGFGGGGGRGGHGGGGGGGGHGGRGGGGGFGGGG',
      'GGVGGFGGHGGVGGGFFGGGVGGHGGFGGVGGGG',
      'GGHGGGFFMGGGGHFTGFGGGGGMFFGGGHGGGG',
      'GGHGGGFFGGGGGHGGGGHGGGGGFFGGGHGGGG',
      'GGVGGFGGHGGVGGGFFGGGVGGHGGFGGVGGGG',
      'GGFGGGGGRGGHGGGGGGGGHGGRGGGGGFGGGG',
      'GGHGGVGGRGGFGGVFFVGGFGGRGGVGGHGGGG',
      'GGFGGGFFGHHGGGHHHHGGGHHGFFGGGFGGGG',
      'GGVGHGGTGGVGGFGGGGFGGVGTGGGHGVGGGG',
      'GGFGGVGHGGGLGGGGMGGGGLGGHGVGGFGGGG',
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
  'northrend-tundra': {
    id: 'northrend-tundra',
    name: '北裂境冰原',
    sizeLabel: '30×20 · 冰原',
    castleCount: 4,
    description: '600 格極地雪原戰場！大雪原配山脈隘口、三座冰河石橋、雙遠古神殿、4 座中立傭兵營地（最多 4 人）與 2 座野怪巢穴。',
    asciiRows: buildNorthrendTundraAsciiRows(),
    westStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    eastStarters: [
      { col: 26, row: 16 },
      { col: 27, row: 16 },
      { col: 26, row: 15 },
    ],
    northWestStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    northEastStarters: [
      { col: 26, row: 3 },
      { col: 27, row: 2 },
      { col: 26, row: 4 },
    ],
    southWestStarters: [
      { col: 2, row: 16 },
      { col: 3, row: 16 },
      { col: 3, row: 15 },
    ],
    southEastStarters: [
      { col: 26, row: 16 },
      { col: 27, row: 16 },
      { col: 26, row: 15 },
    ],
  },
  'uldum-canyon': {
    id: 'uldum-canyon',
    name: '奧丹姆大峽谷',
    sizeLabel: '32×20 · 沙漠',
    castleCount: 4,
    description: '640 格沙漠峽谷戰場！金黃沙海、山脈三線走廊、綠洲石橋、雙太陽神殿、4 座傭兵營地（最多 4 人）與 2 座野怪巢穴。',
    asciiRows: buildUldumCanyonAsciiRows(),
    westStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    eastStarters: [
      { col: 28, row: 16 },
      { col: 29, row: 16 },
      { col: 28, row: 15 },
    ],
    northWestStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    northEastStarters: [
      { col: 28, row: 3 },
      { col: 29, row: 2 },
      { col: 28, row: 4 },
    ],
    southWestStarters: [
      { col: 2, row: 16 },
      { col: 3, row: 16 },
      { col: 3, row: 15 },
    ],
    southEastStarters: [
      { col: 28, row: 16 },
      { col: 29, row: 16 },
      { col: 28, row: 15 },
    ],
  },
  'maelstrom-islands': {
    id: 'maelstrom-islands',
    name: '大漩渦群島',
    sizeLabel: '36×24 · 群島',
    castleCount: 6,
    description: '864 格環海群島戰場！6 座外圍島嶼要塞（最多 6 人）以石橋連通中央漩渦聖島，設雙神殿、3 座傭兵營地與 3 座巢穴，飛行與涉水大放異彩。',
    asciiRows: buildMaelstromIslandsAsciiRows(),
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
  'six-kingdoms': {
    id: 'six-kingdoms',
    name: '六國爭霸',
    sizeLabel: '36×24 · 六角',
    castleCount: 6,
    description: '864 格六角環狀對稱戰場！6 座城堡（最多 6 人）、跨河石橋、中央神殿、3 座傭兵營地、6 座城鎮、12 座村落與 3 座中央巢穴。',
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
  'mercenary-citadel': {
    id: 'mercenary-citadel',
    name: '中央傭兵要塞',
    sizeLabel: '34×22 · 傭兵戰',
    castleCount: 8,
    description: '748 格八方傭兵爭霸戰！8 座城堡（最多 8 人）環繞中央巨型中立貿易城，內含 8 座中立傭兵營地、4 座遠古神殿與 4 座巢穴！',
    asciiRows: buildMercenaryCitadelAsciiRows(),
    westStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    eastStarters: [
      { col: 30, row: 18 },
      { col: 31, row: 18 },
      { col: 30, row: 17 },
    ],
    northWestStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 2 },
      { col: 3, row: 3 },
    ],
    northEastStarters: [
      { col: 30, row: 3 },
      { col: 31, row: 2 },
      { col: 30, row: 4 },
    ],
    southWestStarters: [
      { col: 2, row: 18 },
      { col: 3, row: 18 },
      { col: 3, row: 17 },
    ],
    southEastStarters: [
      { col: 30, row: 18 },
      { col: 31, row: 18 },
      { col: 30, row: 17 },
    ],
  },
  'eight-realms': {
    id: 'eight-realms',
    name: '八方會戰',
    sizeLabel: '42×26 · 八角',
    castleCount: 8,
    description: '1,092 格八角環狀大陸！8 座城堡（最多 8 人）、跨河石橋、雙神殿、4 座傭兵營地、4 座中央巢穴、8 座城鎮與 16 座村落。',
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
    description: '1,536 格超大型大陸戰場！4×4 均勻配置 16 座城堡（最多 16 人）、十字石橋、4 座神殿、8 座傭兵營地、16 鎮、32 村與 9 座巢穴。',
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
  'azeroth-grand-war': {
    id: 'azeroth-grand-war',
    name: '艾澤拉斯全種族大戰',
    sizeLabel: '56×38 · 21城全族',
    castleCount: 21,
    description: '2,128 格史詩全種族超大型大陸！7×3 均勻配置 21 座城堡（支援聯盟 8＋部落 8＋中立 5 全 21 種族同場開戰！），橫跨北裂境雪原、中央林河石橋與南方奧丹姆沙漠，含 21 鎮、42 村、6 神殿、12 傭兵營地與 12 座野怪巢穴。',
    asciiRows: buildAzerothGrandWarAsciiRows(),
    westStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 3 },
      { col: 3, row: 4 },
    ],
    eastStarters: [
      { col: 50, row: 33 },
      { col: 51, row: 33 },
      { col: 51, row: 32 },
    ],
    northWestStarters: [
      { col: 2, row: 3 },
      { col: 3, row: 3 },
      { col: 3, row: 4 },
    ],
    northEastStarters: [
      { col: 50, row: 3 },
      { col: 51, row: 3 },
      { col: 51, row: 4 },
    ],
    southWestStarters: [
      { col: 2, row: 33 },
      { col: 3, row: 33 },
      { col: 3, row: 32 },
    ],
    southEastStarters: [
      { col: 50, row: 33 },
      { col: 51, row: 33 },
      { col: 51, row: 32 },
    ],
  },
};

export const MAP_PRESET_IDS: readonly MapPresetId[] = [
  'classic-river',
  'bridge-crossing',
  'forest-ambush',
  'twin-castles',
  'northrend-tundra',
  'uldum-canyon',
  'maelstrom-islands',
  'six-kingdoms',
  'mercenary-citadel',
  'eight-realms',
  'sixteen-castles',
  'azeroth-grand-war',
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
 * 取得地圖可容納的最多玩家人數（不得大於地圖城堡數量，上限 21、下限 2）。
 */
export function getMapMaxPlayers(mapOrPreset: GameMap | MapPresetId): number {
  const castles =
    typeof mapOrPreset === 'string'
      ? MAP_PRESETS[mapOrPreset].castleCount
      : countMapCastles(mapOrPreset);
  return Math.max(2, Math.min(21, castles));
}

/**
 * 找出地圖上所有中立傭兵營地（merc-camp）的座標列表。
 */
export function getMercCampCoords(map: GameMap): readonly OffsetCoord[] {
  const camps: OffsetCoord[] = [];
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      if (getTerrainAt(map, { col, row })?.id === 'merc-camp') {
        camps.push({ col, row });
      }
    }
  }
  return camps;
}

/**
 * Deterministic 12x10 Stage 2 test map featuring all 6 terrains:
 * - Western & eastern castles + nearby villages
 * - Central winding river, forested flanks, and rocky hills
 */
export function createStage2TestMap(): GameMap {
  return createMapFromPreset('classic-river');
}
