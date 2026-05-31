import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import {
  type MusicLibraryEntry,
  getLibraryIndex,
  replaceLibraryIndex,
} from '../db/musicLibraryIndexStore';
import { MUSIC_LIBRARY_ROOT_KEY, getAppSetting, setAppSetting } from '../db/appSettingsStore';
import { normalizeKeyPart } from '../db/songConfigStore';

const SUPPORTED_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.aac', '.m4a', '.aiff', '.aif', '.ogg', '.opus', '.wma']);
const SKIPPED_DIRS = new Set(['.git', 'node_modules', '.DS_Store']);

export interface ScanProgress {
  scannedFiles: number;
  indexedFiles: number;
  currentPath: string | null;
}

type ProgressCallback = (progress: ScanProgress) => void;

let inMemoryIndex: MusicLibraryEntry[] | null = null;
let inMemoryIndexByKey: Map<string, MusicLibraryEntry[]> | null = null;
let scanInProgress = false;

function composeKey(titleKey: string, artistKey: string): string {
  return `${titleKey}::${artistKey}`;
}

function buildKeyMap(entries: MusicLibraryEntry[]): Map<string, MusicLibraryEntry[]> {
  const map = new Map<string, MusicLibraryEntry[]>();
  for (const entry of entries) {
    const key = composeKey(entry.titleNormalized, entry.artistNormalized);
    const bucket = map.get(key);
    if (bucket) {
      bucket.push(entry);
    } else {
      map.set(key, [entry]);
    }
  }
  return map;
}

async function* walkDirectory(dir: string): AsyncGenerator<string> {
  let entries: import('fs').Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    console.warn(`[musicLibrary] Failed to read directory ${dir}:`, err);
    return;
  }
  for (const entry of entries) {
    if (SKIPPED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walkDirectory(full);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        yield full;
      }
    }
  }
}

function fallbackTitleFromFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  const m = base.match(/^(.+?)\s*[-–—]\s*(.+)$/);
  if (m) return m[2].trim();
  return base.trim();
}

function fallbackArtistFromFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  const m = base.match(/^(.+?)\s*[-–—]\s*(.+)$/);
  if (m) return m[1].trim();
  return '';
}

async function indexSingleFile(absolutePath: string): Promise<MusicLibraryEntry | null> {
  let stat;
  try {
    stat = await fs.stat(absolutePath);
  } catch {
    return null;
  }

  let title = '';
  let artist = '';
  let durationSeconds: number | null = null;

  try {
    const meta = await parseFile(absolutePath, { duration: true, skipCovers: true });
    title = (meta.common.title ?? '').trim();
    artist = (meta.common.artist ?? meta.common.albumartist ?? '').trim();
    durationSeconds = meta.format.duration ?? null;
  } catch {
    // Fall through to filename-based parsing
  }

  if (!title) title = fallbackTitleFromFilename(absolutePath);
  if (!artist) artist = fallbackArtistFromFilename(absolutePath);

  return {
    absolutePath,
    fileName: path.basename(absolutePath),
    title,
    artist,
    titleNormalized: normalizeKeyPart(title),
    artistNormalized: normalizeKeyPart(artist),
    durationSeconds,
    sizeBytes: stat.size,
    mtimeMs: stat.mtimeMs,
  };
}

export async function setMusicLibraryRoot(root: string): Promise<void> {
  await setAppSetting(MUSIC_LIBRARY_ROOT_KEY, root);
}

export async function getMusicLibraryRoot(): Promise<string | null> {
  return getAppSetting(MUSIC_LIBRARY_ROOT_KEY);
}

export async function ensureIndexLoaded(): Promise<void> {
  if (inMemoryIndex !== null) return;
  const file = await getLibraryIndex();
  inMemoryIndex = file.entries;
  inMemoryIndexByKey = buildKeyMap(inMemoryIndex);
}

export async function scanMusicLibrary(
  onProgress?: ProgressCallback,
): Promise<{ root: string; indexedCount: number; scannedCount: number; scannedAt: string }> {
  if (scanInProgress) {
    throw new Error('Music library scan already in progress');
  }

  const root = await getMusicLibraryRoot();
  if (!root) throw new Error('Music library root not set');

  scanInProgress = true;
  try {
    let scanned = 0;
    let indexed = 0;
    const entries: MusicLibraryEntry[] = [];

    for await (const filePath of walkDirectory(root)) {
      scanned += 1;
      if (onProgress) onProgress({ scannedFiles: scanned, indexedFiles: indexed, currentPath: filePath });
      const entry = await indexSingleFile(filePath);
      if (entry) {
        entries.push(entry);
        indexed += 1;
      }
    }

    await replaceLibraryIndex(root, entries);
    inMemoryIndex = entries;
    inMemoryIndexByKey = buildKeyMap(entries);
    const scannedAt = new Date().toISOString();
    if (onProgress) onProgress({ scannedFiles: scanned, indexedFiles: indexed, currentPath: null });
    return { root, indexedCount: indexed, scannedCount: scanned, scannedAt };
  } finally {
    scanInProgress = false;
  }
}

export interface ResolveResult {
  audioPath: string | null;
  candidates: MusicLibraryEntry[];
  source: 'single' | 'filename-tiebreak' | 'ambiguous' | 'missing';
}

function filenameMatchScore(entry: MusicLibraryEntry, title: string, artist: string): number {
  const fileNorm = normalizeKeyPart(entry.fileName);
  const wanted = normalizeKeyPart(`${artist} - ${title}`);
  if (!wanted) return 0;
  if (fileNorm.includes(wanted)) return 100;
  const titleHit = title && fileNorm.includes(normalizeKeyPart(title)) ? 50 : 0;
  const artistHit = artist && fileNorm.includes(normalizeKeyPart(artist)) ? 40 : 0;
  return titleHit + artistHit;
}

export async function resolveAudioForSong(
  titleRaw: string,
  artistRaw: string,
): Promise<ResolveResult> {
  await ensureIndexLoaded();

  const titleKey = normalizeKeyPart(titleRaw);
  const artistKey = normalizeKeyPart(artistRaw);

  if (!inMemoryIndexByKey) {
    return { audioPath: null, candidates: [], source: 'missing' };
  }

  const exactMatches = inMemoryIndexByKey.get(composeKey(titleKey, artistKey)) ?? [];

  if (exactMatches.length === 1) {
    return { audioPath: exactMatches[0].absolutePath, candidates: exactMatches, source: 'single' };
  }

  if (exactMatches.length > 1) {
    let best: MusicLibraryEntry | null = null;
    let bestScore = -1;
    for (const entry of exactMatches) {
      const score = filenameMatchScore(entry, titleRaw, artistRaw);
      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }
    if (best && bestScore >= 50) {
      return { audioPath: best.absolutePath, candidates: exactMatches, source: 'filename-tiebreak' };
    }
    return { audioPath: null, candidates: exactMatches, source: 'ambiguous' };
  }

  if (titleKey && inMemoryIndex) {
    const titleOnly = inMemoryIndex.filter((e) => e.titleNormalized === titleKey);
    if (titleOnly.length === 1) {
      return { audioPath: titleOnly[0].absolutePath, candidates: titleOnly, source: 'single' };
    }
    if (titleOnly.length > 1) {
      return { audioPath: null, candidates: titleOnly, source: 'ambiguous' };
    }
  }

  return { audioPath: null, candidates: [], source: 'missing' };
}
