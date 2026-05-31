import { create } from 'zustand';
import { sendWledConfig } from '../realtime/wsClient';
import { clampToAllowedSpeed } from '../effects/effectTypes';
import { debugLog } from '../lib/debugLog';

const CONFIG_PUSH_DEBOUNCE_MS = 100;
let configPushTimeout: number | null = null;
let queuedConfigPayload: unknown | null = null;
let nextControlRevision = 0;

const clampChannel = (value: number): number => Math.max(0, Math.min(255, Math.round(value)));

const normalizeColor = (color: [number, number, number]): [number, number, number] => [
  clampChannel(color[0]),
  clampChannel(color[1]),
  clampChannel(color[2]),
];

const isSameColor = (a: [number, number, number], b: [number, number, number]): boolean =>
  a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

const isSameOptionalColor = (
  a: [number, number, number] | undefined,
  b: [number, number, number] | undefined,
): boolean => {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return isSameColor(a, b);
};

const isSameResolvedPhraseAssignment = (
  a: ResolvedPhraseAssignment,
  b: ResolvedPhraseAssignment,
): boolean => (
  a.pattern === b.pattern
  && a.speed === b.speed
  && a.intensity === b.intensity
  && a.reverse === b.reverse
  && a.source === b.source
  && a.rule_id === b.rule_id
  && a.enabled === b.enabled
  && a.priority === b.priority
  && a.start_beat === b.start_beat
  && a.end_beat === b.end_beat
  && a.off === b.off
  && a.segment_size === b.segment_size
  && a.spacer_size === b.spacer_size
  && a.travel_size === b.travel_size
  && a.fade_type === b.fade_type
  && a.decay_ms === b.decay_ms
  && a.min_brightness === b.min_brightness
  && a.max_brightness === b.max_brightness
  && isSameOptionalColor(a.color, b.color)
);

const isSameResolvedPhraseMap = (
  a: Record<number, ResolvedPhraseAssignment>,
  b: Record<number, ResolvedPhraseAssignment>,
): boolean => {
  if (a === b) return true;

  const aEntries = Object.entries(a);
  const bEntries = Object.entries(b);

  if (aEntries.length !== bEntries.length) return false;

  for (const [key, aAssignment] of aEntries) {
    const phraseIndex = Number(key);
    if (!Number.isFinite(phraseIndex)) return false;

    const bAssignment = b[phraseIndex];
    if (!bAssignment) return false;
    if (!isSameResolvedPhraseAssignment(aAssignment, bAssignment)) {
      return false;
    }
  }

  return true;
};

function summarizeRemoteState(remoteState: RemoteWledState): Record<string, unknown> {
  return {
    mode: remoteState.mode,
    appliedRevision: remoteState.appliedRevision,
    pattern: remoteState.pattern,
    speed: remoteState.speed,
    intensity: remoteState.intensity,
    reverse: remoteState.reverse,
    segmentSize: remoteState.segmentSize,
    spacerSize: remoteState.spacerSize,
    travelSize: remoteState.travelSize,
    minBrightness: remoteState.minBrightness,
    maxBrightness: remoteState.maxBrightness,
    color: remoteState.color,
    colorOrder: remoteState.colorOrder,
    trackUid: remoteState.trackUid,
    analysisSig: remoteState.analysisSig,
    resolvedSource: remoteState.resolvedSource,
    runtimeProfileRequestId: remoteState.runtimeProfileRequestId,
    runtimeHasSavedConfig: remoteState.runtimeHasSavedConfig,
    runtimeHasRekordboxPhraseProfile: remoteState.runtimeHasRekordboxPhraseProfile,
    runtimePhraseProfileSource: remoteState.runtimePhraseProfileSource,
    currentPhraseIndex: remoteState.currentPhraseIndex,
    songStructurePhraseCount: remoteState.songStructure?.phrases.length,
    backendHasSongStructure: remoteState.backendHasSongStructure,
    backendSongStructurePhraseCount: remoteState.backendSongStructurePhraseCount,
    backendResolvedPhraseCount: remoteState.backendResolvedPhraseCount,
    resolvedPhraseMapCount: remoteState.resolvedPhraseMap ? Object.keys(remoteState.resolvedPhraseMap).length : undefined,
  };
}

