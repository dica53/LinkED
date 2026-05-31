import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE_NAME = 'music-library-index.json';
const FILE_VERSION = 1;

export interface MusicLibraryEntry {
  absolutePath: string;
  fileName: string;
  titleNormalized: string;
  artistNormalized: string;
  title: string;
  artist: string;
  durationSeconds: number | null;
  sizeBytes: number;
  mtimeMs: number;
}

interface FileShape {
  version: number;
  root: string | null;
  scannedAt: string | null;
  entries: MusicLibraryEntry[];
}

let cache: FileShape | null = null;
let writeLock: Promise<void> = Promise.resolve();

function getFilePath(): string {
  return path.join(app.getPath('userData'), FILE_NAME);
}

async function load(): Promise<FileShape> {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(getFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (
      parsed
      && typeof parsed === 'object'
      && parsed.version === FILE_VERSION
      && Array.isArray(parsed.entries)
    ) {
      cache = parsed as FileShape;
      return cache;
    }
  } catch {
    // Missing or malformed
  }
  cache = { version: FILE_VERSION, root: null, scannedAt: null, entries: [] };
  return cache;
}

async function persist(): Promise<void> {
  if (!cache) return;
  const tmp = `${getFilePath()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(cache, null, 2), 'utf-8');
  await fs.rename(tmp, getFilePath());
}

function enqueueWrite(op: () => Promise<void>): Promise<void> {
  const next = writeLock.then(op, op);
  writeLock = next.catch(() => undefined);
  return next;
}

export async function getLibraryIndex(): Promise<FileShape> {
  return load();
}

export async function replaceLibraryIndex(root: string, entries: MusicLibraryEntry[]): Promise<void> {
  const file = await load();
  file.root = root;
  file.scannedAt = new Date().toISOString();
  file.entries = entries;
  await enqueueWrite(persist);
}
