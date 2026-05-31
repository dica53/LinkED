import { ipcMain } from 'electron';
import {
  type PatternId,
  type Segment,
  type SongConfig,
  deleteSongConfig,
  getSongConfig,
  listSongConfigs,
  normalizeKeyPart,
  saveSongConfig,
} from '../db/songConfigStore';
import { refreshCurrentConfig, setFollowEnabled } from '../bridge/songRuntime';
import { sendSongFollowMode } from '../bridge/wledBridge';
import {
  SONG_CONFIG_DELETE,
  SONG_CONFIG_GET,
  SONG_CONFIG_LIST,
  SONG_CONFIG_SAVE,
  SONG_FOLLOW_SET_ENABLED,
  SONG_PROFILE_REFRESH,
} from './channels';

const VALID_PATTERNS: ReadonlySet<PatternId> = new Set<PatternId>([
  'solid', 'alternating', 'colorWave', 'strobePulse', 'colorBlocks', 'dotChase',
  'sparkle', 'pingPong', 'wipe', 'breathe', 'comet',
  'fillDrain', 'marquee', 'splitExpand', 'gradientShift', 'segmentStrobe', 'heartbeat', 'pixelBlocksChase', 'pixelBlocksPulse', 'pixelBlocksPingPong',
]);

const MAX_SEGMENTS = 256;
const MAX_STRING = 512;

function assertString(value: unknown, name: string, maxLen = MAX_STRING): string {
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
  if (value.length > maxLen) throw new TypeError(`${name} exceeds length limit`);
  return value;
}

function assertFiniteNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
  return value;
}

function assertNullableBeatOneTimeSec(value: unknown, name: string): number | null {
  if (value === null || value === undefined) return null;
  return Math.max(0, assertFiniteNumber(value, name));
}

function assertColor(value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) throw new TypeError('color must be [r,g,b]');
  const [r, g, b] = value;
  if (typeof r !== 'number' || typeof g !== 'number' || typeof b !== 'number') {
    throw new TypeError('color channels must be numbers');
  }
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return [clamp(r), clamp(g), clamp(b)];
}

function assertFadeType(value: unknown): 'sharp' | 'smooth' | undefined {
  return value === 'sharp' || value === 'smooth' ? value : undefined;
}

function assertSegment(raw: unknown, index: number): Segment {
  if (!raw || typeof raw !== 'object') throw new TypeError(`segment[${index}] must be an object`);
  const r = raw as Record<string, unknown>;
  const id = assertString(r.id, `segments[${index}].id`);
  const label = assertString(r.label, `segments[${index}].label`);
  const startBeat = assertFiniteNumber(r.startBeat, `segments[${index}].startBeat`);
  const endBeat = assertFiniteNumber(r.endBeat, `segments[${index}].endBeat`);
  if (endBeat < startBeat) throw new TypeError(`segments[${index}].endBeat before startBeat`);
  const sourcePhraseIndex = r.sourcePhraseIndex === null || r.sourcePhraseIndex === undefined
    ? null
    : assertFiniteNumber(r.sourcePhraseIndex, `segments[${index}].sourcePhraseIndex`);
  const patternRaw = r.pattern;
  if (!patternRaw || typeof patternRaw !== 'object') throw new TypeError(`segments[${index}].pattern missing`);
  const p = patternRaw as Record<string, unknown>;
  const patternId = assertString(p.patternId, `segments[${index}].pattern.patternId`) as PatternId;
  if (!VALID_PATTERNS.has(patternId)) {
    throw new TypeError(`segments[${index}].pattern.patternId unknown: ${patternId}`);
  }
  const color = assertColor(p.color);
  const speed = assertFiniteNumber(p.speed, `segments[${index}].pattern.speed`);
  const intensity = assertFiniteNumber(p.intensity, `segments[${index}].pattern.intensity`);
  const fadeType = assertFadeType(p.fadeType);
  const pattern: Segment['pattern'] = {
    patternId,
    color,
    speed,
    intensity,
    ...(typeof p.reverse === 'boolean' ? { reverse: p.reverse } : {}),
    ...(typeof p.segmentSize === 'number' ? { segmentSize: p.segmentSize } : {}),
    ...(typeof p.spacerSize === 'number' ? { spacerSize: p.spacerSize } : {}),
    ...(typeof p.travelSize === 'number' ? { travelSize: p.travelSize } : {}),
    ...(fadeType ? { fadeType } : {}),
    ...(typeof p.decayMs === 'number' ? { decayMs: p.decayMs } : {}),
    ...(typeof p.minBrightness === 'number' ? { minBrightness: p.minBrightness } : {}),
    ...(typeof p.maxBrightness === 'number' ? { maxBrightness: p.maxBrightness } : {}),
  };
  return { id, label, sourcePhraseIndex, startBeat: Math.round(startBeat), endBeat: Math.round(endBeat), pattern };
}