export type PatternId =
  | 'solid'
  | 'alternating'
  | 'colorWave'
  | 'strobePulse'
  | 'colorBlocks'
  | 'dotChase'
  | 'sparkle'
  | 'pingPong'
  | 'wipe'
  | 'breathe'
  | 'comet'
  | 'fillDrain'
  | 'marquee'
  | 'splitExpand'
  | 'gradientShift'
  | 'segmentStrobe'
  | 'heartbeat'
  | 'pixelBlocksChase'
  | 'pixelBlocksPulse'
  | 'pixelBlocksPingPong';
export type ColorOrderId = 'rgb' | 'rbg' | 'grb' | 'gbr' | 'brg' | 'bgr';
export type WledMode = 'manual' | 'auto' | 'songFollow';
export type ProfileSourceId = 'saved' | 'ephemeral' | 'none';
export type ResolvedSourceId =
  | 'manual'
  | 'auto_override'
  | 'auto_override_empty'
  | 'auto_randomized'
  | 'auto_fallback_manual'
  | 'pending_runtime_profile'
  | 'song_follow'
  | 'song_follow_gap'
  | 'default';

export interface SongStructurePhrase {
  index: number;
  start_beat: number;
  label: string;
  has_fill: boolean;
  fill_start: number;
}

export interface SongStructureView {
  mood: string;
  bank: string;
  end_beat: number;
  phrases: SongStructurePhrase[];
}

export interface AutomationBeatOverride {
  id: string;
  enabled?: boolean;
  start_beat: number;
  end_beat: number;
  pattern: PatternId;
  speed: number;
  intensity: number;
  reverse?: boolean;
  priority?: number;
}

export interface ResolvedPhraseAssignment {
  pattern: PatternId;
  color?: [number, number, number];
  speed: number;
  intensity: number;
  reverse?: boolean;
  source: string;
  rule_id?: string | null;
  enabled: boolean;
  priority: number;
  start_beat?: number | null;
  end_beat?: number | null;
  off?: boolean;
  segment_size?: number | null;
  spacer_size?: number | null;
  travel_size?: number | null;
  fade_type?: 'sharp' | 'smooth' | null;
  decay_ms?: number | null;
  min_brightness?: number | null;
  max_brightness?: number | null;
}

const isSameSongStructure = (a: SongStructureView | null, b: SongStructureView | null): boolean => {
  if (a === b) return true;
  if (!a || !b) return a === b;
  if (a.mood !== b.mood || a.bank !== b.bank || a.end_beat !== b.end_beat) return false;
  if (a.phrases.length !== b.phrases.length) return false;

  return a.phrases.every((phrase, index) => {
    const other = b.phrases[index];
    return Boolean(
      other
        && phrase.index === other.index
        && phrase.start_beat === other.start_beat
        && phrase.label === other.label
        && phrase.has_fill === other.has_fill
        && phrase.fill_start === other.fill_start,
    );
  });
};

interface RemoteWledState {
  mode?: WledMode;
  appliedRevision?: number;
  pattern?: PatternId;
  speed?: number;
  intensity?: number;
  reverse?: boolean;
  segmentSize?: number;
  spacerSize?: number;
  travelSize?: number | null;
  fadeType?: 'sharp' | 'smooth';
  minBrightness?: number;
  maxBrightness?: number;
  color?: [number, number, number];
  colorOrder?: ColorOrderId;
  trackUid?: string | null;
  analysisSig?: string | null;
  lastManualPattern?: PatternId;
  resolvedSource?: ResolvedSourceId;
  profileSource?: ProfileSourceId;
  runtimeProfileRequestId?: number;
  runtimeHasSavedConfig?: boolean;
  runtimeHasRekordboxPhraseProfile?: boolean;
  runtimePhraseProfileSource?: 'rekordbox' | 'none';
  currentPhraseIndex?: number | null;
  songStructure?: SongStructureView | null;
  backendHasSongStructure?: boolean;
  backendSongStructurePhraseCount?: number;
  backendResolvedPhraseCount?: number;
  resolvedPhraseMap?: Record<number, ResolvedPhraseAssignment>;
}

