import { app, BrowserWindow, session } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { startBridge, stopBridge } from './bridge/wsBridge';
import { initDebugLog, installMainProcessConsoleTee } from './debugLog';
import { spawnRustProcess, killRustProcess } from './rustProcess';
import { registerDebugLogHandlers } from './ipc/debugLogHandlers';
import { registerRustHandlers } from './ipc/rustHandlers';
import { registerFileHandlers } from './ipc/fileHandlers';
import { registerColorSchemeHandlers } from './ipc/colorSchemeHandlers';
import { registerSongConfigHandlers } from './ipc/songConfigHandlers';
import { registerMusicLibraryHandlers } from './ipc/musicLibraryHandlers';
import { ensureIndexLoaded } from './bridge/musicLibrary';

const electronDir = import.meta.dirname!;

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'LightLink',
    webPreferences: {
      preload: path.join(electronDir, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(electronDir, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Prevent navigation to external URLs. The app only ever loads its own
  // local file or the Vite dev server; anything else is unexpected.
  const devOrigin = process.env.VITE_DEV_SERVER_URL
    ? new URL(process.env.VITE_DEV_SERVER_URL).origin
    : null;
  const appFileUrl = pathToFileURL(path.join(electronDir, '../dist/index.html'));

  const isAllowedNavigationUrl = (url: string): boolean => {
    try {
      const parsed = new URL(url);
      if (devOrigin) {
        return parsed.origin === devOrigin;
      }

      // In production the app uses HashRouter, so allow hash changes on the
      // same bundled index.html file but reject all other file:// targets.
      return parsed.protocol === 'file:' && parsed.pathname === appFileUrl.pathname;
    } catch {
      return false;
    }
  };

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url)) {
      console.warn(`[security] Blocked will-navigate to: ${url}`);
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('did-navigate', (_event, url) => {
    if (!isAllowedNavigationUrl(url)) {
      console.warn(`[security] did-navigate to unexpected URL: ${url} — loading app again`);
      if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow?.loadURL(process.env.VITE_DEV_SERVER_URL);
      } else {
        mainWindow?.loadFile(path.join(electronDir, '../dist/index.html'));
      }
    }
  });
}

app.whenReady().then(() => {
  initDebugLog();
  installMainProcessConsoleTee();

  // Start embedded bridge (OSC, WebSocket, WLED)
  startBridge();

  // Register IPC handlers
  registerDebugLogHandlers();
  registerRustHandlers();
  registerFileHandlers();
  registerColorSchemeHandlers();
  registerSongConfigHandlers();
  registerMusicLibraryHandlers();

  // Warm up music library index from disk
  void ensureIndexLoaded().catch((err) => {
    console.warn('[main] Failed to load music library index:', err);
  });

  // Spawn Rust binary
  spawnRustProcess();

  // Set Content Security Policy
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isDev = !!process.env.VITE_DEV_SERVER_URL;
    const connectSrc = isDev
      ? "connect-src 'self' ws://localhost:3000 ws://localhost:* http://localhost:*;"
      : "connect-src 'self' ws://localhost:3000;";
    const scriptSrc = isDev
      ? "script-src 'self' 'unsafe-inline';"
      : "script-src 'self';";

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          `default-src 'self'; ${scriptSrc} style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; ${connectSrc} img-src 'self' data:;`,
        ],
      },
    });
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  killRustProcess();
  stopBridge();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
