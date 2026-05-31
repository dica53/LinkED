export type DebugLogLevel = 'debug' | 'info' | 'warn' | 'error';

function sendDebugLog(level: DebugLogLevel, source: string, message: string, details?: unknown): void {
  if (!window.electronAPI) return;

  void window.electronAPI.writeDebugLog({
    level,
    source,
    message,
    ...(details === undefined ? {} : { details }),
  }).catch(() => {
    // Ignore logging transport errors so diagnostics never break the UI.
  });
}

export function debugLog(source: string, message: string, details?: unknown): void {
  sendDebugLog('debug', source, message, details);
}

export function infoLog(source: string, message: string, details?: unknown): void {
  sendDebugLog('info', source, message, details);
}

export function warnLog(source: string, message: string, details?: unknown): void {
  sendDebugLog('warn', source, message, details);
}

export function errorLog(source: string, message: string, details?: unknown): void {
  sendDebugLog('error', source, message, details);
}
