import { contextBridge, ipcRenderer } from 'electron';
import {
  COLOR_SCHEME_GET,
  COLOR_SCHEME_SET,
  DEBUG_LOG_GET_INFO,
  DEBUG_LOG_WRITE,
  FS_GET_LAST_OPENED,
  FS_OPEN_FILE,
  FS_PICK_FILE_PATH,
  FS_READ_FILE,
  FS_READ_FILE_BINARY,
  FS_SAVE_FILE,
  FS_SAVE_FILE_AS,
  FS_SET_LAST_OPENED,
  FS_WRITE_FILE,
  MUSIC_LIBRARY_GET_INDEX_INFO,
  MUSIC_LIBRARY_GET_ROOT,
  MUSIC_LIBRARY_PICK_ROOT,
  MUSIC_LIBRARY_RESOLVE,
  MUSIC_LIBRARY_SCAN,
  MUSIC_LIBRARY_SCAN_PROGRESS,
  MUSIC_LIBRARY_SET_ROOT,
  RUST_GET_STATUS,
  RUST_RESTART,
  RUST_STATUS_UPDATE,
  SONG_CONFIG_DELETE,
  SONG_CONFIG_GET,
  SONG_CONFIG_LIST,
  SONG_CONFIG_SAVE,
  SONG_FOLLOW_SET_ENABLED,
  SONG_PROFILE_REFRESH,
} from './ipc/channels';

export interface RustStatusInfo {
  status: 'stopped' | 'running' | 'error' | 'not-found';
  error: string | null;
}

export interface FileOpenResult {
  filePath: string;
  fileName: string;
  content: string;
}

export interface FileSaveResult {
  filePath: string;
  fileName: string;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface DebugLogInfo {
  filePath: string | null;
  sessionId: string | null;
}

export interface DebugLogPayload {
  level?: 'debug' | 'info' | 'warn' | 'error';
  source: string;
  message: string;
  details?: unknown;
}

export interface ColorSchemeSwatch {
  id: string;
  name: string;
  hex: string;
}

const MAX_PATH_LENGTH = 4096;
const MAX_STRING_LENGTH = 65536;
const MAX_FILE_TEXT_LENGTH = 64 * 1024 * 1024;
const MAX_DEBUG_MESSAGE_LENGTH = 4096;
const MAX_DEBUG_SOURCE_LENGTH = 256;
const MAX_COLOR_SCHEME_COLORS = 24;
const MAX_COLOR_SCHEME_ID_LENGTH = 128;
const MAX_COLOR_SCHEME_NAME_LENGTH = 40;
const VALID_DEBUG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);
const HEX_COLOR_PATTERN = /^#?([0-9a-f]{6})$/i;

function assertFilePath(value: unknown, name = 'filePath'): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  if (value.length > MAX_PATH_LENGTH) {
    throw new TypeError(`${name} exceeds maximum allowed length`);
  }
  return value;
}

