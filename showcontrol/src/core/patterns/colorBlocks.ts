/**
 * Color Blocks Pattern
 *
 * The strip is divided into 4 equal segments, each a slightly different hue
 * (derived from the base color). Segments rotate positions every beat,
 * and all segments pulse on the beat with exponential decay.
 *
 * Math (from bpm_patterns.md):
 *   segment(i) = floor(i * 4 / N)
 *   rotated(i) = (segment(i) + beat_count % 4) % 4
 *   hue(i) = (base_h + rotated(i) * 0.08) % 1.0
 *   rgb(i) = hsv_to_rgb(hue(i), 0.85, 1.0)
 *   pulse = 0.6 + 0.4 * exp(-beat_frac * 3.0)
 *   pixel(i) = rgb(i) * pulse
 */

import type { ColorBlocksEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput } from './types';
import { hexToHsv, hsvToHex, scaleHex } from './math';

/** Number of segments the strip is divided into */
const NUM_SEGMENTS = 4;

/** Hue offset between adjacent segments (~29 degrees in 0-1 hue space) */
const HUE_OFFSET = 0.08;

/** Pulse sustain level (minimum brightness between beats) */
const PULSE_SUSTAIN = 0.6;

/** Pulse peak amplitude above sustain */
const PULSE_AMPLITUDE = 0.4;

/** Decay rate for the exponential pulse */
const PULSE_DECAY_RATE = 3.0;

/**
 * Compute color blocks pattern output for a single LED.
 * Pure function with no side effects.
 */
export const colorBlocksPattern: PurePatternFn<ColorBlocksEffectConfig> = (
  config: ColorBlocksEffectConfig,
  ctx: LedContext
): LedOutput => {
  const [baseH] = hexToHsv(config.color);

  // Determine which segment this LED belongs to
  const segment = Math.floor(ctx.ledIndex * NUM_SEGMENTS / Math.max(1, ctx.ledCount));

  // Rotate segments by beat_count (advances by 1 each beat)
  const rotated = (segment + ctx.beatCount % NUM_SEGMENTS) % NUM_SEGMENTS;

  // Compute the hue for this segment
  const hue = (baseH + rotated * HUE_OFFSET) % 1.0;

  // Convert to hex color (fixed s=0.85, v=1.0 per spec)
  const segmentColor = hsvToHex(hue, 0.85, 1.0);

  // Beat pulse: oscillates between 0.6 (sustain) and 1.0 (peak on beat onset)
  const pulse = PULSE_SUSTAIN + PULSE_AMPLITUDE * Math.exp(-ctx.beatFrac * PULSE_DECAY_RATE);

  return ledOutput(scaleHex(segmentColor, pulse), 1.0);
};
