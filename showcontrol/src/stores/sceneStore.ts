import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import {
  Scene,
  SceneGroup,
  ActiveSceneState,
  HotkeyBinding,
  SceneFixtureConfig,
  SceneExport,
  TransitionConfig,
} from '../types/scene';
import { EffectConfig } from '../types';
import { hexColorToNumber } from '@/lib/color';
import { useColorSchemeStore } from './colorSchemeStore';
import { useAppStore } from './appStore';
import { useRealtimeStore } from './realtimeStore';
import { hotkeysEqual, isReservedHotkey, eventToHotkey, isModifierKey } from '../scenes/utils/hotkeyUtils';
import { musicalDurationToMs } from '../scenes/utils/durationUtils';

interface SceneState {
  // Scene data
  scenes: Scene[];
  sceneGroups: SceneGroup[];

  // Playback state
  activeScene: ActiveSceneState | null;
  queuedSceneId: string | null;

  // UI state
  selectedSceneId: string | null;
  editingSceneId: string | null;
  isRecordingHotkey: boolean;
  hotkeyConflict: { sceneId: string; hotkey: HotkeyBinding } | null;

  // Timing tracking
  currentBar: number;
  currentBeatInBar: number;

  // Actions - Scene CRUD
  createScene: (name: string, fromCurrentStrips?: boolean) => string;
  updateScene: (id: string, updates: Partial<Scene>) => void;
  deleteScene: (id: string) => void;
  duplicateScene: (id: string) => string;
  reorderScenes: (sceneIds: string[]) => void;
  selectScene: (id: string | null) => void;
  setEditingScene: (id: string | null) => void;

  // Actions - Scene Fixture Config
  addFixtureToScene: (sceneId: string, fixtureId: string) => void;
  removeFixtureFromScene: (sceneId: string, fixtureId: string) => void;
  updateSceneFixtureConfig: (
    sceneId: string,
    fixtureId: string,
    updates: Partial<SceneFixtureConfig>
  ) => void;
  setFixtureEnabled: (sceneId: string, fixtureId: string, enabled: boolean | undefined) => void;
  updateSceneFixtureEffect: (
    sceneId: string,
    fixtureId: string,
    effect: Partial<EffectConfig> | undefined
  ) => void;
  captureCurrentFixtureConfigs: (sceneId: string) => void;

  // Actions - Hotkeys
  setSceneHotkey: (sceneId: string, hotkey: HotkeyBinding | null) => void;
  startRecordingHotkey: (sceneId: string) => void;
  stopRecordingHotkey: () => void;
  checkHotkeyConflict: (hotkey: HotkeyBinding, excludeSceneId?: string) => string | null;

  // Actions - Playback
  triggerScene: (sceneId: string, immediate?: boolean) => void;
  stopScene: () => void;
  queueScene: (sceneId: string) => void;
  cancelQueuedScene: () => void;

  // Actions - Scene Groups
  createGroup: (name: string) => string;
  updateGroup: (id: string, updates: Partial<SceneGroup>) => void;
  deleteGroup: (id: string) => void;
  addSceneToGroup: (groupId: string, sceneId: string) => void;
  removeSceneFromGroup: (groupId: string, sceneId: string) => void;

  // Actions - Persistence
  exportScenes: () => SceneExport;
  loadScenes: (data: SceneExport) => void;
  clearScenes: () => void;

  // Internal
  tick: (dt: number) => void;
  handleKeyDown: (e: KeyboardEvent) => boolean;
}

const SCENE_EXPORT_VERSION = 1;

const createDefaultTransition = (): TransitionConfig => ({
  type: 'crossfade',
  duration: { bars: 0, beats: 2 },
  easing: 'easeInOut',
});

function getDefaultSceneColor(sceneCount: number): number {
  const schemeColors = useColorSchemeStore.getState().colors;
  const nextColor = schemeColors[sceneCount % schemeColors.length]?.hex;
  return nextColor ? hexColorToNumber(nextColor) ?? 0x00c8ff : 0x00c8ff;
}

