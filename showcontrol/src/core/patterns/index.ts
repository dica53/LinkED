/**
 * Core Patterns Module
 *
 * Shared pattern computation library for BPM-driven LED effects.
 * Used by WLED control.
 *
 * @example
 * ```typescript
 * import {
 *   createPatternContext,
 *   createLedContext,
 *   dotChasePattern,
 *   type DotChaseEffectConfig,
 * } from '@/core/patterns';
 *
 * // Create context for this frame
 * const patternCtx = createPatternContext(beat, bpm, waveformHeight, pulseValue, time, dt);
 *
 * // Compute each LED
 * for (let i = 0; i < ledCount; i++) {
 *   const ledCtx = createLedContext(patternCtx, i, ledCount);
 *   const output = dotChasePattern(config, ledCtx);
 *   // Use output.tint and output.alpha
 * }
 * ```
 */

// =============================================================================
// Type Exports
// =============================================================================

export {
  type AllowedSpeed,
  type RGBColor,
  type Brightness,
  type Intensity,
  type DecayMs,
  type Normalized,
  type LedOutput,
  type EffectType,
  type EffectConfig,
  ALLOWED_SPEEDS,
  DEFAULT_SPEED,
  DEFAULT_COLOR,
  EFFECT_DEFAULTS,
  clampToAllowedSpeed,
  type PatternContext,
  type LedContext,
  type StripContext,
  type PurePatternFn,
  type StatefulPatternFn,
  type PatternPrepareFn,
  type TrailState,
  createTrailState,
  resizeTrailState,
  createPatternContext,
  createLedContext,
  createStripContext,
  ledOutput,
  ledOff,
  clamp01,
} from './types';
export * from './math';
export * from './adapter';

// Re-export effect config types for convenience
export type {
  SolidEffectConfig,
  BeatPulseEffectConfig,
  EnergyBrightnessEffectConfig,
  DotChaseEffectConfig,
  ScannerTrailEffectConfig,
  WipeEffectConfig,
  BreatheEffectConfig,
  CometEffectConfig,
  SparkleEffectConfig,
  FillDrainEffectConfig,
  MarqueeEffectConfig,
  PingPongEffectConfig,
  SplitExpandEffectConfig,
  GradientShiftEffectConfig,
  SegmentStrobeEffectConfig,
  HeartbeatEffectConfig,
  PixelBlocksChaseEffectConfig,
  PixelBlocksPulseEffectConfig,
  AlternatingEffectConfig,
  StrobePulseEffectConfig,
  ColorBlocksEffectConfig,
} from '../../effects/effectTypes';

// =============================================================================
// Pattern Exports
// =============================================================================

// Stateless patterns (pure functions)
export { solidPattern } from './solid';
export { beatPulsePattern, computePulseValue } from './beatPulse';
export { energyBrightnessPattern } from './energyBrightness';
export {
  dotChasePattern,
  dotChaseWithSigma,
  computeDotPosition,
} from './dotChase';
export { breathePattern, computeBreatheBrightness } from './breathe';
export {
  wipePattern,
  wipePatternBidirectional,
  computeWipePosition,
} from './wipe';
export {
  cometPattern,
  cometPatternWithTail,
  cometPatternReverse,
  computeCometPosition,
  computeDistanceBehind,
} from './comet';
export {
  pingPongPattern,
  computePingPongPositions,
} from './pingPong';
export {
  fillDrainPattern,
  fillOnlyPattern,
  computeFillDrainLitCount,
} from './fillDrain';
export {
  marqueePattern,
  marqueePatternStepped,
} from './marquee';
export { splitExpandPattern } from './splitExpand';
export { gradientShiftPattern } from './gradientShift';
export { segmentStrobePattern } from './segmentStrobe';
export { heartbeatPattern } from './heartbeat';
export { pixelBlocksChasePattern } from './pixelBlocksChase';
export { pixelBlocksPulsePattern } from './pixelBlocksPulse';
export { pixelBlocksPingPongPattern } from './pixelBlocksPingPong';

export {
  strobePulsePattern,
  strobePulsePatternWithAccents,
  strobePulsePatternWithDecay,
} from './strobePulse';

// Backend patterns
export {
  alternatingPattern,
  alternatingPatternWithRate,
  alternatingPatternWithGroups,
} from './alternating';
export {
  colorBlocksPattern,
} from './colorBlocks';

