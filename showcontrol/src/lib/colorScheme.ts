import { hexColorToNumber, normalizeHexColor } from './color';

export interface ColorSchemeSwatch {
  id: string;
  name: string;
  hex: string;
}

export const MAX_COLOR_SCHEME_COLORS = 24;
export const MAX_COLOR_SCHEME_NAME_LENGTH = 40;

const DEFAULT_COLOR_SCHEME_SEED: readonly ColorSchemeSwatch[] = [
  { id: 'cyan', name: 'Cyan', hex: '#00c8ff' },
  { id: 'red', name: 'Red', hex: '#ff6b6b' },
  { id: 'teal', name: 'Teal', hex: '#4ecdc4' },
  { id: 'yellow', name: 'Yellow', hex: '#ffe66d' },
  { id: 'mint', name: 'Mint', hex: '#95e1d3' },
  { id: 'coral', name: 'Coral', hex: '#f38181' },
  { id: 'lavender', name: 'Lavender', hex: '#aa96da' },
  { id: 'pink', name: 'Pink', hex: '#fcbad3' },
  { id: 'purple', name: 'Purple', hex: '#6c5ce7' },
  { id: 'green', name: 'Green', hex: '#00b894' },
  { id: 'gold', name: 'Gold', hex: '#fdcb6e' },
  { id: 'orange', name: 'Orange', hex: '#e17055' },
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizeColorSchemeName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, MAX_COLOR_SCHEME_NAME_LENGTH) : fallback;
}

function newColorSchemeId(): string {
  return `color_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getDefaultColorScheme(): ColorSchemeSwatch[] {
  return DEFAULT_COLOR_SCHEME_SEED.map((color) => ({ ...color }));
}

export const DEFAULT_COLOR_SCHEME = getDefaultColorScheme();

export function createColorSchemeSwatch(seed?: Partial<ColorSchemeSwatch>): ColorSchemeSwatch {
  return {
    id: typeof seed?.id === 'string' && seed.id.trim().length > 0 ? seed.id.trim() : newColorSchemeId(),
    name: normalizeColorSchemeName(seed?.name, 'Color'),
    hex: normalizeHexColor(seed?.hex ?? '#ffffff'),
  };
}

export function normalizeColorScheme(value: unknown): ColorSchemeSwatch[] {
  if (!Array.isArray(value) || value.length === 0) {
    return getDefaultColorScheme();
  }

  const normalized: ColorSchemeSwatch[] = [];
  const seenIds = new Set<string>();

  for (const [index, rawColor] of value.entries()) {
    if (normalized.length >= MAX_COLOR_SCHEME_COLORS) break;
    if (!isRecord(rawColor)) continue;

    const fallbackName = `Color ${index + 1}`;
    const rawId = typeof rawColor.id === 'string' ? rawColor.id.trim() : '';
    const nextId = rawId.length > 0 && !seenIds.has(rawId) ? rawId : newColorSchemeId();

    seenIds.add(nextId);
    normalized.push({
      id: nextId,
      name: normalizeColorSchemeName(rawColor.name, fallbackName),
      hex: normalizeHexColor(typeof rawColor.hex === 'string' ? rawColor.hex : '#ffffff'),
    });
  }

  return normalized.length > 0 ? normalized : getDefaultColorScheme();
}

export function getColorSchemeNumberPalette(colors: ColorSchemeSwatch[]): number[] {
  return colors
    .map((color) => hexColorToNumber(color.hex))
    .filter((color): color is number => color !== null);
}
