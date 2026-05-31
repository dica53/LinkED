import type { EffectUIConfig } from '@/ui/effectControlConfig';
import type { ColorOrderId, PatternId } from '@/stores/wledControlStore';
import randomPatternIds from '../../../../shared/wledRandomPatternIds.json';

export interface WledPatternOption {
  id: PatternId;
  name: string;
  details: string;
  uiConfig: EffectUIConfig;
}

export interface WledColorOrderOption {
  id: ColorOrderId;
  name: string;
}

const DEFAULT_WLED_PATTERN_UI_CONFIG: EffectUIConfig = {
  showSpeed: false,
  showIntensity: false,
  showDecay: false,
  showBrightnessRange: true,
};

export const WLED_PATTERN_OPTIONS: readonly WledPatternOption[] = [
  {
    id: 'solid',
    name: 'Solid',
    details: 'Displays one solid color across the whole strip with adjustable intensity.',
    uiConfig: { showSpeed: false, showIntensity: true, showDecay: false, showBrightnessRange: false },
  },
  {
    id: 'alternating',
    name: 'Alternating',
    details: 'Alternates odd and even LEDs on beat for a classic pulse stripe look.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showSegmentSize: true },
  },
  {
    id: 'colorWave',
    name: 'Color Wave',
    details: 'Sweeps hue across the strip with a moving gradient tied to tempo.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'strobePulse',
    name: 'Strobe Pulse',
    details: 'Beat-synced flash. Sharp mode: hard duty-cycle strobe. Smooth mode: exponential decay with beat accents.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showFadeType: true },
  },
  {
    id: 'colorBlocks',
    name: 'Color Blocks',
    details: 'Divides the strip into rotating color sections with per-beat movement.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'dotChase',
    name: 'Dot Chase',
    details: 'Single bright dot chases around the strip with a soft trailing falloff.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'sparkle',
    name: 'Sparkle',
    details: 'Random twinkles burst near each beat then thin out between beats.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false },
  },
  {
    id: 'pingPong',
    name: 'Ping Pong (Dual Dot)',
    details: 'Two mirrored dots travel back and forth between strip ends.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false },
  },
  {
    id: 'wipe',
    name: 'Wipe',
    details: 'Fills from one side to the other repeatedly in sync with motion speed.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'breathe',
    name: 'Breathe',
    details: 'Smooth full-strip inhale/exhale brightness cycle.',
    uiConfig: { showSpeed: true, showIntensity: false, showDecay: false, showBrightnessRange: true },
  },
  {
    id: 'comet',
    name: 'Comet',
    details: 'Bright moving head with an exponential fading tail.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'fillDrain',
    name: 'Fill-Drain',
    details: 'Expands LED coverage then contracts for a breathing bar effect.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'marquee',
    name: 'Marquee',
    details: 'Short moving bulb clusters like a rotating marquee chase.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'splitExpand',
    name: 'Split Expand',
    details: 'Radiates out from center and collapses back inward.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'gradientShift',
    name: 'Gradient Shift',
    details: 'Shifts a two-color gradient midpoint back and forth over time.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'segmentStrobe',
    name: 'Segment Strobe',
    details: 'Strobes one segment at a time in rotating order.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true },
  },
  {
    id: 'heartbeat',
    name: 'Heartbeat',
    details: 'Double-pulse lub-dub envelope synced to each beat.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: true },
  },
  {
    id: 'pixelBlocksChase',
    name: 'Pixel Blocks Chase',
    details: 'Repeating lit pixel blocks flow down the strip and wrap back through the beginning.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showReverse: true, showSegmentSize: true, showSpacerSize: true },
  },
  {
    id: 'pixelBlocksPulse',
    name: 'Pixel Blocks Pulse',
    details: 'Stationary pixel blocks that pulse in and out. Choose sharp (strobe) or smooth (sine) fade type.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showSegmentSize: true, showSpacerSize: true, showFadeType: true },
  },
  {
    id: 'pixelBlocksPingPong',
    name: 'Pixel Blocks Ping Pong',
    details: 'Repeating lit pixel blocks slide forward and backward by a configurable travel distance.',
    uiConfig: { showSpeed: true, showIntensity: true, showDecay: false, showBrightnessRange: false, showSegmentSize: true, showSpacerSize: true, showTravelSize: true },
  },
];

const WLED_PATTERN_ID_SET: ReadonlySet<string> = new Set(WLED_PATTERN_OPTIONS.map((option) => option.id));

export const WLED_COLOR_ORDER_OPTIONS: readonly WledColorOrderOption[] = [
  { id: 'rgb', name: 'RGB' },
  { id: 'rbg', name: 'RBG' },
  { id: 'grb', name: 'GRB' },
  { id: 'gbr', name: 'GBR' },
  { id: 'brg', name: 'BRG' },
  { id: 'bgr', name: 'BGR' },
];

const WLED_PATTERN_UI_CONFIG_BY_ID: Record<PatternId, EffectUIConfig> = WLED_PATTERN_OPTIONS.reduce(
  (acc, option) => {
    acc[option.id] = option.uiConfig;
    return acc;
  },
  {} as Record<PatternId, EffectUIConfig>,
);

const WLED_PATTERN_OPTION_BY_ID: Record<PatternId, WledPatternOption> = WLED_PATTERN_OPTIONS.reduce(
  (acc, option) => {
    acc[option.id] = option;
    return acc;
  },
  {} as Record<PatternId, WledPatternOption>,
);

export const WLED_RANDOM_PATTERN_IDS: readonly PatternId[] = randomPatternIds.map((patternId) => {
  if (!isWledPatternId(patternId)) {
    throw new Error(`Unknown random WLED pattern id: ${patternId}`);
  }
  return patternId;
});

export const WLED_RANDOM_PATTERN_OPTIONS: readonly WledPatternOption[] = WLED_RANDOM_PATTERN_IDS.map(
  (patternId) => WLED_PATTERN_OPTION_BY_ID[patternId],
);

export function getWledPatternUIConfig(patternId: PatternId): EffectUIConfig {
  return WLED_PATTERN_UI_CONFIG_BY_ID[patternId] ?? DEFAULT_WLED_PATTERN_UI_CONFIG;
}

export function getWledPatternOption(patternId: PatternId): WledPatternOption | null {
  return WLED_PATTERN_OPTION_BY_ID[patternId] ?? null;
}

export function isWledPatternId(value: string): value is PatternId {
  return WLED_PATTERN_ID_SET.has(value);
}
