import { spawn, ChildProcess } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { app, BrowserWindow } from 'electron';
import { RUST_STATUS_UPDATE } from './ipc/channels';

export type RustStatus = 'stopped' | 'running' | 'error' | 'not-found';

export interface RustStatusInfo {
  status: RustStatus;
  error: string | null;
}

let rustProcess: ChildProcess | null = null;
let rustStatus: RustStatus = 'stopped';
let lastError: string | null = null;

function attachLineLogger(
  stream: NodeJS.ReadableStream | null | undefined,
  source: 'rkbx_link:stdout' | 'rkbx_link:stderr',
  consoleMethod: 'log' | 'error',
): void {
  if (!stream) return;

  let pending = '';
  stream.on('data', (data: Buffer) => {
    pending += data.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      console[consoleMethod](`[${source}] ${trimmed}`);
    }
  });

  stream.on('end', () => {
    const trimmed = pending.trim();
    if (trimmed.length > 0) {
      console[consoleMethod](`[${source}] ${trimmed}`);
    }
    pending = '';
  });
}

function getProjectRoot(): string {
  // In dev: app path is showcontrol/, so project root is ../
  // In prod: app is packaged, use resourcesPath
  const appPath = app.getAppPath();
  if (app.isPackaged) {
    return process.resourcesPath;
  }
  // In dev, appPath is the showcontrol directory
  return path.resolve(appPath, '..');
}

function getRustBinaryPath(): string | null {
  if (app.isPackaged) {
    const prodPath = path.join(process.resourcesPath, 'bin', getRustBinaryName());
    if (fs.existsSync(prodPath)) return prodPath;
    return null;
  }

  const devPath = path.join(
    getProjectRoot(),
    'rekordbox_stream',
    'target',
    'release',
    getRustBinaryName(),
  );
  if (fs.existsSync(devPath)) return devPath;
  return null;
}

function getRustBinaryName(): string {
  return process.platform === 'win32' ? 'rkbx_link.exe' : 'rkbx_link';
}

function getRustConfigDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'bin');
  }
  return path.join(getProjectRoot(), 'rekordbox_stream');
}

export function spawnRustProcess(): void {
  if (rustProcess) {
    return;
  }

  const binaryPath = getRustBinaryPath();
  if (!binaryPath) {
    rustStatus = 'not-found';
    lastError = `${getRustBinaryName()} not found. Build with "cargo build --release" in rekordbox_stream/`;
    notifyRenderer();
    return;
  }

  const cwd = getRustConfigDir();

  rustProcess = spawn(binaryPath, [], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  rustStatus = 'running';
  lastError = null;
  notifyRenderer();

  attachLineLogger(rustProcess.stdout, 'rkbx_link:stdout', 'log');
  attachLineLogger(rustProcess.stderr, 'rkbx_link:stderr', 'error');

  rustProcess.on('exit', (code) => {
    rustStatus = code === 0 ? 'stopped' : 'error';
    lastError = code !== 0 ? `Process exited with code ${code}` : null;
    rustProcess = null;
    notifyRenderer();
  });

  rustProcess.on('error', (err) => {
    rustStatus = 'error';
    lastError = err.message;
    rustProcess = null;
    notifyRenderer();
  });
}

export function killRustProcess(): void {
  if (rustProcess) {
    rustProcess.kill();
    rustProcess = null;
  }
  rustStatus = 'stopped';
  lastError = null;
}

export function restartRustProcess(): void {
  killRustProcess();
  spawnRustProcess();
}

export function getRustStatus(): RustStatusInfo {
  return { status: rustStatus, error: lastError };
}

function notifyRenderer(): void {
  const status = getRustStatus();
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(RUST_STATUS_UPDATE, status);
  }
}
