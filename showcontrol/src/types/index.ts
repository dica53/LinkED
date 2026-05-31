export interface Vec2 {
  x: number;
  y: number;
}

export const STRIP_EFFECT_TYPES = [
  'solid',
  'beatPulse',
  'energyBrightness',
  'dotChase',
  'scannerTrail',
  'sparkle',
  'wipe',
  'breathe',
  'strobePulse',
  'comet',
  'fillDrain',
  'marquee',
  'pingPong',
  'splitExpand',
  'gradientShift',
  'segmentStrobe',
  'heartbeat',
  'pixelBlocksChase',
  'pixelBlocksPulse',
  'pixelBlocksPingPong',
] as const;

export type EffectType = typeof STRIP_EFFECT_TYPES[number];

export interface EffectConfig {
  type: EffectType;
  color: number;
  decayMs?: number | undefined;
  minBrightness?: number | undefined;
  maxBrightness?: number | undefined;
  speed?: number | undefined;
  intensity?: number | undefined;
  reverse?: boolean | undefined;
  segmentSize?: number | undefined;
  spacerSize?: number | undefined;
  travelSize?: number | undefined;
  fadeType?: 'sharp' | 'smooth' | undefined;
}

/**
 * Fixture types - extensible for different fixture kinds
 */
export type FixtureType = 'strip';

/**
 * A Strip is a line of LEDs defined by start and end points.
 * This is the primary fixture type for LED strips.
 */
export interface Strip {
  id: string;
  name?: string | undefined;
  type: FixtureType;
  start: Vec2;
  end: Vec2;
  ledCount: number;
  ledSize: number;
  effect: EffectConfig;
  /** Whether the fixture outputs light by default (when no scene is active) */
  enabled: boolean;
}

/**
 * Fixture is an alias for Strip - the base addressable lighting unit.
 * This naming aligns with industry show control terminology.
 * Future fixture types (point, matrix) will extend this concept.
 */
export type Fixture = Strip;

export interface FeatureState {
  beat: number;
  bpm: number;
  originalBpm: number;
  waveformHeight: number;
  trackTitle: string;
  trackArtist: string;
}

export interface WaveformData {
  heights: number[];
  position: number;
}

export type EditorMode = 'select' | 'add';

export type WsStatus = 'disconnected' | 'connecting' | 'connected';

/**
 * For new BPM pattern implementations, import types from:
 * '@/effects/effectTypes'
 *
 * The effectTypes module provides:
 * - AllowedSpeed: Speed multiplier literal type (0.25 | 0.5 | 1 | 2 | 4)
 * - WithSpeed, WithIntensity, WithBrightnessRange, WithDecay: Composable config mixins
 * - Per-pattern config interfaces (DotChaseEffectConfig, etc.)
 * - EffectConfig discriminated union
 * - Factory helpers (createDotChaseConfig, etc.)
 * - Type guards (hasSpeed, hasBrightnessRange, etc.)
 */
