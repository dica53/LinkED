import type { SplitExpandEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { sawtooth, triangle, clamp01 } from './math';
import { ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const CENTER = 0.5;
const EDGE_FALLOFF = 0.03;

export const splitExpandPattern: PurePatternFn<SplitExpandEffectConfig> = (
  config: SplitExpandEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);

  const phase = sawtooth(ctx.beat * speed);
  const tri = triangle(phase);
  const radius = tri * 0.5;
  const distanceFromOrigin = config.reverse
    ? Math.min(ctx.t, 1 - ctx.t)
    : Math.abs(ctx.t - CENTER);

  let alpha = 0;
  if (distanceFromOrigin <= radius) {
    const edgeDist = radius - distanceFromOrigin;
    const edgeFade = clamp01(edgeDist / EDGE_FALLOFF);
    alpha = edgeFade * intensity;
  }

  return ledOutput(config.color, alpha);
};
