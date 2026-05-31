import { ipcMain } from 'electron';
import { getDebugLogInfo, writeDebugLog, type DebugLogLevel } from '../debugLog';
import { DEBUG_LOG_GET_INFO, DEBUG_LOG_WRITE } from './channels';

const VALID_LEVELS = new Set<DebugLogLevel>(['debug', 'info', 'warn', 'error']);
const MAX_SOURCE_LENGTH = 256;
const MAX_MESSAGE_LENGTH = 4096;

interface WriteDebugLogPayload {
  level?: DebugLogLevel;
  source?: string;
  message?: string;
  details?: unknown;
}

export function registerDebugLogHandlers(): void {
  ipcMain.handle(DEBUG_LOG_WRITE, (_event, payload: WriteDebugLogPayload) => {
    // Validate and clamp all renderer-supplied fields before writing to disk.
    const rawLevel = payload?.level;
    const level: DebugLogLevel = (rawLevel && VALID_LEVELS.has(rawLevel)) ? rawLevel : 'info';

    const rawSource = payload?.source;
    const source = (typeof rawSource === 'string' ? rawSource : 'renderer').slice(0, MAX_SOURCE_LENGTH);

    const rawMessage = payload?.message;
    const message = (typeof rawMessage === 'string' ? rawMessage : '').slice(0, MAX_MESSAGE_LENGTH);

    writeDebugLog(level, source, message, payload?.details);
    return { success: true };
  });

  ipcMain.handle(DEBUG_LOG_GET_INFO, () => {
    return getDebugLogInfo();
  });
}
