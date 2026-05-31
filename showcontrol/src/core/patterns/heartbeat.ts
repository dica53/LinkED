/**
 * Heartbeat Pattern
 *
 * Double-pulse (lub-dub) brightness envelope synced to beat.
 * One full heartbeat per beat at speed=1; the second pulse is quieter.
 */

import type { HeartbeatEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';
import { ledOutput } from './types';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { gaussianWrapped, lerp, clamp01 } from './math';

const LUB_CENTER = 0.0;
const DUB_CENTER = 0.18;
const LUB_SIGMA = 0.06;
const DUB_SIGMA = 0.05;
const DUB_AMPLITUDE = 0.55;

const DEFAULT_MIN_BRIGHTNESS = 0.0;
const DEFAULT_MAX_BRIGHTNESS = 1.0;

export const heartbeatPattern: PurePatternFn<HeartbeatEffectConfig> = (
  config: HeartbeatEffectConfig,
  ctx: LedContext,
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const minBrightness = clamp01(config.minBrightness ?? DEFAULT_MIN_BRIGHTNESS);
  const maxBrightness = clamp01(config.maxBrightness ?? DEFAULT_MAX_BRIGHTNESS);

  const phase = (ctx.beat * speed) % 1;
  const lub = gaussianWrapped(phase, LUB_CENTER, LUB_SIGMA);
  const dub = gaussianWrapped(phase, DUB_CENTER, DUB_SIGMA) * DUB_AMPLITUDE;
  const envelope = clamp01(Math.max(lub, dub) * intensity);
  const alpha = lerp(minBrightness, maxBrightness, envelope);

  return ledOutput(config.color, alpha);
};
