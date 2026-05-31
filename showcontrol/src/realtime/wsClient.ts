import { useRealtimeStore } from '../stores/realtimeStore';
import { useDeckRealtimeStore } from '../stores/deckRealtimeStore';
import { debugLog, errorLog, infoLog, warnLog } from '../lib/debugLog';

const WS_URL = 'ws://localhost:3000';
const RECONNECT_DELAY = 2000;
const SNAPSHOT_FLUSH_MS = 33;
const DECK_FLUSH_MS = 33;

let ws: WebSocket | null = null;
let reconnectTimeout: number | null = null;
let wledStorePromise: Promise<typeof import('../stores/wledControlStore')> | null = null;
type WledStoreState = ReturnType<typeof import('../stores/wledControlStore').useWledControlStore.getState>;
let wledStoreStatePromise: Promise<WledStoreState> | null = null;
let wledStoreState: WledStoreState | null = null;
let pendingLedSnapshot: number[][] | null = null;
let snapshotFlushTimeout: number | null = null;
let pendingDeckTelemetry = new Map<string, unknown>();
let deckFlushTimeout: number | null = null;
let shouldReconnect = true;

const DECK_ROUTE_PREFIXES = ['/beat/', '/beatgrid/', '/time/', '/bpm/', '/waveform/', '/duration/', '/track/', '/song_structure/', '/phrase/', '/master/'];
const COALESCED_DECK_PREFIXES = ['/beat/', '/time/', '/bpm/', '/waveform/', '/duration/'];

function clearPendingRealtimeBuffers(): void {
  if (snapshotFlushTimeout !== null) {
    clearTimeout(snapshotFlushTimeout);
    snapshotFlushTimeout = null;
  }
  pendingLedSnapshot = null;

  if (deckFlushTimeout !== null) {
    clearTimeout(deckFlushTimeout);
    deckFlushTimeout = null;
  }
  pendingDeckTelemetry = new Map<string, unknown>();
}

function isRelevantDebugAddress(address: string): boolean {
  return address === '/master/deck_index'
    || /^\/track\/(master|\d+)\/(title|artist)$/.test(address)
    || /^\/song_structure\/(master|\d+)\/json$/.test(address)
    || /^\/phrase\/(master|\d+)\/(index|label)$/.test(address)
    || address === '/wled/state';
}

function summarizeDebugValue(address: string, value: unknown): unknown {
  if (/^\/song_structure\/(master|\d+)\/json$/.test(address) && typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as {
        mood?: string;
        bank?: string;
        end_beat?: number;
        phrases?: unknown[];
      };
      return {
        mood: parsed.mood ?? null,
        bank: parsed.bank ?? null,
        endBeat: parsed.end_beat ?? null,
        phraseCount: Array.isArray(parsed.phrases) ? parsed.phrases.length : 0,
      };
    } catch {
      return { parseError: true, rawLength: value.length };
    }
  }

  if (address === '/wled/state') {
    let state = value;
    if (typeof value === 'string') {
      try {
        state = JSON.parse(value);
      } catch {
        return { parseError: true, rawLength: value.length };
      }
    }

    if (state && typeof state === 'object') {
      const s = state as Record<string, unknown>;
      return {
        mode: s.mode ?? null,
        applied_revision: s.applied_revision ?? null,
        pattern: s.pattern ?? null,
        profile_source: s.profile_source ?? null,
        resolved_source: s.resolved_source ?? null,
        resolved_rule_id: s.resolved_rule_id ?? null,
        runtime_profile_request_id: s.runtime_profile_request_id ?? null,
        runtime_has_saved_config: s.runtime_has_saved_config ?? null,
        runtime_has_rekordbox_phrase_profile: s.runtime_has_rekordbox_phrase_profile ?? null,
        runtime_phrase_profile_source: s.runtime_phrase_profile_source ?? null,
        current_phrase_index: s.current_phrase_index ?? null,
        awaiting_runtime_profile: s.awaiting_runtime_profile ?? null,
        has_song_structure: s.has_song_structure ?? null,
        song_structure_phrase_count: s.song_structure_phrase_count ?? null,
        resolved_phrase_count: s.resolved_phrase_count ?? null,
        track_uid: s.track_uid ?? null,
        analysis_sig: s.analysis_sig ?? null,
      };
    }
  }

  return value;
}

