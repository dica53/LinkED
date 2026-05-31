/**
 * BPM Pattern Effect Types
 *
 * Unified type definitions for all BPM-driven light patterns.
 * See bpm_patterns.md for full mathematical specifications.
 */

/*
 * SONG CONFIG MIGRATIONS
 *
 * There is no runtime migration system. When an effect type is renamed,
 * merged, or its config fields change, write a one-off Node script in
 * showcontrol/scripts/, run it against user_configs/ manually, commit the
 * updated JSON files, then delete the script. Use the /migrate-configs
 * Claude skill to generate these scripts quickly.
 */

// =============================================================================
// Speed Quantization
// =============================================================================

/**
 * Allowed speed multiplier values for beat-quantized effects.
 * All movement and cycling effects use these discrete values.
 *
 * | Value | Musical meaning                          |
 * |-------|------------------------------------------|
 * | 0.25  | One full cycle per 4 beats (1 bar)       |
 * | 0.5   | One full cycle per 2 beats               |
 * | 1     | One full cycle per 1 beat                |
 * | 2     | 2 full cycles per beat                   |
 * | 4     | 4 full cycles per beat                   |
 */
export type AllowedSpeed = 0.25 | 0.5 | 1 | 2 | 4;

/** Array of all allowed speed values for iteration/validation */
export const ALLOWED_SPEEDS: readonly AllowedSpeed[] = [0.25, 0.5, 1, 2, 4] as const;

/** Default speed for most effects */
export const DEFAULT_SPEED: AllowedSpeed = 1;

// =============================================================================
// Color Types
// =============================================================================

/**
 * 24-bit RGB color as a hex integer (0xRRGGBB).
 * Examples: 0xff4444 (red), 0x44ff44 (green), 0xffffff (white)
 */
export type RGBColor = number;

/** Default color for effects (warm red) */
export const DEFAULT_COLOR: RGBColor = 0xff4444;

/** Default strobe color (white) */
export const DEFAULT_STROBE_COLOR: RGBColor = 0xffffff;

// =============================================================================
// Brightness & Intensity Types
// =============================================================================

/** Normalized value between 0 and 1 */
export type Normalized = number;

/** Brightness value (0.0 - 1.0) */
export type Brightness = Normalized;

/** Intensity value (0.0 - 1.0) */
export type Intensity = Normalized;

/** Decay time constant in milliseconds */
export type DecayMs = number;

// =============================================================================
// Composable Config Building Blocks
// =============================================================================

/**
 * Speed configuration for patterns that use beat-quantized movement.
 * The speed value will be clamped to the nearest allowed value.
 */
export interface WithSpeed {
  /**
   * Speed multiplier controlling cycle rate.
   * Will be clamped to nearest value in {0.25, 0.5, 1, 2, 4}.
   */
  speed?: number;
}

/**
 * Intensity configuration for patterns with adjustable peak brightness.
 */
export interface WithIntensity {
  /**
   * Peak brightness scalar (0.0 - 1.0).
   * @default 1.0
   */
  intensity?: Intensity;
}

/**
 * Direction configuration for patterns with visible one-way movement.
 */
export interface WithReverse {
  /**
   * Mirror the pattern so it starts at and moves from the opposite strip end.
   * @default false
   */
  reverse?: boolean;
}

/**
 * Brightness range configuration for patterns that fade between min and max.
 */
export interface WithBrightnessRange {
  /**
   * Floor brightness - minimum brightness level.
   * @default varies by effect
   */
  minBrightness?: Brightness;

  /**
   * Ceiling brightness - maximum brightness level.
   * @default 1.0
   */
  maxBrightness?: Brightness;
}

/**
 * Decay configuration for patterns with exponential falloff or trails.
 */
export interface WithDecay {
  /**
   * Exponential decay time constant in milliseconds.
   * Lower values = faster decay.
   * @default 150
   */
  decayMs?: DecayMs;
}

