/**
 * Pure TypeScript Hex Map Editor Core (Painting, Stamps, Symmetry, Validation & JSON Export/Import)
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

import { getNeighbors, isInBounds, type OffsetCoord } from './hex';
import {
  TERRAINS,
  countMapCastles,
  createMapFromAscii,
  createUniformMap,
  type GameMap,
  type TerrainId,
} from './map';

export const CUSTOM_MAP_SCHEMA_VERSION = 1;
export const CUSTOM_MAP_MIN_COLS = 12;
export const CUSTOM_MAP_MAX_COLS = 60;
export const CUSTOM_MAP_MIN_ROWS = 8;
export const CUSTOM_MAP_MAX_ROWS = 40;

export type EditorBrushMode =
  | 'single'
  | 'cluster'
  | 'castle-stamp'
  | 'town-stamp';

export interface CustomMapPayload {
  readonly version: number;
  readonly name: string;
  readonly description?: string;
  readonly cols: number;
  readonly rows: number;
  readonly asciiRows: readonly string[];
  readonly createdAt: string;
}

export interface CustomMapAnalysis {
  readonly cols: number;
  readonly rows: number;
  readonly totalHexes: number;
  readonly castleClusters: number;
  readonly maxPlayers: number;
  readonly castleHexes: number;
  readonly townHexes: number;
  readonly villageHexes: number;
  readonly lairHexes: number;
  readonly mercCampHexes: number;
  readonly riverHexes: number;
  readonly forestHexes: number;
  readonly hillsHexes: number;
  readonly isPlayable: boolean;
  readonly warnings: readonly string[];
}

export type ParseCustomMapResult =
  | { readonly ok: true; readonly payload: CustomMapPayload; readonly map: GameMap }
  | { readonly ok: false; readonly error: string };

const TERRAIN_TO_CHAR: Readonly<Record<TerrainId, string>> = {
  grassland: 'G',
  forest: 'F',
  hills: 'H',
  river: 'R',
  castle: 'C',
  town: 'T',
  village: 'V',
  lair: 'L',
  'merc-camp': 'M',
  mountain: 'X',
  bridge: 'B',
  desert: 'D',
  snow: 'S',
  shrine: 'A',
};

/**
 * Convert a `GameMap` into compact ASCII rows (`G/F/H/R/C/T/V/L`).
 */
export function mapToAsciiRows(map: GameMap): readonly string[] {
  return map.tiles.map((row) =>
    row.map((t) => TERRAIN_TO_CHAR[t] ?? 'G').join(''),
  );
}

function cloneTiles(map: GameMap): TerrainId[][] {
  return map.tiles.map((row) => [...row]);
}

/**
 * Paint a single hex (`brushRadius = 0`) or a 7-hex cluster (`brushRadius = 1`).
 */
export function paintHexTile(
  map: GameMap,
  coord: OffsetCoord,
  terrain: TerrainId,
  brushRadius: 0 | 1 = 0,
): GameMap {
  if (!isInBounds(coord, map)) {
    return map;
  }
  const targets: OffsetCoord[] =
    brushRadius === 1 ? [coord, ...getNeighbors(coord, map)] : [coord];

  let changed = false;
  for (const t of targets) {
    if (map.tiles[t.row][t.col] !== terrain) {
      changed = true;
      break;
    }
  }
  if (!changed) {
    return map;
  }

  const nextTiles = cloneTiles(map);
  for (const t of targets) {
    nextTiles[t.row][t.col] = terrain;
  }
  return {
    cols: map.cols,
    rows: map.rows,
    tiles: nextTiles,
  };
}

/**
 * Stamp a standard 3-hex equilateral triangle castle anchored at `anchor`.
 * In Odd-Q offset coordinates:
 * - even col: (c, r), (c, r+1), (c+1, r)
 * - odd col:  (c, r), (c, r+1), (c+1, r+1)
 */
export function paintCastleCluster(map: GameMap, anchor: OffsetCoord): GameMap {
  const c = Math.max(0, Math.min(map.cols - 2, anchor.col));
  const r = Math.max(0, Math.min(map.rows - 2, anchor.row));
  const coords: OffsetCoord[] =
    c % 2 === 0
      ? [
          { col: c, row: r },
          { col: c, row: r + 1 },
          { col: c + 1, row: r },
        ]
      : [
          { col: c, row: r },
          { col: c, row: r + 1 },
          { col: c + 1, row: r + 1 },
        ];

  const nextTiles = cloneTiles(map);
  for (const pt of coords) {
    if (isInBounds(pt, map)) {
      nextTiles[pt.row][pt.col] = 'castle';
    }
  }
  return {
    cols: map.cols,
    rows: map.rows,
    tiles: nextTiles,
  };
}

