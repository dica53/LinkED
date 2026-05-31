import type { PixelBlocksChaseEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { clamp01 } from './math';
import { ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const DEFAULT_SEGMENT_SIZE = 6;
const DEFAULT_SPACER_SIZE = 6;

export const pixelBlocksChasePattern: PurePatternFn<PixelBlocksChaseEffectConfig> = (
  config: PixelBlocksChaseEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const segmentSize = Math.max(1, Math.round(config.segmentSize ?? DEFAULT_SEGMENT_SIZE));
  const spacerSize = Math.max(0, Math.round(config.spacerSize ?? DEFAULT_SPACER_SIZE));
  const period = segmentSize + spacerSize;
  const ledCount = Math.max(1, ctx.ledCount);
  const offset = (((ctx.beat * speed * 2) % 1) + 1) % 1 * period;
  const signedOffset = config.reverse ? -offset : offset;
  const shiftedIndex = ((ctx.ledIndex - signedOffset) % ledCount + ledCount) % ledCount;
  const isLit = shiftedIndex % period < segmentSize;
  return ledOutput(config.color, isLit ? intensity : 0);
};
