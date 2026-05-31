import type { EffectType } from '../types';

export interface EffectUIConfig {
  showSpeed: boolean;
  showIntensity: boolean;
  showDecay: boolean;
  showBrightnessRange: boolean;
  decayLabel?: string;
  showReverse?: boolean;
  showSegmentSize?: boolean;
  showSpacerSize?: boolean;
  showTravelSize?: boolean;
  showFadeType?: boolean;
}

const DEFAULT_EFFECT_UI_CONFIG: EffectUIConfig = {
  showSpeed: false,
  showIntensity: false,
  showDecay: false,
  showBrightnessRange: true,
  showReverse: false,
};

const EFFECT_UI_CONFIG_BY_TYPE: Record<string, EffectUIConfig> = {
  alternating: { showSpeed: false, showIntensity: false, showDecay: false, showBrightnessRange: false, showSegmentSize: true },
  strobePulse: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showFadeType: true },
  colorBlocks: { showSpeed: false, showIntensity: false, showDecay: false, showBrightnessRange: false },
  solid: { showSpeed: false, showIntensity: false, showDecay: false, showBrightnessRange: true },
  beatPulse: { showSpeed: true, showIntensity: false, showDecay: true, showBrightnessRange: true },
  energyBrightness: { showSpeed: false, showIntensity: false, showDecay: false, showBrightnessRange: true },
  dotChase: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  scannerTrail: {
    showSpeed: true,
    showIntensity: true,
    showDecay: true,
    showBrightnessRange: false,
    showReverse: true,
    decayLabel: 'Trail Decay',
  },
  wipe: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  breathe: { showSpeed: true, showIntensity: false, showDecay: false, showBrightnessRange: true },
  comet: {
    showSpeed: true,
    showIntensity: true,
    showDecay: true,
    showBrightnessRange: false,
    showReverse: true,
    decayLabel: 'Tail Decay',
  },
  sparkle: {
    showSpeed: true,
    showIntensity: true,
    showDecay: true,
    showBrightnessRange: false,
    decayLabel: 'Spark Decay',
  },
  pingPong: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false },
  fillDrain: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  marquee: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  splitExpand: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  gradientShift: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  segmentStrobe: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  heartbeat: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: true },
  pixelBlocksChase: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true, showSegmentSize: true, showSpacerSize: true },
  pixelBlocksPulse: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showSegmentSize: true, showSpacerSize: true, showFadeType: true },
  pixelBlocksPingPong: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showSegmentSize: true, showSpacerSize: true, showTravelSize: true },
};

const EFFECT_DESCRIPTION_BY_TYPE: Record<EffectType, string> = {
  solid: 'Static color with no animation.',
  beatPulse: 'Whole strip flashes on each beat with a smooth decay.',
  energyBrightness: 'Brightness follows track energy for audio-reactive movement.',
  dotChase: 'A single bright dot moves down the strip.',
  scannerTrail: 'A scanner bounces back and forth with a fading trail.',
  sparkle: 'Random LEDs twinkle, densest near beat hits.',
  wipe: 'A wall of color sweeps across the strip each cycle.',
  breathe: 'Uniform sine-wave fade in and out across the strip.',
  strobePulse: 'Beat-synced flash. Sharp: duty-cycle square wave. Smooth: exponential decay with beat accents.',
  comet: 'A moving head with a one-direction fading tail.',
  fillDrain: 'The strip fills up, then drains back down in rhythm.',
  marquee: 'Stepped theater-chase groups march along the strip.',
  pingPong: 'Two dots travel opposite directions and cross each cycle.',
  splitExpand: 'Light expands outward from center, then contracts (reverse starts from both ends and converges on center).',
  gradientShift: 'A two-color gradient shifts its midpoint over time.',
  segmentStrobe: 'Only one strip segment flashes at a time, rotating each beat.',
  heartbeat: 'Double-pulse envelope that mimics a heartbeat (lub-dub).',
  pixelBlocksChase: 'Repeating groups of lit pixels flow down the strip and wrap back to the beginning.',
  pixelBlocksPulse: 'Stationary pixel blocks that pulse in and out. Choose sharp (strobe) or smooth (sine) fade.',
  pixelBlocksPingPong: 'Repeating pixel blocks slide forward and backward by a configurable travel distance.',
};

export function getEffectUIConfig(effectType: string): EffectUIConfig {
  return EFFECT_UI_CONFIG_BY_TYPE[effectType as EffectType] ?? DEFAULT_EFFECT_UI_CONFIG;
}

export function getEffectDescription(effectType: string): string {
  return EFFECT_DESCRIPTION_BY_TYPE[effectType as EffectType] ?? 'Pattern behavior description unavailable.';
}
