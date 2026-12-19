/**
 * Lightweight Canvas 2D Battle & Movement Animation Primitives
 * Zero audio, zero idle CPU usage (rAF loop stops automatically when queues empty).
 */

import { hexToPixel, type OffsetCoord } from '../core/hex';

export interface MoveTween {
  readonly unitId: string;
  readonly from: OffsetCoord;
  readonly to: OffsetCoord;
  readonly startTime: number;
  readonly durationMs: number;
}

export interface AttackLunge {
  readonly unitId: string;
  readonly from: OffsetCoord;
  readonly target: OffsetCoord;
  readonly startTime: number;
  readonly durationMs: number;
}

export interface FloatingText {
  readonly id: string;
  readonly coord: OffsetCoord;
  readonly text: string;
  readonly color: string;
  readonly startTime: number;
  readonly durationMs: number;
  readonly offsetY?: number;
}

export interface BattleAnimationState {
  moveTweens: MoveTween[];
  attackLunges: AttackLunge[];
  floatingTexts: FloatingText[];
}

export interface BattleAnimationSnapshot {
  readonly now: number;
  readonly moveTweens: readonly MoveTween[];
  readonly attackLunges: readonly AttackLunge[];
  readonly floatingTexts: readonly FloatingText[];
}

export function createEmptyAnimationState(): BattleAnimationState {
  return {
    moveTweens: [],
    attackLunges: [],
    floatingTexts: [],
  };
}

export function pruneExpiredAnimations(
  state: BattleAnimationState,
  now: number,
): boolean {
  state.moveTweens = state.moveTweens.filter(
    (t) => now - t.startTime < t.durationMs,
  );
  state.attackLunges = state.attackLunges.filter(
    (l) => now - l.startTime < l.durationMs,
  );
  state.floatingTexts = state.floatingTexts.filter(
    (f) => now - f.startTime < f.durationMs,
  );
  return (
    state.moveTweens.length > 0 ||
    state.attackLunges.length > 0 ||
    state.floatingTexts.length > 0
  );
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

/**
 * Compute smoothly interpolated world-pixel center for a unit considering active
 * movement tweens and attack lunge impulses.
 */
export function getAnimatedUnitCenter(
  unitId: string,
  logicalPos: OffsetCoord,
  hexSize: number,
  animations?: BattleAnimationSnapshot | null,
): { readonly x: number; readonly y: number } {
  const base = hexToPixel(logicalPos, hexSize);
  if (!animations) {
    return base;
  }

  let x = base.x;
  let y = base.y;

  // 1. Apply active movement slide tween
  for (let i = animations.moveTweens.length - 1; i >= 0; i--) {
    const tween = animations.moveTweens[i];
    if (tween.unitId !== unitId) continue;
    const elapsed = animations.now - tween.startTime;
    if (elapsed >= 0 && elapsed < tween.durationMs) {
      const progress = easeOutCubic(elapsed / tween.durationMs);
      const fromPx = hexToPixel(tween.from, hexSize);
      const toPx = hexToPixel(tween.to, hexSize);
      x = fromPx.x + (toPx.x - fromPx.x) * progress;
      y = fromPx.y + (toPx.y - fromPx.y) * progress;
      break;
    }
  }

  // 2. Apply active attack lunge-and-return impulse (peaks at t=0.4)
  for (let i = animations.attackLunges.length - 1; i >= 0; i--) {
    const lunge = animations.attackLunges[i];
    if (lunge.unitId !== unitId) continue;
    const elapsed = animations.now - lunge.startTime;
    if (elapsed >= 0 && elapsed < lunge.durationMs) {
      const t = elapsed / lunge.durationMs;
      const impulse = t < 0.4 ? easeOutCubic(t / 0.4) : 1 - easeOutCubic((t - 0.4) / 0.6);
      const fromPx = hexToPixel(lunge.from, hexSize);
      const targetPx = hexToPixel(lunge.target, hexSize);
      const dx = targetPx.x - fromPx.x;
      const dy = targetPx.y - fromPx.y;
      x += dx * 0.34 * impulse;
      y += dy * 0.34 * impulse;
      break;
    }
  }

  return { x, y };
}
