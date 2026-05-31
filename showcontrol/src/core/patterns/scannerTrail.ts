/**
 * Scanner Trail Pattern
 *
 * A "Cylon" / Knight Rider scanner. A bright head bounces back and forth
 * using a triangle wave, leaving an exponentially decaying trail.
 * One full bounce cycle (out and back) per beat at speed=1.
 *
 * This is a STATEFUL pattern - requires external state management.
 */

import type { ScannerTrailEffectConfig } from '../../effects/effectTypes';
import type { LedContext, LedOutput, StripContext, TrailState } from './types';
import { ledOutput, clamp01, createTrailState, resizeTrailState } from './types';
import { clampToAllowedSpeed, EFFECT_DEFAULTS } from '../../effects/effectTypes';
import { triangle, frameDecay } from './math';

/** Default decay time in milliseconds */
const DEFAULT_DECAY_MS = 150;

/** Default speed in cycles/beat (0.5 = one full bounce per 2 beats) */
const DEFAULT_SPEED = 0.5;

/**
 * Compute scanner head position (0-1) using triangle wave.
 *
 * Speed is in cycles/beat: at speed=1 the scanner completes one full
 * bounce cycle (out and back) per beat.  Uses `beat * speed` so the
 * movement is always locked to the BPM regardless of wall-clock time.
 */
export function computeScannerPosition(beat: number, speed: number): number {
  const clampedSpeed = clampToAllowedSpeed(speed);
  return triangle(beat * clampedSpeed);
}

/**
 * Prepare scanner trail state for a new frame.
 * This applies decay to the buffer and stamps the head position.
 *
 * @param config - Effect configuration
 * @param ctx - Strip context
 * @param state - Previous trail state
 * @returns Updated trail state
 */
export function prepareScannerTrail(
  config: ScannerTrailEffectConfig,
  ctx: StripContext,
  state: TrailState
): TrailState {
  const ledCount = ctx.ledCount;

  if (ledCount <= 0) {
    return state;
  }

  // Resize buffer if needed
  const currentState = resizeTrailState(state, ledCount);

  const decayMs = Math.max(1, config.decayMs ?? DEFAULT_DECAY_MS);
  const speed = config.speed ?? DEFAULT_SPEED;
  const intensity = clamp01(config.intensity ?? EFFECT_DEFAULTS.intensity);

  // Create new buffer (immutable pattern)
  const nextBuffer = new Float32Array(currentState.buffer);

  // Apply decay
  if (currentState.lastTimeSeconds > 0) {
    const dt = Math.max(0, ctx.timeSeconds - currentState.lastTimeSeconds);
    if (dt > 0) {
      const decay = frameDecay(dt, decayMs);
      for (let i = 0; i < nextBuffer.length; i++) {
        const value = nextBuffer[i] ?? 0;
        nextBuffer[i] = value * decay;
      }
    }
  }

  // Compute head position — beat-based (cycles/beat)
  const basePosition = computeScannerPosition(ctx.beat, speed);
  const position = config.reverse ? 1 - basePosition : basePosition;
  const maxIndex = ledCount - 1;
  const headPos = maxIndex * position;

  // Stamp head position with sub-pixel interpolation
  if (ledCount === 1) {
    const currentValue = nextBuffer[0] ?? 0;
    nextBuffer[0] = Math.max(currentValue, intensity);
  } else {
    const baseIndex = Math.floor(headPos);
    const nextIndex = Math.min(maxIndex, baseIndex + 1);
    const fraction = headPos - baseIndex;

    const leftValue = intensity * (1 - fraction);
    const rightValue = intensity * fraction;

    const baseValue = nextBuffer[baseIndex] ?? 0;
    const nextValue = nextBuffer[nextIndex] ?? 0;

    nextBuffer[baseIndex] = Math.max(baseValue, leftValue);
    nextBuffer[nextIndex] = Math.max(nextValue, rightValue);
  }

  return {
    buffer: nextBuffer,
    lastTimeSeconds: ctx.timeSeconds,
  };
}

/**
 * Compute scanner trail output for a single LED.
 * Reads from the pre-computed trail state buffer.
 *
 * @param config - Effect configuration
 * @param ctx - LED context
 * @param state - Trail state (must have been prepared this frame)
 */
export function scannerTrailPattern(
  config: ScannerTrailEffectConfig,
  ctx: LedContext,
  state: TrailState
): LedOutput {
  const bufferValue = state.buffer[ctx.ledIndex] ?? 0;
  const alpha = clamp01(bufferValue);

  return ledOutput(config.color, alpha);
}

/**
 * Create initial scanner trail state.
 */
export function createScannerTrailState(ledCount: number): TrailState {
  return createTrailState(ledCount);
}

/**
 * Combined prepare + compute for simpler usage.
 * Note: This should only be called once per LED per frame.
 * For proper usage, call prepareScannerTrail once per strip,
 * then scannerTrailPattern for each LED.
 */
export function scannerTrailFull(
  config: ScannerTrailEffectConfig,
  ctx: LedContext,
  state: TrailState
): { output: LedOutput; nextState: TrailState } {
  // This is for convenience but not optimal - prefer separate prepare/compute
  const stripCtx: StripContext = {
    ...ctx,
    stripId: 'default',
    ledCount: ctx.ledCount,
  };

  const nextState = prepareScannerTrail(config, stripCtx, state);
  const output = scannerTrailPattern(config, ctx, nextState);

  return { output, nextState };
}
