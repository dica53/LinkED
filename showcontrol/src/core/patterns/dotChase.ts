/**
 * Dot Chase Pattern
 *
 * A single bright dot traverses the strip from LED 0 to LED N-1.
 * The dot has a gaussian brightness falloff for a soft sphere appearance.
 * One full traversal per beat at speed=1.
 */

import type { DotChaseEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput, clamp01 } from './types';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { sawtooth, gaussianWrapped } from './math';

/** Gaussian sigma - controls dot width (0.08 = ~40% of strip visible) */
const DOT_SIGMA = 0.08;

/**
 * Compute dot position (0-1) based on beat and speed.
 */
export function computeDotPosition(beat: number, speed: number): number {
  const clampedSpeed = clampToAllowedSpeed(speed);
  return sawtooth(beat * clampedSpeed);
}

/**
 * Compute dot chase output for a single LED.
 * Pure function with no side effects.
 */
export const dotChasePattern: PurePatternFn<DotChaseEffectConfig> = (
  config: DotChaseEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;

  // Compute dot position (normalized 0-1)
  const position = computeDotPosition(ctx.beat, speed);

  // Compute gaussian brightness based on distance from dot center
  // Uses wrapped distance for seamless loop
  const ledPosition = config.reverse ? 1 - ctx.t : ctx.t;
  const brightness = gaussianWrapped(ledPosition, position, DOT_SIGMA);

  const alpha = clamp01(brightness * intensity);

  return ledOutput(config.color, alpha);
};

/**
 * Dot chase with custom sigma.
 */
export function dotChaseWithSigma(
  config: DotChaseEffectConfig,
  ctx: LedContext,
  sigma: number
): LedOutput {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;

  const position = computeDotPosition(ctx.beat, speed);
  const ledPosition = config.reverse ? 1 - ctx.t : ctx.t;
  const brightness = gaussianWrapped(ledPosition, position, sigma);
  const alpha = clamp01(brightness * intensity);

  return ledOutput(config.color, alpha);
}
