import { create } from 'zustand';
import { Strip, EditorMode, Vec2, EffectConfig, EffectType, STRIP_EFFECT_TYPES } from '../types';
import { Scene, SceneGroup } from '../types/scene';
import { defaultEffect, clampToAllowedSpeed, EFFECT_TYPE_DEFAULTS } from '../effects/effectTypes';
import { v4 as uuidv4 } from 'uuid';

// Lazy import to avoid circular dependency - will be resolved at runtime
let sceneStoreModule: typeof import('./sceneStore') | null = null;
let sceneStorePromise: Promise<typeof import('./sceneStore')> | null = null;

const getSceneStore = () => {
  if (!sceneStoreModule) {
    throw new Error('Scene store not loaded. Call ensureSceneStoreLoaded() first.');
  }
  return sceneStoreModule.useSceneStore;
};

const ensureSceneStoreLoaded = async () => {
  if (sceneStoreModule) return;
  if (!sceneStorePromise) {
    sceneStorePromise = import('./sceneStore');
  }
  sceneStoreModule = await sceneStorePromise;
};

interface AppState {
  strips: Strip[];
  backgroundImage: string | null;
  backgroundSize: Vec2 | null;
  globalBrightness: number;
  globalGamma: number;
  editorMode: EditorMode;
  selectedStripId: string | null;

  addStrip: (start: Vec2, end: Vec2) => string;
  updateStrip: (id: string, updates: Partial<Strip>) => void;
  removeStrip: (id: string) => void;
  selectStrip: (id: string | null) => void;
  setEditorMode: (mode: EditorMode) => void;
  setBackgroundImage: (url: string | null, size: Vec2 | null) => void;
  importSvgStrips: (strips: Strip[], backgroundSize: Vec2) => void;
  setGlobalBrightness: (value: number) => void;
  setGlobalGamma: (value: number) => void;
  exportConfig: () => Promise<AppConfig>;
  loadConfig: (config: unknown) => Promise<void>;
}

export interface AppConfig {
  version: number;
  strips: Strip[];
  backgroundImage: string | null;
  backgroundSize: Vec2 | null;
  globalBrightness?: number;
  globalGamma?: number;
  // Scene data (optional for backwards compatibility)
  scenes?: Scene[];
  sceneGroups?: SceneGroup[];
}

const APP_CONFIG_VERSION = 1;
const DEFAULT_GLOBAL_BRIGHTNESS = 1.2;
const DEFAULT_GLOBAL_GAMMA = 0.9;

const QUANTIZED_SPEED_EFFECT_TYPES = new Set<EffectType>([
  'beatPulse',
  'dotChase',
  'scannerTrail',
  'sparkle',
  'wipe',
  'breathe',
  'strobePulse',
  'comet',
  'fillDrain',
  'marquee',
  'pingPong',
  'splitExpand',
  'gradientShift',
  'segmentStrobe',
  'heartbeat',
]);

type GenericEffectDefaults = Partial<Pick<EffectConfig, 'decayMs' | 'minBrightness' | 'maxBrightness' | 'speed' | 'intensity' | 'reverse'>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isEffectType = (value: unknown): value is EffectType =>
  typeof value === 'string' && STRIP_EFFECT_TYPES.includes(value as EffectType);