function shouldRouteToDeckStore(address: string): boolean {
  return DECK_ROUTE_PREFIXES.some((prefix) => address.startsWith(prefix));
}

function shouldCoalesceDeckTelemetry(address: string): boolean {
  return COALESCED_DECK_PREFIXES.some((prefix) => address.startsWith(prefix));
}

function flushDeckTelemetry(): void {
  deckFlushTimeout = null;
  if (pendingDeckTelemetry.size === 0) return;

  const deckStore = useDeckRealtimeStore.getState();
  for (const [address, value] of pendingDeckTelemetry.entries()) {
    deckStore.applyOscMessage(address, value);
  }
  pendingDeckTelemetry = new Map<string, unknown>();
}

function queueDeckTelemetry(address: string, value: unknown): void {
  pendingDeckTelemetry.set(address, value);
  if (deckFlushTimeout !== null) return;

  deckFlushTimeout = window.setTimeout(flushDeckTelemetry, DECK_FLUSH_MS);
}

function getWledStoreModule(): Promise<typeof import('../stores/wledControlStore')> {
  if (!wledStorePromise) {
    wledStorePromise = import('../stores/wledControlStore');
  }

  return wledStorePromise;
}

function getWledStoreState(): Promise<WledStoreState> {
  if (wledStoreState) {
    return Promise.resolve(wledStoreState);
  }

  if (!wledStoreStatePromise) {
    wledStoreStatePromise = getWledStoreModule().then(({ useWledControlStore }) => {
      const state = useWledControlStore.getState();
      wledStoreState = state;
      return state;
    });
  }

  return wledStoreStatePromise;
}

function withWledStore(callback: (store: WledStoreState) => void): void {
  if (wledStoreState) {
    callback(wledStoreState);
    return;
  }

  void getWledStoreState().then(callback);
}

function flushPendingLedSnapshot(): void {
  snapshotFlushTimeout = null;
  const snapshot = pendingLedSnapshot;
  pendingLedSnapshot = null;
  if (!snapshot) return;

  withWledStore((wled) => {
    wled.setLedSnapshot(snapshot);
  });
}

function queueLedSnapshot(snapshot: number[][]): void {
  pendingLedSnapshot = snapshot;
  if (snapshotFlushTimeout !== null) return;

  snapshotFlushTimeout = window.setTimeout(flushPendingLedSnapshot, SNAPSHOT_FLUSH_MS);
}