// Stateful patterns (require state management)
export {
  scannerTrailPattern,
  prepareScannerTrail,
  createScannerTrailState,
  scannerTrailFull,
  computeScannerPosition,
} from './scannerTrail';

export {
  sparklePattern,
  prepareSparkle,
  createSparkleState,
  sparkleFull,
  type SparkleState,
} from './sparkle';

// =============================================================================
// Pattern Registry
// =============================================================================

import type { EffectConfig, EffectType } from '../../effects/effectTypes';
import type { LedContext, LedOutput, PurePatternFn } from './types';

import { solidPattern } from './solid';
import { beatPulsePattern } from './beatPulse';
import { energyBrightnessPattern } from './energyBrightness';
import { dotChasePattern } from './dotChase';
import { breathePattern } from './breathe';
import { wipePattern } from './wipe';
import { cometPattern } from './comet';
import { alternatingPattern } from './alternating';
import { strobePulsePattern } from './strobePulse';
import { colorBlocksPattern } from './colorBlocks';
import { pingPongPattern } from './pingPong';
import { fillDrainPattern } from './fillDrain';
import { marqueePattern } from './marquee';
import { splitExpandPattern } from './splitExpand';
import { gradientShiftPattern } from './gradientShift';
import { segmentStrobePattern } from './segmentStrobe';
import { heartbeatPattern } from './heartbeat';
import { pixelBlocksChasePattern } from './pixelBlocksChase';
import { pixelBlocksPulsePattern } from './pixelBlocksPulse';
import { pixelBlocksPingPongPattern } from './pixelBlocksPingPong';

/**
 * Registry of pure pattern functions by effect type.
 * Note: Stateful patterns (scannerTrail, sparkle) are not included here.
 */
export const PATTERN_REGISTRY: Partial<Record<EffectType, PurePatternFn<EffectConfig>>> = {
  solid: solidPattern as PurePatternFn<EffectConfig>,
  beatPulse: beatPulsePattern as PurePatternFn<EffectConfig>,
  energyBrightness: energyBrightnessPattern as PurePatternFn<EffectConfig>,
  dotChase: dotChasePattern as PurePatternFn<EffectConfig>,
  breathe: breathePattern as PurePatternFn<EffectConfig>,
  wipe: wipePattern as PurePatternFn<EffectConfig>,
  comet: cometPattern as PurePatternFn<EffectConfig>,
  alternating: alternatingPattern as PurePatternFn<EffectConfig>,
  strobePulse: strobePulsePattern as PurePatternFn<EffectConfig>,
  colorBlocks: colorBlocksPattern as PurePatternFn<EffectConfig>,
  pingPong: pingPongPattern as PurePatternFn<EffectConfig>,
  fillDrain: fillDrainPattern as PurePatternFn<EffectConfig>,
  marquee: marqueePattern as PurePatternFn<EffectConfig>,
  splitExpand: splitExpandPattern as PurePatternFn<EffectConfig>,
  gradientShift: gradientShiftPattern as PurePatternFn<EffectConfig>,
  segmentStrobe: segmentStrobePattern as PurePatternFn<EffectConfig>,
  heartbeat: heartbeatPattern as PurePatternFn<EffectConfig>,
  pixelBlocksChase: pixelBlocksChasePattern as PurePatternFn<EffectConfig>,
  pixelBlocksPulse: pixelBlocksPulsePattern as PurePatternFn<EffectConfig>,
  pixelBlocksPingPong: pixelBlocksPingPongPattern as PurePatternFn<EffectConfig>,
};

/**
 * Get a pure pattern function by effect type.
 * Returns undefined for stateful patterns that require special handling.
 */
export function getPattern(type: EffectType): PurePatternFn<EffectConfig> | undefined {
  return PATTERN_REGISTRY[type];
}

/**
 * Check if a pattern type requires state management.
 */
export function isStatefulPattern(type: EffectType): boolean {
  return type === 'scannerTrail' || type === 'sparkle';
}

/**
 * Run a pattern for a single LED.
 * Handles both pure and stateful patterns (for stateful, returns default output).
 * For stateful patterns, use the specific pattern functions instead.
 */
export function runPattern(
  config: EffectConfig,
  ctx: LedContext
): LedOutput {
  const pattern = PATTERN_REGISTRY[config.type];
  if (pattern) {
    return pattern(config, ctx);
  }

  // Default fallback for unknown or stateful patterns
  return { tint: config.color, alpha: 1.0 };
}
