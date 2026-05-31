import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export type DebugLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface DebugLogInfo {
  filePath: string | null;
  sessionId: string | null;
}

const LOG_FILE_NAME = 'lightlink-debug.log';

let debugLogFilePath: string | null = null;
let debugLogSessionId: string | null = null;
let consoleTeeInstalled = false;

const originalConsole = {
  debug: console.debug.bind(console),
  info: console.info.bind(console),
  log: console.log.bind(console),
  warn: console.warn.bind(console),
  error: console.error.bind(console),
};

function serializeForLog(value: unknown): string {
  const seen = new WeakSet<object>();

  return JSON.stringify(value, (_key, currentValue) => {
    if (currentValue instanceof Error) {
      return {
        name: currentValue.name,
        message: currentValue.message,
        stack: currentValue.stack,
      };
    }

    if (typeof currentValue === 'bigint') {
      return `${currentValue.toString()}n`;
    }

    if (typeof currentValue === 'function') {
      return `[Function ${currentValue.name || 'anonymous'}]`;
    }

    if (typeof currentValue === 'object' && currentValue !== null) {
      if (seen.has(currentValue)) {
        return '[Circular]';
      }
      seen.add(currentValue);
    }

    return currentValue;
  }) ?? 'null';
}

function formatConsoleArgs(args: unknown[]): string {
  return args.map((arg) => {
    if (typeof arg === 'string') {
      return arg.replace(/\r?\n/g, ' | ');
    }

    try {
      return serializeForLog(arg);
    } catch {
      return String(arg);
    }
  }).join(' ');
}

function appendDebugLogLine(line: string): void {
  if (!debugLogFilePath) return;

  try {
    fs.appendFileSync(debugLogFilePath, `${line}\n`, 'utf8');
  } catch {
    // Ignore logger write failures to avoid cascading runtime issues.
  }
}

export function writeDebugLog(
  level: DebugLogLevel,
  source: string,
  message: string,
  details?: unknown,
): void {
  const timestamp = new Date().toISOString();
  const normalizedMessage = message.replace(/\r?\n/g, ' | ');
  const suffix = details === undefined ? '' : ` ${serializeForLog(details)}`;
  appendDebugLogLine(`${timestamp} [${level.toUpperCase()}] [${source}] ${normalizedMessage}${suffix}`);
}

export function initDebugLog(): DebugLogInfo {
  if (!debugLogFilePath) {
    const logsDir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    debugLogFilePath = path.join(logsDir, LOG_FILE_NAME);
    debugLogSessionId = new Date().toISOString();
    appendDebugLogLine('');
    appendDebugLogLine(`========== LightLink session ${debugLogSessionId} ==========`);
  }

  return getDebugLogInfo();
}

export function installMainProcessConsoleTee(): void {
  if (consoleTeeInstalled) return;

  const consoleMethodLevels: Array<[keyof typeof originalConsole, DebugLogLevel]> = [
    ['debug', 'debug'],
    ['info', 'info'],
    ['log', 'info'],
    ['warn', 'warn'],
    ['error', 'error'],
  ];

  for (const [methodName, level] of consoleMethodLevels) {
    console[methodName] = (...args: unknown[]) => {
      originalConsole[methodName](...args);
      writeDebugLog(level, 'electron:console', formatConsoleArgs(args));
    };
  }

  consoleTeeInstalled = true;
}

export function getDebugLogInfo(): DebugLogInfo {
  return {
    filePath: debugLogFilePath,
    sessionId: debugLogSessionId,
  };
}
