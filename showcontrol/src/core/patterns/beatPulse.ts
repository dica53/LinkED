/**
 * Beat Pulse Pattern
 *
 * The entire strip flashes on each beat and decays exponentially.
 * All LEDs are identical - the strip acts as one uniform surface.
 */

import type { BeatPulseEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput, clamp01 } from './types';
import { lerp } from './math';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';

/** Default minimum brightness between beats */
const DEFAULT_MIN_BRIGHTNESS = 0.2;

/** Default maximum brightness at beat onset */
const DEFAULT_MAX_BRIGHTNESS = 1.0;

/**
 * Compute beat pulse output for a single LED.
 * Pure function - uses pre-computed pulseValue from context.
 *
 * The pulseValue should be computed externally as:
 * pulseValue = exp(-elapsed_since_beat / decay_constant)
 */
export const beatPulsePattern: PurePatternFn<BeatPulseEffectConfig> = (
  config: BeatPulseEffectConfig,
  ctx: LedContext
): LedOutput => {
  const minBrightness = clamp01(config.minBrightness ?? DEFAULT_MIN_BRIGHTNESS);
  const maxBrightness = clamp01(config.maxBrightness ?? DEFAULT_MAX_BRIGHTNESS);
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const decayMs = Math.max(1, config.decayMs ?? EFFECT_DEFAULTS.decayMs);

  const effectiveBeat = ((ctx.beat * speed) % 1 + 1) % 1;
  const beatDurationMs = (ctx.beatDuration * 1000) / speed;
  const pulseValue = computePulseValue(effectiveBeat, decayMs, beatDurationMs);

  // Interpolate between min and max based on pulse value
  const alpha = lerp(minBrightness, maxBrightness, clamp01(pulseValue));

  return ledOutput(config.color, alpha);
};

/**
 * Compute pulse value from beat fraction.
 * Can be used when pulseValue isn't pre-computed.
 *
 * @param beatFrac - Fractional part of beat (0.0 - 1.0)
 * @param decayMs - Decay time constant in ms
 * @param beatDurationMs - Duration of one beat in ms
 */
export function computePulseValue(
  beatFrac: number,
  decayMs: number,
  beatDurationMs: number
): number {
  const elapsedMs = beatFrac * beatDurationMs;
  return Math.exp(-elapsedMs / Math.max(1, decayMs));
}
