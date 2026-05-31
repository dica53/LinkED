/**
 * Pattern Adapter
 *
 * Utilities for building PatternContext / LedContext / StripContext
 * from store state (FeatureState + pulseValue + timeSeconds).
 *
 * Core signature used throughout the codebase:
 *   (config, ledContext) => LedOutput
 */

import type { FeatureState } from '../../types';
import type { PatternContext, LedContext, TrailState, StripContext } from './types';
import { createPatternContext, createLedContext, createStripContext } from './types';

/**
 * Create a PatternContext from FeatureState and legacy parameters.
 */
export function legacyToPatternContext(
  features: FeatureState,
  pulseValue: number,
  timeSeconds: number,
  deltaTime: number = 0
): PatternContext {
  return createPatternContext(
    features.beat,
    features.bpm,
    features.waveformHeight,
    pulseValue,
    timeSeconds,
    deltaTime
  );
}

/**
 * Create an LedContext from legacy parameters.
 */
export function legacyToLedContext(
  features: FeatureState,
  pulseValue: number,
  ledIndex: number,
  ledCount: number,
  timeSeconds: number,
  deltaTime: number = 0
): LedContext {
  const patternCtx = legacyToPatternContext(features, pulseValue, timeSeconds, deltaTime);
  return createLedContext(patternCtx, ledIndex, ledCount);
}

/**
 * State manager for stateful patterns.
 * Maintains trail state per strip ID.
 */
export class StatefulPatternManager {
  private trailStates = new Map<string, TrailState>();
  private lastTimeSeconds = 0;

  /**
   * Get or create trail state for a strip.
   */
  getTrailState(stripId: string, ledCount: number): TrailState {
    let state = this.trailStates.get(stripId);

    if (!state) {
      state = {
        buffer: new Float32Array(ledCount),
        lastTimeSeconds: 0,
      };
      this.trailStates.set(stripId, state);
    }

    // Resize if needed
    if (state.buffer.length !== ledCount) {
      const nextBuffer = new Float32Array(ledCount);
      nextBuffer.set(state.buffer.subarray(0, Math.min(state.buffer.length, ledCount)));
      state = { ...state, buffer: nextBuffer };
      this.trailStates.set(stripId, state);
    }

    return state;
  }

  /**
   * Update trail state for a strip.
   */
  setTrailState(stripId: string, state: TrailState): void {
    this.trailStates.set(stripId, state);
  }

  /**
   * Get delta time since last update.
   */
  getDeltaTime(timeSeconds: number): number {
    const dt = timeSeconds - this.lastTimeSeconds;
    this.lastTimeSeconds = timeSeconds;
    return Math.max(0, dt);
  }

  /**
   * Create strip context for stateful pattern preparation.
   */
  createStripContext(
    stripId: string,
    features: FeatureState,
    pulseValue: number,
    ledCount: number,
    timeSeconds: number
  ): StripContext {
    const deltaTime = this.getDeltaTime(timeSeconds);
    const patternCtx = legacyToPatternContext(features, pulseValue, timeSeconds, deltaTime);
    return createStripContext(patternCtx, stripId, ledCount);
  }

  /**
   * Clear all state (e.g., when switching effects).
   */
  clear(): void {
    this.trailStates.clear();
    this.lastTimeSeconds = 0;
  }

  /**
   * Clear state for a specific strip.
   */
  clearStrip(stripId: string): void {
    this.trailStates.delete(stripId);
  }
}

/**
 * Global pattern manager instance.
 * Use this for managing stateful pattern state across the application.
 */
export const patternManager = new StatefulPatternManager();