function assertSongConfigPayload(raw: unknown): SongConfig {
  if (!raw || typeof raw !== 'object') throw new TypeError('payload must be an object');
  const r = raw as Record<string, unknown>;
  const tkRaw = r.trackKey;
  if (!tkRaw || typeof tkRaw !== 'object') throw new TypeError('trackKey missing');
  const tk = tkRaw as Record<string, unknown>;
  const displayTitle = assertString(r.displayTitle, 'displayTitle');
  const displayArtist = assertString(r.displayArtist ?? '', 'displayArtist');
  const titleNormalized = assertString(tk.titleNormalized ?? normalizeKeyPart(displayTitle), 'trackKey.titleNormalized');
  const artistNormalized = assertString(tk.artistNormalized ?? normalizeKeyPart(displayArtist), 'trackKey.artistNormalized');
  if (!titleNormalized) throw new TypeError('trackKey.titleNormalized required');
  const endBeat = assertFiniteNumber(r.endBeat, 'endBeat');
  const bpm = assertFiniteNumber(r.bpm ?? 0, 'bpm');
  const beatOneTimeSec = assertNullableBeatOneTimeSec(r.beatOneTimeSec, 'beatOneTimeSec');
  const segmentsRaw = r.segments;
  if (!Array.isArray(segmentsRaw)) throw new TypeError('segments must be an array');
  if (segmentsRaw.length > MAX_SEGMENTS) throw new TypeError('too many segments');
  const segments = segmentsRaw.map((seg, idx) => assertSegment(seg, idx));
  segments.sort((a, b) => a.startBeat - b.startBeat);
  for (let i = 0; i + 1 < segments.length; i += 1) {
    if (segments[i].endBeat >= segments[i + 1].startBeat) {
      throw new TypeError(`segments overlap at index ${i}`);
    }
  }
  const nowIso = new Date().toISOString();
  return {
    trackKey: { titleNormalized, artistNormalized },
    displayTitle,
    displayArtist,
    endBeat: Math.round(endBeat),
    bpm,
    beatOneTimeSec,
    segments,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : nowIso,
    updatedAt: nowIso,
    revision: typeof r.revision === 'number' ? r.revision : 0,
  };
}

export function registerSongConfigHandlers(): void {
  ipcMain.handle(SONG_CONFIG_GET, async (_event, titleKey: unknown, artistKey: unknown) => {
    const t = assertString(titleKey, 'titleKey');
    const a = assertString(artistKey ?? '', 'artistKey');
    return getSongConfig(t, a);
  });

  ipcMain.handle(SONG_CONFIG_LIST, async () => listSongConfigs());

  ipcMain.handle(SONG_CONFIG_SAVE, async (_event, payload: unknown) => {
    const config = assertSongConfigPayload(payload);
    const saved = await saveSongConfig(config);
    await refreshCurrentConfig();
    return saved;
  });

  ipcMain.handle(SONG_CONFIG_DELETE, async (_event, titleKey: unknown, artistKey: unknown) => {
    const t = assertString(titleKey, 'titleKey');
    const a = assertString(artistKey ?? '', 'artistKey');
    const removed = await deleteSongConfig(t, a);
    if (removed) await refreshCurrentConfig();
    return removed;
  });

  ipcMain.handle(SONG_FOLLOW_SET_ENABLED, async (_event, enabled: unknown) => {
    const flag = Boolean(enabled);
    await setFollowEnabled(flag);
    sendSongFollowMode(flag);
    return { enabled: flag };
  });

  ipcMain.handle(SONG_PROFILE_REFRESH, async () => {
    await refreshCurrentConfig();
  });
}