export const useSceneStore = create<SceneState>()(
  subscribeWithSelector((set, get) => ({
    // Initial state
    scenes: [],
    sceneGroups: [],
    activeScene: null,
    queuedSceneId: null,
    selectedSceneId: null,
    editingSceneId: null,
    isRecordingHotkey: false,
    hotkeyConflict: null,
    currentBar: 0,
    currentBeatInBar: 0,

    // Scene CRUD
    createScene: (name, fromCurrentStrips = true) => {
      const id = uuidv4();
      const appState = useAppStore.getState();
      const now = Date.now();
      const sceneCount = get().scenes.length;

      // Capture current fixture configs - only store enabled overrides if different from fixture default
      const fixtureConfigs: SceneFixtureConfig[] = fromCurrentStrips
        ? appState.strips.map((fixture) => ({
            fixtureId: fixture.id,
            // Only store effect override, enabled defaults to fixture's own enabled state
            effect: { ...fixture.effect },
            enabled: fixture.enabled, // Capture current enabled state
          }))
        : [];

      const scene: Scene = {
        id,
        name,
        createdAt: now,
        updatedAt: now,
        color: getDefaultSceneColor(sceneCount),
        fixtureConfigs,
        globalSettings: {
          globalBrightness: appState.globalBrightness,
          globalGamma: appState.globalGamma,
        },
        autoAdvance: false,
        transitionIn: createDefaultTransition(),
        sortOrder: sceneCount,
      };

      set((state) => ({
        scenes: [...state.scenes, scene],
        selectedSceneId: id,
      }));

      return id;
    },

    updateScene: (id, updates) => {
      set((state) => ({
        scenes: state.scenes.map((s) =>
          s.id === id ? { ...s, ...updates, updatedAt: Date.now() } : s
        ),
      }));
    },

    deleteScene: (id) => {
      set((state) => ({
        scenes: state.scenes.filter((s) => s.id !== id),
        selectedSceneId: state.selectedSceneId === id ? null : state.selectedSceneId,
        editingSceneId: state.editingSceneId === id ? null : state.editingSceneId,
        activeScene: state.activeScene?.sceneId === id ? null : state.activeScene,
        queuedSceneId: state.queuedSceneId === id ? null : state.queuedSceneId,
        sceneGroups: state.sceneGroups.map((g) => ({
          ...g,
          sceneIds: g.sceneIds.filter((sid) => sid !== id),
        })),
      }));
    },

    duplicateScene: (id) => {
      const scene = get().scenes.find((s) => s.id === id);
      if (!scene) return '';

      const newId = uuidv4();
      const now = Date.now();

      const newScene: Scene = {
        ...scene,
        id: newId,
        name: `${scene.name} (Copy)`,
        createdAt: now,
        updatedAt: now,
        hotkey: undefined,
        sortOrder: get().scenes.length,
      };

      set((state) => ({
        scenes: [...state.scenes, newScene],
        selectedSceneId: newId,
      }));

      return newId;
    },

    reorderScenes: (sceneIds) => {
      set((state) => ({
        scenes: state.scenes
          .map((s) => ({
            ...s,
            sortOrder: sceneIds.indexOf(s.id),
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder),
      }));
    },

    selectScene: (id) => {
      set({ selectedSceneId: id });
    },

    setEditingScene: (id) => {
      set({ editingSceneId: id });
    },

    // Fixture config actions
    addFixtureToScene: (sceneId, fixtureId) => {
      const fixture = useAppStore.getState().strips.find((s) => s.id === fixtureId);
      if (!fixture) return;

      set((state) => ({
        scenes: state.scenes.map((scene) =>
          scene.id === sceneId
            ? {
                ...scene,
                fixtureConfigs: [
                  ...scene.fixtureConfigs.filter((c) => c.fixtureId !== fixtureId),
                  {
                    fixtureId,
                    effect: { ...fixture.effect },
                    enabled: fixture.enabled,
                  },
                ],
                updatedAt: Date.now(),
              }
            : scene
        ),
      }));
    },

    removeFixtureFromScene: (sceneId, fixtureId) => {
      set((state) => ({
        scenes: state.scenes.map((scene) =>
          scene.id === sceneId
            ? {
                ...scene,
                fixtureConfigs: scene.fixtureConfigs.filter((c) => c.fixtureId !== fixtureId),
                updatedAt: Date.now(),
              }
            : scene
        ),
      }));
    },

    updateSceneFixtureConfig: (sceneId, fixtureId, updates) => {
      set((state) => ({
        scenes: state.scenes.map((scene) =>
          scene.id === sceneId
            ? {
                ...scene,
                fixtureConfigs: scene.fixtureConfigs.map((c) =>
                  c.fixtureId === fixtureId ? { ...c, ...updates } : c
                ),
                updatedAt: Date.now(),
              }
            : scene
        ),
      }));
    },

    setFixtureEnabled: (sceneId, fixtureId, enabled) => {
      set((state) => ({
        scenes: state.scenes.map((scene) =>
          scene.id === sceneId
            ? {
                ...scene,
                fixtureConfigs: scene.fixtureConfigs.map((c) =>
                  c.fixtureId === fixtureId ? { ...c, enabled } : c
                ),
                updatedAt: Date.now(),
              }
            : scene
        ),
      }));
    },

    updateSceneFixtureEffect: (sceneId, fixtureId, effect) => {
      set((state) => ({
        scenes: state.scenes.map((scene) =>
          scene.id === sceneId
            ? {
                ...scene,
                fixtureConfigs: scene.fixtureConfigs.map((c) =>
                  c.fixtureId === fixtureId
                    ? { ...c, effect: effect ? { ...c.effect, ...effect } : undefined }
                    : c
                ),
                updatedAt: Date.now(),
              }
            : scene
        ),
      }));
    },

    captureCurrentFixtureConfigs: (sceneId) => {
      const appState = useAppStore.getState();

      set((state) => ({
        scenes: state.scenes.map((scene) =>
          scene.id === sceneId
            ? {
                ...scene,
                fixtureConfigs: appState.strips.map((fixture) => ({
                  fixtureId: fixture.id,
                  effect: { ...fixture.effect },
                  enabled: fixture.enabled,
                })),
                globalSettings: {
                  globalBrightness: appState.globalBrightness,
                  globalGamma: appState.globalGamma,
                },
                updatedAt: Date.now(),
              }
            : scene
        ),
      }));
    },

    // Hotkey actions
    setSceneHotkey: (sceneId, hotkey) => {
      if (hotkey && isReservedHotkey(hotkey)) {
        console.warn('Cannot assign reserved hotkey');
        return;
      }

      if (hotkey) {
        const conflict = get().checkHotkeyConflict(hotkey, sceneId);
        if (conflict) {
          set({
            hotkeyConflict: { sceneId: conflict, hotkey },
          });
          return;
        }
      }

      set((state) => ({
        scenes: state.scenes.map((s) =>
          s.id === sceneId
            ? { ...s, hotkey: hotkey ?? undefined, updatedAt: Date.now() }
            : s
        ),
        hotkeyConflict: null,
        isRecordingHotkey: false,
      }));
    },

    startRecordingHotkey: (sceneId) => {
      set({ isRecordingHotkey: true, hotkeyConflict: null, selectedSceneId: sceneId });
    },

    stopRecordingHotkey: () => {
      set({ isRecordingHotkey: false });
    },

    checkHotkeyConflict: (hotkey, excludeSceneId) => {
      const scenes = get().scenes;
      const conflicting = scenes.find(
        (s) => s.id !== excludeSceneId && s.hotkey && hotkeysEqual(s.hotkey, hotkey)
      );
      return conflicting?.id ?? null;
    },

    // Playback actions
    triggerScene: (sceneId, immediate = false) => {
      const scene = get().scenes.find((s) => s.id === sceneId);
      if (!scene) return;

      const realtimeState = useRealtimeStore.getState();
      const now = performance.now();
      const beat = realtimeState.features.beat;
      const bar = Math.floor(beat / 4);

      const transitionType = scene.transitionIn.type;

      if (immediate || transitionType === 'instant') {
        set({
          activeScene: {
            sceneId,
            startedAt: now,
            startedAtBeat: beat,
            startedAtBar: bar,
            transitionProgress: 1,
            isTransitioning: false,
            previousSceneId: get().activeScene?.sceneId,
          },
          queuedSceneId: null,
        });
      } else if (
        transitionType === 'beatSync' ||
        transitionType === 'barSync'
      ) {
        set({ queuedSceneId: sceneId });
      } else {
        // Crossfade - start immediately
        set({
          activeScene: {
            sceneId,
            startedAt: now,
            startedAtBeat: beat,
            startedAtBar: bar,
            transitionProgress: 0,
            isTransitioning: true,
            previousSceneId: get().activeScene?.sceneId,
          },
          queuedSceneId: null,
        });
      }
    },

    stopScene: () => {
      set({
        activeScene: null,
        queuedSceneId: null,
      });
    },

    queueScene: (sceneId) => {
      set({ queuedSceneId: sceneId });
    },

    cancelQueuedScene: () => {
      set({ queuedSceneId: null });
    },

    // Group actions
    createGroup: (name) => {
      const id = uuidv4();
      set((state) => ({
        sceneGroups: [...state.sceneGroups, { id, name, sceneIds: [], collapsed: false }],
      }));
      return id;
    },

    updateGroup: (id, updates) => {
      set((state) => ({
        sceneGroups: state.sceneGroups.map((g) => (g.id === id ? { ...g, ...updates } : g)),
      }));
    },

    deleteGroup: (id) => {
      set((state) => ({
        sceneGroups: state.sceneGroups.filter((g) => g.id !== id),
      }));
    },

    addSceneToGroup: (groupId, sceneId) => {
      set((state) => ({
        sceneGroups: state.sceneGroups.map((g) =>
          g.id === groupId
            ? { ...g, sceneIds: [...g.sceneIds.filter((id) => id !== sceneId), sceneId] }
            : g
        ),
      }));
    },

    removeSceneFromGroup: (groupId, sceneId) => {
      set((state) => ({
        sceneGroups: state.sceneGroups.map((g) =>
          g.id === groupId ? { ...g, sceneIds: g.sceneIds.filter((id) => id !== sceneId) } : g
        ),
      }));
    },

    // Persistence
    exportScenes: () => ({
      version: SCENE_EXPORT_VERSION,
      scenes: get().scenes,
      sceneGroups: get().sceneGroups,
    }),

    loadScenes: (data) => {
      if (data.version !== SCENE_EXPORT_VERSION) {
        console.warn('Scene export version mismatch');
      }
      set({
        scenes: data.scenes ?? [],
        sceneGroups: data.sceneGroups ?? [],
        activeScene: null,
        queuedSceneId: null,
        selectedSceneId: null,
        editingSceneId: null,
      });
    },

    clearScenes: () => {
      set({
        scenes: [],
        sceneGroups: [],
        activeScene: null,
        queuedSceneId: null,
        selectedSceneId: null,
        editingSceneId: null,
      });
    },

    // Internal tick
    tick: (_dt) => {
      const state = get();
      const realtimeState = useRealtimeStore.getState();
      const beat = realtimeState.features.beat;
      const bpm = realtimeState.features.bpm;

      const bar = Math.floor(beat / 4);
      const beatInBar = Math.floor(beat % 4);

      // Check for queued scene sync points
      if (state.queuedSceneId) {
        const queuedScene = state.scenes.find((s) => s.id === state.queuedSceneId);
        if (queuedScene) {
          const syncType = queuedScene.transitionIn.type;
          let shouldTrigger = false;

          if (syncType === 'beatSync' && beatInBar !== state.currentBeatInBar) {
            shouldTrigger = true;
          } else if (syncType === 'barSync' && bar !== state.currentBar) {
            shouldTrigger = true;
          }

          if (shouldTrigger) {
            get().triggerScene(state.queuedSceneId, true);
          }
        }
      }

      // Update transition progress
      if (state.activeScene?.isTransitioning) {
        const scene = state.scenes.find((s) => s.id === state.activeScene?.sceneId);
        if (scene && bpm > 0) {
          const transitionDurationMs = musicalDurationToMs(scene.transitionIn.duration, bpm);
          const elapsed = performance.now() - state.activeScene.startedAt;
          const progress = transitionDurationMs > 0 ? Math.min(1, elapsed / transitionDurationMs) : 1;

          set({
            activeScene: {
              ...state.activeScene,
              transitionProgress: progress,
              isTransitioning: progress < 1,
            },
          });
        }
      }

      // Check for auto-advance
      if (state.activeScene && !state.activeScene.isTransitioning) {
        const scene = state.scenes.find((s) => s.id === state.activeScene?.sceneId);
        if (scene?.autoAdvance && scene.duration && scene.nextSceneId && bpm > 0) {
          const durationMs = musicalDurationToMs(scene.duration, bpm);
          const elapsed = performance.now() - state.activeScene.startedAt;

          if (elapsed >= durationMs) {
            get().triggerScene(scene.nextSceneId);
          }
        }
      }

      set({
        currentBar: bar,
        currentBeatInBar: beatInBar,
      });
    },

    // Hotkey handler
    handleKeyDown: (e) => {
      const state = get();

      // If recording hotkey for a scene
      if (state.isRecordingHotkey && state.selectedSceneId) {
        // Ignore modifier-only keys
        if (isModifierKey(e.code)) {
          return false;
        }

        e.preventDefault();
        const hotkey = eventToHotkey(e);
        get().setSceneHotkey(state.selectedSceneId, hotkey);
        return true;
      }

      // Check for scene hotkeys
      const hotkey = eventToHotkey(e);
      const matchingScene = state.scenes.find(
        (s) => s.hotkey && hotkeysEqual(s.hotkey, hotkey)
      );

      if (matchingScene) {
        e.preventDefault();
        get().triggerScene(matchingScene.id);
        return true;
      }

      return false;
    },
  }))
);
