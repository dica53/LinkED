/**
 * Solid Pattern
 *
 * All LEDs display the same static color at a fixed brightness.
 * Not beat-reactive but serves as a base layer.
 */

import type { SolidEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput } from './types';
import { EFFECT_DEFAULTS } from '../../effects/effectTypes';

/**
 * Compute solid pattern output for a single LED.
 * Pure function with no side effects.
 */
export const solidPattern: PurePatternFn<SolidEffectConfig> = (
  config: SolidEffectConfig,
  _ctx: LedContext
): LedOutput => {
  const alpha = config.maxBrightness ?? EFFECT_DEFAULTS.maxBrightness;
  return ledOutput(config.color, alpha);
};
