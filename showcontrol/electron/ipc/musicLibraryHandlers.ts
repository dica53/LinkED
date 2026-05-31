import { BrowserWindow, dialog, ipcMain } from 'electron';
import {
  ensureIndexLoaded,
  getMusicLibraryRoot,
  resolveAudioForSong,
  scanMusicLibrary,
  setMusicLibraryRoot,
} from '../bridge/musicLibrary';
import { getLibraryIndex } from '../db/musicLibraryIndexStore';
import {
  MUSIC_LIBRARY_GET_INDEX_INFO,
  MUSIC_LIBRARY_GET_ROOT,
  MUSIC_LIBRARY_PICK_ROOT,
  MUSIC_LIBRARY_RESOLVE,
  MUSIC_LIBRARY_SCAN,
  MUSIC_LIBRARY_SCAN_PROGRESS,
  MUSIC_LIBRARY_SET_ROOT,
} from './channels';

function assertPath(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 4096) {
    throw new TypeError(`${name} must be a non-empty path string`);
  }
  return value;
}

export function registerMusicLibraryHandlers(): void {
  ipcMain.handle(MUSIC_LIBRARY_GET_ROOT, async () => {
    await ensureIndexLoaded();
    return getMusicLibraryRoot();
  });

  ipcMain.handle(MUSIC_LIBRARY_SET_ROOT, async (_event, root: unknown) => {
    const p = assertPath(root, 'root');
    await setMusicLibraryRoot(p);
    return p;
  });

  ipcMain.handle(MUSIC_LIBRARY_PICK_ROOT, async () => {
    const win = BrowserWindow.getFocusedWindow();
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: 'Select Music Library Folder',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const chosen = result.filePaths[0];
    await setMusicLibraryRoot(chosen);
    return chosen;
  });

  ipcMain.handle(MUSIC_LIBRARY_SCAN, async (event) => {
    const sender = event.sender;
    const summary = await scanMusicLibrary((progress) => {
      if (!sender.isDestroyed()) {
        sender.send(MUSIC_LIBRARY_SCAN_PROGRESS, progress);
      }
    });
    return summary;
  });

  ipcMain.handle(MUSIC_LIBRARY_GET_INDEX_INFO, async () => {
    const file = await getLibraryIndex();
    return {
      root: file.root,
      scannedAt: file.scannedAt,
      entryCount: file.entries.length,
    };
  });

  ipcMain.handle(MUSIC_LIBRARY_RESOLVE, async (_event, title: unknown, artist: unknown) => {
    const t = typeof title === 'string' ? title : '';
    const a = typeof artist === 'string' ? artist : '';
    const result = await resolveAudioForSong(t, a);
    return result;
  });
}
