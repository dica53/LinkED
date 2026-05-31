export type RgbColor = [number, number, number];

const HEX_COLOR_PATTERN = /^#?([0-9a-f]{6})$/i;

function getNormalizedHexBody(value: string): string | null {
  const match = HEX_COLOR_PATTERN.exec(value.trim());
  return match?.[1]?.toLowerCase() ?? null;
}

export function clampColorChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function normalizeHexColor(value: string, fallback = '#ffffff'): string {
  const normalized = getNormalizedHexBody(value) ?? getNormalizedHexBody(fallback) ?? 'ffffff';
  return `#${normalized}`;
}

export function hexColorToRgb(value: string): RgbColor | null {
  const normalized = getNormalizedHexBody(value);
  if (!normalized) return null;

  const color = parseInt(normalized, 16);
  return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
}

export function rgbToHexColor(color: RgbColor): string {
  const [r, g, b] = color;
  return `#${clampColorChannel(r).toString(16).padStart(2, '0')}${clampColorChannel(g).toString(16).padStart(2, '0')}${clampColorChannel(b).toString(16).padStart(2, '0')}`;
}

export function hexColorToNumber(value: string): number | null {
  const normalized = getNormalizedHexBody(value);
  return normalized ? parseInt(normalized, 16) : null;
}

export function numberToHexColor(value: number): string {
  const normalized = Math.max(0, Math.min(0xffffff, Math.round(value)));
  return `#${normalized.toString(16).padStart(6, '0')}`;
}

export function rgbToNumberColor(color: RgbColor): number {
  const [r, g, b] = color;
  return (clampColorChannel(r) << 16) | (clampColorChannel(g) << 8) | clampColorChannel(b);
}

export function numberColorToRgb(value: number): RgbColor {
  const normalized = Math.max(0, Math.min(0xffffff, Math.round(value)));
  return [(normalized >> 16) & 0xff, (normalized >> 8) & 0xff, normalized & 0xff];
}
