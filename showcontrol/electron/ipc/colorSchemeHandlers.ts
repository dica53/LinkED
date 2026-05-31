import { ipcMain } from 'electron';
import { COLOR_SCHEME_KEY, getAppSetting, setAppSetting } from '../db/appSettingsStore';
import { COLOR_SCHEME_GET, COLOR_SCHEME_SET } from './channels';

interface ColorSchemeSwatch {
  id: string;
  name: string;
  hex: string;
}

const HEX_COLOR_PATTERN = /^#?([0-9a-f]{6})$/i;
const MAX_COLOR_SCHEME_COLORS = 24;
const MAX_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 40;

function assertString(value: unknown, name: string, maxLen: number): string {
  if (typeof value !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
  if (value.length > maxLen) {
    throw new TypeError(`${name} exceeds length limit`);
  }
  return value;
}

function normalizeHexColor(value: string, name: string): string {
  const match = HEX_COLOR_PATTERN.exec(value.trim());
  if (!match?.[1]) {
    throw new TypeError(`${name} must be a valid #RRGGBB color`);
  }
  return `#${match[1].toLowerCase()}`;
}

function assertColorScheme(raw: unknown): ColorSchemeSwatch[] {
  if (!Array.isArray(raw)) {
    throw new TypeError('color scheme must be an array');
  }
  if (raw.length === 0) {
    throw new TypeError('color scheme must contain at least one color');
  }
  if (raw.length > MAX_COLOR_SCHEME_COLORS) {
    throw new TypeError('color scheme exceeds maximum size');
  }

  const seenIds = new Set<string>();

  return raw.map((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new TypeError(`color scheme entry ${index} must be an object`);
    }

    const record = entry as Record<string, unknown>;
    const id = assertString(record.id, `color scheme entry ${index}.id`, MAX_ID_LENGTH).trim();
    if (!id) {
      throw new TypeError(`color scheme entry ${index}.id is required`);
    }
    if (seenIds.has(id)) {
      throw new TypeError(`duplicate color scheme id: ${id}`);
    }

    seenIds.add(id);

    const name = assertString(record.name, `color scheme entry ${index}.name`, MAX_NAME_LENGTH).trim();
    if (!name) {
      throw new TypeError(`color scheme entry ${index}.name is required`);
    }

    return {
      id,
      name,
      hex: normalizeHexColor(assertString(record.hex, `color scheme entry ${index}.hex`, 16), `color scheme entry ${index}.hex`),
    };
  });
}

function parseStoredColorScheme(raw: string | null): ColorSchemeSwatch[] | null {
  if (!raw) return null;

  try {
    return assertColorScheme(JSON.parse(raw));
  } catch (err) {
    console.warn('[color-scheme] Failed to parse stored color scheme', err);
    return null;
  }
}

export function registerColorSchemeHandlers(): void {
  ipcMain.handle(COLOR_SCHEME_GET, async () => {
    const stored = await getAppSetting(COLOR_SCHEME_KEY);
    return parseStoredColorScheme(stored);
  });

  ipcMain.handle(COLOR_SCHEME_SET, async (_event, payload: unknown) => {
    const colors = assertColorScheme(payload);
    await setAppSetting(COLOR_SCHEME_KEY, JSON.stringify(colors));
    return colors;
  });
}
