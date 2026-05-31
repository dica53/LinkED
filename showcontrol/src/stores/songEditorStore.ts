import { create } from 'zustand';
import type { PatternId } from './wledControlStore';

export type SongEditorPatternId = PatternId;

export type SongEditorSegmentEdge = 'start' | 'end';

export interface SongEditorSegment {
  id: string;
  label: string;
  sourcePhraseIndex: number | null;
  startBeat: number;
  endBeat: number;
  patternId: SongEditorPatternId;
  color: [number, number, number];
  speed: number;
  intensity: number;
  reverse?: boolean;
  segmentSize?: number;
  spacerSize?: number;
  travelSize?: number | undefined;
  fadeType?: 'sharp' | 'smooth';
  decayMs?: number;
  minBrightness?: number;
  maxBrightness?: number;
}

export interface SongEditorSegmentDraft {
  label?: string;
  patternId?: SongEditorPatternId;
  color?: [number, number, number];
  speed?: number;
  intensity?: number;
  reverse?: boolean;
  segmentSize?: number;
  spacerSize?: number;
  travelSize?: number | undefined;
  fadeType?: 'sharp' | 'smooth';
  decayMs?: number;
  minBrightness?: number;
  maxBrightness?: number;
}

export interface SongEditorSegmentSettings {
  patternId: SongEditorPatternId;
  color: [number, number, number];
  speed: number;
  intensity: number;
  reverse?: boolean;
  segmentSize?: number;
  spacerSize?: number;
  travelSize?: number | undefined;
  fadeType?: 'sharp' | 'smooth';
  decayMs?: number;
  minBrightness?: number;
  maxBrightness?: number;
}

export type SongEditorCommonSegmentConfig = Pick<SongEditorSegment, 'patternId' | 'color' | 'speed' | 'intensity'>;

export interface ActiveSegmentPayload {
  trackEpoch: number | null;
  segmentId: string | null;
  label: string | null;
}

interface SongEditorCleanSnapshot {
  titleNormalized: string;
  artistNormalized: string;
  displayTitle: string;
  displayArtist: string;
  endBeat: number;
  bpm: number;
  beatOneTimeSec: number | null;
  segments: SongEditorSegment[];
  selectedSegmentId: string | null;
  configRevision: number;
  lastLoadedAt: string | null;
}

export interface SongEditorRuntimeProfile {
  trackEpoch: number | null;
  titleNormalized: string;
  artistNormalized: string;
}

export interface SongEditorReferencePhrase {
  index: number;
  startBeat: number;
  label: string;
}

type PersistenceStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface SongEditorState {
  titleNormalized: string;
  artistNormalized: string;
  displayTitle: string;
  displayArtist: string;
  endBeat: number;
  bpm: number;
  beatOneTimeSec: number | null;
  /**
   * Offset in beats (0-3) from editor beat 1 to the first audio downbeat.
   * Editor beat 1 = grid.beats[0] from Rekordbox, which is not necessarily a
   * downbeat after a beatgrid re-analysis. This offset shifts the bar/measure
   * grid so bar lines fall on actual audio downbeats.
   */
  barOffset: number;
  segments: SongEditorSegment[];
  referencePhrases: SongEditorReferencePhrase[];
  selectedSegmentId: string | null;
  dirty: boolean;
  persistenceStatus: PersistenceStatus;
  persistenceError: string | null;
  configRevision: number;
  lastLoadedAt: string | null;
  cleanSnapshot: SongEditorCleanSnapshot | null;
  activeSegment: ActiveSegmentPayload;
  runtimeProfile: SongEditorRuntimeProfile;

  loadFromConfig: (
    config: SongConfig,
    referencePhrases?: SongEditorReferencePhrase[],
    beatOneTimeSec?: number | null,
    bpmOverride?: number | null,
  ) => void;
  loadEphemeralFromPhrases: (args: {
    titleNormalized: string;
    artistNormalized: string;
    displayTitle: string;
    displayArtist: string;
    bpm: number;
    endBeat: number;
    beatOneTimeSec?: number | null;
    phrases: SongEditorReferencePhrase[];
  }) => void;
  clearEditor: () => void;
  selectSegment: (id: string | null) => void;
  updateSegment: (id: string, updates: Partial<SongEditorSegment>) => void;
  replaceSegmentSettings: (id: string, settings: SongEditorSegmentSettings) => void;
  updatePhraseSegmentsCommonConfig: (updates: Partial<SongEditorCommonSegmentConfig>) => void;
  resizeSegmentEdge: (id: string, edge: SongEditorSegmentEdge, beat: number) => void;
  addSegmentInGap: (startBeat: number, endBeat: number, draft?: SongEditorSegmentDraft) => string | null;
  removeSegment: (id: string) => void;
  setPersistenceStatus: (status: PersistenceStatus, error?: string | null) => void;
  markSaved: (revision: number) => void;
  setActiveSegment: (payload: ActiveSegmentPayload) => void;
  setRuntimeProfile: (profile: SongEditorRuntimeProfile) => void;
  setReferencePhrases: (phrases: SongEditorReferencePhrase[]) => void;
  seedBeatOneTimeSec: (beatOneTimeSec: number) => void;
  setBeatOneTimeSec: (beatOneTimeSec: number) => void;
  setBarOffset: (barOffset: number) => void;
  setDirty: (dirty: boolean) => void;
  discardUnsavedChanges: () => void;
  setEndBeat: (endBeat: number) => void;
  setBpm: (bpm: number) => void;
}

