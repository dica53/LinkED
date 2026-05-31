/**
 * Energy Brightness Pattern
 *
 * All LEDs display the same color, brightness driven by audio waveform energy.
 * Audio-reactive rather than strictly beat-locked.
 */

import type { EnergyBrightnessEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput, clamp01 } from './types';
import { lerp } from './math';

/** Default minimum brightness when audio is silent */
const DEFAULT_MIN_BRIGHTNESS = 0.1;

/** Default maximum brightness at peak energy */
const DEFAULT_MAX_BRIGHTNESS = 1.0;

/**
 * Compute energy brightness output for a single LED.
 * Pure function using waveformHeight from context.
 */
export const energyBrightnessPattern: PurePatternFn<EnergyBrightnessEffectConfig> = (
  config: EnergyBrightnessEffectConfig,
  ctx: LedContext
): LedOutput => {
  const minBrightness = clamp01(config.minBrightness ?? DEFAULT_MIN_BRIGHTNESS);
  const maxBrightness = clamp01(config.maxBrightness ?? DEFAULT_MAX_BRIGHTNESS);

  // Use waveform energy to interpolate brightness
  const energy = clamp01(ctx.waveformHeight);
  const alpha = lerp(minBrightness, maxBrightness, energy);

  return ledOutput(config.color, alpha);
};
