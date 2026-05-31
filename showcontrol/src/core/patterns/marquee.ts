import type { MarqueeEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { clamp01 } from './math';
import { ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const GROUP_SIZE = 3;

export const marqueePattern: PurePatternFn<MarqueeEffectConfig> = (
  config: MarqueeEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);

  const direction = config.reverse ? -1 : 1;
  const fractionalOffset = (((ctx.beat * speed * direction) % GROUP_SIZE) + GROUP_SIZE) % GROUP_SIZE;
  const shiftedPos = (ctx.ledIndex + fractionalOffset) % GROUP_SIZE;
  const distanceToLit = Math.min(shiftedPos, GROUP_SIZE - shiftedPos);
  const alpha = clamp01(1 - distanceToLit) * intensity;

  return ledOutput(config.color, alpha);
};

export function marqueePatternStepped(
  config: MarqueeEffectConfig,
  ctx: LedContext
): LedOutput {
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const direction = config.reverse ? -1 : 1;
  const offset = ((Math.floor(ctx.beat * speed * direction) % GROUP_SIZE) + GROUP_SIZE) % GROUP_SIZE;

  const alpha = (ctx.ledIndex + offset) % GROUP_SIZE === 0 ? intensity : 0;
  return ledOutput(config.color, alpha);
}
