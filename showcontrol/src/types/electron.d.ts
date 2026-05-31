interface RustStatusInfo {
  status: 'stopped' | 'running' | 'error' | 'not-found';
  error: string | null;
}

interface FileOpenResult {
  filePath: string;
  fileName: string;
  content: string;
}

interface FileSaveResult {
  filePath: string;
  fileName: string;
}

interface FileFilter {
  name: string;
  extensions: string[];
}

interface DebugLogInfo {
  filePath: string | null;
  sessionId: string | null;
}

interface DebugLogPayload {
  level?: 'debug' | 'info' | 'warn' | 'error';
  source: string;
  message: string;
  details?: unknown;
}

interface StoredColorSchemeSwatch {
  id: string;
  name: string;
  hex: string;
}

type SongPatternId =
  | 'solid' | 'alternating' | 'colorWave' | 'strobePulse' | 'colorBlocks' | 'dotChase'
  | 'sparkle' | 'pingPong' | 'wipe' | 'breathe' | 'comet'
  | 'fillDrain' | 'marquee' | 'splitExpand' | 'gradientShift' | 'segmentStrobe' | 'heartbeat' | 'pixelBlocksChase' | 'pixelBlocksPulse' | 'pixelBlocksPingPong';

interface SongPatternAssignment {
  patternId: SongPatternId;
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

interface SongSegment {
  id: string;
  label: string;
  sourcePhraseIndex: number | null;
  startBeat: number;
  endBeat: number;
  pattern: SongPatternAssignment;
}

interface SongTrackKey {
  titleNormalized: string;
  artistNormalized: string;
}

interface SongConfig {
  trackKey: SongTrackKey;
  displayTitle: string;
  displayArtist: string;
  endBeat: number;
  bpm: number;
  beatOneTimeSec: number | null;
  segments: SongSegment[];
  createdAt: string;
  updatedAt: string;
  revision: number;
}

interface MusicLibraryEntry {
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

interface MusicLibraryIndexInfo {
  root: string | null;
  scannedAt: string | null;
  entryCount: number;
}

interface MusicLibraryResolveResult {
  audioPath: string | null;
  candidates: MusicLibraryEntry[];
  source: 'single' | 'filename-tiebreak' | 'ambiguous' | 'missing';
}

interface MusicLibraryScanProgress {
  scannedFiles: number;
  indexedFiles: number;
  currentPath: string | null;
}

interface MusicLibraryScanSummary {
  root: string;
  indexedCount: number;
  scannedCount: number;
  scannedAt: string;
}

interface ElectronAPI {
  isElectron: true;

  getRustStatus: () => Promise<RustStatusInfo>;
  restartRust: () => Promise<RustStatusInfo>;
  onRustStatus: (callback: (status: RustStatusInfo) => void) => () => void;

  openFile: (options?: { filters?: FileFilter[] }) => Promise<FileOpenResult | null>;
  saveFile: (data: string, options?: { defaultName?: string; filters?: FileFilter[] }) => Promise<FileSaveResult | null>;
  saveFileAs: (data: string, options?: { defaultName?: string; filters?: FileFilter[] }) => Promise<FileSaveResult | null>;
  readFile: (filePath: string) => Promise<string>;
  writeFile: (filePath: string, data: string) => Promise<void>;
  getLastOpenedPath: () => Promise<string | null>;
  setLastOpenedPath: (filePath: string) => Promise<void>;

  readFileBinary: (filePath: string) => Promise<ArrayBuffer>;
  pickFilePath: (options?: { filters?: FileFilter[] }) => Promise<string | null>;

  writeDebugLog: (payload: DebugLogPayload) => Promise<{ success: boolean }>;
  getDebugLogInfo: () => Promise<DebugLogInfo>;

  getColorScheme: () => Promise<StoredColorSchemeSwatch[] | null>;
  setColorScheme: (colors: StoredColorSchemeSwatch[]) => Promise<StoredColorSchemeSwatch[]>;

  // Song configs
  getSongConfig: (titleKey: string, artistKey: string) => Promise<SongConfig | null>;
  listSongConfigs: () => Promise<SongConfig[]>;
  saveSongConfig: (config: SongConfig) => Promise<SongConfig>;
  deleteSongConfig: (titleKey: string, artistKey: string) => Promise<boolean>;
  setSongFollowEnabled: (enabled: boolean) => Promise<{ enabled: boolean }>;
  refreshSongProfile: () => Promise<void>;

  // Music library
  getMusicLibraryRoot: () => Promise<string | null>;
  setMusicLibraryRoot: (root: string) => Promise<string>;
  pickMusicLibraryRoot: () => Promise<string | null>;
  scanMusicLibrary: () => Promise<MusicLibraryScanSummary>;
  getMusicLibraryIndexInfo: () => Promise<MusicLibraryIndexInfo>;
  resolveAudioForSong: (title: string, artist: string) => Promise<MusicLibraryResolveResult>;
  onMusicLibraryScanProgress: (callback: (progress: MusicLibraryScanProgress) => void) => () => void;
}

interface Window {
  electronAPI?: ElectronAPI;
}