const toNumber = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const clampNumber = (
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number => {
  const numeric = toNumber(value, fallback);
  return Math.min(max, Math.max(min, numeric));
};

const normalizeVec2 = (value: unknown): Vec2 | null => {
  if (!isRecord(value)) return null;
  const x = toNumber(value.x, NaN);
  const y = toNumber(value.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
};

const normalizeEffect = (value: unknown): EffectConfig => {
  if (!isRecord(value)) {
    return { ...defaultEffect };
  }

  const type = isEffectType(value.type) ? value.type : defaultEffect.type;
  const typeDefaults = (EFFECT_TYPE_DEFAULTS[type] ?? {}) as GenericEffectDefaults;
  const color = toNumber(value.color, defaultEffect.color);
  const decayMs = toNumber(value.decayMs, typeDefaults.decayMs ?? defaultEffect.decayMs);
  const minBrightness = toNumber(value.minBrightness, typeDefaults.minBrightness ?? defaultEffect.minBrightness);
  const maxBrightness = toNumber(value.maxBrightness, typeDefaults.maxBrightness ?? defaultEffect.maxBrightness);
  const rawSpeed = clampNumber(value.speed, 0, 5, typeDefaults.speed ?? defaultEffect.speed);
  const speed = QUANTIZED_SPEED_EFFECT_TYPES.has(type) ? clampToAllowedSpeed(rawSpeed) : rawSpeed;
  const intensity = clampNumber(value.intensity, 0, 1, typeDefaults.intensity ?? defaultEffect.intensity);
  const reverse = typeof value.reverse === 'boolean' ? value.reverse : typeDefaults.reverse ?? false;

  return {
    ...defaultEffect,
    type,
    color,
    decayMs,
    minBrightness,
    maxBrightness,
    speed,
    intensity,
    reverse,
  };
};

const normalizeStrip = (value: unknown): Strip | null => {
  if (!isRecord(value)) return null;

  const start = normalizeVec2(value.start);
  const end = normalizeVec2(value.end);
  if (!start || !end) return null;

  // Required fields
  if (value.type !== 'strip') return null;
  if (typeof value.enabled !== 'boolean') return null;

  const id =
    typeof value.id === 'string' && value.id.trim().length > 0 ? value.id : uuidv4();
  const name =
    typeof value.name === 'string' && value.name.trim().length > 0
      ? value.name.trim()
      : undefined;

  return {
    id,
    name,
    type: value.type,
    start,
    end,
    ledCount: clampNumber(value.ledCount, 1, 200, 1),
    ledSize: clampNumber(value.ledSize, 4, 64, 12),
    effect: normalizeEffect(value.effect),
    enabled: value.enabled,
  };
};

const sanitizeBackgroundImage = (url: string | null): string | null => {
  if (!url) return null;
  if (url.startsWith('blob:')) return null;
  return url;
};

const normalizeConfig = (config: unknown): AppConfig => {
  if (!isRecord(config)) {
    throw new Error('Config file must be an object.');
  }

  const version = toNumber(config.version, APP_CONFIG_VERSION);
  if (version !== APP_CONFIG_VERSION) {
    throw new Error(`Unsupported config version ${version}.`);
  }

  const stripsRaw = Array.isArray(config.strips) ? config.strips : [];
  const strips = stripsRaw.map(normalizeStrip).filter((s): s is Strip => s !== null);
  const backgroundImage =
    typeof config.backgroundImage === 'string'
      ? sanitizeBackgroundImage(config.backgroundImage)
      : null;
  const backgroundSize = normalizeVec2(config.backgroundSize);
  const globalBrightness = clampNumber(
    config.globalBrightness,
    0.5,
    2.0,
    DEFAULT_GLOBAL_BRIGHTNESS
  );
  const globalGamma = clampNumber(
    config.globalGamma,
    0.6,
    1.4,
    DEFAULT_GLOBAL_GAMMA
  );

  // Parse scenes if present
  const scenesRaw = Array.isArray(config.scenes) ? config.scenes : [];
  const scenes = scenesRaw.filter((s): s is Scene => isRecord(s) && typeof s.id === 'string');

  const sceneGroupsRaw = Array.isArray(config.sceneGroups) ? config.sceneGroups : [];
  const sceneGroups = sceneGroupsRaw.filter((g): g is SceneGroup => isRecord(g) && typeof g.id === 'string');

  return {
    version: APP_CONFIG_VERSION,
    strips,
    backgroundImage,
    backgroundSize,
    globalBrightness,
    globalGamma,
    scenes,
    sceneGroups,
  };
};

export const useAppStore = create<AppState>((set, get) => ({
  strips: [],
  backgroundImage: null,
  backgroundSize: null,
  globalBrightness: DEFAULT_GLOBAL_BRIGHTNESS,
  globalGamma: DEFAULT_GLOBAL_GAMMA,
  editorMode: 'select',
  selectedStripId: null,

  addStrip: (start, end) => {
    const id = uuidv4();
    const strip: Strip = {
      id,
      type: 'strip',
      start,
      end,
      ledCount: 0,
      ledSize: 12,
      effect: { ...defaultEffect },
      enabled: true,
    };
    set((state) => ({ strips: [...state.strips, strip] }));
    return id;
  },

  updateStrip: (id, updates) => {
    set((state) => ({
      strips: state.strips.map((s) =>
        s.id === id ? { ...s, ...updates } : s
      ),
    }));
  },

  removeStrip: (id) => {
    set((state) => ({
      strips: state.strips.filter((s) => s.id !== id),
      selectedStripId: state.selectedStripId === id ? null : state.selectedStripId,
    }));
  },

  selectStrip: (id) => {
    set((state) => ({
      selectedStripId: state.selectedStripId === id ? null : id,
    }));
  },

  setEditorMode: (mode) => {
    set({ editorMode: mode, selectedStripId: null });
  },

  setBackgroundImage: (url, size) => {
    set({ backgroundImage: url, backgroundSize: size });
  },

  importSvgStrips: (strips, backgroundSize) => {
    set({
      strips,
      backgroundImage: null,
      backgroundSize,
      selectedStripId: null,
      editorMode: 'select',
    });
  },

  setGlobalBrightness: (value) => {
    set({
      globalBrightness: clampNumber(
        value,
        0.5,
        2.0,
        DEFAULT_GLOBAL_BRIGHTNESS
      ),
    });
  },

  setGlobalGamma: (value) => {
    set({
      globalGamma: clampNumber(value, 0.6, 1.4, DEFAULT_GLOBAL_GAMMA),
    });
  },

  exportConfig: async () => {
    const state = get();
    await ensureSceneStoreLoaded();
    const useSceneStore = getSceneStore();
    const sceneState = useSceneStore.getState();

    return {
      version: APP_CONFIG_VERSION,
      strips: state.strips,
      backgroundImage: sanitizeBackgroundImage(state.backgroundImage),
      backgroundSize: state.backgroundSize,
      globalBrightness: state.globalBrightness,
      globalGamma: state.globalGamma,
      scenes: sceneState.scenes,
      sceneGroups: sceneState.sceneGroups,
    };
  },

  loadConfig: async (config) => {
    const normalized = normalizeConfig(config);
    set({
      strips: normalized.strips,
      backgroundImage: normalized.backgroundImage,
      backgroundSize: normalized.backgroundSize,
      globalBrightness: normalized.globalBrightness ?? DEFAULT_GLOBAL_BRIGHTNESS,
      globalGamma: normalized.globalGamma ?? DEFAULT_GLOBAL_GAMMA,
      selectedStripId: null,
      editorMode: 'select',
    });

    // Load scenes if present
    if (normalized.scenes || normalized.sceneGroups) {
      await ensureSceneStoreLoaded();
      const useSceneStore = getSceneStore();
      useSceneStore.getState().loadScenes({
        version: 1,
        scenes: normalized.scenes ?? [],
        sceneGroups: normalized.sceneGroups ?? [],
      });
    }
  },
}));
