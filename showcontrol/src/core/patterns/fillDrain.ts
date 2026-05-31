import type { FillDrainEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { sawtooth, triangle } from './math';
import { clamp01, ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

export function computeFillDrainLitCount(beat: number, speed: number, ledCount: number): number {
  const clampedSpeed = clampToAllowedSpeed(speed);
  const phase = sawtooth(beat * clampedSpeed);
  const tri = triangle(phase);
  return Math.round(tri * Math.max(0, ledCount));
}

export const fillDrainPattern: PurePatternFn<FillDrainEffectConfig> = (
  config: FillDrainEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = config.speed ?? 0.5;
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const litCount = computeFillDrainLitCount(ctx.beat, speed, ctx.ledCount);
  const ledIndex = config.reverse ? ctx.ledCount - 1 - ctx.ledIndex : ctx.ledIndex;

  const alpha = ledIndex < litCount ? intensity : 0;
  return ledOutput(config.color, alpha);
};

export function fillOnlyPattern(
  config: FillDrainEffectConfig,
  ctx: LedContext
): LedOutput {
  const speed = config.speed ?? 0.5;
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);
  const clampedSpeed = clampToAllowedSpeed(speed);
  const phase = sawtooth(ctx.beat * clampedSpeed);
  const litCount = Math.round(phase * Math.max(0, ctx.ledCount));
  const ledIndex = config.reverse ? ctx.ledCount - 1 - ctx.ledIndex : ctx.ledIndex;

  const alpha = ledIndex < litCount ? intensity : 0;
  return ledOutput(config.color, alpha);
}