function assertString(value: unknown, name = 'value', maxLen = MAX_STRING_LENGTH): string {
  if (typeof value !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
  if (value.length > maxLen) {
    throw new TypeError(`${name} exceeds maximum allowed length`);
  }
  return value;
}

function assertDebugPayload(payload: unknown): DebugLogPayload {
  if (!payload || typeof payload !== 'object') {
    throw new TypeError('Debug log payload must be an object');
  }
  const p = payload as Record<string, unknown>;
  if (p.level !== undefined && !VALID_DEBUG_LEVELS.has(p.level as string)) {
    throw new TypeError('Debug log level must be one of: debug, info, warn, error');
  }
  assertString(p.source, 'source', MAX_DEBUG_SOURCE_LENGTH);
  assertString(p.message, 'message', MAX_DEBUG_MESSAGE_LENGTH);
  return p as unknown as DebugLogPayload;
}

function normalizeHexColor(value: string, name: string): string {
  const match = HEX_COLOR_PATTERN.exec(value.trim());
  if (!match?.[1]) {
    throw new TypeError(`${name} must be a valid #RRGGBB color`);
  }
  return `#${match[1].toLowerCase()}`;
}

function assertColorScheme(value: unknown): ColorSchemeSwatch[] {
  if (!Array.isArray(value)) {
    throw new TypeError('color scheme must be an array');
  }
  if (value.length === 0) {
    throw new TypeError('color scheme must contain at least one color');
  }
  if (value.length > MAX_COLOR_SCHEME_COLORS) {
    throw new TypeError('color scheme exceeds maximum size');
  }

  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new TypeError(`color scheme entry ${index} must be an object`);
    }

    const record = entry as Record<string, unknown>;
    const id = assertString(record.id, `color scheme entry ${index}.id`, MAX_COLOR_SCHEME_ID_LENGTH).trim();
    const name = assertString(record.name, `color scheme entry ${index}.name`, MAX_COLOR_SCHEME_NAME_LENGTH).trim();

    if (!id) throw new TypeError(`color scheme entry ${index}.id is required`);
    if (!name) throw new TypeError(`color scheme entry ${index}.name is required`);

    return {
      id,
      name,
      hex: normalizeHexColor(assertString(record.hex, `color scheme entry ${index}.hex`, 16), `color scheme entry ${index}.hex`),
    };
  });
}

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,

  // Rust process
  getRustStatus: (): Promise<RustStatusInfo> => ipcRenderer.invoke(RUST_GET_STATUS),
  restartRust: (): Promise<RustStatusInfo> => ipcRenderer.invoke(RUST_RESTART),
  onRustStatus: (callback: (status: RustStatusInfo) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: RustStatusInfo) => callback(data);
    ipcRenderer.on(RUST_STATUS_UPDATE, handler);
    return () => { ipcRenderer.removeListener(RUST_STATUS_UPDATE, handler); };
  },

  // File system
  openFile: (options?: { filters?: FileFilter[] }): Promise<FileOpenResult | null> =>
    ipcRenderer.invoke(FS_OPEN_FILE, options),
  saveFile: (data: string, options?: { defaultName?: string; filters?: FileFilter[] }): Promise<FileSaveResult | null> =>
    ipcRenderer.invoke(FS_SAVE_FILE, assertString(data, 'data', MAX_FILE_TEXT_LENGTH), options),
  saveFileAs: (data: string, options?: { defaultName?: string; filters?: FileFilter[] }): Promise<FileSaveResult | null> =>
    ipcRenderer.invoke(FS_SAVE_FILE_AS, assertString(data, 'data', MAX_FILE_TEXT_LENGTH), options),
  readFile: (filePath: string): Promise<string> =>
    ipcRenderer.invoke(FS_READ_FILE, assertFilePath(filePath)),
  writeFile: (filePath: string, data: string): Promise<void> =>
    ipcRenderer.invoke(FS_WRITE_FILE, assertFilePath(filePath), assertString(data, 'data', MAX_FILE_TEXT_LENGTH)),
  getLastOpenedPath: (): Promise<string | null> => ipcRenderer.invoke(FS_GET_LAST_OPENED),
  setLastOpenedPath: (filePath: string): Promise<void> =>
    ipcRenderer.invoke(FS_SET_LAST_OPENED, assertFilePath(filePath)),

  // Binary file operations
  readFileBinary: (filePath: string): Promise<ArrayBuffer> =>
    ipcRenderer.invoke(FS_READ_FILE_BINARY, assertFilePath(filePath)),
  pickFilePath: (options?: { filters?: { name: string; extensions: string[] }[] }): Promise<string | null> =>
    ipcRenderer.invoke(FS_PICK_FILE_PATH, options),

  // Debug logging
  writeDebugLog: (payload: DebugLogPayload): Promise<{ success: boolean }> =>
    ipcRenderer.invoke(DEBUG_LOG_WRITE, assertDebugPayload(payload)),
  getDebugLogInfo: (): Promise<DebugLogInfo> => ipcRenderer.invoke(DEBUG_LOG_GET_INFO),

  // Global color scheme
  getColorScheme: (): Promise<ColorSchemeSwatch[] | null> => ipcRenderer.invoke(COLOR_SCHEME_GET),
  setColorScheme: (colors: ColorSchemeSwatch[]): Promise<ColorSchemeSwatch[]> =>
    ipcRenderer.invoke(COLOR_SCHEME_SET, assertColorScheme(colors)),

  // Song configs
  getSongConfig: (titleKey: string, artistKey: string) =>
    ipcRenderer.invoke(SONG_CONFIG_GET, assertString(titleKey, 'titleKey'), assertString(artistKey, 'artistKey')),
  listSongConfigs: () => ipcRenderer.invoke(SONG_CONFIG_LIST),
  saveSongConfig: (config: unknown) => ipcRenderer.invoke(SONG_CONFIG_SAVE, config),
  deleteSongConfig: (titleKey: string, artistKey: string) =>
    ipcRenderer.invoke(SONG_CONFIG_DELETE, assertString(titleKey, 'titleKey'), assertString(artistKey, 'artistKey')),
  setSongFollowEnabled: (enabled: boolean) =>
    ipcRenderer.invoke(SONG_FOLLOW_SET_ENABLED, Boolean(enabled)),
  refreshSongProfile: () => ipcRenderer.invoke(SONG_PROFILE_REFRESH),

  // Music library
  getMusicLibraryRoot: () => ipcRenderer.invoke(MUSIC_LIBRARY_GET_ROOT),
  setMusicLibraryRoot: (root: string) =>
    ipcRenderer.invoke(MUSIC_LIBRARY_SET_ROOT, assertFilePath(root, 'root')),
  pickMusicLibraryRoot: () => ipcRenderer.invoke(MUSIC_LIBRARY_PICK_ROOT),
  scanMusicLibrary: () => ipcRenderer.invoke(MUSIC_LIBRARY_SCAN),
  getMusicLibraryIndexInfo: () => ipcRenderer.invoke(MUSIC_LIBRARY_GET_INDEX_INFO),
  resolveAudioForSong: (title: string, artist: string) =>
    ipcRenderer.invoke(MUSIC_LIBRARY_RESOLVE, assertString(title, 'title'), assertString(artist, 'artist')),
  onMusicLibraryScanProgress: (
    callback: (progress: { scannedFiles: number; indexedFiles: number; currentPath: string | null }) => void,
  ) => {
    const handler = (_event: Electron.IpcRendererEvent, data: { scannedFiles: number; indexedFiles: number; currentPath: string | null }) => callback(data);
    ipcRenderer.on(MUSIC_LIBRARY_SCAN_PROGRESS, handler);
    return () => { ipcRenderer.removeListener(MUSIC_LIBRARY_SCAN_PROGRESS, handler); };
  },
});
