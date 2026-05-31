/**
 * Strobe Pulse Pattern
 *
 * Two modes controlled by fadeType:
 *   'smooth' (default): exponential decay from beat onset with per-beat accent weighting.
 *   'sharp': square-wave duty-cycle strobe (hard on/off), same as the old standalone strobe pattern.
 */

import type { StrobePulseEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput, clamp01 } from './types';
import { scaleHex, sawtooth, square } from './math';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';

/** Decay factor (8.0 means pulse drops to ~0.03% by end of beat) */
const DECAY_FACTOR = 8.0;

/** Per-beat accent scaling (beat 0 = downbeat, strongest) */
const BEAT_SCALES: readonly number[] = [1.0, 0.8, 0.65, 0.5];

/** Default duty cycle for sharp mode (10% on-time) */
const DEFAULT_DUTY_CYCLE = 0.1;
const MAX_DUTY_CYCLE = 0.5;

/**
 * Compute strobe pulse output for a single LED.
 * Pure function with no side effects.
 */
export const strobePulsePattern: PurePatternFn<StrobePulseEffectConfig> = (
  config: StrobePulseEffectConfig,
  ctx: LedContext
): LedOutput => {
  if (config.fadeType === 'sharp') {
    const speed = config.speed ?? EFFECT_DEFAULTS.speed;
    const maxBrightness = config.maxBrightness ?? EFFECT_DEFAULTS.maxBrightness;
    const duty = Math.max(0, Math.min(MAX_DUTY_CYCLE, config.intensity ?? DEFAULT_DUTY_CYCLE));

    const clampedSpeed = clampToAllowedSpeed(speed);
    const phase = sawtooth(ctx.beat * clampedSpeed);
    const isOn = square(phase, duty) > 0.5;
    const alpha = isOn ? clamp01(maxBrightness) : 0;

    return ledOutput(config.color, alpha);
  }

  // smooth (default): exponential decay from beat onset with accent weighting
  const decay = Math.exp(-ctx.beatFrac * DECAY_FACTOR);
  const beatScale = BEAT_SCALES[ctx.beatFloor] ?? 0.5;
  const intensity = clamp01(decay * beatScale);
  const color = scaleHex(config.color, intensity);

  return ledOutput(color, 1.0);
};

/**
 * Strobe pulse with custom accent pattern.
 *
 * @param accents - Array of 4 accent values (0-1) for beats 0-3
 */
export function strobePulsePatternWithAccents(
  config: StrobePulseEffectConfig,
  ctx: LedContext,
  accents: [number, number, number, number]
): LedOutput {
  const decay = Math.exp(-ctx.beatFrac * DECAY_FACTOR);
  const beatScale = accents[ctx.beatFloor] ?? 0.5;
  const intensity = clamp01(decay * beatScale);
  const color = scaleHex(config.color, intensity);

  return ledOutput(color, 1.0);
}

/**
 * Strobe pulse with configurable decay rate.
 *
 * @param decayFactor - Higher = faster decay (default 8.0)
 */
export function strobePulsePatternWithDecay(
  config: StrobePulseEffectConfig,
  ctx: LedContext,
  decayFactor: number = DECAY_FACTOR
): LedOutput {
  const decay = Math.exp(-ctx.beatFrac * decayFactor);
  const beatScale = BEAT_SCALES[ctx.beatFloor] ?? 0.5;
  const intensity = clamp01(decay * beatScale);
  const color = scaleHex(config.color, intensity);

  return ledOutput(color, 1.0);
}
