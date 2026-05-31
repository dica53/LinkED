import dgram from 'node:dgram';
import { StateCache } from './stateCache';
import type { SongRuntimeProfile } from './songRuntime';
import { resolveRuntimeProfileFromBackendKeys } from './songRuntime';

const WLED_COMMAND_HOST = '127.0.0.1';
const WLED_COMMAND_PORT = 21325;
const WLED_SNAPSHOT_PORT = 4461;

let commandSocket: dgram.Socket | null = null;
let snapshotSocket: dgram.Socket | null = null;
let broadcastFn: ((data: { address: string; value: unknown }) => void) | null = null;
let cacheRef: StateCache | null = null;
let pendingResolveSignature = '';

function resolvePendingRuntimeProfile(
  titleKey: string,
  artistKey: string,
  requestId: number | undefined,
  mode: 'auto' | 'manual' | 'songFollow',
): void {
  if (!titleKey) return;

  void resolveRuntimeProfileFromBackendKeys(titleKey, artistKey, requestId, mode, true).catch((err) => {
    console.error('[bridge:wled] failed to resolve runtime profile:', err);
  });
}

export function startWled(
  stateCache: StateCache,
  broadcast: (data: { address: string; value: unknown }) => void,
): void {
  commandSocket = dgram.createSocket('udp4');
  snapshotSocket = dgram.createSocket('udp4');
  broadcastFn = broadcast;
  cacheRef = stateCache;

  snapshotSocket.on('message', (msg: Buffer) => {
    const payload = msg.toString();
    try {
      const parsed = JSON.parse(payload);
      if (parsed && parsed.type === 'state') {
        stateCache.set('/wled/state', payload);
        broadcast({ address: '/wled/state', value: payload });
        if (parsed.awaiting_runtime_profile === true) {
          const titleKey = typeof parsed.current_master_title_key === 'string'
            ? parsed.current_master_title_key
            : '';
          const artistKey = typeof parsed.current_master_artist_key === 'string'
            ? parsed.current_master_artist_key
            : '';
          const requestId = typeof parsed.runtime_profile_request_id === 'number'
            ? parsed.runtime_profile_request_id
            : undefined;
          const mode = parsed.mode === 'manual' || parsed.mode === 'songFollow'
            ? parsed.mode
            : 'auto';
          const signature = `${requestId ?? ''}|${titleKey}|${artistKey}|${mode}`;
          if (signature !== pendingResolveSignature) {
            pendingResolveSignature = signature;
            resolvePendingRuntimeProfile(titleKey, artistKey, requestId, mode);
          }
        } else {
          pendingResolveSignature = '';
        }
        return;
      }
      if (parsed && parsed.type === 'automation') {
        stateCache.set('/wled/automation', payload);
        broadcast({ address: '/wled/automation', value: payload });
        return;
      }
      if (parsed && parsed.type === 'song_follow_active_segment') {
        stateCache.set('/song_follow/active_segment', payload);
        broadcast({ address: '/song_follow/active_segment', value: payload });
        return;
      }
    } catch {
      // not JSON, treat as snapshot
    }
    stateCache.set('/wled/snapshot', payload);
    broadcast({ address: '/wled/snapshot', value: payload });
  });

  snapshotSocket.on('listening', () => {
    // ready
  });

  snapshotSocket.on('error', (err: Error) => {
    console.error('[bridge] WLED snapshot socket error:', err);
  });

  snapshotSocket.bind(WLED_SNAPSHOT_PORT, WLED_COMMAND_HOST);
}

export function sendWledCommand(payload: string): void {
  if (!commandSocket) return;
  commandSocket.send(payload, WLED_COMMAND_PORT, WLED_COMMAND_HOST, (err) => {
    if (err) {
      console.error('[bridge] WLED command send error:', err);
    }
  });
}

export function sendSongRuntimeProfile(profile: SongRuntimeProfile): void {
  const payload = JSON.stringify({ song_runtime_profile: profile });
  sendWledCommand(payload);
  if (cacheRef && broadcastFn) {
    const cached = JSON.stringify({ type: 'song_runtime_profile_pushed', profile });
    cacheRef.set('/song_follow/latest_profile', cached);
    broadcastFn({ address: '/song_follow/latest_profile', value: cached });
  }
}

export function sendSongFollowMode(enabled: boolean): void {
  const payload = JSON.stringify({ song_follow: enabled ? 'on' : 'off' });
  sendWledCommand(payload);
}

export function stopWled(): void {
  if (commandSocket) {
    try { commandSocket.close(); } catch { /* ignore */ }
    commandSocket = null;
  }
  if (snapshotSocket) {
    try { snapshotSocket.close(); } catch { /* ignore */ }
    snapshotSocket = null;
  }
  broadcastFn = null;
  cacheRef = null;
  pendingResolveSignature = '';
}
