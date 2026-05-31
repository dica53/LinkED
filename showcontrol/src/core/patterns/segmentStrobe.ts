import type { SegmentStrobeEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { clamp01 } from './math';
import { ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const NUM_SEGMENTS = 4;
const DECAY_FACTOR = 6.0;

export const segmentStrobePattern: PurePatternFn<SegmentStrobeEffectConfig> = (
  config: SegmentStrobeEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const scaledBeat = ctx.beat * speed;
  const forwardSegment = ((Math.floor(scaledBeat) % NUM_SEGMENTS) + NUM_SEGMENTS) % NUM_SEGMENTS;
  const activeSegment = config.reverse ? NUM_SEGMENTS - 1 - forwardSegment : forwardSegment;

  const segment = Math.floor(ctx.ledIndex * NUM_SEGMENTS / Math.max(1, ctx.ledCount));
  if (segment !== activeSegment) {
    return ledOutput(config.color, 0);
  }

  const beatFrac = ((scaledBeat % 1) + 1) % 1;
  const decay = Math.exp(-beatFrac * DECAY_FACTOR);
  return ledOutput(config.color, clamp01(decay * intensity));
};
