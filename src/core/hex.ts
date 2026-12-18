/**
 * Pure TypeScript Hex Grid Core — Flat-Top Odd-Q Offset Coordinate System
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

export interface OffsetCoord {
  readonly col: number;
  readonly row: number;
}

export interface CubeCoord {
  readonly q: number;
  readonly r: number;
  readonly s: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface MapBounds {
  readonly cols: number;
  readonly rows: number;
}

const SQRT3 = Math.sqrt(3);

/**
 * Six clockwise cube direction vectors for flat-top hexes:
 * N, NE, SE, S, SW, NW
 */
export const CUBE_DIRECTIONS: readonly CubeCoord[] = [
  { q: 0, r: -1, s: 1 },  // N
  { q: 1, r: -1, s: 0 },  // NE
  { q: 1, r: 0, s: -1 },  // SE
  { q: 0, r: 1, s: -1 },  // S
  { q: -1, r: 1, s: 0 },  // SW
  { q: -1, r: 0, s: 1 },  // NW
] as const;

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

export function hexKey(coord: OffsetCoord): string {
  return `${coord.col},${coord.row}`;
}

export function hexEquals(a: OffsetCoord | null, b: OffsetCoord | null): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return a.col === b.col && a.row === b.row;
}

export function isInBounds(coord: OffsetCoord, bounds: MapBounds): boolean {
  return (
    coord.col >= 0 &&
    coord.col < bounds.cols &&
    coord.row >= 0 &&
    coord.row < bounds.rows
  );
}

/**
 * Convert Flat-Top Odd-Q offset coordinate to Cube coordinate (q + r + s === 0).
 * Uses bitwise (col & 1) so negative columns also convert accurately.
 */
export function offsetToCube(coord: OffsetCoord): CubeCoord {
  const q = normalizeZero(coord.col);
  const r = normalizeZero(coord.row - (coord.col - (coord.col & 1)) / 2);
  const s = normalizeZero(-q - r);
  return { q, r, s };
}

/**
 * Convert Cube coordinate to Flat-Top Odd-Q offset coordinate.
 */
export function cubeToOffset(cube: CubeCoord): OffsetCoord {
  const col = normalizeZero(cube.q);
  const row = normalizeZero(cube.r + (cube.q - (cube.q & 1)) / 2);
  return { col, row };
}

/**
 * Round fractional cube coordinates to the nearest integer cube coordinate
 * while maintaining q + r + s === 0.
 */
export function cubeRound(frac: CubeCoord): CubeCoord {
  let rq = Math.round(frac.q);
  let rr = Math.round(frac.r);
  let rs = Math.round(frac.s);

  const dq = Math.abs(rq - frac.q);
  const dr = Math.abs(rr - frac.r);
  const ds = Math.abs(rs - frac.s);

  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  } else {
    rs = -rq - rr;
  }

  return {
    q: normalizeZero(rq),
    r: normalizeZero(rr),
    s: normalizeZero(rs),
  };
}

/**
 * Compute hex grid distance between two Odd-Q offset coordinates.
 */
export function hexDistance(a: OffsetCoord, b: OffsetCoord): number {
  const ca = offsetToCube(a);
  const cb = offsetToCube(b);
  return Math.max(
    Math.abs(ca.q - cb.q),
    Math.abs(ca.r - cb.r),
    Math.abs(ca.s - cb.s),
  );
}

/**
 * Return up to 6 adjacent hexes in clockwise order (N, NE, SE, S, SW, NW).
 * If `bounds` is provided, out-of-bounds neighbors are excluded.
 */
export function getNeighbors(
  coord: OffsetCoord,
  bounds?: MapBounds,
): OffsetCoord[] {
  const center = offsetToCube(coord);
  const neighbors: OffsetCoord[] = [];

  for (const dir of CUBE_DIRECTIONS) {
    const next = cubeToOffset({
      q: center.q + dir.q,
      r: center.r + dir.r,
      s: center.s + dir.s,
    });
    if (!bounds || isInBounds(next, bounds)) {
      neighbors.push(next);
    }
  }

  return neighbors;
}

/**
 * Compute the world-space center pixel of an Odd-Q flat-top hex.
 */
export function hexToPixel(coord: OffsetCoord, size: number): Point2D {
  if (size <= 0) {
    throw new RangeError('Hex size must be positive');
  }
  const x = normalizeZero(size * 1.5 * coord.col);
  const y = normalizeZero(size * SQRT3 * (coord.row + 0.5 * (coord.col & 1)));
  return { x, y };
}

/**
 * Convert a world-space pixel position back to the enclosing Odd-Q hex coordinate.
 */
export function pixelToHex(point: Point2D, size: number): OffsetCoord {
  if (size <= 0) {
    throw new RangeError('Hex size must be positive');
  }
  const q = ((2 / 3) * point.x) / size;
  const r = ((-1 / 3) * point.x + (SQRT3 / 3) * point.y) / size;
  const s = -q - r;
  return cubeToOffset(cubeRound({ q, r, s }));
}

/**
 * Return the 6 corner vertices of a flat-top hexagon centered at `center`.
 */
export function getHexCorners(center: Point2D, size: number): Point2D[] {
  if (size <= 0) {
    throw new RangeError('Hex size must be positive');
  }
  const corners: Point2D[] = [];
  for (let i = 0; i < 6; i++) {
    const angleRad = (Math.PI / 180) * (60 * i);
    corners.push({
      x: center.x + size * Math.cos(angleRad),
      y: center.y + size * Math.sin(angleRad),
    });
  }
  return corners;
}
