import { describe, expect, it } from 'vitest';
import {
  cubeRound,
  cubeToOffset,
  getHexCorners,
  getNeighbors,
  hexDistance,
  hexEquals,
  hexKey,
  hexToPixel,
  isInBounds,
  offsetToCube,
  pixelToHex,
  type MapBounds,
  type OffsetCoord,
} from '../../src/core/hex';

describe('Odd-Q hex coordinate conversions', () => {
  it('converts between offset and cube coordinates accurately for even, odd, and negative columns', () => {
    const samples: OffsetCoord[] = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 3, row: 4 },
      { col: 11, row: 9 },
      { col: -1, row: 0 },
      { col: -2, row: -3 },
      { col: -3, row: 2 },
    ];

    for (const coord of samples) {
      const cube = offsetToCube(coord);
      expect(cube.q + cube.r + cube.s).toBe(0);
      expect(cubeToOffset(cube)).toEqual(coord);
    }
  });

  it('matches known Odd-Q cube values', () => {
    expect(offsetToCube({ col: 0, row: 0 })).toEqual({ q: 0, r: 0, s: 0 });
    expect(offsetToCube({ col: 1, row: 0 })).toEqual({ q: 1, r: 0, s: -1 });
    expect(offsetToCube({ col: 2, row: 0 })).toEqual({ q: 2, r: -1, s: -1 });
    expect(offsetToCube({ col: 1, row: 1 })).toEqual({ q: 1, r: 1, s: -2 });
    expect(offsetToCube({ col: -1, row: 0 })).toEqual({ q: -1, r: 1, s: 0 });
  });
});

describe('hexDistance', () => {
  it('returns 0 for identical coordinates and 1 for all neighbors', () => {
    const origins: OffsetCoord[] = [
      { col: 0, row: 0 },
      { col: 4, row: 4 },
      { col: 5, row: 4 },
    ];

    for (const origin of origins) {
      expect(hexDistance(origin, origin)).toBe(0);
      for (const n of getNeighbors(origin)) {
        expect(hexDistance(origin, n)).toBe(1);
        expect(hexDistance(n, origin)).toBe(1);
      }
    }
  });

  it('computes multi-step distances symmetrically across columns and rows', () => {
    expect(hexDistance({ col: 0, row: 0 }, { col: 0, row: 5 })).toBe(5);
    expect(hexDistance({ col: 0, row: 0 }, { col: 2, row: 0 })).toBe(2);
    expect(hexDistance({ col: 0, row: 0 }, { col: 3, row: 2 })).toBe(4);
    expect(hexDistance({ col: 3, row: 2 }, { col: 0, row: 0 })).toBe(4);
    expect(hexDistance({ col: 1, row: 1 }, { col: 4, row: 3 })).toBe(3);
  });
});

describe('getNeighbors', () => {
  it('returns the exact 6 clockwise neighbors for an even column hex', () => {
    expect(getNeighbors({ col: 2, row: 2 })).toEqual([
      { col: 2, row: 1 }, // N
      { col: 3, row: 1 }, // NE
      { col: 3, row: 2 }, // SE
      { col: 2, row: 3 }, // S
      { col: 1, row: 2 }, // SW
      { col: 1, row: 1 }, // NW
    ]);
  });

  it('returns the exact 6 clockwise neighbors for an odd column hex', () => {
    expect(getNeighbors({ col: 3, row: 2 })).toEqual([
      { col: 3, row: 1 }, // N
      { col: 4, row: 2 }, // NE
      { col: 4, row: 3 }, // SE
      { col: 3, row: 3 }, // S
      { col: 2, row: 3 }, // SW
      { col: 2, row: 2 }, // NW
    ]);
  });

  it('filters out-of-bounds neighbors on a 12x10 map', () => {
    const bounds: MapBounds = { cols: 12, rows: 10 };

    // Top-left corner (even col) has only SE (1,0) and S (0,1)
    expect(getNeighbors({ col: 0, row: 0 }, bounds)).toEqual([
      { col: 1, row: 0 },
      { col: 0, row: 1 },
    ]);

    // Odd column top edge (1,0) has 5 in-bounds neighbors
    expect(getNeighbors({ col: 1, row: 0 }, bounds)).toEqual([
      { col: 2, row: 0 },
      { col: 2, row: 1 },
      { col: 1, row: 1 },
      { col: 0, row: 1 },
      { col: 0, row: 0 },
    ]);

    // Bottom-right corner (11,9 - odd col) has only N (11,8) and NW (10,9)
    expect(getNeighbors({ col: 11, row: 9 }, bounds)).toEqual([
      { col: 11, row: 8 },
      { col: 10, row: 9 },
    ]);
  });
});

describe('hexToPixel and pixelToHex', () => {
  it('round-trips every cell center and inner offset points on a 12x10 map', () => {
    const size = 34;
    const offsets = [
      { dx: 0, dy: 0 },
      { dx: size * 0.4, dy: 0 },
      { dx: -size * 0.4, dy: 0 },
      { dx: 0, dy: size * 0.4 },
      { dx: 0, dy: -size * 0.4 },
      { dx: size * 0.3, dy: size * 0.3 },
      { dx: -size * 0.3, dy: -size * 0.3 },
    ];

    for (let col = 0; col < 12; col++) {
      for (let row = 0; row < 10; row++) {
        const expected = { col, row };
        const center = hexToPixel(expected, size);
        for (const { dx, dy } of offsets) {
          const picked = pixelToHex({ x: center.x + dx, y: center.y + dy }, size);
          expect(picked).toEqual(expected);
        }
      }
    }
  });

  it('rounds fractional cube coordinates while preserving q + r + s === 0', () => {
    const rounded = cubeRound({ q: 0.4, r: 0.4, s: -0.8 });
    expect(rounded.q + rounded.r + rounded.s).toBe(0);
    expect(rounded).toEqual({ q: 0, r: 1, s: -1 });
  });

  it('computes 6 corners at exact distance `size` from center', () => {
    const center = { x: 100, y: 80 };
    const size = 30;
    const corners = getHexCorners(center, size);
    expect(corners).toHaveLength(6);
    for (const c of corners) {
      const dist = Math.hypot(c.x - center.x, c.y - center.y);
      expect(dist).toBeCloseTo(size, 6);
    }
  });

  it('validates helper utilities and invalid hex size guards', () => {
    expect(hexKey({ col: 3, row: 7 })).toBe('3,7');
    expect(hexEquals({ col: 1, row: 2 }, { col: 1, row: 2 })).toBe(true);
    expect(hexEquals({ col: 1, row: 2 }, { col: 2, row: 1 })).toBe(false);
    expect(hexEquals(null, { col: 0, row: 0 })).toBe(false);
    expect(isInBounds({ col: 11, row: 9 }, { cols: 12, rows: 10 })).toBe(true);
    expect(isInBounds({ col: 12, row: 9 }, { cols: 12, rows: 10 })).toBe(false);
    expect(() => hexToPixel({ col: 0, row: 0 }, 0)).toThrow(RangeError);
    expect(() => pixelToHex({ x: 0, y: 0 }, -5)).toThrow(RangeError);
    expect(() => getHexCorners({ x: 0, y: 0 }, 0)).toThrow(RangeError);
  });
});
