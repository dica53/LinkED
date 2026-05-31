/**
 * Sparkle Pattern
 *
 * Random LEDs flash with beat-synced density.
 * More sparks near beat onset, fewer between beats.
 * Each spark decays exponentially over time.
 *
 * This is a STATEFUL pattern - requires external state management.
 */

import type { SparkleEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, StripContext, TrailState } from './types';
import { ledOutput, clamp01, createTrailState, resizeTrailState } from './types';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { frameDecay, createRng } from './math';

/** Default decay time in milliseconds (fast sparkle fade) */
const DEFAULT_DECAY_MS = 80;

/** Base number of sparks per beat at speed=1 */
const BASE_SPARKS_PER_BEAT = 8;

/**
 * Extended state for sparkle pattern.
 * Tracks the last beat count to detect new beats.
 */
export interface SparkleState extends TrailState {
  /** Last beat count for detecting beat transitions */
  readonly lastBeatCount: number;
}

/**
 * Create initial sparkle state.
 */
export function createSparkleState(ledCount: number): SparkleState {
  return {
    ...createTrailState(ledCount),
    lastBeatCount: -1,
  };
}

/**
 * Resize sparkle state buffer if LED count changed.
 */
function resizeSparkleState(state: SparkleState, ledCount: number): SparkleState {
  const resized = resizeTrailState(state, ledCount);
  if (resized === state) {
    return state;
  }
  return {
    ...resized,
    lastBeatCount: state.lastBeatCount,
  };
}

/**
 * Compute how many sparks to generate based on beat fraction.
 * More sparks at the start of each beat, fewer as it progresses.
 */
function computeSparkCount(
  beat: number,
  speed: number,
  ledCount: number
): number {
  const phase = ((beat * speed) % 1 + 1) % 1;

  // Dense near cycle onset, sparse between bursts.
  const densityFactor = Math.exp(-phase * 9.0);
  const speedDensity = Math.sqrt(speed);

  // Scale base count by speed and LED count
  const baseCount = BASE_SPARKS_PER_BEAT * speedDensity * Math.sqrt(ledCount / 30);

  // Probability-based count (using density as probability per spark slot)
  return Math.floor(baseCount * densityFactor);
}

/**
 * Prepare sparkle state for a new frame.
 * Applies decay to existing sparks and generates new ones.
 *
 * @param config - Effect configuration
 * @param ctx - Strip context
 * @param state - Previous sparkle state
 * @returns Updated sparkle state
 */
export function prepareSparkle(
  config: SparkleEffectConfig,
  ctx: StripContext,
  state: SparkleState
): SparkleState {
  const ledCount = ctx.ledCount;

  if (ledCount <= 0) {
    return state;
  }

  // Resize buffer if needed
  const currentState = resizeSparkleState(state, ledCount);

  const decayMs = Math.max(1, config.decayMs ?? DEFAULT_DECAY_MS);
  const speed = clampToAllowedSpeed(config.speed ?? EFFECT_DEFAULTS.speed);
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);

  // Create new buffer (immutable pattern)
  const nextBuffer = new Float32Array(currentState.buffer);

  // Apply decay to existing sparks
  if (currentState.lastTimeSeconds > 0) {
    const dt = Math.max(0, ctx.timeSeconds - currentState.lastTimeSeconds);
    if (dt > 0) {
      const decay = frameDecay(dt, decayMs);
      for (let i = 0; i < nextBuffer.length; i++) {
        const current = nextBuffer[i];
        if (current !== undefined) {
          nextBuffer[i] = current * decay;
        }
      }
    }
  }

  // Generate new sparks based on beat fraction
  const sparkCount = computeSparkCount(ctx.beat, speed, ledCount);

  if (sparkCount > 0) {
    // Use beat count and frame time for deterministic but varying randomness
    const seed = Math.floor(ctx.beatCount * 1000 + ctx.timeSeconds * 60);
    const rng = createRng(seed);

    for (let i = 0; i < sparkCount; i++) {
      const ledIndex = Math.floor(rng() * ledCount);
      // Only spark if this LED isn't already bright
      const current = nextBuffer[ledIndex] ?? 0;
      if (current < intensity * 0.5) {
        nextBuffer[ledIndex] = intensity;
      }
    }
  }

  return {
    buffer: nextBuffer,
    lastTimeSeconds: ctx.timeSeconds,
    lastBeatCount: ctx.beatCount,
  };
}

/**
 * Compute sparkle output for a single LED.
 * Reads from the pre-computed sparkle state buffer.
 *
 * @param config - Effect configuration
 * @param ctx - LED context
 * @param state - Sparkle state (must have been prepared this frame)
 */
export function sparklePattern(
  config: SparkleEffectConfig,
  ctx: LedContext,
  state: SparkleState
): LedOutput {
  const bufferValue = state.buffer[ctx.ledIndex] ?? 0;
  const alpha = clamp01(bufferValue);

  return ledOutput(config.color, alpha);
}

/**
 * Combined prepare + compute for simpler usage.
 * Note: For optimal performance, call prepareSparkle once per strip,
 * then sparklePattern for each LED.
 */
export function sparkleFull(
  config: SparkleEffectConfig,
  ctx: LedContext,
  state: SparkleState
): { output: LedOutput; nextState: SparkleState } {
  const stripCtx: StripContext = {
    ...ctx,
    stripId: 'default',
    ledCount: ctx.ledCount,
  };

  const nextState = prepareSparkle(config, stripCtx, state);
  const output = sparklePattern(config, ctx, nextState);

  return { output, nextState };
}
