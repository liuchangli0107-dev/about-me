/**
 * Lightweight procedural Web Audio sound effects synthesizer for Wesnoth Web.
 * - Zero external audio assets required
 * - Strictly defaults to OFF (`false`) until the user explicitly enables it
 */

export type SoundEffectId =
  | 'select'
  | 'move'
  | 'attack'
  | 'siege'
  | 'capture'
  | 'recruit'
  | 'levelUp'
  | 'turnEnd'
  | 'victory';

const STORAGE_KEY = 'wesnoth-sound-enabled';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {
      // Ignore autoplay restriction errors until next user gesture
    });
  }
  return audioCtx;
}

/**
 * Load user sound preference; defaults strictly to OFF (`false`).
 */
export function loadSoundEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function scheduleTone(
  ctx: AudioContext,
  type: OscillatorType,
  startFreq: number,
  endFreq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, now);
  if (endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.015, durationSec * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.01);
}

/**
 * Play a short synthesized tactical sound effect when `enabled` is true.
 */
export function playSoundEffect(id: SoundEffectId, enabled: boolean): void {
  if (!enabled) {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  switch (id) {
    case 'select':
      scheduleTone(ctx, 'triangle', 520, 660, 0, 0.05, 0.055);
      break;
    case 'move':
      scheduleTone(ctx, 'triangle', 190, 115, 0, 0.075, 0.08);
      scheduleTone(ctx, 'sine', 140, 95, 0.05, 0.06, 0.05);
      break;
    case 'attack':
      scheduleTone(ctx, 'sawtooth', 260, 95, 0, 0.11, 0.085);
      scheduleTone(ctx, 'triangle', 480, 180, 0.02, 0.08, 0.06);
      break;
    case 'siege':
      scheduleTone(ctx, 'sawtooth', 140, 52, 0, 0.16, 0.1);
      scheduleTone(ctx, 'triangle', 95, 45, 0.04, 0.14, 0.09);
      break;
    case 'capture':
      scheduleTone(ctx, 'triangle', 440, 440, 0, 0.09, 0.075);
      scheduleTone(ctx, 'triangle', 659.25, 659.25, 0.085, 0.14, 0.085);
      break;
    case 'recruit':
      scheduleTone(ctx, 'sine', 1175, 1320, 0, 0.07, 0.065);
      scheduleTone(ctx, 'sine', 1568, 1760, 0.065, 0.1, 0.07);
      break;
    case 'levelUp':
      scheduleTone(ctx, 'triangle', 523.25, 523.25, 0, 0.09, 0.075);
      scheduleTone(ctx, 'triangle', 659.25, 659.25, 0.085, 0.09, 0.08);
      scheduleTone(ctx, 'triangle', 783.99, 1046.5, 0.17, 0.18, 0.09);
      break;
    case 'turnEnd':
      scheduleTone(ctx, 'sine', 392, 330, 0, 0.12, 0.06);
      break;
    case 'victory':
      scheduleTone(ctx, 'triangle', 523.25, 523.25, 0, 0.1, 0.08);
      scheduleTone(ctx, 'triangle', 659.25, 659.25, 0.1, 0.1, 0.085);
      scheduleTone(ctx, 'triangle', 783.99, 783.99, 0.2, 0.1, 0.09);
      scheduleTone(ctx, 'triangle', 1046.5, 1046.5, 0.3, 0.24, 0.1);
      break;
  }
}