function parseResolvedPhraseMap(
  value: unknown,
): Record<number, import('../stores/wledControlStore').ResolvedPhraseAssignment> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const parsed: Record<number, import('../stores/wledControlStore').ResolvedPhraseAssignment> = {};
  for (const [key, rawEntry] of Object.entries(value as Record<string, unknown>)) {
    const phraseIndex = Number(key);
    if (!Number.isFinite(phraseIndex) || phraseIndex < 0) {
      continue;
    }
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      continue;
    }

    const entry = rawEntry as Record<string, unknown>;
    if (
      typeof entry.pattern !== 'string'
      || typeof entry.speed !== 'number'
      || typeof entry.intensity !== 'number'
      || typeof entry.source !== 'string'
      || typeof entry.enabled !== 'boolean'
      || typeof entry.priority !== 'number'
    ) {
      continue;
    }

    parsed[phraseIndex] = {
      pattern: entry.pattern as import('../stores/wledControlStore').PatternId,
      ...(Array.isArray(entry.color)
        && entry.color.length === 3
        && entry.color.every((channel) => typeof channel === 'number')
        ? { color: [entry.color[0], entry.color[1], entry.color[2]] as [number, number, number] }
        : {}),
      speed: entry.speed,
      intensity: entry.intensity,
      ...(typeof entry.reverse === 'boolean' ? { reverse: entry.reverse } : {}),
      source: entry.source,
      ...(typeof entry.rule_id === 'string' || entry.rule_id === null ? { rule_id: entry.rule_id } : {}),
      enabled: entry.enabled,
      priority: entry.priority,
      ...(typeof entry.start_beat === 'number' ? { start_beat: entry.start_beat } : {}),
      ...(typeof entry.end_beat === 'number' ? { end_beat: entry.end_beat } : {}),
      ...(typeof entry.off === 'boolean' ? { off: entry.off } : {}),
      ...(typeof entry.segment_size === 'number' || entry.segment_size === null ? { segment_size: entry.segment_size } : {}),
      ...(typeof entry.spacer_size === 'number' || entry.spacer_size === null ? { spacer_size: entry.spacer_size } : {}),
      ...(typeof entry.travel_size === 'number' || entry.travel_size === null ? { travel_size: entry.travel_size } : {}),
      ...(entry.fade_type === 'sharp' || entry.fade_type === 'smooth' || entry.fade_type === null
        ? { fade_type: entry.fade_type }
        : {}),
      ...(typeof entry.decay_ms === 'number' || entry.decay_ms === null ? { decay_ms: entry.decay_ms } : {}),
      ...(typeof entry.min_brightness === 'number' || entry.min_brightness === null ? { min_brightness: entry.min_brightness } : {}),
      ...(typeof entry.max_brightness === 'number' || entry.max_brightness === null ? { max_brightness: entry.max_brightness } : {}),
    };
  }

  return parsed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseSongStructure(
  value: unknown,
): import('../stores/wledControlStore').SongStructureView | null {
  let structure: unknown = value;
  if (typeof value === 'string') {
    try {
      structure = JSON.parse(value);
    } catch {
      return null;
    }
  }

  if (!isRecord(structure)) return null;
  if (typeof structure.mood !== 'string' || typeof structure.bank !== 'string' || typeof structure.end_beat !== 'number') {
    return null;
  }
  if (!Array.isArray(structure.phrases)) return null;

  return {
    mood: structure.mood,
    bank: structure.bank,
    end_beat: structure.end_beat,
    phrases: structure.phrases as import('../stores/wledControlStore').SongStructureView['phrases'],
  };
}

export function connectWebSocket(): void {
  shouldReconnect = true;

  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  useRealtimeStore.getState().setWsStatus('connecting');
  useRealtimeStore.getState().setFeaturesHydration('hydrating');
  withWledStore((wled) => {
    wled.setHydrationStatus('hydrating');
  });

  ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    console.log('[WS] Connected');
    infoLog('renderer:ws', 'Connected to realtime bridge');
    useRealtimeStore.getState().setWsStatus('connected');
  };

  ws.onclose = () => {
    console.log('[WS] Disconnected');
    warnLog('renderer:ws', 'Disconnected from realtime bridge', { shouldReconnect });
    clearPendingRealtimeBuffers();
    useRealtimeStore.getState().reset();
    useDeckRealtimeStore.getState().reset();
    useRealtimeStore.getState().setWsStatus('disconnected');
    useRealtimeStore.getState().setFeaturesHydration(shouldReconnect ? 'hydrating' : 'uninitialized');
    withWledStore((wled) => {
      wled.setHydrationStatus(shouldReconnect ? 'hydrating' : 'uninitialized');
    });
    ws = null;
    if (shouldReconnect) {
      scheduleReconnect();
    }
  };

  ws.onerror = (error) => {
    console.error('[WS] Error:', error);
    errorLog('renderer:ws', 'WebSocket error', error);
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      handleMessage(data);
    } catch (e) {
      console.error('[WS] Parse error:', e);
      errorLog('renderer:ws', 'Failed to parse WebSocket payload', {
        error: e,
        raw: typeof event.data === 'string' ? event.data : String(event.data),
      });
    }
  };
}

