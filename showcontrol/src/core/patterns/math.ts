/**
 * Pattern Math Utilities
 *
 * Shared mathematical functions for pattern computation.
 * All functions are pure with no side effects.
 */

// =============================================================================
// Color Conversion
// =============================================================================

/**
 * RGB color as a tuple [r, g, b] with values 0-255.
 */
export type RGBTuple = [number, number, number];

/**
 * HSV color as a tuple [h, s, v] with values 0-1.
 */
export type HSVTuple = [number, number, number];

/**
 * Convert 24-bit RGB hex to RGB tuple.
 */
export function hexToRgb(hex: number): RGBTuple {
  return [
    (hex >> 16) & 0xff,
    (hex >> 8) & 0xff,
    hex & 0xff,
  ];
}

/**
 * Convert RGB tuple to 24-bit RGB hex.
 */
export function rgbToHex(r: number, g: number, b: number): number {
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

/**
 * Convert RGB (0-255) to HSV (0-1).
 */
export function rgbToHsv(r: number, g: number, b: number): HSVTuple {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h: number;
  if (delta === 0) {
    h = 0;
  } else if (max === rn) {
    h = ((gn - bn) / delta) % 6;
  } else if (max === gn) {
    h = (bn - rn) / delta + 2;
  } else {
    h = (rn - gn) / delta + 4;
  }

  h = ((h / 6) + 1) % 1;
  const s = max === 0 ? 0 : delta / max;

  return [h, s, max];
}

/**
 * Convert HSV (0-1) to RGB (0-255).
 */
export function hsvToRgb(h: number, s: number, v: number): RGBTuple {
  const hn = ((h % 1) + 1) % 1;
  const c = v * s;
  const x = c * (1 - Math.abs((hn * 6) % 2 - 1));
  const m = v - c;

  let r1: number, g1: number, b1: number;
  const sector = Math.floor(hn * 6);

  switch (sector) {
    case 0:
      [r1, g1, b1] = [c, x, 0];
      break;
    case 1:
      [r1, g1, b1] = [x, c, 0];
      break;
    case 2:
      [r1, g1, b1] = [0, c, x];
      break;
    case 3:
      [r1, g1, b1] = [0, x, c];
      break;
    case 4:
      [r1, g1, b1] = [x, 0, c];
      break;
    default:
      [r1, g1, b1] = [c, 0, x];
      break;
  }

  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

/**
 * Convert hex color to HSV.
 */
export function hexToHsv(hex: number): HSVTuple {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHsv(r, g, b);
}

/**
 * Convert HSV to hex color.
 */
export function hsvToHex(h: number, s: number, v: number): number {
  const [r, g, b] = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

/**
 * Scale RGB color by a factor (0-1).
 */
export function scaleRgb(r: number, g: number, b: number, scale: number): RGBTuple {
  const s = Math.min(1, Math.max(0, scale));
  return [
    Math.round(r * s),
    Math.round(g * s),
    Math.round(b * s),
  ];
}

/**
 * Scale hex color by a factor (0-1).
 */
export function scaleHex(hex: number, scale: number): number {
  const [r, g, b] = hexToRgb(hex);
  const [sr, sg, sb] = scaleRgb(r, g, b, scale);
  return rgbToHex(sr, sg, sb);
}

/**
 * Get complementary hue (180 degrees offset).
 */
export function complementaryHue(h: number): number {
  return (h + 0.5) % 1;
}

/**
 * Blend two colors by a factor (0 = colorA, 1 = colorB).
 */
export function blendHex(colorA: number, colorB: number, factor: number): number {
  const [r1, g1, b1] = hexToRgb(colorA);
  const [r2, g2, b2] = hexToRgb(colorB);
  const f = Math.min(1, Math.max(0, factor));
  const fi = 1 - f;

  return rgbToHex(
    Math.round(r1 * fi + r2 * f),
    Math.round(g1 * fi + g2 * f),
    Math.round(b1 * fi + b2 * f)
  );
}

// =============================================================================
// Wave Functions
// =============================================================================

/**
 * Sawtooth wave (0 to 1, repeating).
 */
export function sawtooth(phase: number): number {
  return ((phase % 1) + 1) % 1;
}

/**
 * Triangle wave (0 to 1 to 0, repeating).
 */
export function triangle(phase: number): number {
  const p = sawtooth(phase);
  return p < 0.5 ? p * 2 : 2 - p * 2;
}

/**
 * Sine wave normalized to 0-1 range.
 * Phase 0 = 0.5, Phase 0.25 = 1, Phase 0.5 = 0.5, Phase 0.75 = 0
 */
export function sineNormalized(phase: number): number {
  return (Math.sin(phase * Math.PI * 2) + 1) / 2;
}

/**
 * Sine wave with peak at phase 0.
 * Useful for beat-aligned effects.
 */
export function sineFromPeak(phase: number): number {
  return (Math.sin((phase - 0.25) * Math.PI * 2) + 1) / 2;
}

/**
 * Square wave (duty cycle).
 * Returns 1 if phase < duty, else 0.
 */
export function square(phase: number, duty: number = 0.5): number {
  return sawtooth(phase) < duty ? 1 : 0;
}

// =============================================================================
// Distance Functions
// =============================================================================

/**
 * Wrapped distance between two points on a 0-1 loop.
 * Returns the shorter path distance (0 to 0.5).
 */
export function wrappedDistance(a: number, b: number): number {
  const raw = Math.abs(a - b);
  return Math.min(raw, 1 - raw);
}

/**
 * Gaussian falloff centered at 0.
 * sigma controls the width (standard deviation).
 * Returns 1 when sigma <= 0 and distance === 0, else 0 (degenerate point).
 */
export function gaussian(distance: number, sigma: number): number {
  if (sigma <= 0) return distance === 0 ? 1 : 0;
  return Math.exp(-(distance * distance) / (2 * sigma * sigma));
}

/**
 * Gaussian falloff with wrapped distance.
 */
export function gaussianWrapped(a: number, b: number, sigma: number): number {
  const dist = wrappedDistance(a, b);
  return gaussian(dist, sigma);
}

/**
 * Linear falloff from 1 at distance 0 to 0 at distance >= range.
 */
export function linearFalloff(distance: number, range: number): number {
  if (range <= 0) return distance === 0 ? 1 : 0;
  return Math.max(0, 1 - distance / range);
}

// =============================================================================
// Decay Functions
// =============================================================================

/**
 * Exponential decay factor.
 *
 * @param elapsed - Time elapsed in same units as timeConstant
 * @param timeConstant - Decay time constant
 * @returns Decay factor (1 at t=0, approaches 0)
 */
export function exponentialDecay(elapsed: number, timeConstant: number): number {
  if (timeConstant <= 0) return 0;
  return Math.exp(-elapsed / timeConstant);
}

/**
 * Exponential decay with millisecond time constant.
 *
 * @param elapsedMs - Time elapsed in milliseconds
 * @param decayMs - Decay time constant in milliseconds
 */
export function exponentialDecayMs(elapsedMs: number, decayMs: number): number {
  return exponentialDecay(elapsedMs, decayMs);
}

/**
 * Compute decay factor for a frame update.
 *
 * @param deltaTimeSeconds - Frame delta time in seconds
 * @param decayMs - Decay time constant in milliseconds
 */
export function frameDecay(deltaTimeSeconds: number, decayMs: number): number {
  return exponentialDecayMs(deltaTimeSeconds * 1000, decayMs);
}

// =============================================================================
// Interpolation
// =============================================================================

/**
 * Linear interpolation between a and b.
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Inverse linear interpolation (find t given value).
 */
export function inverseLerp(a: number, b: number, value: number): number {
  if (a === b) return 0;
  return (value - a) / (b - a);
}

/**
 * Remap value from one range to another.
 */
export function remap(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number
): number {
  const t = inverseLerp(inMin, inMax, value);
  return lerp(outMin, outMax, t);
}

/**
 * Smoothstep interpolation (smooth ease in/out).
 */
export function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// =============================================================================
// Clamping
// =============================================================================

/**
 * Clamp value to [0, 1] range.
 */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Clamp value to [min, max] range.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// =============================================================================
// Random (Seedable)
// =============================================================================

/**
 * Simple seedable pseudo-random number generator (Mulberry32).
 * Returns a function that generates values in [0, 1).
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a deterministic random index for sparkle effects.
 * Given the same inputs, always returns the same "random" index.
 */
export function deterministicIndex(seed: number, frame: number, sparkleIndex: number, ledCount: number): number {
  const rng = createRng(seed + frame * 1000 + sparkleIndex);
  return Math.floor(rng() * ledCount);
}
