/**
 * Pure TypeScript Map & Terrain Core
 * (Strictly no DOM / window / document / Canvas dependencies)
 *
 * NOTE: In Battle for Wesnoth rules, terrain `defense` is EVASION rate (%).
 * For example, defense = 60 means an attacker has a 40% chance to hit.
 */

import rawTerrains from '../data/terrains.json';
import {
  getNeighbors,
  hexDistance,
  hexKey,
  isInBounds,
  type MapBounds,
  type OffsetCoord,
} from './hex';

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

/** 所有內建地圖任兩座建築（城堡／城鎮／村落／傭兵營地／神殿／巢穴）之間的最小六角距離。 */
export const MIN_BUILDING_SPACING = 12;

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
 * Legend: G=grassland, F=forest, H=hills, R=river, C=castle(3 hexes), T=town(1 hex), V=village(1 hex),
 *         L=lair, M=merc-camp, X=mountain, B=bridge, D=desert, S=snow, A=shrine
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
  | 'beast-tide-pass'
  | 'beast-tide-pass-6p'
  | 'beast-tide-pass-8p'
  | 'beast-tide-pass-12p'
  | 'northrend-tundra'
  | 'uldum-canyon'
  | 'maelstrom-islands'
  | 'six-kingdoms'
  | 'mercenary-citadel'
  | 'eight-realms'
  | 'sixteen-castles'
  | 'azeroth-grand-war';

export interface BeastTideDragonSite {
  readonly color: 'red' | 'blue' | 'green' | 'bronze' | 'black';
  readonly coord: OffsetCoord;
}

export interface BeastTideConfig {
  readonly initialWildNests: number;
  readonly minCastleNestDistance: number;
  readonly startTurn: number;
  readonly interval: number;
  readonly extraSpawnsPerNest: number;
  readonly miniDragonRaidSites?: readonly BeastTideDragonSite[];
  readonly wildNestAnchorSites?: readonly OffsetCoord[];
  /** 可選：針對中央內圍主堡的獸潮波次牽引偏置（格數折減，解決大型多層主堡圖中央玩家無壓迫問題） */
  readonly centralPressureBias?: number;
}

export interface AllRaceBrawlConfig {
  readonly initialWildNests: number;
  readonly minCastleNestDistance: number;
  readonly includeMajorOnyxiaRaid?: boolean;
  readonly miniDragonRaidSites: readonly BeastTideDragonSite[];
  readonly wildNestAnchorSites: readonly OffsetCoord[];
}

export interface BeastTideWaveInfo {
  readonly isWaveTurn: boolean;
  readonly waveNumber: number;
  readonly nextWaveTurn: number;
  readonly config: BeastTideConfig;
}

export interface MapPresetDef {
  readonly id: MapPresetId;
  readonly name: string;
  readonly sizeLabel: string;
  readonly castleCount: number;
  readonly description: string;
  readonly beastTide?: BeastTideConfig;
  readonly allRaceBrawl?: AllRaceBrawlConfig;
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

// ============================================================================
// Deterministic Map Builder Utilities (Guaranteeing >= 12-hex Building Spacing)
// ============================================================================

const BUILDING_CHARS = new Set(['C', 'T', 'V', 'M', 'L', 'A']);
const BLOCKED_BASE_CHARS = new Set(['R', 'X']);

interface PlacedBuilding {
  readonly ch: string;
  readonly coords: readonly OffsetCoord[];
}

function getCastleTriangleCoords(col: number, row: number): readonly OffsetCoord[] {
  if (col % 2 === 0) {
    return [
      { col, row },
      { col, row: row + 1 },
      { col: col + 1, row },
    ];
  }
  return [
    { col, row },
    { col, row: row + 1 },
    { col: col + 1, row: row + 1 },
  ];
}

function minDistToPlaced(
  coords: readonly OffsetCoord[],
  placed: readonly PlacedBuilding[],
): number {
  let min = Number.POSITIVE_INFINITY;
  for (const b of placed) {
    for (const a of coords) {
      for (const c of b.coords) {
        const d = hexDistance(a, c);
        if (d < min) min = d;
      }
    }
  }
  return min;
}

function createBaseGrid(cols: number, rows: number, fill: string): string[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => fill));
}

function scatterNaturalTerrain(
  grid: string[][],
  rules: {
    readonly forestThreshold?: number;
    readonly hillsThreshold?: number;
    readonly baseChar?: string;
    readonly seedOffset?: number;
  } = {},
): void {
  const rows = grid.length;
  const cols = grid[0].length;
  const forestThreshold = rules.forestThreshold ?? 2;
  const hillsThreshold = rules.hillsThreshold ?? 4;
  const baseChar = rules.baseChar ?? 'G';
  const seed = rules.seedOffset ?? 7;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== baseChar) continue;
      const hash = ((c * 37 + r * 73 + c * r * 11 + seed * 19) % 23 + 23) % 23;
      if (hash < forestThreshold) {
        grid[r][c] = 'F';
      } else if (hash < hillsThreshold) {
        grid[r][c] = 'H';
      }
    }
  }
}

function placeCastleOnGrid(
  grid: string[][],
  placed: PlacedBuilding[],
  anchorCol: number,
  anchorRow: number,
  fallbackBase = 'G',
): readonly OffsetCoord[] {
  const rows = grid.length;
  const cols = grid[0].length;
  const bounds: MapBounds = { cols, rows };
  const coords = getCastleTriangleCoords(anchorCol, anchorRow);

  for (const pt of coords) {
    if (!isInBounds(pt, bounds)) {
      throw new RangeError(`Castle out of bounds at (${anchorCol},${anchorRow})`);
    }
  }

  for (const pt of coords) {
    grid[pt.row][pt.col] = 'C';
    // Ensure castle has walkable neighboring tiles for starter units
    for (const nb of getNeighbors(pt, bounds)) {
      const ch = grid[nb.row][nb.col];
      if (BLOCKED_BASE_CHARS.has(ch)) {
        grid[nb.row][nb.col] = fallbackBase;
      }
    }
  }

  placed.push({ ch: 'C', coords });
  return coords;
}

function placePointBuilding(
  grid: string[][],
  placed: PlacedBuilding[],
  anchorCol: number,
  anchorRow: number,
  ch: 'T' | 'V' | 'M' | 'L' | 'A',
  minDist = MIN_BUILDING_SPACING,
  fallbackBase = 'G',
): OffsetCoord | null {
  const rows = grid.length;
  const cols = grid[0].length;
  const bounds: MapBounds = { cols, rows };

  const tryPlace = (c: number, r: number): OffsetCoord | null => {
    if (c < 1 || c >= cols - 1 || r < 1 || r >= rows - 1) return null;
    const cur = grid[r][c];
    if (BUILDING_CHARS.has(cur) || BLOCKED_BASE_CHARS.has(cur) || cur === 'B') {
      return null;
    }
    const coord: OffsetCoord = { col: c, row: r };
    if (minDistToPlaced([coord], placed) < minDist) {
      return null;
    }
    grid[r][c] = ch;
    // Ensure at least 1 walkable non-blocked neighbor (important for merc-camp guards & unit entry)
    let walkableNeighbors = 0;
    const nbs = getNeighbors(coord, bounds);
    for (const nb of nbs) {
      const nch = grid[nb.row][nb.col];
      if (!BLOCKED_BASE_CHARS.has(nch) && !BUILDING_CHARS.has(nch)) {
        walkableNeighbors++;
      }
    }
    if (walkableNeighbors === 0 && nbs.length > 0) {
      grid[nbs[0].row][nbs[0].col] = fallbackBase;
    }
    placed.push({ ch, coords: [coord] });
    return coord;
  };

  if (tryPlace(anchorCol, anchorRow)) {
    return { col: anchorCol, row: anchorRow };
  }

  // Deterministic spiral search outward around anchor
  const maxRadius = Math.max(cols, rows);
  for (let radius = 1; radius <= maxRadius; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) continue;
        const found = tryPlace(anchorCol + dc, anchorRow + dr);
        if (found) return found;
      }
    }
  }
  return null;
}

function startersFromCastle(
  castleCoords: readonly OffsetCoord[],
  cols: number,
  rows: number,
  grid: string[][],
): readonly OffsetCoord[] {
  const bounds: MapBounds = { cols, rows };
  // Use 2 of the 3 castle hexes + 1 adjacent walkable non-castle hex so 1 castle hex stays open for recruiting
  const castleSet = new Set(castleCoords.map(hexKey));
  let third: OffsetCoord = castleCoords[2];
  for (const pt of castleCoords) {
    for (const nb of getNeighbors(pt, bounds)) {
      const nk = hexKey(nb);
      if (castleSet.has(nk)) continue;
      const ch = grid[nb.row][nb.col];
      if (!BLOCKED_BASE_CHARS.has(ch) && !BUILDING_CHARS.has(ch)) {
        third = nb;
        return [castleCoords[0], castleCoords[1], third];
      }
    }
  }
  return [castleCoords[0], castleCoords[1], third];
}

function finalizeRows(grid: string[][]): readonly string[] {
  return grid.map((row) => row.join(''));
}

// ============================================================================
// 12 Balanced Map Builders (All Buildings Pairwise Distance >= 12 Hexes)
// ============================================================================

interface BuiltPreset {
  readonly asciiRows: readonly string[];
  readonly westStarters: readonly OffsetCoord[];
  readonly eastStarters: readonly OffsetCoord[];
  readonly northWestStarters: readonly OffsetCoord[];
  readonly northEastStarters: readonly OffsetCoord[];
  readonly southWestStarters: readonly OffsetCoord[];
  readonly southEastStarters: readonly OffsetCoord[];
}