/**
 * Stamp a standard 2-hex town pair anchored at `anchor`.
 */
export function paintTownPair(map: GameMap, anchor: OffsetCoord): GameMap {
  const c = Math.max(0, Math.min(map.cols - 2, anchor.col));
  const r = Math.max(0, Math.min(map.rows - 1, anchor.row));
  const nextTiles = cloneTiles(map);
  nextTiles[r][c] = 'town';
  nextTiles[r][c + 1] = 'town';
  return {
    cols: map.cols,
    rows: map.rows,
    tiles: nextTiles,
  };
}

/**
 * Apply any editor brush mode at `coord`.
 */
export function applyEditorBrush(
  map: GameMap,
  coord: OffsetCoord,
  terrain: TerrainId,
  mode: EditorBrushMode,
): GameMap {
  switch (mode) {
    case 'castle-stamp':
      return paintCastleCluster(map, coord);
    case 'town-stamp':
      return paintTownPair(map, coord);
    case 'cluster':
      return paintHexTile(map, coord, terrain, 1);
    case 'single':
    default:
      return paintHexTile(map, coord, terrain, 0);
  }
}

/**
 * Resize a map while preserving existing top-left tiles and filling new space with `fill`.
 */
export function resizeGameMap(
  map: GameMap,
  nextColsInput: number,
  nextRowsInput: number,
  fill: TerrainId = 'grassland',
): GameMap {
  const cols = Math.max(
    CUSTOM_MAP_MIN_COLS,
    Math.min(CUSTOM_MAP_MAX_COLS, Math.round(nextColsInput)),
  );
  const rows = Math.max(
    CUSTOM_MAP_MIN_ROWS,
    Math.min(CUSTOM_MAP_MAX_ROWS, Math.round(nextRowsInput)),
  );

  const tiles: TerrainId[][] = [];
  for (let row = 0; row < rows; row++) {
    const line: TerrainId[] = [];
    for (let col = 0; col < cols; col++) {
      line.push(
        row < map.rows && col < map.cols ? map.tiles[row][col] : fill,
      );
    }
    tiles.push(line);
  }
  return { cols, rows, tiles };
}

/**
 * Mirror the left half of the map onto the right half for balanced horizontal PvP maps.
 */
export function mirrorMapHorizontally(map: GameMap): GameMap {
  const nextTiles = cloneTiles(map);
  const halfCols = Math.ceil(map.cols / 2);
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < halfCols; col++) {
      const mirrorCol = map.cols - 1 - col;
      nextTiles[row][mirrorCol] = nextTiles[row][col];
    }
  }
  return {
    cols: map.cols,
    rows: map.rows,
    tiles: nextTiles,
  };
}

/**
 * Apply 180° rotational point symmetry from the top-left half onto the bottom-right half.
 */
export function mirrorMapPointSymmetry(map: GameMap): GameMap {
  const nextTiles = cloneTiles(map);
  const total = map.rows * map.cols;
  const half = Math.ceil(total / 2);
  for (let idx = 0; idx < half; idx++) {
    const row = Math.floor(idx / map.cols);
    const col = idx % map.cols;
    const mRow = map.rows - 1 - row;
    const mCol = map.cols - 1 - col;
    nextTiles[mRow][mCol] = nextTiles[row][col];
  }
  return {
    cols: map.cols,
    rows: map.rows,
    tiles: nextTiles,
  };
}

/**
 * Create a clean starter blank canvas with 2 corner 3-hex castles ready for editing.
 */
export function createBlankEditableMap(
  cols = 24,
  rows = 16,
): GameMap {
  let map = createUniformMap(
    Math.max(CUSTOM_MAP_MIN_COLS, Math.min(CUSTOM_MAP_MAX_COLS, cols)),
    Math.max(CUSTOM_MAP_MIN_ROWS, Math.min(CUSTOM_MAP_MAX_ROWS, rows)),
    'grassland',
  );
  map = paintCastleCluster(map, { col: 2, row: 2 });
  map = paintCastleCluster(map, {
    col: map.cols - 4,
    row: map.rows - 4,
  });
  return map;
}

/**
 * Analyze a map's terrain composition and playability constraints.
 */