// =============================================================================
// Effect Output
// =============================================================================

/**
 * Per-LED output from an effect function.
 * Final pixel color = tint * alpha (component-wise multiply).
 */
export interface LedOutput {
  /** Color as 24-bit RGB (0xRRGGBB) */
  tint: RGBColor;
  /** Alpha/brightness value (0.0 - 1.0) */
  alpha: Normalized;
}

// =============================================================================
// Effect Type Identifiers
// =============================================================================

/**
 * All implemented effect types.
 */
export type ImplementedEffectType =
  | 'solid'
  | 'beatPulse'
  | 'energyBrightness'
  | 'dotChase'
  | 'scannerTrail'
  | 'wipe'
  | 'breathe'
  | 'strobePulse'
  | 'comet'
  | 'sparkle'
  | 'fillDrain'
  | 'marquee'
  | 'pingPong'
  | 'splitExpand'
  | 'gradientShift'
  | 'segmentStrobe'
  | 'heartbeat'
  | 'pixelBlocksChase'
  | 'pixelBlocksPulse'
  | 'pixelBlocksPingPong';

/**
 * Effect types planned for future implementation.
 * None currently pending.
 */
export type PlannedEffectType =
  never;

/**
 * Backend-only effect types (Rust, sent via DRGB).
 */
export type BackendEffectType =
  | 'alternating'
  | 'colorBlocks';

/**
 * Union of all effect type identifiers.
 */
export type EffectType =
  | ImplementedEffectType
  | PlannedEffectType
  | BackendEffectType;

// =============================================================================
// Per-Effect Configuration Interfaces
// =============================================================================

/** Base configuration shared by all effects */
interface BaseEffectConfig {
  /** 24-bit RGB color (0xRRGGBB) */
  color: RGBColor;
}

/**
 * Solid: Static color, no animation.
 * All LEDs display the same color at fixed brightness.
 */
export interface SolidEffectConfig extends BaseEffectConfig {
  type: 'solid';
  /** Brightness level (0.0 - 1.0). @default 1.0 */
  maxBrightness?: Brightness;
}

/**
 * Beat Pulse: Whole strip flashes on beat with exponential decay.
 */
export interface BeatPulseEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithBrightnessRange,
    WithDecay {
  type: 'beatPulse';
}

/**
 * Energy Brightness: Brightness driven by audio waveform energy.
 * Audio-reactive rather than strictly beat-locked.
 */
export interface EnergyBrightnessEffectConfig
  extends BaseEffectConfig,
    WithBrightnessRange {
  type: 'energyBrightness';
}

/**
 * Dot Chase: Single gaussian dot traverses the strip.
 * One full traversal per beat at speed=1.
 */
export interface DotChaseEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'dotChase';
}

/**
 * Scanner Trail: Cylon/Knight Rider scanner with decay trail.
 * Head bounces back and forth using triangle wave.
 */
export interface ScannerTrailEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithDecay,
    WithReverse {
  type: 'scannerTrail';
}

/**
 * Wipe: Solid wall of color sweeps across the strip.
 * One complete wipe per beat at speed=1.
 */
export interface WipeEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'wipe';
}

/**
 * Breathe: Smooth sine wave fade in/out.
 * One full breath cycle per beat at speed=1.
 */
export interface BreatheEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithBrightnessRange {
  type: 'breathe';
}

/**
 * Comet: One-directional dot with asymmetric exponential tail.
 * One full pass per beat at speed=1.
 */
export interface CometEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithDecay,
    WithReverse {
  type: 'comet';
}

/**
 * Sparkle/Glitter: Random LEDs flash with beat-synced density.
 * More sparks near beat onset, fewer between beats.
 */
export interface SparkleEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithDecay {
  type: 'sparkle';
}

/**
 * Fill-Drain: Progressive fill then drain from one end.
 * Creates build-up/release effect.
 */
export interface FillDrainEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'fillDrain';
}

