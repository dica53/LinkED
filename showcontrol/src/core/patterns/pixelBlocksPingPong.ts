import type { PixelBlocksPingPongEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { clamp01, triangle } from './math';
import { ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const DEFAULT_SEGMENT_SIZE = 6;
const DEFAULT_SPACER_SIZE = 6;

export const pixelBlocksPingPongPattern: PurePatternFn<PixelBlocksPingPongEffectConfig> = (
  config: PixelBlocksPingPongEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const segmentSize = Math.max(1, Math.round(config.segmentSize ?? DEFAULT_SEGMENT_SIZE));
  const spacerSize = Math.max(0, Math.round(config.spacerSize ?? DEFAULT_SPACER_SIZE));
  const travelSize = Math.max(1, Math.round(config.travelSize ?? segmentSize));
  const period = segmentSize + spacerSize;
  const ledCount = Math.max(1, ctx.ledCount);
  const offset = triangle(ctx.beat * speed) * travelSize;
  const shiftedIndex = ((ctx.ledIndex - offset) % ledCount + ledCount) % ledCount;
  const isLit = shiftedIndex % period < segmentSize;

  return ledOutput(config.color, isLit ? intensity : 0);
};