export function analyzeCustomMap(map: GameMap): CustomMapAnalysis {
  let castleHexes = 0;
  let townHexes = 0;
  let villageHexes = 0;
  let lairHexes = 0;
  let mercCampHexes = 0;
  let riverHexes = 0;
  let forestHexes = 0;
  let hillsHexes = 0;

  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      switch (map.tiles[row][col]) {
        case 'castle':
          castleHexes++;
          break;
        case 'town':
          townHexes++;
          break;
        case 'village':
          villageHexes++;
          break;
        case 'lair':
          lairHexes++;
          break;
        case 'merc-camp':
          mercCampHexes++;
          break;
        case 'river':
          riverHexes++;
          break;
        case 'forest':
          forestHexes++;
          break;
        case 'hills':
          hillsHexes++;
          break;
      }
    }
  }

  const castleClusters = countMapCastles(map);
  const warnings: string[] = [];
  if (castleClusters < 2) {
    warnings.push('至少需要 2 座獨立不相連的城堡方可開戰（建議使用「🏰 三角城堡印章」放置）。');
  }
  if (castleClusters > 21) {
    warnings.push(`目前共有 ${castleClusters} 座城堡，對戰人數上限仍為 21 人（全種族）。`);
  }
  if (villageHexes + townHexes === 0) {
    warnings.push('地圖尚無村落或城鎮，建議放置經濟據點以豐富戰略爭奪。');
  }

  return {
    cols: map.cols,
    rows: map.rows,
    totalHexes: map.cols * map.rows,
    castleClusters,
    maxPlayers: Math.max(0, Math.min(21, castleClusters)),
    castleHexes,
    townHexes,
    villageHexes,
    lairHexes,
    mercCampHexes,
    riverHexes,
    forestHexes,
    hillsHexes,
    isPlayable: castleClusters >= 2,
    warnings,
  };
}

/**
 * Serialize a custom map into a versioned JSON payload for file export or storage.
 */
export function serializeCustomMap(
  map: GameMap,
  name: string,
  description?: string,
  createdAt: string = new Date().toISOString(),
): string {
  const payload: CustomMapPayload = {
    version: CUSTOM_MAP_SCHEMA_VERSION,
    name: name.trim() || `自訂戰場 ${map.cols}×${map.rows}`,
    ...(description?.trim() ? { description: description.trim() } : {}),
    cols: map.cols,
    rows: map.rows,
    asciiRows: mapToAsciiRows(map),
    createdAt,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parse and strictly validate an imported custom map JSON string.
 */
export function parseCustomMap(rawJson: string): ParseCustomMapResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: '地圖檔格式錯誤：不是合法的 JSON 檔案' };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: '地圖檔內容結構無效' };
  }

  const rec = parsed as Record<string, unknown>;
  if (rec.version !== CUSTOM_MAP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `地圖檔版本不相容（檔案版本：${String(rec.version ?? '未知')}，支援版本：${CUSTOM_MAP_SCHEMA_VERSION}）`,
    };
  }

  if (
    typeof rec.cols !== 'number' ||
    typeof rec.rows !== 'number' ||
    rec.cols < CUSTOM_MAP_MIN_COLS ||
    rec.cols > CUSTOM_MAP_MAX_COLS ||
    rec.rows < CUSTOM_MAP_MIN_ROWS ||
    rec.rows > CUSTOM_MAP_MAX_ROWS
  ) {
    return {
      ok: false,
      error: `地圖尺寸超出允許範圍（寬 ${CUSTOM_MAP_MIN_COLS}～${CUSTOM_MAP_MAX_COLS}、高 ${CUSTOM_MAP_MIN_ROWS}～${CUSTOM_MAP_MAX_ROWS}）`,
    };
  }

  if (
    !Array.isArray(rec.asciiRows) ||
    rec.asciiRows.length !== rec.rows ||
    !rec.asciiRows.every((line) => typeof line === 'string' && line.length === rec.cols)
  ) {
    return { ok: false, error: '地圖地形格陣列長度與尺寸不符' };
  }

  let map: GameMap;
  try {
    map = createMapFromAscii(rec.asciiRows as string[]);
  } catch (err) {
    return {
      ok: false,
      error: `地圖包含未知地形代碼：${err instanceof Error ? err.message : String(err)}`,
    };
  }

  // Verify every terrain ID resolves properly
  for (const row of map.tiles) {
    for (const tile of row) {
      if (!TERRAINS[tile]) {
        return { ok: false, error: `未知地形：${tile}` };
      }
    }
  }

  const name =
    typeof rec.name === 'string' && rec.name.trim()
      ? rec.name.trim()
      : `匯入戰場 ${map.cols}×${map.rows}`;

  return {
    ok: true,
    payload: {
      version: CUSTOM_MAP_SCHEMA_VERSION,
      name,
      ...(typeof rec.description === 'string' && rec.description.trim()
        ? { description: rec.description.trim() }
        : {}),
      cols: map.cols,
      rows: map.rows,
      asciiRows: rec.asciiRows as readonly string[],
      createdAt:
        typeof rec.createdAt === 'string' && rec.createdAt
          ? rec.createdAt
          : new Date().toISOString(),
    },
    map,
  };
}
