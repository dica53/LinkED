/**
 * Alternating Pattern
 *
 * Even and odd LEDs swap on/off state every beat.
 * Creates a "barberpole" or "checkerboard" flip effect.
 */

import type { AlternatingEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput, ledOff } from './types';

/**
 * Compute alternating pattern output for a single LED.
 * Pure function with no side effects.
 */
export const alternatingPattern: PurePatternFn<AlternatingEffectConfig> = (
  config: AlternatingEffectConfig,
  ctx: LedContext
): LedOutput => {
  const blockSize = Math.max(1, Math.round(config.segmentSize ?? 1));
  const litOffset = ctx.beatCount % 2;
  const group = Math.floor(ctx.ledIndex / blockSize) % 2;

  if (group === litOffset) {
    return ledOutput(config.color, 1.0);
  } else {
    return ledOff();
  }
};

/**
 * Alternating pattern with configurable flip rate.
 *
 * @param divisor - Beat divisor (2 = flip every 2 beats, 0.5 = flip every half beat)
 */
export function alternatingPatternWithRate(
  config: AlternatingEffectConfig,
  ctx: LedContext,
  divisor: number = 1
): LedOutput {
  const effectiveBeatCount = Math.floor(ctx.beat / Math.max(0.25, divisor));
  const litOffset = effectiveBeatCount % 2;

  if (ctx.ledIndex % 2 === litOffset) {
    return ledOutput(config.color, 1.0);
  } else {
    return ledOff();
  }
}

/**
 * Alternating pattern with groups larger than 2.
 *
 * @param groupSize - Number of LEDs per group (default 2)
 */
export function alternatingPatternWithGroups(
  config: AlternatingEffectConfig,
  ctx: LedContext,
  groupSize: number = 2
): LedOutput {
  const litOffset = ctx.beatCount % 2;
  const group = Math.floor(ctx.ledIndex / Math.max(1, groupSize)) % 2;

  if (group === litOffset) {
    return ledOutput(config.color, 1.0);
  } else {
    return ledOff();
  }
}
