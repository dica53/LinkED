import type { PixelBlocksPulseEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { clamp01 } from './math';
import { ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const DEFAULT_SEGMENT_SIZE = 6;
const DEFAULT_SPACER_SIZE = 6;

export const pixelBlocksPulsePattern: PurePatternFn<PixelBlocksPulseEffectConfig> = (
  config: PixelBlocksPulseEffectConfig,
  ctx: LedContext
): LedOutput => {
  const segmentSize = Math.max(1, Math.round(config.segmentSize ?? DEFAULT_SEGMENT_SIZE));
  const spacerSize = Math.max(0, Math.round(config.spacerSize ?? DEFAULT_SPACER_SIZE));
  const period = segmentSize + spacerSize;
  const isLit = ctx.ledIndex % period < segmentSize;
  if (!isLit) return ledOutput(config.color, 0);

  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const fadeType = config.fadeType ?? 'smooth';
  const phase = ((ctx.beat * speed) % 1 + 1) % 1;

  const alpha = fadeType === 'sharp'
    ? (phase < 0.5 ? intensity : 0)
    : intensity * Math.sin(phase * Math.PI);

  return ledOutput(config.color, alpha);
};