/**
 * Marquee/Theater Chase: Groups of LEDs march in stepping pattern.
 * Classic theater marquee effect.
 */
export interface MarqueeEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'marquee';
}

/**
 * Ping Pong (Dual Dot): Two dots travel toward each other and cross.
 * They meet at center on each beat.
 */
export interface PingPongEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity {
  type: 'pingPong';
}

/**
 * Split Expand/Contract: Light originates from center, expands outward.
 * One full expand-contract cycle per beat at speed=1.
 * Reverse originates from both ends and expands inward toward center.
 */
export interface SplitExpandEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'splitExpand';
}

/**
 * Gradient Shift: Two-color gradient with oscillating midpoint.
 * Secondary color is auto-derived as complementary hue.
 */
export interface GradientShiftEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'gradientShift';
}

/**
 * Segment Strobe: Strip divided into K segments, one flashes per beat.
 * Creates moving spotlight effect.
 */
export interface SegmentStrobeEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'segmentStrobe';
}

/**
 * Heartbeat: Double-pulse (lub-dub) brightness envelope synced to beat.
 * Strip-uniform; all LEDs pulse together.
 */
export interface HeartbeatEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithBrightnessRange {
  type: 'heartbeat';
}

/**
 * Pixel Blocks Chase: Repeating groups of lit pixels separated by dark spacer pixels.
 * The block train flows down the strip and wraps back to the beginning.
 */
export interface PixelBlocksChaseEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity,
    WithReverse {
  type: 'pixelBlocksChase';
  /** Number of consecutive lit pixels per block. @default 6 */
  segmentSize?: number;
  /** Number of consecutive dark pixels between blocks. @default 6 */
  spacerSize?: number;
}

/**
 * Pixel Blocks Pulse: Stationary repeating groups of lit pixels that pulse in and out.
 * Same spacing as Pixel Blocks Chase, but the blocks are fixed and the brightness oscillates.
 */
export interface PixelBlocksPulseEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity {
  type: 'pixelBlocksPulse';
  /** Number of consecutive lit pixels per block. @default 6 */
  segmentSize?: number;
  /** Number of consecutive dark pixels between blocks. @default 6 */
  spacerSize?: number;
  /** 'sharp' = square wave (snap on/off); 'smooth' = sine wave (fade in/out). @default 'smooth' */
  fadeType?: 'sharp' | 'smooth';
}

/**
 * Pixel Blocks Ping Pong: Repeating groups of lit pixels separated by dark spacer pixels.
 * The block train slides forward and backward by travelSize pixels each cycle.
 */
export interface PixelBlocksPingPongEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity {
  type: 'pixelBlocksPingPong';
  /** Number of consecutive lit pixels per block. @default 6 */
  segmentSize?: number;
  /** Number of consecutive dark pixels between blocks. @default 6 */
  spacerSize?: number;
  /** Pixels to move forward before bouncing back. Defaults to segmentSize. */
  travelSize?: number;
}

/**
 * Alternating (Backend): Even/odd LEDs swap on beat.
 * Barberpole/checkerboard flip effect.
 */
export interface AlternatingEffectConfig extends BaseEffectConfig {
  type: 'alternating';
  /** Number of consecutive lit/dark LEDs per alternating block. @default 1 */
  segmentSize?: number;
}

/**
 * Strobe Pulse: Beat-synced flash with two modes.
 * Sharp: square-wave duty-cycle strobe (hard on/off).
 * Smooth: exponential decay with per-beat accent weighting (default).
 */
export interface StrobePulseEffectConfig
  extends BaseEffectConfig,
    WithSpeed,
    WithIntensity {
  type: 'strobePulse';
  /** Brightness when on (sharp mode). @default 1.0 */
  maxBrightness?: Brightness;
  /** 'sharp' = square-wave duty cycle; 'smooth' = exponential decay. @default 'smooth' */
  fadeType?: 'sharp' | 'smooth';
}

