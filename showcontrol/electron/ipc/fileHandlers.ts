import { ipcMain, dialog, BrowserWindow, app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  FS_OPEN_FILE,
  FS_SAVE_FILE,
  FS_SAVE_FILE_AS,
  FS_READ_FILE,
  FS_WRITE_FILE,
  FS_GET_LAST_OPENED,
  FS_SET_LAST_OPENED,
  FS_READ_FILE_BINARY,
  FS_PICK_FILE_PATH,
} from './channels';

const PREFS_FILE = 'lightlink-prefs.json';

/** Maximum character length accepted for any user-supplied file path over IPC. */
const MAX_PATH_LENGTH = 4096;

/**
 * Validate a renderer-supplied file path.
 * Rejects non-strings, empty strings, and excessively long strings.
 * Does NOT restrict which directories are accessible because these handlers
 * are intentionally general-purpose (the user can open any file), but the
 * check stops clearly malformed or oversized inputs from reaching fs calls.
 */
function validateFilePath(filePath: unknown): string {
  if (typeof filePath !== 'string' || filePath.trim().length === 0) {
    throw new Error('Invalid file path: must be a non-empty string');
  }
  if (filePath.length > MAX_PATH_LENGTH) {
    throw new Error(`Invalid file path: exceeds maximum length of ${MAX_PATH_LENGTH} characters`);
  }
  return filePath;
}

function getPrefsPath(): string {
  return path.join(app.getPath('userData'), PREFS_FILE);
}

async function readPrefs(): Promise<Record<string, unknown>> {
  try {
    const data = await fs.readFile(getPrefsPath(), 'utf-8');
    return JSON.parse(data);
  } catch {
    return {};
  }
}

async function writePrefs(prefs: Record<string, unknown>): Promise<void> {
  await fs.writeFile(getPrefsPath(), JSON.stringify(prefs, null, 2), 'utf-8');
}

export function registerFileHandlers(): void {
  ipcMain.handle(FS_OPEN_FILE, async (_event, options) => {
    const win = BrowserWindow.getFocusedWindow();
    if (!win) return null;

    const filters = options?.filters ?? [{ name: 'JSON', extensions: ['json'] }];
    const result = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters,
    });

    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0];
    const content = await fs.readFile(filePath, 'utf-8');

    // Remember last opened path
    const prefs = await readPrefs();
    prefs.lastOpenedFile = filePath;
    await writePrefs(prefs);

    return {
      filePath,
      fileName: path.basename(filePath),
      content,
    };
  });

  ipcMain.handle(FS_SAVE_FILE, async (_event, data: string, _options) => {
    const prefs = await readPrefs();
    const filePath = prefs.lastOpenedFile as string | undefined;

    if (!filePath) {
      // No known file — caller should use saveFileAs instead
      return null;
    }

    await fs.writeFile(filePath, data, 'utf-8');
    return {
      filePath,
      fileName: path.basename(filePath),
    };
  });

  ipcMain.handle(FS_SAVE_FILE_AS, async (_event, data: string, options) => {
    const win = BrowserWindow.getFocusedWindow();
    if (!win) return null;

    const filters = options?.filters ?? [{ name: 'JSON', extensions: ['json'] }];
    const result = await dialog.showSaveDialog(win, {
      defaultPath: options?.defaultName ?? 'showcontrol-config.json',
      filters,
    });

    if (result.canceled || !result.filePath) return null;

    await fs.writeFile(result.filePath, data, 'utf-8');

    // Remember last opened path
    const prefs = await readPrefs();
    prefs.lastOpenedFile = result.filePath;
    await writePrefs(prefs);

    return {
      filePath: result.filePath,
      fileName: path.basename(result.filePath),
    };
  });

  ipcMain.handle(FS_READ_FILE, async (_event, filePath: unknown) => {
    return fs.readFile(validateFilePath(filePath), 'utf-8');
  });

  ipcMain.handle(FS_WRITE_FILE, async (_event, filePath: unknown, data: unknown) => {
    if (typeof data !== 'string') throw new Error('Invalid data: must be a string');
    await fs.writeFile(validateFilePath(filePath), data, 'utf-8');
  });

  ipcMain.handle(FS_GET_LAST_OPENED, async () => {
    const prefs = await readPrefs();
    return (prefs.lastOpenedFile as string) ?? null;
  });

  ipcMain.handle(FS_SET_LAST_OPENED, async (_event, filePath: unknown) => {
    const prefs = await readPrefs();
    prefs.lastOpenedFile = validateFilePath(filePath);
    await writePrefs(prefs);
  });

  ipcMain.handle(FS_READ_FILE_BINARY, async (_event, filePath: unknown) => {
    const buffer = await fs.readFile(validateFilePath(filePath));
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  });

  ipcMain.handle(FS_PICK_FILE_PATH, async (_event, options?: { filters?: { name: string; extensions: string[] }[] }) => {
    const win = BrowserWindow.getFocusedWindow();
    if (!win) return null;

    const filters = options?.filters ?? [{ name: 'Audio Files', extensions: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'aiff', 'ogg'] }];
    const result = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters,
    });

    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });
}
