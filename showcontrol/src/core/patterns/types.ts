/**
 * Core Pattern Types
 *
 * Shared type definitions for pattern computation.
 * These types are used by WLED control.
 */

// =============================================================================
// Re-export effect types for convenience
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
} from '../../effects/effectTypes';

// =============================================================================
// Pattern Computation Context
// =============================================================================

/**
 * Immutable context provided to pattern functions.
 * Contains all timing and beat information needed for pattern computation.
 */
export interface PatternContext {
  /** Fractional beat counter (0.0 - 4.0, resets every bar) */
  readonly beat: number;

  /** Integer beat count (monotonically increasing) */
  readonly beatCount: number;

  /** Beat within bar (0, 1, 2, 3) */
  readonly beatFloor: number;

  /** Fractional part of beat (0.0 - 1.0) */
  readonly beatFrac: number;

  /** Current BPM from DJ source */
  readonly bpm: number;

  /** Duration of one beat in seconds */
  readonly beatDuration: number;

  /** Audio waveform energy (0.0 - 1.0) */
  readonly waveformHeight: number;

  /** Pre-computed pulse decay value (0.0 - 1.0) */
  readonly pulseValue: number;

  /** Elapsed time in seconds */
  readonly timeSeconds: number;

  /** Time delta since last frame in seconds */
  readonly deltaTime: number;
}

/**
 * Per-LED computation context.
 * Extends PatternContext with LED-specific information.
 */
export interface LedContext extends PatternContext {
  /** Current LED index (0 to ledCount-1) */
  readonly ledIndex: number;

  /** Total number of LEDs on the strip */
  readonly ledCount: number;

  /** Normalized LED position (0.0 - 1.0) */
  readonly t: number;
}

/**
 * Strip-level context for patterns that need strip identification.
 */
export interface StripContext extends PatternContext {
  /** Unique strip identifier */
  readonly stripId: string;

  /** Total number of LEDs on the strip */
  readonly ledCount: number;
}

// =============================================================================
// Pattern Function Signatures
// =============================================================================

/**
 * Pure pattern function that computes output for a single LED.
 * These functions have no side effects and don't maintain state.
 *
 * @param config - Effect configuration
 * @param ctx - LED context with timing and position info
 * @returns LED output (color and alpha)
 */
export type PurePatternFn<TConfig = unknown> = (
  config: TConfig,
  ctx: LedContext
) => LedOutput;

/**
 * Stateful pattern function that requires external state management.
 * The state is passed in and returned (immutable pattern).
 *
 * @param config - Effect configuration
 * @param ctx - LED context
 * @param state - Previous state (or initial state)
 * @returns Tuple of [output, nextState]
 */
export type StatefulPatternFn<TConfig = unknown, TState = unknown> = (
  config: TConfig,
  ctx: LedContext,
  state: TState
) => [LedOutput, TState];

/**
 * Strip-level preparation function for stateful patterns.
 * Called once per frame before computing individual LEDs.
 *
 * @param config - Effect configuration
 * @param ctx - Strip context
 * @param state - Previous state
 * @returns Next state after preparation
 */
export type PatternPrepareFn<TConfig = unknown, TState = unknown> = (
  config: TConfig,
  ctx: StripContext,
  state: TState
) => TState;

// =============================================================================
// Pattern State Types
// =============================================================================

/**
 * State for trail-based patterns (scanner, comet, sparkle).
 * Contains a brightness buffer for each LED.
 */
export interface TrailState {
  /** Per-LED brightness buffer (0.0 - 1.0 for each LED) */
  readonly buffer: Float32Array;

  /** Last update time in seconds */
  readonly lastTimeSeconds: number;
}

/**
 * Create initial trail state for a given LED count.
 */
export function createTrailState(ledCount: number): TrailState {
  return {
    buffer: new Float32Array(Math.max(0, ledCount)),
    lastTimeSeconds: 0,
  };
}

/**
 * Resize trail state buffer if LED count changed.
 * Preserves existing values where possible.
 */
export function resizeTrailState(state: TrailState, ledCount: number): TrailState {
  if (state.buffer.length === ledCount) {
    return state;
  }

  const nextBuffer = new Float32Array(Math.max(0, ledCount));
  nextBuffer.set(state.buffer.subarray(0, Math.min(state.buffer.length, ledCount)));

  return {
    buffer: nextBuffer,
    lastTimeSeconds: state.lastTimeSeconds,
  };
}

// =============================================================================
// Context Factory
// =============================================================================

/**
 * Create a PatternContext from raw timing values.
 */
export function createPatternContext(
  beat: number,
  bpm: number,
  waveformHeight: number,
  pulseValue: number,
  timeSeconds: number,
  deltaTime: number,
  beatCount?: number
): PatternContext {
  const beatFloor = Math.floor(beat) % 4;
  const beatFrac = beat % 1;
  const beatDuration = 60 / Math.max(1, bpm);

  return {
    beat,
    beatCount: beatCount ?? Math.floor(beat),
    beatFloor,
    beatFrac,
    bpm,
    beatDuration,
    waveformHeight,
    pulseValue,
    timeSeconds,
    deltaTime,
  };
}

/**
 * Create an LedContext from PatternContext and LED info.
 */
export function createLedContext(
  ctx: PatternContext,
  ledIndex: number,
  ledCount: number
): LedContext {
  const t = ledCount > 1 ? ledIndex / (ledCount - 1) : 0.5;

  return {
    ...ctx,
    ledIndex,
    ledCount,
    t,
  };
}

/**
 * Create a StripContext from PatternContext and strip info.
 */
export function createStripContext(
  ctx: PatternContext,
  stripId: string,
  ledCount: number
): StripContext {
  return {
    ...ctx,
    stripId,
    ledCount,
  };
}

// =============================================================================
// Output Helpers
// =============================================================================

import type { LedOutput } from '../../effects/effectTypes';

/**
 * Create an LedOutput with given color and alpha.
 */
export function ledOutput(tint: number, alpha: number): LedOutput {
  return { tint, alpha };
}

/**
 * Create a black (off) LED output.
 */
export function ledOff(): LedOutput {
  return { tint: 0x000000, alpha: 0 };
}

/**
 * Clamp a value to [0, 1] range.
 */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