function handleMessage(data: { address: string; value: unknown }): void {
  const { address, value } = data;
  if (isRelevantDebugAddress(address)) {
    debugLog('renderer:ws:message', 'Received relevant realtime message', {
      address,
      value: summarizeDebugValue(address, value),
    });
  }

  const store = useRealtimeStore.getState();
  if (shouldRouteToDeckStore(address)) {
    if (shouldCoalesceDeckTelemetry(address)) {
      queueDeckTelemetry(address, value);
    } else {
      useDeckRealtimeStore.getState().applyOscMessage(address, value);
    }
  }

  if (address === '/beat/master' || address === '/beat/0') {
    store.updateFeature('beat', Number(value));
  } else if (address === '/bpm/master/current' || address === '/bpm/0/current' || address === '/bpm/0') {
    store.updateFeature('bpm', Number(value));
  } else if (address === '/bpm/master/original' || address === '/bpm/0/original') {
    store.updateFeature('originalBpm', Number(value));
  } else if (address === '/waveform/0' || address === '/waveform/master') {
    if (typeof value === 'number') {
      store.updateFeature('waveformHeight', value);
    }
  } else if (address === '/track/master/title' || address === '/track/0/title') {
    store.updateFeature('trackTitle', String(value));
    if (address === '/track/master/title' && String(value ?? '').trim() === '') {
      withWledStore((wled) => {
        wled.setSongStructure(null);
        wled.setCurrentPhraseIndex(null);
        wled.setCurrentPhraseLabel('');
      });
    }
  } else if (address === '/track/master/artist' || address === '/track/0/artist') {
    store.updateFeature('trackArtist', String(value));
  } else if (address === '/song_structure/master/json' || address === '/song_structure/0/json') {
    const structure = parseSongStructure(value);
    withWledStore((wled) => {
      wled.setSongStructure(structure);
    });
  } else if (address === '/wled/snapshot') {
    let snapshot: unknown = value;
    if (typeof value === 'string') {
      try {
        snapshot = JSON.parse(value);
      } catch {
        snapshot = null;
      }
    }
    if (Array.isArray(snapshot)) {
      queueLedSnapshot(snapshot as number[][]);
    }
  } else if (address === '/song_follow/latest_profile') {
    let payload: unknown = value;
    if (typeof value === 'string') {
      try {
        payload = JSON.parse(value);
      } catch {
        payload = null;
      }
    }

    const profilePayload = payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>).profile
      : null;
    const profile = profilePayload && typeof profilePayload === 'object'
      ? profilePayload as Record<string, unknown>
      : null;
    const runtimeProfile = {
      trackEpoch: profile && typeof profile.track_epoch === 'number' ? profile.track_epoch : null,
      titleNormalized: profile && typeof profile.title_key === 'string' ? profile.title_key : '',
      artistNormalized: profile && typeof profile.artist_key === 'string' ? profile.artist_key : '',
    };
    const hasCompleteRuntimeProfile = runtimeProfile.trackEpoch !== null
      && runtimeProfile.titleNormalized.trim().length > 0
      && runtimeProfile.artistNormalized.trim().length > 0;

    void import('../stores/songEditorStore').then(({ useSongEditorStore }) => {
      const state = useSongEditorStore.getState();

      if (!hasCompleteRuntimeProfile) {
        return;
      }

      state.setRuntimeProfile(runtimeProfile);

      // Do not clear active segment on track_epoch changes.
      // song_follow can emit rapidly changing epoch values while a single track is active,
      // and clearing here causes UI flicker to "gap / off" between valid segment updates.
    });
  } else if (address === '/song_follow/active_segment') {
    let payload: unknown = value;
    if (typeof value === 'string') {
      try {
        payload = JSON.parse(value);
      } catch {
        payload = null;
      }
    }
    if (payload && typeof payload === 'object') {
      const p = payload as Record<string, unknown>;
      const trackEpoch = typeof p.track_epoch === 'number' ? p.track_epoch : null;
      const segmentId = typeof p.segment_id === 'string' ? p.segment_id : null;
      const label = typeof p.label === 'string' ? p.label : null;
      void import('../stores/songEditorStore').then(({ useSongEditorStore }) => {
        const state = useSongEditorStore.getState();
        const profileMatchesEditor = trackEpoch !== null
          && state.runtimeProfile.titleNormalized === state.titleNormalized
          && state.runtimeProfile.artistNormalized === state.artistNormalized;

        if (!profileMatchesEditor) {
          return;
        }

        state.setActiveSegment({ trackEpoch, segmentId, label });
      });
    }
  } else if (address === '/phrase/master/index') {
    const phraseIndex = Number(value);
    withWledStore((wled) => {
      wled.setCurrentPhraseIndex(Number.isFinite(phraseIndex) && phraseIndex >= 0 ? phraseIndex : null);
    });
  } else if (address === '/phrase/master/label') {
    withWledStore((wled) => {
      wled.setCurrentPhraseLabel(String(value ?? ''));
    });
  } else if (address === '/wled/state') {
    let state: unknown = value;
    if (typeof value === 'string') {
      try {
        state = JSON.parse(value);
      } catch {
        state = null;
      }
    }
    if (state && typeof state === 'object') {
      const s = state as {
        mode?: 'manual' | 'auto' | 'songFollow';
        applied_revision?: number;
        appliedRevision?: number;
        pattern?: string;
        last_manual_pattern?: string;
        speed?: number;
        intensity?: number;
        reverse?: boolean;
        segment_size?: number;
        segmentSize?: number;
        spacer_size?: number;
        spacerSize?: number;
        travel_size?: number | null;
        travelSize?: number | null;
        fade_type?: string;
        fadeType?: string;
        min_brightness?: number;
        minBrightness?: number;
        max_brightness?: number;
        maxBrightness?: number;
        color?: number[];
        colorOrder?: string;
        track_uid?: string;
        analysis_sig?: string;
        resolved_source?: import('../stores/wledControlStore').ResolvedSourceId;
        resolved_rule_id?: string | null;
        profile_source?: import('../stores/wledControlStore').ProfileSourceId;
        runtime_profile_request_id?: number;
        runtime_has_saved_config?: boolean;
        runtime_has_rekordbox_phrase_profile?: boolean;
        runtime_phrase_profile_source?: string;
        current_phrase_index?: number | null;
        awaiting_runtime_profile?: boolean;
        song_structure?: import('../stores/wledControlStore').SongStructureView | null;
        has_song_structure?: boolean;
        song_structure_phrase_count?: number;
        resolved_phrase_count?: number;
        resolved_phrase_map?: Record<string, unknown>;
      };
      const resolvedPhraseMap = parseResolvedPhraseMap(s.resolved_phrase_map);
      const songStructure = parseSongStructure(s.song_structure);
      withWledStore((wled) => {
        wled.applyRemoteState({
          ...(s.mode === 'auto' || s.mode === 'manual' || s.mode === 'songFollow' ? { mode: s.mode } : {}),
          ...(typeof s.applied_revision === 'number'
            ? { appliedRevision: s.applied_revision }
            : typeof s.appliedRevision === 'number'
              ? { appliedRevision: s.appliedRevision }
              : {}),
          ...(typeof s.pattern === 'string' ? { pattern: s.pattern as import('../stores/wledControlStore').PatternId } : {}),
          ...(typeof s.last_manual_pattern === 'string'
            ? { lastManualPattern: s.last_manual_pattern as import('../stores/wledControlStore').PatternId }
            : {}),
          ...(typeof s.speed === 'number' ? { speed: s.speed } : {}),
          ...(typeof s.intensity === 'number' ? { intensity: s.intensity } : {}),
          ...(typeof s.reverse === 'boolean' ? { reverse: s.reverse } : {}),
          ...(typeof s.segment_size === 'number'
            ? { segmentSize: s.segment_size }
            : typeof s.segmentSize === 'number'
              ? { segmentSize: s.segmentSize }
              : {}),
          ...(typeof s.spacer_size === 'number'
            ? { spacerSize: s.spacer_size }
            : typeof s.spacerSize === 'number'
              ? { spacerSize: s.spacerSize }
              : {}),
          ...(s.travel_size === null
            ? { travelSize: null }
            : typeof s.travel_size === 'number'
              ? { travelSize: s.travel_size }
              : s.travelSize === null
                ? { travelSize: null }
                : typeof s.travelSize === 'number'
                  ? { travelSize: s.travelSize }
                  : {}),
          ...((s.fade_type === 'sharp' || s.fade_type === 'smooth')
            ? { fadeType: s.fade_type }
            : (s.fadeType === 'sharp' || s.fadeType === 'smooth')
              ? { fadeType: s.fadeType }
              : {}),
          ...(typeof s.min_brightness === 'number'
            ? { minBrightness: s.min_brightness }
            : typeof s.minBrightness === 'number'
              ? { minBrightness: s.minBrightness }
              : {}),
          ...(typeof s.max_brightness === 'number'
            ? { maxBrightness: s.max_brightness }
            : typeof s.maxBrightness === 'number'
              ? { maxBrightness: s.maxBrightness }
              : {}),
          ...(Array.isArray(s.color) && s.color.length === 3 ? { color: s.color as [number, number, number] } : {}),
          ...(typeof s.colorOrder === 'string'
            ? { colorOrder: s.colorOrder as import('../stores/wledControlStore').ColorOrderId }
            : {}),
          ...(typeof s.track_uid === 'string' ? { trackUid: s.track_uid } : { trackUid: null }),
          ...(typeof s.analysis_sig === 'string' ? { analysisSig: s.analysis_sig } : { analysisSig: null }),
          ...(s.resolved_source ? { resolvedSource: s.resolved_source } : {}),
          ...(s.profile_source ? { profileSource: s.profile_source } : {}),
          ...(typeof s.runtime_profile_request_id === 'number'
            ? { runtimeProfileRequestId: s.runtime_profile_request_id }
            : {}),
          ...(typeof s.runtime_has_saved_config === 'boolean'
            ? { runtimeHasSavedConfig: s.runtime_has_saved_config }
            : {}),
          ...(typeof s.runtime_has_rekordbox_phrase_profile === 'boolean'
            ? { runtimeHasRekordboxPhraseProfile: s.runtime_has_rekordbox_phrase_profile }
            : {}),
          ...(s.runtime_phrase_profile_source === 'rekordbox' || s.runtime_phrase_profile_source === 'none'
            ? { runtimePhraseProfileSource: s.runtime_phrase_profile_source }
            : {}),
          ...(typeof s.current_phrase_index === 'number' || s.current_phrase_index === null
            ? { currentPhraseIndex: s.current_phrase_index }
            : {}),
          ...(s.song_structure !== undefined ? { songStructure } : {}),
          ...(typeof s.has_song_structure === 'boolean'
            ? { backendHasSongStructure: s.has_song_structure }
            : {}),
          ...(typeof s.song_structure_phrase_count === 'number'
            ? { backendSongStructurePhraseCount: s.song_structure_phrase_count }
            : {}),
          ...(typeof s.resolved_phrase_count === 'number'
            ? { backendResolvedPhraseCount: s.resolved_phrase_count }
            : {}),
          ...(resolvedPhraseMap ? { resolvedPhraseMap } : {}),
        });
      });
    }
  }
}

function scheduleReconnect(): void {
  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
  }

  reconnectTimeout = window.setTimeout(() => {
    console.log('[WS] Reconnecting...');
    connectWebSocket();
  }, RECONNECT_DELAY);
}

export function disconnectWebSocket(): void {
  shouldReconnect = false;

  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  clearPendingRealtimeBuffers();

  if (ws) {
    ws.close();
    ws = null;
  }

  useRealtimeStore.getState().reset();
  useDeckRealtimeStore.getState().reset();
  useRealtimeStore.getState().setWsStatus('disconnected');
  useRealtimeStore.getState().setFeaturesHydration('uninitialized');
  withWledStore((wled) => {
    wled.setHydrationStatus('uninitialized');
  });
}

export function isConnected(): boolean {
  return ws !== null && ws.readyState === WebSocket.OPEN;
}

export function sendWledConfig(config: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    console.warn('[WS] Cannot send WLED config, socket not connected');
    warnLog('renderer:ws', 'Skipped WLED config send because socket is not connected', config);
    return;
  }
  debugLog('renderer:ws', 'Sending WLED config', config);
  ws.send(JSON.stringify({ type: 'wled:config', payload: config }));
}