function buildClassicRiver(): BuiltPreset {
  const cols = 52;
  const rows = 34;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Central winding river with 3 stone bridges
  for (let r = 0; r < rows; r++) {
    const c = 25 + Math.round(Math.sin(r / 4.5) * 1.5);
    const isBridge = r === 8 || r === 17 || r === 26;
    grid[r][c] = isBridge ? 'B' : 'R';
    grid[r][c + 1] = isBridge ? 'B' : 'R';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 7, seedOffset: 11 });

  // 2 Castles (West & East)
  const nw = placeCastleOnGrid(grid, placed, 3, 16);
  const se = placeCastleOnGrid(grid, placed, 47, 16);

  // All 11 classic-river terrains, every building pair >= 12 hexes apart
  placePointBuilding(grid, placed, 24, 17, 'A');
  placePointBuilding(grid, placed, 16, 4, 'T');
  placePointBuilding(grid, placed, 36, 29, 'T');
  placePointBuilding(grid, placed, 36, 4, 'M');
  placePointBuilding(grid, placed, 16, 29, 'M');
  placePointBuilding(grid, placed, 3, 2, 'L');
  placePointBuilding(grid, placed, 48, 31, 'L');
  placePointBuilding(grid, placed, 3, 31, 'V');
  placePointBuilding(grid, placed, 48, 2, 'V');

  const westStarters = startersFromCastle(nw, cols, rows, grid);
  const eastStarters = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters,
    eastStarters,
    northWestStarters: westStarters,
    northEastStarters: eastStarters,
    southWestStarters: westStarters,
    southEastStarters: eastStarters,
  };
}

function buildBridgeCrossing(): BuiltPreset {
  const cols = 54;
  const rows = 34;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Wide central river (3 tiles wide) with 3 chokepoint stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 7 || r === 17 || r === 27;
    for (const c of [26, 27, 28]) {
      grid[r][c] = isBridge ? 'B' : 'R';
    }
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 8, seedOffset: 23 });

  const nw = placeCastleOnGrid(grid, placed, 3, 16);
  const se = placeCastleOnGrid(grid, placed, 49, 16);

  placePointBuilding(grid, placed, 24, 17, 'A');
  placePointBuilding(grid, placed, 16, 4, 'T');
  placePointBuilding(grid, placed, 38, 29, 'T');
  placePointBuilding(grid, placed, 38, 4, 'M');
  placePointBuilding(grid, placed, 16, 29, 'M');
  placePointBuilding(grid, placed, 3, 2, 'L');
  placePointBuilding(grid, placed, 50, 31, 'L');
  placePointBuilding(grid, placed, 3, 31, 'V');
  placePointBuilding(grid, placed, 50, 2, 'V');

  const westStarters = startersFromCastle(nw, cols, rows, grid);
  const eastStarters = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters,
    eastStarters,
    northWestStarters: westStarters,
    northEastStarters: eastStarters,
    southWestStarters: westStarters,
    southEastStarters: eastStarters,
  };
}

function buildForestAmbush(): BuiltPreset {
  const cols = 52;
  const rows = 34;
  const grid = createBaseGrid(cols, rows, 'F');
  const placed: PlacedBuilding[] = [];

  // Central woodland stream & bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 9 || r === 25;
    grid[r][26] = isBridge ? 'B' : 'R';
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== 'F') continue;
      const hash = ((c * 29 + r * 53 + c * r * 7) % 19 + 19) % 19;
      if (hash < 5) grid[r][c] = 'G';
      else if (hash < 8) grid[r][c] = 'H';
    }
  }

  const nw = placeCastleOnGrid(grid, placed, 3, 16, 'F');
  const se = placeCastleOnGrid(grid, placed, 47, 16, 'F');

  placePointBuilding(grid, placed, 25, 17, 'A', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 16, 4, 'T', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 36, 29, 'T', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 36, 4, 'M', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 16, 29, 'M', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 3, 2, 'L', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 48, 31, 'L', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 3, 31, 'V', MIN_BUILDING_SPACING, 'F');
  placePointBuilding(grid, placed, 48, 2, 'V', MIN_BUILDING_SPACING, 'F');

  const westStarters = startersFromCastle(nw, cols, rows, grid);
  const eastStarters = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters,
    eastStarters,
    northWestStarters: westStarters,
    northEastStarters: eastStarters,
    southWestStarters: westStarters,
    southEastStarters: eastStarters,
  };
}