/**
 * Color Blocks (Backend): Strip divided into 4 hue-shifted segments.
 * Segments rotate by 1 each beat with exponential pulse decay.
 */
export interface ColorBlocksEffectConfig extends BaseEffectConfig {
  type: 'colorBlocks';
}

// =============================================================================
// Discriminated Union
// =============================================================================

/**
 * Discriminated union of all effect configurations.
 * Use the `type` field to narrow to a specific effect config.
 */
export type EffectConfig =
  | SolidEffectConfig
  | BeatPulseEffectConfig
  | EnergyBrightnessEffectConfig
  | DotChaseEffectConfig
  | ScannerTrailEffectConfig
  | WipeEffectConfig
  | BreatheEffectConfig
  | CometEffectConfig
  | SparkleEffectConfig
  | FillDrainEffectConfig
  | MarqueeEffectConfig
  | PingPongEffectConfig
  | SplitExpandEffectConfig
  | GradientShiftEffectConfig
  | SegmentStrobeEffectConfig
  | HeartbeatEffectConfig
  | PixelBlocksChaseEffectConfig
  | PixelBlocksPulseEffectConfig
  | PixelBlocksPingPongEffectConfig
  | AlternatingEffectConfig
  | StrobePulseEffectConfig
  | ColorBlocksEffectConfig;

// =============================================================================
// Effect Function Signature
// =============================================================================

/**
 * Runtime state provided to effect functions.
 */
export interface EffectContext {
  /** Fractional beat counter (resets every bar, 0.0 - 4.0) */
  beat: number;
  /** Current BPM from DJ source */
  bpm: number;
  /** Audio waveform energy (0.0 - 1.0) */
  waveformHeight: number;
  /** Pre-computed pulse value from beat decay */
  pulseValue: number;
  /** Current LED index being computed */
  ledIndex: number;
  /** Total number of LEDs on the strip */
  ledCount: number;
  /** Elapsed time in seconds */
  timeSeconds: number;
}

/**
 * Function signature for per-LED effect computation.
 */
export type EffectFunction<T extends EffectConfig = EffectConfig> = (
  config: T,
  context: EffectContext
) => LedOutput;

// =============================================================================
// Default Values
// =============================================================================

/**
 * Default configuration values by parameter type.
 */
export const EFFECT_DEFAULTS = {
  color: DEFAULT_COLOR,
  speed: DEFAULT_SPEED,
  intensity: 1.0,
  minBrightness: 0.1,
  maxBrightness: 1.0,
  decayMs: 150,
} as const;

/**
 * Per-effect default overrides.
 */
export const EFFECT_TYPE_DEFAULTS: Partial<Record<EffectType, Partial<EffectConfig>>> = {
  solid: { maxBrightness: 1.0 },
  beatPulse: { minBrightness: 0.2, maxBrightness: 1.0, speed: 1, decayMs: 150 },
  energyBrightness: { minBrightness: 0.1, maxBrightness: 1.0 },
  dotChase: { speed: 1, intensity: 1.0 },
  // speed is in cycles/beat: 0.5 = one full bounce per 2 beats (slow, dramatic).
  scannerTrail: { speed: 0.5, intensity: 1.0, decayMs: 150 },
  breathe: { speed: 1, minBrightness: 0.05, maxBrightness: 1.0 },
  strobePulse: { speed: 1, intensity: 0.1, maxBrightness: 1.0 },
  comet: { speed: 1, intensity: 1.0, decayMs: 150 },
  sparkle: { speed: 1, intensity: 1.0, decayMs: 80 },
  fillDrain: { speed: 0.5, intensity: 1.0 },
  wipe: { speed: 1, intensity: 1.0 },
  marquee: { speed: 1, intensity: 1.0 },
  pingPong: { speed: 1, intensity: 1.0 },
  splitExpand: { speed: 1, intensity: 1.0 },
  gradientShift: { speed: 0.5, intensity: 1.0 },
  segmentStrobe: { speed: 1, intensity: 1.0 },
  heartbeat: { speed: 1, intensity: 1.0, minBrightness: 0.0, maxBrightness: 1.0 },
  pixelBlocksChase: { speed: 1, intensity: 1.0 },
  pixelBlocksPulse: { speed: 1, intensity: 1.0 },
  pixelBlocksPingPong: { speed: 1, intensity: 1.0 },
} as const;

