import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE_NAME = 'app-settings.json';
const FILE_VERSION = 1;

interface FileShape {
  version: number;
  settings: Record<string, string>;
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
    if (parsed && typeof parsed === 'object' && parsed.version === FILE_VERSION && parsed.settings) {
      cache = parsed as FileShape;
      return cache;
    }
  } catch {
    // Missing or malformed
  }
  cache = { version: FILE_VERSION, settings: {} };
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

export async function getAppSetting(key: string): Promise<string | null> {
  const file = await load();
  return file.settings[key] ?? null;
}

export async function setAppSetting(key: string, value: string): Promise<void> {
  const file = await load();
  file.settings[key] = value;
  await enqueueWrite(persist);
}

export async function deleteAppSetting(key: string): Promise<boolean> {
  const file = await load();
  if (!(key in file.settings)) return false;
  delete file.settings[key];
  await enqueueWrite(persist);
  return true;
}

export const MUSIC_LIBRARY_ROOT_KEY = 'musicLibraryRoot';
export const COLOR_SCHEME_KEY = 'colorScheme';