function buildTwinCastles(): BuiltPreset {
  const cols = 54;
  const rows = 38;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Central cross river with stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 9 || r === 19 || r === 29;
    grid[r][26] = isBridge ? 'B' : 'R';
    grid[r][27] = isBridge ? 'B' : 'R';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 7, seedOffset: 31 });

  // 4 corner castles
  const nw = placeCastleOnGrid(grid, placed, 3, 3);
  const ne = placeCastleOnGrid(grid, placed, 49, 3);
  const sw = placeCastleOnGrid(grid, placed, 3, 33);
  const se = placeCastleOnGrid(grid, placed, 49, 33);

  placePointBuilding(grid, placed, 25, 19, 'A');
  placePointBuilding(grid, placed, 15, 13, 'M');
  placePointBuilding(grid, placed, 39, 25, 'M');
  placePointBuilding(grid, placed, 39, 13, 'L');
  placePointBuilding(grid, placed, 15, 25, 'L');
  placePointBuilding(grid, placed, 25, 3, 'T');
  placePointBuilding(grid, placed, 25, 34, 'T');
  placePointBuilding(grid, placed, 3, 19, 'T');
  placePointBuilding(grid, placed, 50, 19, 'V');
  placePointBuilding(grid, placed, 16, 2, 'V');
  placePointBuilding(grid, placed, 38, 2, 'V');
  placePointBuilding(grid, placed, 16, 35, 'V');
  placePointBuilding(grid, placed, 38, 35, 'V');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildNorthrendTundra(): BuiltPreset {
  const cols = 60;
  const rows = 46;
  const grid = createBaseGrid(cols, rows, 'S');
  const placed: PlacedBuilding[] = [];

  // Frozen central river with 3 symmetric stone bridges (cols 29-30)
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 10 || r === 22 || r === 23 || r === 35;
    grid[r][29] = isBridge ? 'B' : 'R';
    grid[r][30] = isBridge ? 'B' : 'R';
  }
  // Symmetric mountain ridges with north/south passes
  for (let c = 10; c <= 49; c++) {
    if ((c >= 10 && c <= 14) || (c >= 21 && c <= 26) || (c >= 33 && c <= 38) || (c >= 45 && c <= 49)) {
      grid[12][c] = 'X';
      grid[33][c] = 'X';
    }
  }
  scatterNaturalTerrain(grid, { forestThreshold: 3, hillsThreshold: 6, baseChar: 'S', seedOffset: 41 });

  // 4 symmetric corner castles
  const nw = placeCastleOnGrid(grid, placed, 3, 3, 'S');
  const ne = placeCastleOnGrid(grid, placed, 55, 3, 'S');
  const sw = placeCastleOnGrid(grid, placed, 3, 41, 'S');
  const se = placeCastleOnGrid(grid, placed, 55, 41, 'S');

  // 4 symmetric towns (1 per player, equal distance from each castle)
  placePointBuilding(grid, placed, 17, 3, 'T', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 42, 3, 'T', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 17, 42, 'T', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 42, 42, 'T', MIN_BUILDING_SPACING, 'S');

  // 4 symmetric villages (1 per player, equal distance from each castle)
  placePointBuilding(grid, placed, 4, 16, 'V', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 55, 16, 'V', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 4, 29, 'V', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 55, 29, 'V', MIN_BUILDING_SPACING, 'S');

  // 4 symmetric monster lairs (one in each quadrant)
  placePointBuilding(grid, placed, 17, 16, 'L', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 42, 16, 'L', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 17, 29, 'L', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 42, 29, 'L', MIN_BUILDING_SPACING, 'S');

  // 2 symmetric mercenary camps (north & south) + 1 central ancient shrine
  placePointBuilding(grid, placed, 29, 7, 'M', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 30, 38, 'M', MIN_BUILDING_SPACING, 'S');
  placePointBuilding(grid, placed, 29, 22, 'A', MIN_BUILDING_SPACING, 'S');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildUldumCanyon(): BuiltPreset {
  const cols = 56;
  const rows = 38;
  const grid = createBaseGrid(cols, rows, 'D');
  const placed: PlacedBuilding[] = [];

  // Oasis river with 3 stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 8 || r === 19 || r === 30;
    grid[r][27] = isBridge ? 'B' : 'R';
    grid[r][28] = isBridge ? 'B' : 'R';
  }
  // Canyon mountain walls forming 3 corridors
  for (let c = 11; c <= 45; c++) {
    if ((c >= 12 && c <= 21) || (c >= 34 && c <= 43)) {
      grid[12][c] = 'X';
      grid[25][c] = 'X';
    }
  }
  scatterNaturalTerrain(grid, { forestThreshold: 1, hillsThreshold: 5, baseChar: 'D', seedOffset: 53 });

  const nw = placeCastleOnGrid(grid, placed, 3, 3, 'D');
  const ne = placeCastleOnGrid(grid, placed, 51, 3, 'D');
  const sw = placeCastleOnGrid(grid, placed, 3, 33, 'D');
  const se = placeCastleOnGrid(grid, placed, 51, 33, 'D');

  placePointBuilding(grid, placed, 19, 19, 'A', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 37, 19, 'A', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 26, 5, 'M', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 26, 32, 'M', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 4, 19, 'L', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 52, 19, 'L', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 15, 2, 'T', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 41, 35, 'V', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 41, 2, 'V', MIN_BUILDING_SPACING, 'D');
  placePointBuilding(grid, placed, 15, 35, 'T', MIN_BUILDING_SPACING, 'D');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildMaelstromIslands(): BuiltPreset {
  const cols = 66;
  const rows = 44;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Sea channels separating outer islands from central sacred island, bridged by stone bridges
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dx = (c - 32.5) / 22;
      const dy = (r - 21.5) / 14;
      const dist = Math.hypot(dx, dy);
      if (dist >= 0.45 && dist <= 0.62) {
        grid[r][c] = 'R';
      }
    }
  }
  // 6 Stone bridges connecting outer ring to center
  for (let c = 18; c <= 48; c++) {
    if (grid[21][c] === 'R') grid[21][c] = 'B';
    if (grid[22][c] === 'R') grid[22][c] = 'B';
  }
  for (let r = 10; r <= 34; r++) {
    if (grid[r][32] === 'R') grid[r][32] = 'B';
    if (grid[r][33] === 'R') grid[r][33] = 'B';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 7, seedOffset: 61 });

  // 6 Outer Island Castles
  const nw = placeCastleOnGrid(grid, placed, 4, 3);
  const ne = placeCastleOnGrid(grid, placed, 60, 3);
  placeCastleOnGrid(grid, placed, 4, 21);
  placeCastleOnGrid(grid, placed, 60, 21);
  const sw = placeCastleOnGrid(grid, placed, 4, 39);
  const se = placeCastleOnGrid(grid, placed, 60, 39);

  // Inner ring & flank buildings (all >= 12 hexes apart)
  placePointBuilding(grid, placed, 32, 21, 'A');
  placePointBuilding(grid, placed, 32, 3, 'M');
  placePointBuilding(grid, placed, 18, 32, 'M');
  placePointBuilding(grid, placed, 47, 32, 'M');
  placePointBuilding(grid, placed, 18, 12, 'L');
  placePointBuilding(grid, placed, 47, 12, 'L');
  placePointBuilding(grid, placed, 32, 40, 'L');
  placePointBuilding(grid, placed, 18, 3, 'T');
  placePointBuilding(grid, placed, 47, 3, 'V');
  placePointBuilding(grid, placed, 18, 40, 'V');
  placePointBuilding(grid, placed, 47, 40, 'T');
  placePointBuilding(grid, placed, 18, 21, 'V');
  placePointBuilding(grid, placed, 47, 21, 'V');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildSixKingdoms(): BuiltPreset {
  const cols = 66;
  const rows = 44;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Twin vertical rivers with stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 9 || r === 22 || r === 35;
    grid[r][21] = isBridge ? 'B' : 'R';
    grid[r][44] = isBridge ? 'B' : 'R';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 7, seedOffset: 71 });

  // 6 Hexagonal Ring Castles
  const nw = placeCastleOnGrid(grid, placed, 4, 3);
  const ne = placeCastleOnGrid(grid, placed, 60, 3);
  placeCastleOnGrid(grid, placed, 4, 21);
  placeCastleOnGrid(grid, placed, 60, 21);
  const sw = placeCastleOnGrid(grid, placed, 4, 39);
  const se = placeCastleOnGrid(grid, placed, 60, 39);

  placePointBuilding(grid, placed, 32, 21, 'A');
  placePointBuilding(grid, placed, 32, 3, 'M');
  placePointBuilding(grid, placed, 18, 32, 'M');
  placePointBuilding(grid, placed, 47, 32, 'M');
  placePointBuilding(grid, placed, 18, 12, 'L');
  placePointBuilding(grid, placed, 47, 12, 'L');
  placePointBuilding(grid, placed, 32, 40, 'L');
  placePointBuilding(grid, placed, 18, 3, 'T');
  placePointBuilding(grid, placed, 47, 3, 'V');
  placePointBuilding(grid, placed, 18, 40, 'V');
  placePointBuilding(grid, placed, 47, 40, 'T');
  placePointBuilding(grid, placed, 18, 21, 'V');
  placePointBuilding(grid, placed, 47, 21, 'V');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildMercenaryCitadel(): BuiltPreset {
  const cols = 76;
  const rows = 52;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Cross trade rivers with stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 13 || r === 26 || r === 39;
    grid[r][37] = isBridge ? 'B' : 'R';
  }
  for (let c = 0; c < cols; c++) {
    const isBridge = c === 18 || c === 37 || c === 56;
    grid[26][c] = isBridge ? 'B' : 'R';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 3, hillsThreshold: 6, seedOffset: 83 });

  // 8 Perimeter Castles (all >= 24 hexes apart)
  const nw = placeCastleOnGrid(grid, placed, 4, 3);
  placeCastleOnGrid(grid, placed, 36, 3);
  const ne = placeCastleOnGrid(grid, placed, 70, 3);
  placeCastleOnGrid(grid, placed, 4, 25);
  placeCastleOnGrid(grid, placed, 70, 25);
  const sw = placeCastleOnGrid(grid, placed, 4, 47);
  placeCastleOnGrid(grid, placed, 36, 47);
  const se = placeCastleOnGrid(grid, placed, 70, 47);

  // Exact 8 Mercenary Camps covering all 8 branches (spaced >= 12 from castles and each other!)
  const mercAnchors: readonly [number, number][] = [
    [19, 13],
    [35, 16],
    [55, 13],
    [19, 26],
    [55, 26],
    [19, 39],
    [35, 36],
    [55, 39],
  ];
  for (const [mc, mr] of mercAnchors) {
    placePointBuilding(grid, placed, mc, mr, 'M');
  }

  // Lairs, shrines, towns & villages
  placePointBuilding(grid, placed, 19, 2, 'T');
  placePointBuilding(grid, placed, 55, 2, 'V');
  placePointBuilding(grid, placed, 19, 49, 'V');
  placePointBuilding(grid, placed, 55, 49, 'T');
  placePointBuilding(grid, placed, 4, 14, 'L');
  placePointBuilding(grid, placed, 71, 14, 'L');
  placePointBuilding(grid, placed, 4, 37, 'L');
  placePointBuilding(grid, placed, 71, 37, 'L');
  placePointBuilding(grid, placed, 31, 27, 'A');
  placePointBuilding(grid, placed, 44, 27, 'A');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildEightRealms(): BuiltPreset {
  const cols = 76;
  const rows = 52;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Cross rivers with stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 12 || r === 26 || r === 40;
    grid[r][37] = isBridge ? 'B' : 'R';
    grid[r][38] = isBridge ? 'B' : 'R';
  }
  for (let c = 0; c < cols; c++) {
    const isBridge = c === 16 || c === 37 || c === 38 || c === 58;
    grid[26][c] = isBridge ? 'B' : 'R';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 7, seedOffset: 97 });

  // 8 Octagonal Ring Castles
  const nw = placeCastleOnGrid(grid, placed, 4, 3);
  placeCastleOnGrid(grid, placed, 36, 3);
  const ne = placeCastleOnGrid(grid, placed, 70, 3);
  placeCastleOnGrid(grid, placed, 4, 25);
  placeCastleOnGrid(grid, placed, 70, 25);
  const sw = placeCastleOnGrid(grid, placed, 4, 47);
  placeCastleOnGrid(grid, placed, 36, 47);
  const se = placeCastleOnGrid(grid, placed, 70, 47);

  // 4 Mercenary Camps, 4 Lairs, 2 Shrines, Towns & Villages
  placePointBuilding(grid, placed, 19, 13, 'M');
  placePointBuilding(grid, placed, 56, 13, 'M');
  placePointBuilding(grid, placed, 19, 39, 'M');
  placePointBuilding(grid, placed, 56, 39, 'M');
  placePointBuilding(grid, placed, 31, 17, 'L');
  placePointBuilding(grid, placed, 44, 17, 'L');
  placePointBuilding(grid, placed, 31, 35, 'L');
  placePointBuilding(grid, placed, 44, 35, 'L');
  placePointBuilding(grid, placed, 19, 25, 'A');
  placePointBuilding(grid, placed, 56, 25, 'A');
  placePointBuilding(grid, placed, 19, 2, 'T');
  placePointBuilding(grid, placed, 56, 2, 'T');
  placePointBuilding(grid, placed, 19, 49, 'T');
  placePointBuilding(grid, placed, 56, 49, 'T');
  placePointBuilding(grid, placed, 4, 14, 'V');
  placePointBuilding(grid, placed, 71, 14, 'V');
  placePointBuilding(grid, placed, 4, 37, 'V');
  placePointBuilding(grid, placed, 71, 37, 'V');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildSixteenCastles(): BuiltPreset {
  const cols = 96;
  const rows = 66;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Grand cross rivers with stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge = r === 12 || r === 24 || r === 33 || r === 42 || r === 54;
    grid[r][47] = isBridge ? 'B' : 'R';
    grid[r][48] = isBridge ? 'B' : 'R';
  }
  for (let c = 0; c < cols; c++) {
    const isBridge = c === 16 || c === 32 || c === 47 || c === 48 || c === 64 || c === 80;
    grid[33][c] = isBridge ? 'B' : 'R';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 7, seedOffset: 109 });

  // 4x4 Castles (col step = 29, row step = 19..20 -> guaranteed >= 18 hexes apart)
  const castleCols = [4, 33, 62, 90] as const;
  const castleRows = [4, 23, 42, 61] as const;
  let nw: readonly OffsetCoord[] = [];
  let ne: readonly OffsetCoord[] = [];
  let sw: readonly OffsetCoord[] = [];
  let se: readonly OffsetCoord[] = [];

  for (let ri = 0; ri < castleRows.length; ri++) {
    for (let ci = 0; ci < castleCols.length; ci++) {
      const coords = placeCastleOnGrid(grid, placed, castleCols[ci], castleRows[ri]);
      if (ri === 0 && ci === 0) nw = coords;
      if (ri === 0 && ci === 3) ne = coords;
      if (ri === 3 && ci === 0) sw = coords;
      if (ri === 3 && ci === 3) se = coords;
    }
  }

  // 6 Mercenary Camps in midpoints
  const mercAnchors: readonly [number, number][] = [
    [18, 13], [46, 13], [76, 13],
    [18, 52], [46, 52], [76, 52],
  ];
  for (const [c, r] of mercAnchors) placePointBuilding(grid, placed, c, r, 'M');

  // 4 Lairs + 2 Shrines + Towns & Villages
  const lairAnchors: readonly [number, number][] = [
    [18, 4], [76, 4], [18, 61], [76, 61],
  ];
  for (const [c, r] of lairAnchors) placePointBuilding(grid, placed, c, r, 'L');

  const shrineAnchors: readonly [number, number][] = [
    [32, 32], [62, 32],
  ];
  for (const [c, r] of shrineAnchors) placePointBuilding(grid, placed, c, r, 'A');

  const townAnchors: readonly [number, number][] = [
    [46, 4], [46, 61],
  ];
  for (const [c, r] of townAnchors) placePointBuilding(grid, placed, c, r, 'T');

  const villageAnchors: readonly [number, number][] = [
    [18, 32], [76, 32], [4, 33], [91, 33],
  ];
  for (const [c, r] of villageAnchors) placePointBuilding(grid, placed, c, r, 'V');

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildAzerothGrandWar(): BuiltPreset {
  const cols = 124;
  const rows = 82;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // Tri-biome continent: Northrend Snow (top), Central Forest/Grass, Southern Uldum Desert
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r < 25) grid[r][c] = 'S';
      else if (r > 56) grid[r][c] = 'D';
    }
  }
  // Central horizontal rivers & stone bridges (aligned with corridors)
  for (let c = 0; c < cols; c++) {
    const isBridge = c === 4 || c === 23 || c === 42 || c === 61 || c === 80 || c === 99 || c === 118;
    grid[26][c] = isBridge ? 'B' : 'R';
    grid[55][c] = isBridge ? 'B' : 'R';
  }
  // North-South river shifted to col 56 (zero overlap with col 61 castles!) with aligned stone bridges
  for (let r = 0; r < rows; r++) {
    const isBridge =
      r === 4 || r === 14 || r === 18 || r === 28 || r === 40 || r === 53 || r === 63 || r === 75;
    grid[r][56] = isBridge ? 'B' : 'R';
  }
  // Mountain accents (kept away from castles, buildings, and nest corridors)
  for (let c = 14; c < cols - 14; c += 19) {
    if (c === 52) continue;
    grid[15][c] = 'X';
    grid[66][c] = 'X';
  }
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 7, baseChar: 'G', seedOffset: 131 });
  scatterNaturalTerrain(grid, { forestThreshold: 2, hillsThreshold: 5, baseChar: 'S', seedOffset: 137 });
  scatterNaturalTerrain(grid, { forestThreshold: 1, hillsThreshold: 4, baseChar: 'D', seedOffset: 149 });

  // 7x3 = 21 Castles (col step = 19 -> min hex dist >= 18; row step = 35..36 -> min hex dist >= 34)
  const castleCols = [4, 23, 42, 61, 80, 99, 118] as const;
  const castleRows = [4, 40, 75] as const;
  let nw: readonly OffsetCoord[] = [];
  let ne: readonly OffsetCoord[] = [];
  let sw: readonly OffsetCoord[] = [];
  let se: readonly OffsetCoord[] = [];
  const castleAnchors: Array<{ readonly coord: OffsetCoord; readonly biome: string }> = [];

  for (let ri = 0; ri < castleRows.length; ri++) {
    for (let ci = 0; ci < castleCols.length; ci++) {
      const base = ri === 0 ? 'S' : ri === 2 ? 'D' : 'G';
      const coords = placeCastleOnGrid(grid, placed, castleCols[ci], castleRows[ri], base);
      castleAnchors.push({ coord: coords[0], biome: base });
      if (ri === 0 && ci === 0) nw = coords;
      if (ri === 0 && ci === 6) ne = coords;
      if (ri === 2 && ci === 0) sw = coords;
      if (ri === 2 && ci === 6) se = coords;
    }
  }

  // 確保全部 21 座主堡距離 <= 2 周邊全數為可通行平地（無主堡卡河卡山，Lv1..Lv5 附屬擴建完全公平）
  for (const { coord, biome } of castleAnchors) {
    for (let r = Math.max(0, coord.row - 2); r <= Math.min(rows - 1, coord.row + 3); r++) {
      for (let c = Math.max(0, coord.col - 2); c <= Math.min(cols - 1, coord.col + 3); c++) {
        if (grid[r][c] !== 'C' && hexDistance({ col: c, row: r }, coord) <= 2) {
          grid[r][c] = biome;
        }
      }
    }
  }

  // Exact 12 Mercenary Camps symmetrically across North (row 18) & South (row 63) corridors (covers all 8 branches)
  const mercAnchors: readonly [number, number][] = [
    [13, 18], [32, 18], [51, 18], [70, 18], [89, 18], [108, 18],
    [13, 63], [32, 63], [51, 63], [70, 63], [89, 63], [108, 63],
  ];
  for (const [c, r] of mercAnchors) {
    placePointBuilding(grid, placed, c, r, 'M', MIN_BUILDING_SPACING, r < 26 ? 'S' : 'D');
  }

  // 6 Symmetric Towns + 4 Symmetric Villages + 2 Shrines + 2 Lairs (every pair >= 12 hexes, balanced across West/Center/East & North/South)
  const townAnchors: readonly [number, number][] = [
    [23, 28], [61, 28], [99, 28],
    [23, 53], [61, 53], [99, 53],
  ];
  for (const [c, r] of townAnchors) placePointBuilding(grid, placed, c, r, 'T', MIN_BUILDING_SPACING, 'G');

  const villageAnchors: readonly [number, number][] = [
    [4, 53], [118, 28], [42, 28], [80, 53],
  ];
  for (const [c, r] of villageAnchors) placePointBuilding(grid, placed, c, r, 'V', MIN_BUILDING_SPACING, 'G');

  const shrineAnchors: readonly [number, number][] = [
    [42, 53], [80, 28],
  ];
  for (const [c, r] of shrineAnchors) placePointBuilding(grid, placed, c, r, 'A', MIN_BUILDING_SPACING, 'G');

  const lairAnchors: readonly [number, number][] = [
    [4, 28], [118, 53],
  ];
  for (const [c, r] of lairAnchors) placePointBuilding(grid, placed, c, r, 'L', MIN_BUILDING_SPACING, 'G');

  // 全種族大亂鬥：五色巨龍迷你巢穴與 7 族動態野巢錨點（核心與 6 鄰格皆為合法自然地形，零重疊、距主堡 >= 8、兩兩 >= 19）
  const brawlDragonTerrains: ReadonlyArray<{ readonly coord: OffsetCoord; readonly tile: string }> = [
    { coord: { col: 13, row: 30 }, tile: 'H' },   // red
    { coord: { col: 51, row: 9 }, tile: 'S' },    // blue
    { coord: { col: 70, row: 35 }, tile: 'F' },   // green
    { coord: { col: 108, row: 49 }, tile: 'D' },  // bronze
    { coord: { col: 51, row: 71 }, tile: 'H' },   // black
  ];
  for (const site of brawlDragonTerrains) {
    grid[site.coord.row][site.coord.col] = site.tile;
    for (const nb of getNeighbors(site.coord, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = site.coord.row < 25 ? 'S' : site.coord.row > 56 ? 'D' : 'G';
      }
    }
  }

  const brawlWildAnchors: readonly OffsetCoord[] = [
    { col: 13, row: 9 },
    { col: 13, row: 49 },
    { col: 32, row: 35 },
    { col: 51, row: 45 },
    { col: 70, row: 9 },
    { col: 108, row: 30 },
    { col: 89, row: 71 },
  ];
  for (const anchor of brawlWildAnchors) {
    const fallback = anchor.row < 25 ? 'S' : anchor.row > 56 ? 'D' : 'G';
    if (grid[anchor.row][anchor.col] === 'R' || grid[anchor.row][anchor.col] === 'X') {
      grid[anchor.row][anchor.col] = fallback;
    }
    for (const nb of getNeighbors(anchor, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = fallback;
      }
    }
  }

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildBeastTidePass(): BuiltPreset {
  const cols = 54;
  const rows = 38;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // 中環天然河道與隘口石橋（東西兩條縱河 + 南北兩條橫河，形成防線隘口）
  for (let r = 6; r <= 31; r++) {
    const isBridge = r === 12 || r === 19 || r === 26;
    grid[r][11] = isBridge ? 'B' : 'R';
    grid[r][42] = isBridge ? 'B' : 'R';
  }
  for (let c = 11; c <= 42; c++) {
    const isBridge = c === 19 || c === 27 || c === 35;
    if (grid[6][c] !== 'B') grid[6][c] = isBridge ? 'B' : 'R';
    if (grid[31][c] !== 'B') grid[31][c] = isBridge ? 'B' : 'R';
  }

  // 散佈森林與丘陵構成天然掩護與外環荒原
  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 8, seedOffset: 73 });

  // 內環 4 座對稱主堡（彼此間距 >= 13，四周留出寬廣外環獸潮荒原）
  const nw = placeCastleOnGrid(grid, placed, 19, 12, 'G');
  const ne = placeCastleOnGrid(grid, placed, 34, 12, 'G');
  const sw = placeCastleOnGrid(grid, placed, 19, 25, 'G');
  const se = placeCastleOnGrid(grid, placed, 34, 25, 'G');

  // 確保 4 座主堡距離 <= 2 周邊全為平坦可通行地形（Lv1..Lv5 擴滿 6 格附屬絕不卡河卡山）
  const castleAnchors = [nw[0], ne[0], sw[0], se[0]];
  for (const anchor of castleAnchors) {
    for (let r = Math.max(0, anchor.row - 2); r <= Math.min(rows - 1, anchor.row + 3); r++) {
      for (let c = Math.max(0, anchor.col - 2); c <= Math.min(cols - 1, anchor.col + 3); c++) {
        if (grid[r][c] !== 'C' && hexDistance({ col: c, row: r }, anchor) <= 2) {
          grid[r][c] = 'G';
        }
      }
    }
  }

  // 內環聯絡平路（串聯 4 座主堡形成內線防禦）
  for (let c = 21; c <= 33; c++) {
    if (grid[12][c] !== 'C') grid[12][c] = 'G';
    if (grid[25][c] !== 'C') grid[25][c] = 'G';
  }
  for (let r = 14; r <= 24; r++) {
    if (grid[r][19] !== 'C') grid[r][19] = 'G';
    if (grid[r][34] !== 'C') grid[r][34] = 'G';
  }

  // 外環高風險無主城鎮（T，出城高報酬誘因；本圖不配置傭兵營地）
  placePointBuilding(grid, placed, 27, 2, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 27, 35, 'T', MIN_BUILDING_SPACING, 'G');

  // 四角外環無主村莊（V，可直接佔領）
  placePointBuilding(grid, placed, 5, 4, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 48, 4, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 5, 34, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 48, 34, 'V', MIN_BUILDING_SPACING, 'G');

  // 外環五色巨龍迷你巢穴地貌標定（確保核心格與 6 鄰格皆為合法可通行自然地形，遠離主堡與城鎮村莊）
  const dragonSiteTerrains: ReadonlyArray<{
    readonly coord: OffsetCoord;
    readonly tile: string;
  }> = [
    { coord: { col: 5, row: 19 }, tile: 'H' },   // red（西翼荒丘）
    { coord: { col: 15, row: 2 }, tile: 'S' },   // blue（北西雪原）
    { coord: { col: 39, row: 2 }, tile: 'F' },   // green（北東密林）
    { coord: { col: 48, row: 19 }, tile: 'D' },  // bronze（東翼沙原）
    { coord: { col: 39, row: 35 }, tile: 'H' },  // black（南東岩丘）
  ];
  for (const site of dragonSiteTerrains) {
    grid[site.coord.row][site.coord.col] = site.tile;
    for (let r = Math.max(0, site.coord.row - 1); r <= Math.min(rows - 1, site.coord.row + 1); r++) {
      for (let c = Math.max(0, site.coord.col - 1); c <= Math.min(cols - 1, site.coord.col + 1); c++) {
        if (
          (c !== site.coord.col || r !== site.coord.row) &&
          hexDistance({ col: c, row: r }, site.coord) === 1 &&
          (grid[r][c] === 'R' || grid[r][c] === 'X')
        ) {
          grid[r][c] = 'G';
        }
      }
    }
  }

  // 外環 7 族動態野怪巢穴均勻錨點（與 5 座龍巢合圍成東西南北各 3 座、兩兩間距 >= 9 格之均勻環陣）
  const wildAnchorCoords: readonly OffsetCoord[] = [
    { col: 5, row: 10 },  // 西北上翼
    { col: 5, row: 28 },  // 西南下翼
    { col: 15, row: 35 }, // 南西外環
    { col: 24, row: 3 },  // 北中外環
    { col: 48, row: 10 }, // 東北上翼
    { col: 48, row: 28 }, // 東南下翼
    { col: 30, row: 34 }, // 南中外環
  ];
  for (const anchor of wildAnchorCoords) {
    if (grid[anchor.row][anchor.col] === 'R' || grid[anchor.row][anchor.col] === 'X') {
      grid[anchor.row][anchor.col] = 'G';
    }
    for (let r = Math.max(0, anchor.row - 1); r <= Math.min(rows - 1, anchor.row + 1); r++) {
      for (let c = Math.max(0, anchor.col - 1); c <= Math.min(cols - 1, anchor.col + 1); c++) {
        if (
          hexDistance({ col: c, row: r }, anchor) === 1 &&
          (grid[r][c] === 'R' || grid[r][c] === 'X')
        ) {
          grid[r][c] = 'G';
        }
      }
    }
  }

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildBeastTidePass6p(): BuiltPreset {
  const cols = 68;
  const rows = 50;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // 中環天然河道與隘口石橋（環繞內環六角 6 城與外環獸潮荒原）
  for (let r = 7; r <= 42; r++) {
    const isBridge = r === 13 || r === 24 || r === 36;
    grid[r][10] = isBridge ? 'B' : 'R';
    grid[r][57] = isBridge ? 'B' : 'R';
  }
  for (let c = 10; c <= 57; c++) {
    const isBridge = c === 22 || c === 34 || c === 45;
    if (grid[7][c] !== 'B') grid[7][c] = isBridge ? 'B' : 'R';
    if (grid[42][c] !== 'B') grid[42][c] = isBridge ? 'B' : 'R';
  }

  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 8, seedOffset: 81 });

  // 內環 6 座六角對稱主堡（兩兩間距 >= 13，周邊距 <= 2 全為平地確保 Lv1..Lv5 附屬零卡河卡山）
  const nw = placeCastleOnGrid(grid, placed, 22, 13, 'G');
  const ne = placeCastleOnGrid(grid, placed, 45, 13, 'G');
  const w = placeCastleOnGrid(grid, placed, 15, 24, 'G');
  const e = placeCastleOnGrid(grid, placed, 52, 24, 'G');
  const sw = placeCastleOnGrid(grid, placed, 22, 36, 'G');
  const se = placeCastleOnGrid(grid, placed, 45, 36, 'G');

  const castleAnchors = [nw[0], ne[0], w[0], e[0], sw[0], se[0]];
  for (const anchor of castleAnchors) {
    for (let r = Math.max(0, anchor.row - 2); r <= Math.min(rows - 1, anchor.row + 3); r++) {
      for (let c = Math.max(0, anchor.col - 2); c <= Math.min(cols - 1, anchor.col + 3); c++) {
        if (grid[r][c] !== 'C' && hexDistance({ col: c, row: r }, anchor) <= 2) {
          grid[r][c] = 'G';
        }
      }
    }
  }

  // 內環聯絡平路（串聯六角主堡形成協防內線）
  for (let c = 22; c <= 46; c++) {
    if (grid[13][c] !== 'C') grid[13][c] = 'G';
    if (grid[36][c] !== 'C') grid[36][c] = 'G';
  }
  for (let r = 14; r <= 36; r++) {
    if (grid[r][22] !== 'C') grid[r][22] = 'G';
    if (grid[r][45] !== 'C') grid[r][45] = 'G';
  }
  for (let c = 16; c <= 52; c++) {
    if (grid[24][c] !== 'C') grid[24][c] = 'G';
  }

  // 外環無主城鎮（2）與四角無主村莊（4），無傭兵營地，建築間距 >= 12
  placePointBuilding(grid, placed, 26, 2, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 41, 47, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 4, 2, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 63, 2, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 4, 47, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 63, 47, 'V', MIN_BUILDING_SPACING, 'G');

  // 外環五色巨龍迷你巢穴地貌標定（核心與 6 鄰格皆合法自然地形）
  const dragonSiteTerrains: ReadonlyArray<{ readonly coord: OffsetCoord; readonly tile: string }> = [
    { coord: { col: 4, row: 24 }, tile: 'H' },   // red（西翼荒丘）
    { coord: { col: 16, row: 2 }, tile: 'S' },   // blue（北西雪原）
    { coord: { col: 51, row: 2 }, tile: 'F' },   // green（北東密林）
    { coord: { col: 63, row: 25 }, tile: 'D' },  // bronze（東翼沙原）
    { coord: { col: 51, row: 47 }, tile: 'H' },  // black（南東岩丘）
  ];
  for (const site of dragonSiteTerrains) {
    grid[site.coord.row][site.coord.col] = site.tile;
    for (const nb of getNeighbors(site.coord, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = 'G';
      }
    }
  }

  // 外環 7 族動態野怪巢穴均勻錨點 + 中央盆地 1 座中區野巢（共 8 座野巢 + 5 座龍巢）
  const wildAnchorCoords: readonly OffsetCoord[] = [
    { col: 4, row: 11 },
    { col: 4, row: 38 },
    { col: 16, row: 47 },
    { col: 36, row: 2 },
    { col: 63, row: 11 },
    { col: 63, row: 38 },
    { col: 31, row: 47 },
    { col: 34, row: 24 }, // 中央盆地野巢（距六城均 15～18 格，向內環六方位施壓）
  ];
  for (const anchor of wildAnchorCoords) {
    if (grid[anchor.row][anchor.col] === 'R' || grid[anchor.row][anchor.col] === 'X') {
      grid[anchor.row][anchor.col] = 'G';
    }
    for (const nb of getNeighbors(anchor, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = 'G';
      }
    }
  }

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildBeastTidePass8p(): BuiltPreset {
  const cols = 72;
  const rows = 52;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // 中環天然河道與隘口石橋（環繞內環 8 城與外環獸潮荒原）
  for (let r = 7; r <= 44; r++) {
    const isBridge = r === 13 || r === 25 || r === 38;
    grid[r][10] = isBridge ? 'B' : 'R';
    grid[r][61] = isBridge ? 'B' : 'R';
  }
  for (let c = 10; c <= 61; c++) {
    const isBridge = c === 19 || c === 35 || c === 51;
    if (grid[7][c] !== 'B') grid[7][c] = isBridge ? 'B' : 'R';
    if (grid[44][c] !== 'B') grid[44][c] = isBridge ? 'B' : 'R';
  }

  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 8, seedOffset: 89 });

  // 內環 8 座八方位對稱主堡（兩兩間距 >= 13，確保 Lv1..Lv5 附屬城堡擴展零卡河卡山）
  const nw = placeCastleOnGrid(grid, placed, 19, 13, 'G');
  const n = placeCastleOnGrid(grid, placed, 35, 13, 'G');
  const ne = placeCastleOnGrid(grid, placed, 51, 13, 'G');
  const w = placeCastleOnGrid(grid, placed, 16, 25, 'G');
  const e = placeCastleOnGrid(grid, placed, 54, 25, 'G');
  const sw = placeCastleOnGrid(grid, placed, 19, 38, 'G');
  const s = placeCastleOnGrid(grid, placed, 35, 38, 'G');
  const se = placeCastleOnGrid(grid, placed, 51, 38, 'G');

  const castleAnchors = [nw[0], n[0], ne[0], w[0], e[0], sw[0], s[0], se[0]];
  for (const anchor of castleAnchors) {
    for (let r = Math.max(0, anchor.row - 2); r <= Math.min(rows - 1, anchor.row + 3); r++) {
      for (let c = Math.max(0, anchor.col - 2); c <= Math.min(cols - 1, anchor.col + 3); c++) {
        if (grid[r][c] !== 'C' && hexDistance({ col: c, row: r }, anchor) <= 2) {
          grid[r][c] = 'G';
        }
      }
    }
  }

  // 內環聯絡平路（串聯八方位主堡形成協防內線）
  for (let c = 19; c <= 52; c++) {
    if (grid[13][c] !== 'C') grid[13][c] = 'G';
    if (grid[38][c] !== 'C') grid[38][c] = 'G';
  }
  for (let r = 14; r <= 38; r++) {
    if (grid[r][19] !== 'C') grid[r][19] = 'G';
    if (grid[r][51] !== 'C') grid[r][51] = 'G';
  }
  for (let c = 17; c <= 54; c++) {
    if (grid[25][c] !== 'C') grid[25][c] = 'G';
  }

  // 中央無主城鎮 + 四角外環無主村莊（無傭兵營地，建築間距 >= 12）
  placePointBuilding(grid, placed, 35, 26, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 4, 2, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 67, 2, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 4, 49, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 67, 49, 'V', MIN_BUILDING_SPACING, 'G');

  // 外環五色巨龍迷你巢穴地貌標定（核心與 6 鄰格皆合法自然地形）
  const dragonSiteTerrains: ReadonlyArray<{ readonly coord: OffsetCoord; readonly tile: string }> = [
    { coord: { col: 4, row: 25 }, tile: 'H' },   // red（西翼荒丘）
    { coord: { col: 18, row: 2 }, tile: 'S' },   // blue（北西雪原）
    { coord: { col: 53, row: 2 }, tile: 'F' },   // green（北東密林）
    { coord: { col: 67, row: 26 }, tile: 'D' },  // bronze（東翼沙原）
    { coord: { col: 53, row: 49 }, tile: 'H' },  // black（南東岩丘）
  ];
  for (const site of dragonSiteTerrains) {
    grid[site.coord.row][site.coord.col] = site.tile;
    for (const nb of getNeighbors(site.coord, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = 'G';
      }
    }
  }

  // 外環 7 族動態野怪巢穴均勻錨點（與 5 龍構成四象限各 3 座、兩兩間距 >= 13、距任一主堡含附屬 >= 10）
  const wildAnchorCoords: readonly OffsetCoord[] = [
    { col: 4, row: 12 },
    { col: 4, row: 39 },
    { col: 18, row: 49 },
    { col: 36, row: 2 },
    { col: 67, row: 12 },
    { col: 67, row: 39 },
    { col: 35, row: 49 },
  ];
  for (const anchor of wildAnchorCoords) {
    if (grid[anchor.row][anchor.col] === 'R' || grid[anchor.row][anchor.col] === 'X') {
      grid[anchor.row][anchor.col] = 'G';
    }
    for (const nb of getNeighbors(anchor, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = 'G';
      }
    }
  }

  const nwS = startersFromCastle(nw, cols, rows, grid);
  const neS = startersFromCastle(ne, cols, rows, grid);
  const swS = startersFromCastle(sw, cols, rows, grid);
  const seS = startersFromCastle(se, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

function buildBeastTidePass12p(): BuiltPreset {
  const cols = 88;
  const rows = 64;
  const grid = createBaseGrid(cols, rows, 'G');
  const placed: PlacedBuilding[] = [];

  // 中環天然河道與多座隘口石橋（隔離內環十二城防線與外環獸潮荒原）
  for (let r = 8; r <= 55; r++) {
    const isBridge = r === 16 || r === 31 || r === 46;
    grid[r][10] = isBridge ? 'B' : 'R';
    grid[r][77] = isBridge ? 'B' : 'R';
  }
  for (let c = 10; c <= 77; c++) {
    const isBridge = c === 19 || c === 35 || c === 51 || c === 67;
    if (grid[8][c] !== 'B') grid[8][c] = isBridge ? 'B' : 'R';
    if (grid[55][c] !== 'B') grid[55][c] = isBridge ? 'B' : 'R';
  }

  scatterNaturalTerrain(grid, { forestThreshold: 4, hillsThreshold: 8, seedOffset: 97 });

  // 內環 12 座均勻分布主堡（十二宮防線，兩兩間距 >= 16，周邊距 <= 2 全數為平坦可通行地形）
  const c1 = placeCastleOnGrid(grid, placed, 19, 16, 'G');
  const c2 = placeCastleOnGrid(grid, placed, 35, 15, 'G');
  const c3 = placeCastleOnGrid(grid, placed, 51, 15, 'G');
  const c4 = placeCastleOnGrid(grid, placed, 67, 16, 'G');
  const c5 = placeCastleOnGrid(grid, placed, 17, 31, 'G');
  const c6 = placeCastleOnGrid(grid, placed, 35, 31, 'G');
  const c7 = placeCastleOnGrid(grid, placed, 51, 31, 'G');
  const c8 = placeCastleOnGrid(grid, placed, 69, 31, 'G');
  const c9 = placeCastleOnGrid(grid, placed, 19, 46, 'G');
  const c10 = placeCastleOnGrid(grid, placed, 35, 47, 'G');
  const c11 = placeCastleOnGrid(grid, placed, 51, 47, 'G');
  const c12 = placeCastleOnGrid(grid, placed, 67, 46, 'G');

  const castleAnchors = [
    c1[0], c2[0], c3[0], c4[0],
    c5[0], c6[0], c7[0], c8[0],
    c9[0], c10[0], c11[0], c12[0],
  ];
  for (const anchor of castleAnchors) {
    for (let r = Math.max(0, anchor.row - 2); r <= Math.min(rows - 1, anchor.row + 3); r++) {
      for (let c = Math.max(0, anchor.col - 2); c <= Math.min(cols - 1, anchor.col + 3); c++) {
        if (grid[r][c] !== 'C' && hexDistance({ col: c, row: r }, anchor) <= 2) {
          grid[r][c] = 'G';
        }
      }
    }
  }

  // 內線聯絡大道（串聯十二城）
  for (let c = 19; c <= 68; c++) {
    if (grid[16][c] !== 'C') grid[16][c] = 'G';
    if (grid[31][c] !== 'C') grid[31][c] = 'G';
    if (grid[46][c] !== 'C') grid[46][c] = 'G';
  }
  for (let r = 16; r <= 47; r++) {
    if (grid[r][19] !== 'C') grid[r][19] = 'G';
    if (grid[r][35] !== 'C') grid[r][35] = 'G';
    if (grid[r][51] !== 'C') grid[r][51] = 'G';
    if (grid[r][67] !== 'C') grid[r][67] = 'G';
  }

  // 外環無主城鎮（4）與四角無主村莊（4），無傭兵營地，建築間距 >= 12
  placePointBuilding(grid, placed, 31, 3, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 55, 3, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 31, 60, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 55, 60, 'T', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 4, 3, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 83, 3, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 4, 60, 'V', MIN_BUILDING_SPACING, 'G');
  placePointBuilding(grid, placed, 83, 60, 'V', MIN_BUILDING_SPACING, 'G');

  // 外環五色巨龍迷你巢穴地貌標定（核心與 6 鄰格皆合法自然地形）
  const dragonSiteTerrains: ReadonlyArray<{ readonly coord: OffsetCoord; readonly tile: string }> = [
    { coord: { col: 4, row: 31 }, tile: 'H' },   // red（西翼荒丘）
    { coord: { col: 21, row: 2 }, tile: 'S' },   // blue（北西雪原）
    { coord: { col: 66, row: 2 }, tile: 'F' },   // green（北東密林）
    { coord: { col: 83, row: 32 }, tile: 'D' },  // bronze（東翼沙原）
    { coord: { col: 66, row: 61 }, tile: 'H' },  // black（南東岩丘）
  ];
  for (const site of dragonSiteTerrains) {
    grid[site.coord.row][site.coord.col] = site.tile;
    for (const nb of getNeighbors(site.coord, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = 'G';
      }
    }
  }

  // 外環 7 族動態野怪巢穴均勻錨點 + 中央盆地 2 座內核野怪巢穴（消除中央兩城無野怪壓迫的真空）
  const wildAnchorCoords: readonly OffsetCoord[] = [
    { col: 4, row: 15 },
    { col: 4, row: 48 },
    { col: 21, row: 61 },
    { col: 44, row: 2 },
    { col: 83, row: 15 },
    { col: 83, row: 48 },
    { col: 43, row: 61 },
    { col: 43, row: 23 }, // 中央北盆地野巢（距中段兩城 12 格、距任一 Lv5 附屬 >= 11 格）
    { col: 43, row: 39 }, // 中央南盆地野巢（距中段兩城 12 格、距任一 Lv5 附屬 >= 11 格）
  ];
  for (const anchor of wildAnchorCoords) {
    if (grid[anchor.row][anchor.col] === 'R' || grid[anchor.row][anchor.col] === 'X') {
      grid[anchor.row][anchor.col] = 'G';
    }
    for (const nb of getNeighbors(anchor, { cols, rows })) {
      if (grid[nb.row][nb.col] === 'R' || grid[nb.row][nb.col] === 'X') {
        grid[nb.row][nb.col] = 'G';
      }
    }
  }

  const nwS = startersFromCastle(c1, cols, rows, grid);
  const neS = startersFromCastle(c4, cols, rows, grid);
  const swS = startersFromCastle(c9, cols, rows, grid);
  const seS = startersFromCastle(c12, cols, rows, grid);
  return {
    asciiRows: finalizeRows(grid),
    westStarters: nwS,
    eastStarters: seS,
    northWestStarters: nwS,
    northEastStarters: neS,
    southWestStarters: swS,
    southEastStarters: seS,
  };
}

const BUILT_CLASSIC_RIVER = buildClassicRiver();
const BUILT_BRIDGE_CROSSING = buildBridgeCrossing();
const BUILT_FOREST_AMBUSH = buildForestAmbush();
const BUILT_TWIN_CASTLES = buildTwinCastles();
const BUILT_BEAST_TIDE_PASS = buildBeastTidePass();
const BUILT_BEAST_TIDE_PASS_6P = buildBeastTidePass6p();
const BUILT_BEAST_TIDE_PASS_8P = buildBeastTidePass8p();
const BUILT_BEAST_TIDE_PASS_12P = buildBeastTidePass12p();
const BUILT_NORTHREND_TUNDRA = buildNorthrendTundra();
const BUILT_ULDUM_CANYON = buildUldumCanyon();
const BUILT_MAELSTROM_ISLANDS = buildMaelstromIslands();
const BUILT_SIX_KINGDOMS = buildSixKingdoms();
const BUILT_MERCENARY_CITADEL = buildMercenaryCitadel();
const BUILT_EIGHT_REALMS = buildEightRealms();
const BUILT_SIXTEEN_CASTLES = buildSixteenCastles();
const BUILT_AZEROTH_GRAND_WAR = buildAzerothGrandWar();

export const MAP_PRESETS: Readonly<Record<MapPresetId, MapPresetDef>> = {
  'classic-river': {
    id: 'classic-river',
    name: '經典河谷對峙',
    sizeLabel: '52×34 · 標準',
    castleCount: 2,
    description:
      '1,768 格寬廣河谷對決！東西雙城隔河對峙（建築間距 ≥ 12 格），配置三座石橋、中央神殿、2 座傭兵營地、城鎮、村落與野怪巢穴。',
    ...BUILT_CLASSIC_RIVER,
  },
  'bridge-crossing': {
    id: 'bridge-crossing',
    name: '橋頭爭奪戰',
    sizeLabel: '54×34 · 咽喉',
    castleCount: 2,
    description:
      '1,836 格大河咽喉渡口戰場！三座石橋分隔東西兩岸（建築間距 ≥ 12 格），搭配雙傭兵營地、神殿、城鎮村落與荒野巢穴。',
    ...BUILT_BRIDGE_CROSSING,
  },
  'forest-ambush': {
    id: 'forest-ambush',
    name: '森林伏擊戰',
    sizeLabel: '52×34 · 密林',
    castleCount: 2,
    description:
      '1,768 格高密度古林戰場（建築間距 ≥ 12 格）！林地種族與魔法必中優勢顯著，設雙傭兵營地、中央神殿、城鎮村落與荒野巢穴。',
    ...BUILT_FOREST_AMBUSH,
  },
  'twin-castles': {
    id: 'twin-castles',
    name: '四城攻防戰',
    sizeLabel: '54×38 · 四方',
    castleCount: 4,
    description:
      '2,052 格四方會戰戰場（最多 4 人，建築間距 ≥ 12 格）！四角三角形城堡群、跨河石橋、中央神殿、雙傭兵營地與雙巢穴。',
    ...BUILT_TWIN_CASTLES,
  },
  'beast-tide-pass': {
    id: 'beast-tide-pass',
    name: '獸潮隘口',
    sizeLabel: '54×38 · 獸潮',
    castleCount: 4,
    description:
      '2,052 格中型獸潮防禦戰場（最多 4 人，無傭兵營地）！內環 4 城道路互連、中環河橋隘口，外環滿編 7 族動態野怪巢穴合圍並駐紮五色巨龍迷你巢穴，自第 3 回合起每 4 回合發動獸潮波次（清巢即停刷）。',
    beastTide: {
      initialWildNests: 7,
      minCastleNestDistance: 7,
      startTurn: 3,
      interval: 4,
      extraSpawnsPerNest: 1,
      miniDragonRaidSites: [
        { color: 'red', coord: { col: 5, row: 19 } },
        { color: 'blue', coord: { col: 15, row: 2 } },
        { color: 'green', coord: { col: 39, row: 2 } },
        { color: 'bronze', coord: { col: 48, row: 19 } },
        { color: 'black', coord: { col: 39, row: 35 } },
      ],
      wildNestAnchorSites: [
        { col: 5, row: 10 },
        { col: 5, row: 28 },
        { col: 15, row: 35 },
        { col: 24, row: 3 },
        { col: 48, row: 10 },
        { col: 48, row: 28 },
        { col: 30, row: 34 },
      ],
    },
    ...BUILT_BEAST_TIDE_PASS,
  },
  'beast-tide-pass-6p': {
    id: 'beast-tide-pass-6p',
    name: '獸潮隘口（6人）',
    sizeLabel: '68×50 · 六方獸潮',
    castleCount: 6,
    description:
      '3,400 格六方獸潮防禦戰場（最多 6 人，無傭兵營地）！內環 6 城六角對稱環繞與內線道路互連、中環河橋隘口，外環 7 座野巢＋五色巨龍迷你巢穴四象限合圍，中央盆地另駐 1 座中區野巢向六城施壓，第 3 回合起每 4 回合獸潮來襲。',
    beastTide: {
      initialWildNests: 8,
      minCastleNestDistance: 10,
      startTurn: 3,
      interval: 4,
      extraSpawnsPerNest: 1,
      miniDragonRaidSites: [
        { color: 'red', coord: { col: 4, row: 24 } },
        { color: 'blue', coord: { col: 16, row: 2 } },
        { color: 'green', coord: { col: 51, row: 2 } },
        { color: 'bronze', coord: { col: 63, row: 25 } },
        { color: 'black', coord: { col: 51, row: 47 } },
      ],
      wildNestAnchorSites: [
        { col: 4, row: 11 },
        { col: 4, row: 38 },
        { col: 16, row: 47 },
        { col: 36, row: 2 },
        { col: 63, row: 11 },
        { col: 63, row: 38 },
        { col: 31, row: 47 },
        { col: 34, row: 24 },
      ],
    },
    ...BUILT_BEAST_TIDE_PASS_6P,
  },
  'beast-tide-pass-8p': {
    id: 'beast-tide-pass-8p',
    name: '獸潮隘口（8人）',
    sizeLabel: '72×52 · 八方獸潮',
    castleCount: 8,
    description:
      '3,744 格八方獸潮防禦戰場（最多 8 人，無傭兵營地）！內環 8 城八方位均勻環繞、中環河橋隘口，外環滿編 7 族動態野怪巢穴＋五色巨龍迷你巢穴四象限均勻合圍（兩兩 ≥ 13 格、距主堡 ≥ 10 格），第 3 回合起每 4 回合獸潮來襲。',
    beastTide: {
      initialWildNests: 7,
      minCastleNestDistance: 10,
      startTurn: 3,
      interval: 4,
      extraSpawnsPerNest: 1,
      miniDragonRaidSites: [
        { color: 'red', coord: { col: 4, row: 25 } },
        { color: 'blue', coord: { col: 18, row: 2 } },
        { color: 'green', coord: { col: 53, row: 2 } },
        { color: 'bronze', coord: { col: 67, row: 26 } },
        { color: 'black', coord: { col: 53, row: 49 } },
      ],
      wildNestAnchorSites: [
        { col: 4, row: 12 },
        { col: 4, row: 39 },
        { col: 18, row: 49 },
        { col: 36, row: 2 },
        { col: 67, row: 12 },
        { col: 67, row: 39 },
        { col: 35, row: 49 },
      ],
    },
    ...BUILT_BEAST_TIDE_PASS_8P,
  },
  'beast-tide-pass-12p': {
    id: 'beast-tide-pass-12p',
    name: '獸潮隘口（12人）',
    sizeLabel: '88×64 · 十二宮獸潮',
    castleCount: 12,
    description:
      '5,632 格十二宮史詩獸潮戰場（最多 12 人，無傭兵營地）！內環 12 城均勻佈陣與內線道路互連、中環多橋隘口，外環 7 族野巢＋五色巨龍迷你巢穴四象限合圍，中央南北盆地另駐 2 座野巢向中段雙城施壓（全部 14 巢兩兩 ≥ 16 格、距主堡含附屬 ≥ 11 格），第 3 回合起每 4 回合獸潮來襲。',
    beastTide: {
      initialWildNests: 9,
      minCastleNestDistance: 10,
      startTurn: 3,
      interval: 4,
      extraSpawnsPerNest: 1,
      centralPressureBias: 4,
      miniDragonRaidSites: [
        { color: 'red', coord: { col: 4, row: 31 } },
        { color: 'blue', coord: { col: 21, row: 2 } },
        { color: 'green', coord: { col: 66, row: 2 } },
        { color: 'bronze', coord: { col: 83, row: 32 } },
        { color: 'black', coord: { col: 66, row: 61 } },
      ],
      wildNestAnchorSites: [
        { col: 4, row: 15 },
        { col: 4, row: 48 },
        { col: 21, row: 61 },
        { col: 44, row: 2 },
        { col: 83, row: 15 },
        { col: 83, row: 48 },
        { col: 43, row: 61 },
        { col: 43, row: 23 },
        { col: 43, row: 39 },
      ],
    },
    ...BUILT_BEAST_TIDE_PASS_12P,
  },
  'northrend-tundra': {
    id: 'northrend-tundra',
    name: '北裂境冰原',
    sizeLabel: '60×46 · 冰原',
    castleCount: 4,
    description:
      '2,760 格四方完全對稱極地雪原戰場（最多 4 人，建築間距 ≥ 12 格）！四角主城各配 1 城鎮 1 村落、4 座獨立種族野怪巢穴、南北雙傭兵營地與中央遠古神殿。',
    ...BUILT_NORTHREND_TUNDRA,
  },
  'uldum-canyon': {
    id: 'uldum-canyon',
    name: '奧丹姆大峽谷',
    sizeLabel: '56×38 · 沙漠',
    castleCount: 4,
    description:
      '2,128 格沙漠峽谷戰場（最多 4 人，建築間距 ≥ 12 格）！金黃沙海、山脈三線走廊、綠洲石橋、雙太陽神殿與雙傭兵營地。',
    ...BUILT_ULDUM_CANYON,
  },
  'maelstrom-islands': {
    id: 'maelstrom-islands',
    name: '大漩渦群島',
    sizeLabel: '66×44 · 群島',
    castleCount: 6,
    description:
      '2,904 格環海群島戰場（最多 6 人，建築間距 ≥ 12 格）！6 座外圍島嶼要塞以石橋連通中央聖島，飛行與涉水大放異彩。',
    ...BUILT_MAELSTROM_ISLANDS,
  },
  'six-kingdoms': {
    id: 'six-kingdoms',
    name: '六國爭霸',
    sizeLabel: '66×44 · 六角',
    castleCount: 6,
    description:
      '2,904 格六角環狀對稱戰場（最多 6 人，建築間距 ≥ 12 格）！6 座城堡、雙縱河石橋、中央神殿、3 座傭兵營地與 3 座巢穴。',
    ...BUILT_SIX_KINGDOMS,
  },
  'mercenary-citadel': {
    id: 'mercenary-citadel',
    name: '中央傭兵要塞',
    sizeLabel: '76×52 · 傭兵戰',
    castleCount: 8,
    description:
      '3,952 格八方傭兵爭霸戰（最多 8 人，建築間距 ≥ 12 格）！8 座城堡環繞 8 大獨立種族傭兵營地、雙神殿與 4 座巢穴。',
    ...BUILT_MERCENARY_CITADEL,
  },
  'eight-realms': {
    id: 'eight-realms',
    name: '八方會戰',
    sizeLabel: '76×52 · 八角',
    castleCount: 8,
    description:
      '3,952 格八角環狀大陸（最多 8 人，建築間距 ≥ 12 格）！8 座城堡、十字河石橋、雙神殿、4 座傭兵營地與 4 座巢穴。',
    ...BUILT_EIGHT_REALMS,
  },
  'sixteen-castles': {
    id: 'sixteen-castles',
    name: '十六城大遠征',
    sizeLabel: '96×66 · 超大',
    castleCount: 16,
    description:
      '6,336 格超大型 4×4 十六城史詩大陸（最多 16 人，建築間距 ≥ 12 格）！十字大河石橋、6 座傭兵營地、4 座神殿與 6 座巢穴。',
    ...BUILT_SIXTEEN_CASTLES,
  },
  'azeroth-grand-war': {
    id: 'azeroth-grand-war',
    name: '艾澤拉斯全種族大戰',
    sizeLabel: '124×82 · 21城全族大亂鬥',
    castleCount: 21,
    description:
      '10,168 格史詩全種族大亂鬥大陸（最多 21 族全員上場，建築間距 ≥ 12 格）！7×3 對稱配置 21 座無河阻主堡與均衡城鎮村莊，同時啟用 12 座傭兵營地（涵蓋全 8 大傭兵分支）、全 7 族動態野怪巢穴、五色巨龍迷你巢穴與奧妮克希亞大型副本。',
    allRaceBrawl: {
      initialWildNests: 7,
      minCastleNestDistance: 7,
      includeMajorOnyxiaRaid: true,
      miniDragonRaidSites: [
        { color: 'red', coord: { col: 13, row: 30 } },
        { color: 'blue', coord: { col: 51, row: 9 } },
        { color: 'green', coord: { col: 70, row: 35 } },
        { color: 'bronze', coord: { col: 108, row: 49 } },
        { color: 'black', coord: { col: 51, row: 71 } },
      ],
      wildNestAnchorSites: [
        { col: 13, row: 9 },
        { col: 13, row: 49 },
        { col: 32, row: 35 },
        { col: 51, row: 45 },
        { col: 70, row: 9 },
        { col: 108, row: 30 },
        { col: 89, row: 71 },
      ],
    },
    ...BUILT_AZEROTH_GRAND_WAR,
  },
};

export const MAP_PRESET_IDS: readonly MapPresetId[] = [
  'classic-river',
  'bridge-crossing',
  'forest-ambush',
  'twin-castles',
  'beast-tide-pass',
  'northrend-tundra',
  'uldum-canyon',
  'beast-tide-pass-6p',
  'maelstrom-islands',
  'six-kingdoms',
  'beast-tide-pass-8p',
  'mercenary-citadel',
  'eight-realms',
  'beast-tide-pass-12p',
  'sixteen-castles',
  'azeroth-grand-war',
] as const;

export function getMapPreset(id: MapPresetId): MapPresetDef {
  return MAP_PRESETS[id];
}

export function getBeastTideWaveInfo(
  mapId: MapPresetId | undefined,
  turn: number,
): BeastTideWaveInfo | null {
  if (!mapId) return null;
  const config = MAP_PRESETS[mapId]?.beastTide;
  if (!config) return null;
  const isWaveTurn =
    turn >= config.startTurn && (turn - config.startTurn) % config.interval === 0;
  const waveNumber = isWaveTurn
    ? Math.floor((turn - config.startTurn) / config.interval) + 1
    : 0;
  const nextWaveTurn =
    turn < config.startTurn
      ? config.startTurn
      : isWaveTurn
        ? turn + config.interval
        : config.startTurn +
          (Math.floor((turn - config.startTurn) / config.interval) + 1) * config.interval;
  return {
    isWaveTurn,
    waveNumber,
    nextWaveTurn,
    config,
  };
}

export function createMapFromPreset(id: MapPresetId): GameMap {
  return createMapFromAscii(MAP_PRESETS[id].asciiRows);
}

/**
 * 計算地圖上任兩座不同建築（城堡 3 格視為單一建築，其餘城鎮／村落／傭兵營地／神殿／巢穴為 1 格）的最短六角距離。
 */
export function getMinBuildingDistance(map: GameMap): number {
  const visited = new Set<string>();
  const buildings: Array<readonly OffsetCoord[]> = [];

  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      const tid = getTerrainAt(map, { col, row })?.id;
      if (!isInspectableBuildingTerrain(tid)) continue;
      const startKey = hexKey({ col, row });
      if (visited.has(startKey)) continue;

      const cluster: OffsetCoord[] = [{ col, row }];
      visited.add(startKey);
      if (tid === 'castle') {
        const queue: OffsetCoord[] = [{ col, row }];
        while (queue.length > 0) {
          const curr = queue.shift()!;
          for (const nb of getNeighbors(curr, map)) {
            const nk = hexKey(nb);
            if (!visited.has(nk) && getTerrainAt(map, nb)?.id === 'castle') {
              visited.add(nk);
              cluster.push(nb);
              queue.push(nb);
            }
          }
        }
      }
      buildings.push(cluster);
    }
  }

  let minDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < buildings.length; i++) {
    for (let j = i + 1; j < buildings.length; j++) {
      for (const a of buildings[i]) {
        for (const b of buildings[j]) {
          const d = hexDistance(a, b);
          if (d < minDist) minDist = d;
        }
      }
    }
  }
  return minDist;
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
 * Deterministic Stage 2 test map featuring all 11 classic-river terrains.
 */
export function createStage2TestMap(): GameMap {
  return createMapFromPreset('classic-river');
}