interface WledControlState {
  hydrationStatus: 'uninitialized' | 'hydrating' | 'ready';
  mode: WledMode;
  appliedMode: WledMode;
  desiredRevision: number;
  appliedRevision: number;
  activePattern: PatternId;
  lastManualPattern: PatternId;
  manualColor: [number, number, number];
  manualSpeed: number;
  manualIntensity: number;
  manualReverse: boolean;
  color: [number, number, number];
  colorOrder: ColorOrderId;
  speed: number;
  intensity: number;
  reverse: boolean;
  decayMs: number;
  minBrightness: number;
  maxBrightness: number;
  segmentSize: number;
  spacerSize: number;
  travelSize: number | null;
  fadeType: 'sharp' | 'smooth';
  ledSnapshot: number[][];
  ledCount: number;
  targetAddress: string;
  targetPort: number;
  commandPort: number;
  currentPhraseIndex: number | null;
  currentPhraseLabel: string;
  songStructure: SongStructureView | null;
  trackUid: string | null;
  analysisSig: string | null;
  resolvedSource: ResolvedSourceId;
  profileSource: ProfileSourceId;
  runtimeProfileRequestId: number;
  runtimeHasSavedConfig: boolean;
  runtimeHasRekordboxPhraseProfile: boolean;
  runtimePhraseProfileSource: 'rekordbox' | 'none';
  backendHasSongStructure: boolean;
  backendSongStructurePhraseCount: number;
  backendResolvedPhraseCount: number;
  resolvedPhraseMap: Record<number, ResolvedPhraseAssignment>;

  setMode: (mode: WledMode) => void;
  setPattern: (pattern: PatternId) => void;
  setColor: (color: [number, number, number]) => void;
  setColorOrder: (colorOrder: ColorOrderId) => void;
  setSpeed: (speed: number) => void;
  setIntensity: (intensity: number) => void;
  setReverse: (reverse: boolean) => void;
  setDecayMs: (decayMs: number) => void;
  setMinBrightness: (minBrightness: number) => void;
  setMaxBrightness: (maxBrightness: number) => void;
  setSegmentSize: (segmentSize: number) => void;
  setSpacerSize: (spacerSize: number) => void;
  setTravelSize: (travelSize: number | null) => void;
  setFadeType: (fadeType: 'sharp' | 'smooth') => void;
  setLedSnapshot: (data: number[][]) => void;
  setCurrentPhraseIndex: (index: number | null) => void;
  setCurrentPhraseLabel: (label: string) => void;
  setSongStructure: (structure: SongStructureView | null) => void;
  setActivePattern: (pattern: PatternId) => void;
  setActiveSpeed: (speed: number) => void;
  setActiveIntensity: (intensity: number) => void;
  setActiveColor: (color: [number, number, number]) => void;
  setActiveMode: (mode: WledMode) => void;
  setActiveColorOrder: (colorOrder: ColorOrderId) => void;
  applyRemoteState: (remoteState: RemoteWledState) => void;
  setHydrationStatus: (status: WledControlState['hydrationStatus']) => void;
  pushConfig: () => void;
}