// =============================================================================
// Type Guards
// =============================================================================

/**
 * Check if a value is a valid allowed speed.
 */
export function isAllowedSpeed(value: number): value is AllowedSpeed {
  return ALLOWED_SPEEDS.includes(value as AllowedSpeed);
}

/**
 * Clamp a raw speed value to the nearest allowed speed.
 * NaN and Infinity inputs fall back to DEFAULT_SPEED.
 */
export function clampToAllowedSpeed(rawSpeed: number): AllowedSpeed {
  if (!Number.isFinite(rawSpeed)) return DEFAULT_SPEED;
  return ALLOWED_SPEEDS.reduce((closest, candidate) =>
    Math.abs(candidate - rawSpeed) < Math.abs(closest - rawSpeed) ? candidate : closest
  );
}

/**
 * Check if an effect config uses speed.
 */
export function hasSpeed(config: EffectConfig): config is EffectConfig & WithSpeed {
  return 'speed' in config;
}

/**
 * Check if an effect config uses brightness range.
 */
export function hasBrightnessRange(config: EffectConfig): config is EffectConfig & WithBrightnessRange {
  return 'minBrightness' in config || 'maxBrightness' in config;
}

/**
 * Check if an effect config uses decay.
 */
export function hasDecay(config: EffectConfig): config is EffectConfig & WithDecay {
  return 'decayMs' in config;
}

/**
 * Check if an effect config uses intensity.
 */
export function hasIntensity(config: EffectConfig): config is EffectConfig & WithIntensity {
  return 'intensity' in config;
}

/**
 * Check if an effect config uses direction reversal.
 */
export function hasReverse(config: EffectConfig): config is EffectConfig & WithReverse {
  return 'reverse' in config;
}

// =============================================================================
// Factory Helpers
// =============================================================================

/**
 * Create a solid effect config.
 */
export function createSolidConfig(
  color: RGBColor = DEFAULT_COLOR,
  maxBrightness: Brightness = 1.0
): SolidEffectConfig {
  return { type: 'solid', color, maxBrightness };
}

/**
 * Create a beat pulse effect config.
 */
export function createBeatPulseConfig(
  options: Partial<Omit<BeatPulseEffectConfig, 'type'>> = {}
): BeatPulseEffectConfig {
  return {
    type: 'beatPulse',
    color: options.color ?? DEFAULT_COLOR,
    ...options,
  };
}

/**
 * Create a dot chase effect config.
 */
export function createDotChaseConfig(
  options: Partial<Omit<DotChaseEffectConfig, 'type'>> = {}
): DotChaseEffectConfig {
  return {
    type: 'dotChase',
    color: options.color ?? DEFAULT_COLOR,
    ...options,
  };
}

/**
 * Create a scanner trail effect config.
 */
export function createScannerTrailConfig(
  options: Partial<Omit<ScannerTrailEffectConfig, 'type'>> = {}
): ScannerTrailEffectConfig {
  return {
    type: 'scannerTrail',
    color: options.color ?? DEFAULT_COLOR,
    ...options,
  };
}

// =============================================================================
// Default Effect Instance
// =============================================================================

/**
 * Default effect configuration used as a fallback when no effect is set.
 * A beat-pulse effect with warm red color.
 */
export const defaultEffect = {
  type: 'beatPulse' as const,
  color: 0xff4444,
  decayMs: 150,
  minBrightness: 0.2,
  maxBrightness: 1.0,
  speed: 1,
  intensity: 1.0,
};
