/**
 * Breathe Pattern
 *
 * All LEDs fade in and out using a smooth sine wave.
 * One full breath cycle (dim → bright → dim) per beat at speed=1.
 */

import type { BreatheEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput } from './types';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { sineFromPeak, lerp, clamp01 } from './math';

/** Default minimum brightness */
const DEFAULT_MIN_BRIGHTNESS = 0.05;

/** Default maximum brightness */
const DEFAULT_MAX_BRIGHTNESS = 1.0;

/**
 * Compute breathe brightness value (0-1) based on beat and speed.
 */
export function computeBreatheBrightness(beat: number, speed: number): number {
  const clampedSpeed = clampToAllowedSpeed(speed);
  const phase = (beat * clampedSpeed) % 1;
  // sineFromPeak gives peak at phase 0, which aligns with beat onset
  return sineFromPeak(phase);
}

/**
 * Compute breathe pattern output for a single LED.
 * Pure function with no side effects.
 */
export const breathePattern: PurePatternFn<BreatheEffectConfig> = (
  config: BreatheEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const minBrightness = clamp01(config.minBrightness ?? DEFAULT_MIN_BRIGHTNESS);
  const maxBrightness = clamp01(config.maxBrightness ?? DEFAULT_MAX_BRIGHTNESS);

  const breatheValue = computeBreatheBrightness(ctx.beat, speed);
  const alpha = lerp(minBrightness, maxBrightness, clamp01(breatheValue));

  return ledOutput(config.color, alpha);
};