interface SongConfig {
  trackKey: { titleNormalized: string; artistNormalized: string };
  displayTitle: string;
  displayArtist: string;
  endBeat: number;
  bpm: number;
  beatOneTimeSec: number | null;
  segments: Array<{
    id: string;
    label: string;
    sourcePhraseIndex: number | null;
    startBeat: number;
    endBeat: number;
      pattern: {
      patternId: SongEditorPatternId;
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
    };
  }>;
  revision: number;
  updatedAt: string;
}

const DEFAULT_COLOR: [number, number, number] = [255, 255, 255];
const DEFAULT_SPEED = 1;
const DEFAULT_INTENSITY = 1;

function newId(): string {
  return `seg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function sortByStart(segments: SongEditorSegment[]): SongEditorSegment[] {
  return [...segments].sort((a, b) => a.startBeat - b.startBeat);
}

function cloneSegment(segment: SongEditorSegment): SongEditorSegment {
  return {
    ...segment,
    color: [...segment.color],
  };
}

function cloneSegments(segments: SongEditorSegment[]): SongEditorSegment[] {
  return segments.map(cloneSegment);
}

function replaceSegmentVisualSettings(
  segment: SongEditorSegment,
  settings: SongEditorSegmentSettings,
): SongEditorSegment {
  const next: SongEditorSegment = {
    id: segment.id,
    label: segment.label,
    sourcePhraseIndex: segment.sourcePhraseIndex,
    startBeat: segment.startBeat,
    endBeat: segment.endBeat,
    patternId: settings.patternId,
    color: [...settings.color],
    speed: settings.speed,
    intensity: settings.intensity,
  };

  if (settings.reverse !== undefined) next.reverse = settings.reverse;
  if (settings.segmentSize !== undefined) next.segmentSize = settings.segmentSize;
  if (settings.spacerSize !== undefined) next.spacerSize = settings.spacerSize;
  if (settings.travelSize !== undefined) next.travelSize = settings.travelSize;
  if (settings.fadeType !== undefined) next.fadeType = settings.fadeType;
  if (settings.decayMs !== undefined) next.decayMs = settings.decayMs;
  if (settings.minBrightness !== undefined) next.minBrightness = settings.minBrightness;
  if (settings.maxBrightness !== undefined) next.maxBrightness = settings.maxBrightness;

  return next;
}

function createCleanSnapshot(state: SongEditorCleanSnapshot): SongEditorCleanSnapshot {
  return {
    ...state,
    segments: cloneSegments(state.segments),
  };
}

function clampBeatOneTimeSec(beatOneTimeSec: number): number {
  return Math.max(0, beatOneTimeSec);
}

function getSongEndBeat(endBeat: number, fallbackBeat: number): number {
  return Math.max(fallbackBeat, Math.round(endBeat) || fallbackBeat);
}

function areReferencePhrasesEqual(a: SongEditorReferencePhrase[], b: SongEditorReferencePhrase[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;

  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (!left || !right) return false;
    if (left.index !== right.index) return false;
    if (!Object.is(left.startBeat, right.startBeat)) return false;
    if (left.label !== right.label) return false;
  }

  return true;
}

export const useSongEditorStore = create<SongEditorState>((set, get) => ({
  titleNormalized: '',
  artistNormalized: '',
  displayTitle: '',
  displayArtist: '',
  endBeat: 0,
  bpm: 120,
  beatOneTimeSec: null,
  barOffset: 0,
  segments: [],
  referencePhrases: [],
  selectedSegmentId: null,
  dirty: false,
  persistenceStatus: 'idle',
  persistenceError: null,
  configRevision: 0,
  lastLoadedAt: null,
  cleanSnapshot: null,
  activeSegment: { trackEpoch: null, segmentId: null, label: null },
  runtimeProfile: { trackEpoch: null, titleNormalized: '', artistNormalized: '' },

  loadFromConfig: (config, referencePhrases = [], beatOneTimeSec = null, bpmOverride = null) => {
    const segments: SongEditorSegment[] = config.segments.map((seg) => {
      const base: SongEditorSegment = {
        id: seg.id,
        label: seg.label,
        sourcePhraseIndex: seg.sourcePhraseIndex ?? null,
        startBeat: seg.startBeat,
        endBeat: seg.endBeat,
        patternId: seg.pattern.patternId,
        color: seg.pattern.color,
        speed: seg.pattern.speed,
        intensity: seg.pattern.intensity,
      };
      if (seg.pattern.reverse !== undefined) base.reverse = seg.pattern.reverse;
      if (seg.pattern.decayMs !== undefined) base.decayMs = seg.pattern.decayMs;
      if (seg.pattern.segmentSize !== undefined) base.segmentSize = seg.pattern.segmentSize;
      if (seg.pattern.spacerSize !== undefined) base.spacerSize = seg.pattern.spacerSize;
      if (seg.pattern.travelSize !== undefined) base.travelSize = seg.pattern.travelSize;
      if (seg.pattern.fadeType === 'sharp' || seg.pattern.fadeType === 'smooth') base.fadeType = seg.pattern.fadeType;
      if (seg.pattern.minBrightness !== undefined) base.minBrightness = seg.pattern.minBrightness;
      if (seg.pattern.maxBrightness !== undefined) base.maxBrightness = seg.pattern.maxBrightness;
      return base;
    });

    const sortedSegments = sortByStart(segments);
    const nextState = {
      titleNormalized: config.trackKey.titleNormalized,
      artistNormalized: config.trackKey.artistNormalized,
      displayTitle: config.displayTitle,
      displayArtist: config.displayArtist,
      endBeat: config.endBeat,
      bpm: bpmOverride && bpmOverride > 0 ? bpmOverride : config.bpm,
      beatOneTimeSec: config.beatOneTimeSec ?? beatOneTimeSec,
      segments: sortedSegments,
      referencePhrases,
      selectedSegmentId: sortedSegments[0]?.id ?? null,
      dirty: false,
      persistenceStatus: 'idle' as PersistenceStatus,
      persistenceError: null,
      configRevision: config.revision,
      lastLoadedAt: config.updatedAt,
      activeSegment: { trackEpoch: null, segmentId: null, label: null },
    };

    set({
      ...nextState,
      cleanSnapshot: createCleanSnapshot(nextState),
    });
  },

  loadEphemeralFromPhrases: ({
    titleNormalized,
    artistNormalized,
    displayTitle,
    displayArtist,
    bpm,
    endBeat,
    beatOneTimeSec = null,
    phrases,
  }) => {
    const segments: SongEditorSegment[] = phrases.map((phrase, idx) => {
      const next = phrases[idx + 1];
      const segEnd = next ? Math.max(phrase.startBeat, next.startBeat - 1) : Math.max(phrase.startBeat, endBeat);
      return {
        id: `phrase_${phrase.index}`,
        label: phrase.label || `Phrase ${phrase.index}`,
        sourcePhraseIndex: phrase.index,
        startBeat: phrase.startBeat,
        endBeat: segEnd,
        patternId: 'alternating',
        color: DEFAULT_COLOR,
        speed: DEFAULT_SPEED,
        intensity: DEFAULT_INTENSITY,
      };
    });

    const sortedSegments = sortByStart(segments);
    const nextState = {
      titleNormalized,
      artistNormalized,
      displayTitle,
      displayArtist,
      endBeat,
      bpm,
      beatOneTimeSec,
      segments: sortedSegments,
      referencePhrases: phrases,
      selectedSegmentId: sortedSegments[0]?.id ?? null,
      dirty: false,
      persistenceStatus: 'idle' as PersistenceStatus,
      persistenceError: null,
      configRevision: 0,
      lastLoadedAt: null,
      activeSegment: { trackEpoch: null, segmentId: null, label: null },
    };

    set({
      ...nextState,
      cleanSnapshot: createCleanSnapshot(nextState),
    });
  },

  clearEditor: () => {
    set({
      titleNormalized: '',
      artistNormalized: '',
      displayTitle: '',
      displayArtist: '',
      endBeat: 0,
      bpm: 120,
      beatOneTimeSec: null,
      segments: [],
      referencePhrases: [],
      selectedSegmentId: null,
      dirty: false,
      persistenceStatus: 'idle',
      persistenceError: null,
      configRevision: 0,
      lastLoadedAt: null,
      cleanSnapshot: null,
      activeSegment: { trackEpoch: null, segmentId: null, label: null },
      runtimeProfile: { trackEpoch: null, titleNormalized: '', artistNormalized: '' },
    });
  },

  selectSegment: (id) => set({ selectedSegmentId: id }),

  updateSegment: (id, updates) => {
    set((state) => {
      const idx = state.segments.findIndex((s) => s.id === id);
      if (idx === -1) return state;
      const existing = state.segments[idx];
      if (!existing) return state;
      const next = [...state.segments];
      next[idx] = { ...existing, ...updates };
      return {
        segments: sortByStart(next),
        dirty: true,
        persistenceStatus: 'idle',
        persistenceError: null,
      };
    });
  },

  replaceSegmentSettings: (id, settings) => {
    set((state) => {
      const idx = state.segments.findIndex((s) => s.id === id);
      if (idx === -1) return state;
      const existing = state.segments[idx];
      if (!existing) return state;

      const next = [...state.segments];
      next[idx] = replaceSegmentVisualSettings(existing, settings);

      return {
        segments: sortByStart(next),
        dirty: true,
        persistenceStatus: 'idle',
        persistenceError: null,
      };
    });
  },

  updatePhraseSegmentsCommonConfig: (updates) => {
    set((state) => {
      const phraseSegments = state.segments.filter((segment) => segment.sourcePhraseIndex !== null);
      if (phraseSegments.length === 0) return state;

      return {
        segments: sortByStart(state.segments.map((segment) => {
          if (segment.sourcePhraseIndex === null) return segment;
          return {
            ...segment,
            ...updates,
            ...(updates.color ? { color: [...updates.color] as [number, number, number] } : {}),
          };
        })),
        dirty: true,
        persistenceStatus: 'idle',
        persistenceError: null,
      };
    });
  },

  resizeSegmentEdge: (id, edge, beat) => {
    if (!Number.isFinite(beat)) return;

    set((state) => {
      const segments = sortByStart(state.segments);
      const idx = segments.findIndex((segment) => segment.id === id);
      if (idx === -1) return state;

      const segment = segments[idx];
      if (!segment) return state;

      const prev = segments[idx - 1];
      const next = segments[idx + 1];
      const roundedBeat = Math.round(beat);

      if (edge === 'start') {
        const minStartBeat = prev ? prev.endBeat + 1 : 1;
        const nextStartBeat = Math.max(minStartBeat, Math.min(segment.endBeat, roundedBeat));
        if (nextStartBeat === segment.startBeat) return state;

        segments[idx] = {
          ...segment,
          startBeat: nextStartBeat,
        };
      } else {
        const maxEndBeat = next ? next.startBeat - 1 : getSongEndBeat(state.endBeat, segment.endBeat);
        const nextEndBeat = Math.max(segment.startBeat, Math.min(maxEndBeat, roundedBeat));
        if (nextEndBeat === segment.endBeat) return state;

        segments[idx] = {
          ...segment,
          endBeat: nextEndBeat,
        };
      }

      return {
        segments,
        dirty: true,
        persistenceStatus: 'idle',
        persistenceError: null,
      };
    });
  },

  addSegmentInGap: (startBeat, endBeat, draft) => {
    const { segments } = get();
    if (startBeat > endBeat) return null;
    const overlaps = segments.some(
      (s) => !(endBeat < s.startBeat || startBeat > s.endBeat),
    );
    if (overlaps) return null;
    const id = newId();
    const segment: SongEditorSegment = {
      id,
      label: draft?.label?.trim() ? draft.label.trim() : `Custom ${segments.length + 1}`,
      sourcePhraseIndex: null,
      startBeat,
      endBeat,
      patternId: draft?.patternId ?? 'alternating',
      color: draft?.color ?? DEFAULT_COLOR,
      speed: draft?.speed ?? DEFAULT_SPEED,
      intensity: draft?.intensity ?? DEFAULT_INTENSITY,
      ...(draft?.reverse !== undefined ? { reverse: draft.reverse } : {}),
      ...(draft?.segmentSize !== undefined ? { segmentSize: draft.segmentSize } : {}),
      ...(draft?.spacerSize !== undefined ? { spacerSize: draft.spacerSize } : {}),
      ...(draft?.travelSize !== undefined ? { travelSize: draft.travelSize } : {}),
      ...(draft?.fadeType !== undefined ? { fadeType: draft.fadeType } : {}),
      ...(draft?.decayMs !== undefined ? { decayMs: draft.decayMs } : {}),
      ...(draft?.minBrightness !== undefined ? { minBrightness: draft.minBrightness } : {}),
      ...(draft?.maxBrightness !== undefined ? { maxBrightness: draft.maxBrightness } : {}),
    };
    set((state) => ({
      segments: sortByStart([...state.segments, segment]),
      selectedSegmentId: id,
      dirty: true,
      persistenceStatus: 'idle',
      persistenceError: null,
    }));
    return id;
  },

  removeSegment: (id) => {
    set((state) => {
      const next = state.segments.filter((s) => s.id !== id);
      return {
        segments: next,
        selectedSegmentId: state.selectedSegmentId === id ? (next[0]?.id ?? null) : state.selectedSegmentId,
        dirty: true,
        persistenceStatus: 'idle',
        persistenceError: null,
      };
    });
  },

  setPersistenceStatus: (status, error = null) =>
    set({ persistenceStatus: status, persistenceError: error }),

  markSaved: (revision) =>
    set((state) => {
      const nextState = {
        titleNormalized: state.titleNormalized,
        artistNormalized: state.artistNormalized,
        displayTitle: state.displayTitle,
        displayArtist: state.displayArtist,
        endBeat: state.endBeat,
        bpm: state.bpm,
        beatOneTimeSec: state.beatOneTimeSec,
        segments: state.segments,
        selectedSegmentId: state.selectedSegmentId,
        configRevision: revision,
        lastLoadedAt: state.lastLoadedAt,
      };

      return {
        dirty: false,
        persistenceStatus: 'saved',
        persistenceError: null,
        configRevision: revision,
        cleanSnapshot: createCleanSnapshot(nextState),
      };
    }),

  setActiveSegment: (payload) => set({ activeSegment: payload }),

  setRuntimeProfile: (runtimeProfile) => set({ runtimeProfile }),

  setReferencePhrases: (phrases) =>
    set((state) => (areReferencePhrasesEqual(state.referencePhrases, phrases)
      ? state
      : { referencePhrases: phrases })),

  seedBeatOneTimeSec: (beatOneTimeSec) =>
    set((state) => {
      const nextBeatOneTimeSec = clampBeatOneTimeSec(beatOneTimeSec);
      return state.beatOneTimeSec === nextBeatOneTimeSec ? state : { beatOneTimeSec: nextBeatOneTimeSec };
    }),

  setBeatOneTimeSec: (beatOneTimeSec) =>
    set((state) => {
      const nextBeatOneTimeSec = clampBeatOneTimeSec(beatOneTimeSec);
      return state.beatOneTimeSec === nextBeatOneTimeSec
        ? state
        : {
          beatOneTimeSec: nextBeatOneTimeSec,
          dirty: true,
          persistenceStatus: 'idle',
          persistenceError: null,
        };
    }),

  setBarOffset: (barOffset) =>
    set((state) => {
      const nextBarOffset = ((Math.round(barOffset) % 4) + 4) % 4;
      return state.barOffset === nextBarOffset ? state : { barOffset: nextBarOffset };
    }),

  setDirty: (dirty) => set({ dirty }),

  discardUnsavedChanges: () =>
    set((state) => {
      if (!state.cleanSnapshot) return state;

      const segments = cloneSegments(state.cleanSnapshot.segments);
      const selectedSegmentId = state.selectedSegmentId && segments.some((segment) => segment.id === state.selectedSegmentId)
        ? state.selectedSegmentId
        : state.cleanSnapshot.selectedSegmentId;

      return {
        ...state.cleanSnapshot,
        segments,
        selectedSegmentId,
        dirty: false,
        persistenceStatus: 'idle',
        persistenceError: null,
        activeSegment: { trackEpoch: null, segmentId: null, label: null },
        cleanSnapshot: createCleanSnapshot(state.cleanSnapshot),
      };
    }),

  setEndBeat: (endBeat) => set({ endBeat, dirty: true }),

  setBpm: (bpm) => set({ bpm, dirty: true }),
}));
