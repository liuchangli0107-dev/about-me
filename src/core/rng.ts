/**
 * Pure TypeScript Seeded Pseudo-Random Number Generator (Mulberry32)
 * (Strictly no DOM / window / document / Canvas dependencies)
 */

export interface Rng {
  /** Returns a deterministic floating-point number in [0, 1). */
  next(): number;
  /** Returns true with `percent`% probability (0..100). */
  rollPercent(percent: number): boolean;
  /** Initial seed or -1 for scripted test RNGs. */
  readonly seed: number;
}

/**
 * Create a reproducible Mulberry32 PRNG from a 32-bit integer seed.
 */
export function createSeededRng(seed: number): Rng {
  const normalizedSeed = seed >>> 0;
  let state = normalizedSeed;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    seed: normalizedSeed,
    next,
    rollPercent(percent: number): boolean {
      if (percent <= 0) {
        return false;
      }
      if (percent >= 100) {
        return true;
      }
      return next() * 100 < percent;
    },
  };
}

/**
 * Deterministic scripted RNG for unit tests.
 * Cycles through `rolls` (values in [0, 1)).
 */
export function createFixedRng(rolls: readonly number[]): Rng {
  if (rolls.length === 0) {
    throw new RangeError('createFixedRng requires at least one roll value');
  }
  let idx = 0;

  const next = (): number => {
    const val = rolls[idx % rolls.length];
    idx++;
    return val;
  };

  return {
    seed: -1,
    next,
    rollPercent(percent: number): boolean {
      if (percent <= 0) {
        return false;
      }
      if (percent >= 100) {
        return true;
      }
      return next() * 100 < percent;
    },
  };
}
