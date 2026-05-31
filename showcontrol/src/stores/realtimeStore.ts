import { create } from 'zustand';
import { FeatureState, WsStatus } from '../types';

interface RealtimeState {
  wsStatus: WsStatus;
  featuresHydration: 'uninitialized' | 'hydrating' | 'ready';
  features: FeatureState;
  pulseValue: number;
  lastBeat: number;

  setWsStatus: (status: WsStatus) => void;
  setFeaturesHydration: (status: RealtimeState['featuresHydration']) => void;
  updateFeature: <K extends keyof FeatureState>(key: K, value: FeatureState[K]) => void;
  setPulseValue: (value: number) => void;
  setLastBeat: (beat: number) => void;
  tick: (dt: number, decayMs: number) => void;
  /** Reset all runtime state to defaults. Call on WebSocket disconnect. */
  reset: () => void;
}

const defaultFeatures: FeatureState = {
  beat: 0,
  bpm: 120,
  originalBpm: 0,
  waveformHeight: 0.5,
  trackTitle: '',
  trackArtist: '',
};

export const useRealtimeStore = create<RealtimeState>((set, get) => ({
  wsStatus: 'connecting',
  featuresHydration: 'uninitialized',
  features: { ...defaultFeatures },
  pulseValue: 0,
  lastBeat: 0,

  setWsStatus: (status) => set({ wsStatus: status }),

  setFeaturesHydration: (status) => set({ featuresHydration: status }),

  // TODO(perf): updateFeature is called on every incoming WebSocket message (beat, bpm,
  // waveformHeight, etc.). Each call triggers a Zustand set() and a React re-render for
  // all subscribers. If profiling reveals render pressure, consider batching updates that
  // arrive within the same animation frame (e.g., via a rAF flush queue) before calling
  // set() once per frame. Do not add batching without auditing all consumers first.
  updateFeature: (key, value) => {
    set((state) => ({
      ...(state.featuresHydration !== 'ready' ? { featuresHydration: 'ready' as const } : {}),
      features: { ...state.features, [key]: value },
    }));
  },

  setPulseValue: (value) => set({ pulseValue: value }),

  setLastBeat: (beat) => set({ lastBeat: beat }),

  reset: () =>
    set({
      wsStatus: 'disconnected',
      featuresHydration: 'uninitialized',
      features: { ...defaultFeatures },
      pulseValue: 0,
      lastBeat: 0,
    }),

  tick: (dt, decayMs) => {
    const state = get();
    const currentBeatFloor = Math.floor(state.features.beat);
    const lastBeatFloor = Math.floor(state.lastBeat);

    let newPulse = state.pulseValue;

    // Detect beat transition: either beat increased, or wrapped from 3.x to 0.x
    const beatIncreased = state.features.beat > state.lastBeat;
    const beatWrapped = state.lastBeat > 2.5 && state.features.beat < 1.5;

    if (currentBeatFloor !== lastBeatFloor && (beatIncreased || beatWrapped)) {
      newPulse = 1.0;
    }

    newPulse *= Math.exp(-dt / decayMs);

    set({
      pulseValue: newPulse,
      lastBeat: state.features.beat,
    });
  },
}));
