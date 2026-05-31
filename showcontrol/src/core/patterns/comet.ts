/**
 * Comet Pattern
 *
 * Like dotChase but one-directional with an asymmetric tail.
 * The head is sharp, the trail decays exponentially behind it.
 * One full pass per beat at speed=1.
 */

import type { CometEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput, clamp01 } from './types';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { sawtooth, exponentialDecay } from './math';

/** Default tail length as fraction of strip (40%) */
const DEFAULT_TAIL_LENGTH = 0.4;

/** Decay rate for tail falloff */
const DECAY_RATE = 6.0;

/** Default decay time in milliseconds */
const DEFAULT_DECAY_MS = 150;

/**
 * Compute comet head position (0-1) based on beat and speed.
 */
export function computeCometPosition(beat: number, speed: number): number {
  const clampedSpeed = clampToAllowedSpeed(speed);
  return sawtooth(beat * clampedSpeed);
}

/**
 * Compute distance behind the comet head (with wrapping).
 * Returns value in [0, 1) where 0 = at head, approaching 1 = far behind.
 */
export function computeDistanceBehind(ledT: number, headPosition: number): number {
  // Distance behind = how far the LED is behind the head
  // Wrapping: if head is at 0.8 and LED is at 0.1, LED is 0.3 behind (not 0.7 ahead)
  return ((headPosition - ledT) % 1 + 1) % 1;
}

/**
 * Compute comet pattern output for a single LED.
 * Pure function with no side effects.
 */
export const cometPattern: PurePatternFn<CometEffectConfig> = (
  config: CometEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;
  const decayMs = Math.max(1, config.decayMs ?? DEFAULT_DECAY_MS);
  const ledPosition = config.reverse ? 1 - ctx.t : ctx.t;

  const headPosition = computeCometPosition(ctx.beat, speed);
  const behind = computeDistanceBehind(ledPosition, headPosition);
  const beatDurationMs = ctx.beatDuration * 1000;
  const elapsedMsBehindHead = (behind * beatDurationMs) / Math.max(0.001, speed);

  let brightness: number;
  if (behind < DEFAULT_TAIL_LENGTH) {
    // Exponential falloff for the tail
    const normalizedDistance = behind / DEFAULT_TAIL_LENGTH;
    const geometricFalloff = exponentialDecay(normalizedDistance, 1 / DECAY_RATE);
    const temporalFalloff = Math.exp(-elapsedMsBehindHead / decayMs);
    brightness = geometricFalloff * temporalFalloff * intensity;
  } else {
    brightness = 0;
  }

  const alpha = clamp01(brightness);

  return ledOutput(config.color, alpha);
};

/**
 * Comet with custom tail length and decay.
 */
export function cometPatternWithTail(
  config: CometEffectConfig,
  ctx: LedContext,
  tailLength: number,
  decayRate: number
): LedOutput {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;
  const ledPosition = config.reverse ? 1 - ctx.t : ctx.t;

  const headPosition = computeCometPosition(ctx.beat, speed);
  const behind = computeDistanceBehind(ledPosition, headPosition);

  let brightness: number;
  if (behind < tailLength) {
    brightness = exponentialDecay(behind, 1 / decayRate) * intensity;
  } else {
    brightness = 0;
  }

  const alpha = clamp01(brightness);

  return ledOutput(config.color, alpha);
}

/**
 * Reverse comet (tail leads, head follows).
 */
export function cometPatternReverse(
  config: CometEffectConfig,
  ctx: LedContext
): LedOutput {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;

  // Reverse direction by inverting position
  const headPosition = 1 - computeCometPosition(ctx.beat, speed);
  const ahead = ((ctx.t - headPosition) % 1 + 1) % 1;

  let brightness: number;
  if (ahead < DEFAULT_TAIL_LENGTH) {
    brightness = exponentialDecay(ahead, 1 / DECAY_RATE) * intensity;
  } else {
    brightness = 0;
  }

  const alpha = clamp01(brightness);

  return ledOutput(config.color, alpha);
}
