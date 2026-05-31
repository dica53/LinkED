/**
 * Ping Pong Pattern (Dual Dot)
 *
 * Two gaussian dots start at opposite ends, cross at center, then bounce back.
 * Based on Pattern 17 from bpm_patterns.md.
 */

import type { PingPongEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { gaussianWrapped, sawtooth, triangle } from './math';
import { clamp01, ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const PING_PONG_SIGMA = 0.06;

export function computePingPongPositions(beat: number, speed: number): [number, number] {
  const clampedSpeed = clampToAllowedSpeed(speed);
  const phase = sawtooth(beat * clampedSpeed);
  const trianglePhase = triangle(phase);

  return [trianglePhase, 1 - trianglePhase];
}

export const pingPongPattern: PurePatternFn<PingPongEffectConfig> = (
  config: PingPongEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = config.speed ?? EFFECT_DEFAULTS.speed;
  const intensity = config.intensity ?? EFFECT_DEFAULTS.intensity;

  const [positionA, positionB] = computePingPongPositions(ctx.beat, speed);
  const gaussianA = gaussianWrapped(ctx.t, positionA, PING_PONG_SIGMA);
  const gaussianB = gaussianWrapped(ctx.t, positionB, PING_PONG_SIGMA);
  const alpha = clamp01(Math.max(gaussianA, gaussianB) * intensity);

  return ledOutput(config.color, alpha);
};