export const useWledControlStore = create<WledControlState>((set, get) => {
  const syncSongFollowRuntime = (enabled: boolean) => {
    const electron = window.electronAPI;
    if (!electron) return;
    void electron.setSongFollowEnabled(enabled).catch((err) => {
      console.error('[wled] Failed to sync Song Follow runtime state', err);
    });
  };

  const refreshProfileForAutoMode = () => {
    const electron = window.electronAPI;
    if (!electron) return;
    void electron.refreshSongProfile().catch((err) => {
      console.error('[wled] Failed to refresh song profile for auto mode', err);
    });
  };

  const buildConfigPayload = (revision: number) => {
    const state = get();

    return {
      controlRevision: revision,
      mode: state.mode,
      colorOrder: state.colorOrder,
      intensity: state.manualIntensity,
      reverse: state.manualReverse,
      ...(state.mode === 'manual'
        ? {
            color: state.manualColor,
            pattern: state.lastManualPattern,
            speed: state.manualSpeed,
            segmentSize: state.segmentSize,
            spacerSize: state.spacerSize,
            travelSize: state.travelSize,
            fadeType: state.fadeType,
          }
        : {}),
      decayMs: state.decayMs,
      minBrightness: state.minBrightness,
      maxBrightness: state.maxBrightness,
    };
  };

  const getNextControlRevision = () => {
    nextControlRevision += 1;
    return nextControlRevision;
  };

  const setDesiredRevision = (updates: Partial<WledControlState>) => {
    const revision = getNextControlRevision();
    set({ ...updates, desiredRevision: revision });
    return revision;
  };

  const sendConfigSnapshot = (revision: number) => {
    sendWledConfig(buildConfigPayload(revision));
  };

  const pushConfigNow = () => {
    const revision = getNextControlRevision();
    set({ desiredRevision: revision });
    sendConfigSnapshot(revision);
  };

  const queueConfigPush = (revision: number) => {
    queuedConfigPayload = buildConfigPayload(revision);
    if (configPushTimeout !== null) {
      window.clearTimeout(configPushTimeout);
    }
    configPushTimeout = window.setTimeout(() => {
      const payload = queuedConfigPayload;
      queuedConfigPayload = null;
      configPushTimeout = null;
      if (payload) sendWledConfig(payload);
    }, CONFIG_PUSH_DEBOUNCE_MS);
  };

  return {
  hydrationStatus: 'uninitialized',
  mode: 'auto',
  appliedMode: 'auto',
  desiredRevision: 0,
  appliedRevision: 0,
  activePattern: 'alternating',
  lastManualPattern: 'alternating',
  manualColor: [200, 200, 200],
  manualSpeed: 1,
  manualIntensity: 1,
  manualReverse: false,
  color: [200, 200, 200],
  colorOrder: 'grb',
  speed: 1,
  intensity: 1,
  reverse: false,
  decayMs: 150,
  minBrightness: 0.2,
  maxBrightness: 1,
  segmentSize: 6,
  spacerSize: 6,
  travelSize: null,
  fadeType: 'smooth',
  ledSnapshot: [],
  ledCount: 300,
  targetAddress: '192.168.12.163',
  targetPort: 21324,
  commandPort: 21325,
  currentPhraseIndex: null,
  currentPhraseLabel: '',
  songStructure: null,
  trackUid: null,
  analysisSig: null,
  resolvedSource: 'auto_fallback_manual',
  profileSource: 'none',
  runtimeProfileRequestId: 0,
  runtimeHasSavedConfig: false,
  runtimeHasRekordboxPhraseProfile: false,
  runtimePhraseProfileSource: 'none',
  backendHasSongStructure: false,
  backendSongStructurePhraseCount: 0,
  backendResolvedPhraseCount: 0,
  resolvedPhraseMap: {},

  setMode: (mode) => {
    const state = get();
    if (state.mode === mode) return;
    if (mode === 'songFollow') {
      syncSongFollowRuntime(true);
    } else if (state.mode === 'songFollow') {
      syncSongFollowRuntime(false);
    }
    if (mode === 'auto') {
      refreshProfileForAutoMode();
    }
    if (mode === 'manual') {
      const revision = setDesiredRevision({
        mode,
        activePattern: state.lastManualPattern,
        color: state.manualColor,
        speed: state.manualSpeed,
        intensity: state.manualIntensity,
        reverse: state.manualReverse,
      });
      sendConfigSnapshot(revision);
    } else {
      const revision = setDesiredRevision({ mode });
      sendConfigSnapshot(revision);
    }
  },

  setPattern: (pattern) => {
    const state = get();
    if (state.lastManualPattern === pattern && state.mode === 'manual') return;
    if (state.mode === 'songFollow') {
      syncSongFollowRuntime(false);
    }
    const revision = setDesiredRevision({
      activePattern: pattern,
      lastManualPattern: pattern,
      color: state.manualColor,
      speed: state.manualSpeed,
      intensity: state.manualIntensity,
      reverse: state.manualReverse,
      mode: 'manual',
    });
    sendConfigSnapshot(revision);
  },

  setColor: (color) => {
    const state = get();
    const normalizedColor = normalizeColor(color);
    const updates: Partial<WledControlState> = {};

    if (!isSameColor(state.manualColor, normalizedColor)) {
      updates.manualColor = normalizedColor;
    }
    if (state.mode === 'manual' && !isSameColor(state.color, normalizedColor)) {
      updates.color = normalizedColor;
    }
    if (Object.keys(updates).length === 0) return;

    const revision = setDesiredRevision(updates);
    queueConfigPush(revision);
  },

  setColorOrder: (colorOrder) => {
    if (get().colorOrder === colorOrder) return;
    const revision = setDesiredRevision({ colorOrder });
    sendConfigSnapshot(revision);
  },

  setSpeed: (speed) => {
    const clampedSpeed = clampToAllowedSpeed(speed);
    const state = get();
    const updates: Partial<WledControlState> = {};

    if (state.manualSpeed !== clampedSpeed) {
      updates.manualSpeed = clampedSpeed;
    }
    if (state.mode === 'manual' && state.speed !== clampedSpeed) {
      updates.speed = clampedSpeed;
    }
    if (Object.keys(updates).length === 0) return;

    const revision = setDesiredRevision(updates);
    queueConfigPush(revision);
  },

  setIntensity: (intensity) => {
    const normalizedIntensity = Math.max(0, Math.min(1, intensity));
    const state = get();
    const updates: Partial<WledControlState> = {};

    if (state.manualIntensity !== normalizedIntensity) {
      updates.manualIntensity = normalizedIntensity;
    }
    if (state.intensity !== normalizedIntensity) {
      updates.intensity = normalizedIntensity;
    }
    if (Object.keys(updates).length === 0) return;

    const revision = setDesiredRevision(updates);
    queueConfigPush(revision);
  },

  setReverse: (reverse) => {
    const normalizedReverse = Boolean(reverse);
    const state = get();
    const updates: Partial<WledControlState> = {};

    if (state.manualReverse !== normalizedReverse) {
      updates.manualReverse = normalizedReverse;
    }
    if (state.mode === 'manual' && state.reverse !== normalizedReverse) {
      updates.reverse = normalizedReverse;
    }
    if (Object.keys(updates).length === 0) return;

    const revision = setDesiredRevision(updates);
    queueConfigPush(revision);
  },

  setDecayMs: (decayMs) => {
    const normalizedDecayMs = Math.max(10, Math.min(1000, Math.round(decayMs)));
    if (get().decayMs === normalizedDecayMs) return;
    const revision = setDesiredRevision({ decayMs: normalizedDecayMs });
    queueConfigPush(revision);
  },

  setMinBrightness: (minBrightness) => {
    const { maxBrightness } = get();
    const normalizedMinBrightness = Math.max(0, Math.min(maxBrightness, minBrightness));
    if (get().minBrightness === normalizedMinBrightness) return;
    const revision = setDesiredRevision({ minBrightness: normalizedMinBrightness });
    queueConfigPush(revision);
  },

  setMaxBrightness: (maxBrightness) => {
    const { minBrightness } = get();
    const normalizedMaxBrightness = Math.max(minBrightness, Math.min(1, maxBrightness));
    if (get().maxBrightness === normalizedMaxBrightness) return;
    const revision = setDesiredRevision({ maxBrightness: normalizedMaxBrightness });
    queueConfigPush(revision);
  },

  setSegmentSize: (segmentSize) => {
    const clamped = Math.max(1, Math.min(50, Math.round(segmentSize)));
    if (get().segmentSize === clamped) return;
    const revision = setDesiredRevision({ segmentSize: clamped });
    queueConfigPush(revision);
  },

  setSpacerSize: (spacerSize) => {
    const clamped = Math.max(0, Math.min(50, Math.round(spacerSize)));
    if (get().spacerSize === clamped) return;
    const revision = setDesiredRevision({ spacerSize: clamped });
    queueConfigPush(revision);
  },

  setTravelSize: (travelSize) => {
    const clamped = travelSize === null ? null : Math.max(1, Math.min(50, Math.round(travelSize)));
    if (get().travelSize === clamped) return;
    const revision = setDesiredRevision({ travelSize: clamped });
    queueConfigPush(revision);
  },

  setFadeType: (fadeType) => {
    if (get().fadeType === fadeType) return;
    const revision = setDesiredRevision({ fadeType });
    queueConfigPush(revision);
  },

  setLedSnapshot: (data) => {
    if (!Array.isArray(data)) return;
    const ledCount = data.length > 0 ? data.length : get().ledCount;
    set({ ledSnapshot: data, ledCount });
  },

  setCurrentPhraseIndex: (index) => {
    if (get().currentPhraseIndex === index) return;
    set({ currentPhraseIndex: index });
  },

  setCurrentPhraseLabel: (label) => {
    if (get().currentPhraseLabel === label) return;
    set({ currentPhraseLabel: label });
  },

  setSongStructure: (structure) => {
    set((state) => {
      if (state.songStructure === structure) return state;
      return {
        ...state,
        songStructure: structure,
      };
    });
  },

  // Setters for backend-reported state (no pushConfig to avoid feedback loop)
  setActivePattern: (pattern) => {
    get().applyRemoteState({ pattern });
  },
  setActiveSpeed: (speed) => {
    get().applyRemoteState({ speed });
  },
  setActiveIntensity: (intensity) => {
    get().applyRemoteState({ intensity });
  },
  setActiveColor: (color) => {
    get().applyRemoteState({ color });
  },
  setActiveMode: (mode) => {
    get().applyRemoteState({ mode });
  },
  setActiveColorOrder: (colorOrder) => {
    get().applyRemoteState({ colorOrder });
  },
  applyRemoteState: (remoteState) => {
    set((state) => {
      const updates: Partial<WledControlState> = {};
      const effectiveMode = remoteState.mode ?? state.mode;
      const shouldHydrateManualIntent = state.hydrationStatus !== 'ready' && state.desiredRevision === 0;

      if (state.hydrationStatus !== 'ready') {
        updates.hydrationStatus = 'ready';
      }

      if (typeof remoteState.appliedRevision === 'number') {
        const appliedRevision = Math.max(0, Math.floor(remoteState.appliedRevision));
        nextControlRevision = Math.max(nextControlRevision, appliedRevision);
        if (state.appliedRevision !== appliedRevision) {
          updates.appliedRevision = appliedRevision;
        }
      }

      if (remoteState.mode) {
        if (state.appliedMode !== remoteState.mode) {
          updates.appliedMode = remoteState.mode;
        }
        if (shouldHydrateManualIntent && state.mode !== remoteState.mode) {
          updates.mode = remoteState.mode;
        }
      }

      if (remoteState.pattern && state.activePattern !== remoteState.pattern) {
        updates.activePattern = remoteState.pattern;
        if (effectiveMode === 'manual' && shouldHydrateManualIntent) {
          updates.lastManualPattern = remoteState.pattern;
        }
      }

      if (typeof remoteState.speed === 'number') {
        const clampedSpeed = clampToAllowedSpeed(remoteState.speed);
        if (state.speed !== clampedSpeed) {
          updates.speed = clampedSpeed;
        }
        if (effectiveMode === 'manual' && shouldHydrateManualIntent && state.manualSpeed !== clampedSpeed) {
          updates.manualSpeed = clampedSpeed;
        }
      }

      if (typeof remoteState.intensity === 'number') {
        const normalizedIntensity = Math.max(0, Math.min(1, remoteState.intensity));
        if (state.intensity !== normalizedIntensity) {
          updates.intensity = normalizedIntensity;
        }
        if (effectiveMode === 'manual' && shouldHydrateManualIntent && state.manualIntensity !== normalizedIntensity) {
          updates.manualIntensity = normalizedIntensity;
        }
      }

      if (typeof remoteState.reverse === 'boolean') {
        if (state.reverse !== remoteState.reverse) {
          updates.reverse = remoteState.reverse;
        }
        if (effectiveMode === 'manual' && shouldHydrateManualIntent && state.manualReverse !== remoteState.reverse) {
          updates.manualReverse = remoteState.reverse;
        }
      }

      if (typeof remoteState.segmentSize === 'number') {
        const normalizedSegmentSize = Math.max(1, Math.min(50, Math.round(remoteState.segmentSize)));
        if (state.segmentSize !== normalizedSegmentSize) {
          updates.segmentSize = normalizedSegmentSize;
        }
      }

      if (typeof remoteState.spacerSize === 'number') {
        const normalizedSpacerSize = Math.max(0, Math.min(50, Math.round(remoteState.spacerSize)));
        if (state.spacerSize !== normalizedSpacerSize) {
          updates.spacerSize = normalizedSpacerSize;
        }
      }

      if (remoteState.travelSize === null) {
        if (state.travelSize !== null) {
          updates.travelSize = null;
        }
      } else if (typeof remoteState.travelSize === 'number') {
        const normalizedTravelSize = Math.max(1, Math.min(50, Math.round(remoteState.travelSize)));
        if (state.travelSize !== normalizedTravelSize) {
          updates.travelSize = normalizedTravelSize;
        }
      }

      if (remoteState.fadeType === 'sharp' || remoteState.fadeType === 'smooth') {
        if (state.fadeType !== remoteState.fadeType) {
          updates.fadeType = remoteState.fadeType;
        }
      }

      if (typeof remoteState.minBrightness === 'number' || typeof remoteState.maxBrightness === 'number') {
        const nextMin = Math.max(0, Math.min(1, remoteState.minBrightness ?? state.minBrightness));
        const nextMax = Math.max(0, Math.min(1, remoteState.maxBrightness ?? state.maxBrightness));
        const normalizedMin = Math.min(nextMin, nextMax);
        const normalizedMax = Math.max(nextMin, nextMax);
        if (state.minBrightness !== normalizedMin) {
          updates.minBrightness = normalizedMin;
        }
        if (state.maxBrightness !== normalizedMax) {
          updates.maxBrightness = normalizedMax;
        }
      }

      if (remoteState.color) {
        const normalizedColor = normalizeColor(remoteState.color);
        if (!isSameColor(state.color, normalizedColor)) {
          updates.color = normalizedColor;
        }
        if (effectiveMode === 'manual' && shouldHydrateManualIntent && !isSameColor(state.manualColor, normalizedColor)) {
          updates.manualColor = normalizedColor;
        }
      }

      if (remoteState.colorOrder && shouldHydrateManualIntent && state.colorOrder !== remoteState.colorOrder) {
        updates.colorOrder = remoteState.colorOrder;
      }

      if (remoteState.trackUid !== undefined && state.trackUid !== remoteState.trackUid) {
        updates.trackUid = remoteState.trackUid;
      }

      if (remoteState.analysisSig !== undefined && state.analysisSig !== remoteState.analysisSig) {
        updates.analysisSig = remoteState.analysisSig;
      }

      if (remoteState.lastManualPattern && shouldHydrateManualIntent && state.lastManualPattern !== remoteState.lastManualPattern) {
        updates.lastManualPattern = remoteState.lastManualPattern;
      }

      if (remoteState.resolvedSource && state.resolvedSource !== remoteState.resolvedSource) {
        updates.resolvedSource = remoteState.resolvedSource;
      }

      if (remoteState.profileSource && state.profileSource !== remoteState.profileSource) {
        updates.profileSource = remoteState.profileSource;
      }

      if (
        remoteState.runtimeProfileRequestId !== undefined
        && state.runtimeProfileRequestId !== remoteState.runtimeProfileRequestId
      ) {
        updates.runtimeProfileRequestId = remoteState.runtimeProfileRequestId;
      }

      if (
        remoteState.runtimeHasSavedConfig !== undefined
        && state.runtimeHasSavedConfig !== remoteState.runtimeHasSavedConfig
      ) {
        updates.runtimeHasSavedConfig = remoteState.runtimeHasSavedConfig;
      }

      if (
        remoteState.runtimeHasRekordboxPhraseProfile !== undefined
        && state.runtimeHasRekordboxPhraseProfile !== remoteState.runtimeHasRekordboxPhraseProfile
      ) {
        updates.runtimeHasRekordboxPhraseProfile = remoteState.runtimeHasRekordboxPhraseProfile;
      }

      if (
        remoteState.runtimePhraseProfileSource !== undefined
        && state.runtimePhraseProfileSource !== remoteState.runtimePhraseProfileSource
      ) {
        updates.runtimePhraseProfileSource = remoteState.runtimePhraseProfileSource;
      }

      if (remoteState.currentPhraseIndex !== undefined && state.currentPhraseIndex !== remoteState.currentPhraseIndex) {
        updates.currentPhraseIndex = remoteState.currentPhraseIndex;
      }

      if (remoteState.songStructure !== undefined && !isSameSongStructure(state.songStructure, remoteState.songStructure)) {
        updates.songStructure = remoteState.songStructure;
      }

      if (
        remoteState.backendHasSongStructure !== undefined
        && state.backendHasSongStructure !== remoteState.backendHasSongStructure
      ) {
        updates.backendHasSongStructure = remoteState.backendHasSongStructure;
      }

      if (
        remoteState.backendSongStructurePhraseCount !== undefined
        && state.backendSongStructurePhraseCount !== remoteState.backendSongStructurePhraseCount
      ) {
        updates.backendSongStructurePhraseCount = remoteState.backendSongStructurePhraseCount;
      }

      if (
        remoteState.backendResolvedPhraseCount !== undefined
        && state.backendResolvedPhraseCount !== remoteState.backendResolvedPhraseCount
      ) {
        updates.backendResolvedPhraseCount = remoteState.backendResolvedPhraseCount;
      }

      if (remoteState.resolvedPhraseMap !== undefined) {
        if (!isSameResolvedPhraseMap(state.resolvedPhraseMap, remoteState.resolvedPhraseMap)) {
          updates.resolvedPhraseMap = remoteState.resolvedPhraseMap;
        }
      }

      if (Object.keys(updates).length > 0) {
        debugLog('renderer:wled-store', 'Applied remote WLED state', {
          updates: Object.keys(updates),
          next: summarizeRemoteState(remoteState),
        });
      }

      if (Object.keys(updates).length === 0) return state;
      return {
        ...state,
        ...updates,
      };
    });
  },

  setHydrationStatus: (status) => {
    if (get().hydrationStatus === status) return;
    set({ hydrationStatus: status });
  },

  pushConfig: () => {
    if (configPushTimeout !== null) {
      window.clearTimeout(configPushTimeout);
      configPushTimeout = null;
    }
    queuedConfigPayload = null;
    pushConfigNow();
  },
};
});
