import type { GradientShiftEffectConfig } from '../../effects/effectTypes';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { blendHex, clamp01, complementaryHue, hexToHsv, hsvToHex, sawtooth } from './math';
import { ledOutput } from './types';
import type { LedContext, LedOutput, PurePatternFn } from './types';

const SHIFT_AMPLITUDE = 0.3;

export const gradientShiftPattern: PurePatternFn<GradientShiftEffectConfig> = (
  config: GradientShiftEffectConfig,
  ctx: LedContext
): LedOutput => {
  const speed = clampToAllowedSpeed(config.speed ?? 0.5);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);

  const phase = sawtooth(ctx.beat * speed);
  const shift = Math.sin(2 * Math.PI * phase) * SHIFT_AMPLITUDE;
  const midpoint = 0.5 + shift;
  const ledPosition = config.reverse ? 1 - ctx.t : ctx.t;
  const blend = clamp01(ledPosition - midpoint + 0.5);

  const [h, s, v] = hexToHsv(config.color);
  const colorA = config.color;
  const colorB = hsvToHex(complementaryHue(h), s, v);
  const tint = blendHex(colorA, colorB, blend);

  return ledOutput(tint, intensity);
};
