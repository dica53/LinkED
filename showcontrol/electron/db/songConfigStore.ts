import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

export type PatternId =
  | 'solid'
  | 'alternating'
  | 'colorWave'
  | 'strobePulse'
  | 'colorBlocks'
  | 'dotChase'
  | 'sparkle'
  | 'pingPong'
  | 'wipe'
  | 'breathe'
  | 'comet'
  | 'fillDrain'
  | 'marquee'
  | 'splitExpand'
  | 'gradientShift'
  | 'segmentStrobe'
  | 'heartbeat'
  | 'pixelBlocksChase'
  | 'pixelBlocksPulse'
  | 'pixelBlocksPingPong';

export interface PatternAssignment {
  patternId: PatternId;
  color: [number, number, number];
  speed: number;
  intensity: number;
  reverse?: boolean;
  segmentSize?: number;
  spacerSize?: number;
  travelSize?: number;
  fadeType?: 'sharp' | 'smooth';
  decayMs?: number;
  minBrightness?: number;
  maxBrightness?: number;
}

export interface Segment {
  id: string;
  label: string;
  sourcePhraseIndex: number | null;
  startBeat: number;
  endBeat: number;
  pattern: PatternAssignment;
}

export interface TrackKey {
  titleNormalized: string;
  artistNormalized: string;
}

export interface SongConfig {
  trackKey: TrackKey;
  displayTitle: string;
  displayArtist: string;
  endBeat: number;
  bpm: number;
  beatOneTimeSec: number | null;
  segments: Segment[];
  createdAt: string;
  updatedAt: string;
  revision: number;
}

const DIR_NAME = 'song-configs';

let cache: Record<string, SongConfig> | null = null;
let writeLock: Promise<void> = Promise.resolve();

function getDirPath(): string {
  return path.join(app.getPath('userData'), DIR_NAME);
}

export function normalizeKeyPart(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[\s]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '');
}

export function composeKey(titleKey: string, artistKey: string): string {
  return `${titleKey}::${artistKey}`;
}

function filenameForKey(titleKey: string, artistKey: string): string {
  return `${titleKey}__${artistKey}.json`;
}

function filePathForKey(titleKey: string, artistKey: string): string {
  return path.join(getDirPath(), filenameForKey(titleKey, artistKey));
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const tmp = `${filePath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmp, filePath);
}

async function load(): Promise<Record<string, SongConfig>> {
  if (cache) return cache;

  await fs.mkdir(getDirPath(), { recursive: true });

  const result: Record<string, SongConfig> = {};

  let entries: string[];
  try {
    entries = await fs.readdir(getDirPath());
  } catch (err) {
    console.warn('[songConfigStore] failed to read song-configs directory:', err);
    cache = result;
    return cache;
  }

  for (const name of entries) {
    if (name === '_index.json') continue;
    if (!name.endsWith('.json')) continue;
    const fullPath = path.join(getDirPath(), name);
    try {
      const raw = await fs.readFile(fullPath, 'utf-8');
      const parsed = JSON.parse(raw) as SongConfig;
      const titleKey = parsed?.trackKey?.titleNormalized;
      const artistKey = parsed?.trackKey?.artistNormalized;
      if (typeof titleKey !== 'string' || typeof artistKey !== 'string') {
        console.warn(`[songConfigStore] skipping ${name} — missing trackKey`);
        continue;
      }
      result[composeKey(titleKey, artistKey)] = parsed;
    } catch (err) {
      console.warn(`[songConfigStore] skipping malformed song config ${name}:`, err);
    }
  }

  cache = result;
  return cache;
}

function enqueueWrite(op: () => Promise<void>): Promise<void> {
  const next = writeLock.then(op, op);
  writeLock = next.catch(() => undefined);
  return next;
}

function normalizeBeatOneTimeSec(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, value);
}

function normalizeSongConfig(config: SongConfig): SongConfig {
  return {
    ...config,
    beatOneTimeSec: normalizeBeatOneTimeSec(config.beatOneTimeSec),
  };
}

export async function getSongConfig(titleKey: string, artistKey: string): Promise<SongConfig | null> {
  const configs = await load();
  const config = configs[composeKey(titleKey, artistKey)];
  return config ? normalizeSongConfig(config) : null;
}

export async function listSongConfigs(): Promise<SongConfig[]> {
  const configs = await load();
  return Object.values(configs).map(normalizeSongConfig);
}

export async function saveSongConfig(config: SongConfig): Promise<SongConfig> {
  const configs = await load();
  const normalizedConfig = normalizeSongConfig(config);
  const titleKey = normalizedConfig.trackKey.titleNormalized;
  const artistKey = normalizedConfig.trackKey.artistNormalized;
  const key = composeKey(titleKey, artistKey);
  const existing = configs[key];
  const nowIso = new Date().toISOString();

  const merged: SongConfig = {
    ...normalizedConfig,
    createdAt: existing?.createdAt ?? normalizedConfig.createdAt ?? nowIso,
    updatedAt: nowIso,
    revision: (existing?.revision ?? 0) + 1,
  };

  configs[key] = merged;
  await enqueueWrite(() => writeJsonAtomic(filePathForKey(titleKey, artistKey), merged));
  return merged;
}

export async function deleteSongConfig(titleKey: string, artistKey: string): Promise<boolean> {
  const configs = await load();
  const key = composeKey(titleKey, artistKey);
  if (!configs[key]) return false;
  delete configs[key];
  await enqueueWrite(async () => {
    try {
      await fs.unlink(filePathForKey(titleKey, artistKey));
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
    }
  });
  return true;
}
