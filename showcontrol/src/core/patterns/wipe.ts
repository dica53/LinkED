/**
 * Wipe Pattern
 *
 * A solid wall of color sweeps across the strip in one direction, then resets.
 * One complete wipe per beat at speed=1.
 */

import type { WipeEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput } from './types';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { sawtooth, clamp01 } from './math';

/**
 * Compute wipe boundary position (0-1) based on beat and speed.
 */
export function computeWipePosition(beat: number, speed: number): number {
  const clampedSpeed = clampToAllowedSpeed(speed);
  return sawtooth(beat * clampedSpeed);
}

/**
 * Compute wipe pattern output for a single LED.
 * Pure function with no side effects.
 */
export const wipePattern: PurePatternFn<WipeEffectConfig> = (
  config: WipeEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;

  const boundary = computeWipePosition(ctx.beat, speed);
  const ledPosition = config.reverse ? 1 - ctx.t : ctx.t;

  // LED is lit if it's before the wipe boundary
  const alpha = ledPosition <= boundary ? clamp01(intensity) : 0;

  return ledOutput(config.color, alpha);
};

/**
 * Bidirectional wipe (left to right, then right to left).
 */
export function wipePatternBidirectional(
  config: WipeEffectConfig,
  ctx: LedContext
): LedOutput {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;
  const clampedSpeed = clampToAllowedSpeed(speed);

  const phase = sawtooth(ctx.beat * clampedSpeed);
  // First half: wipe left to right, second half: wipe right to left
  const isFirstHalf = phase < 0.5;
  const boundary = isFirstHalf ? phase * 2 : 2 - phase * 2;

  const alpha = isFirstHalf
    ? (ctx.t <= boundary ? clamp01(intensity) : 0)
    : (ctx.t >= boundary ? clamp01(intensity) : 0);

  return ledOutput(config.color, alpha);
}
