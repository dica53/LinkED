import { EffectConfig } from './index';

/**
 * Represents musical time duration for scene timing
 */
export interface MusicalDuration {
  bars: number;
  beats: number;
}

/**
 * Transition types for moving between scenes
 */
export type TransitionType =
  | 'instant'
  | 'crossfade'
  | 'beatSync'
  | 'barSync';

/**
 * Easing functions for crossfade transitions
 */
export type TransitionEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';

/**
 * Configuration for a single fixture within a scene.
 * All properties are optional overrides - undefined values inherit from base fixture.
 */
export interface SceneFixtureConfig {
  fixtureId: string;
  /** Override enabled state. undefined = use fixture's default enabled state */
  enabled?: boolean | undefined;
  /** Override effect config. undefined = use fixture's default effect */
  effect?: Partial<EffectConfig> | undefined;
}

/**
 * @deprecated Use SceneFixtureConfig instead
 */
export type SceneStripConfig = SceneFixtureConfig;

/**
 * Global settings that can be overridden per-scene
 */
export interface SceneGlobalSettings {
  globalBrightness?: number | undefined;
  globalGamma?: number | undefined;
}

/**
 * Keyboard hotkey definition with modifier support
 */
export interface HotkeyBinding {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/**
 * Transition configuration
 */
export interface TransitionConfig {
  type: TransitionType;
  duration: MusicalDuration;
  easing: TransitionEasing;
}

/**
 * Main Scene definition
 */
export interface Scene {
  id: string;
  name: string;
  description?: string | undefined;
  color?: number | undefined;
  createdAt: number;
  updatedAt: number;

  /** Fixture configurations for this scene */
  fixtureConfigs: SceneFixtureConfig[];
  globalSettings: SceneGlobalSettings;

  duration?: MusicalDuration | undefined;
  autoAdvance: boolean;
  nextSceneId?: string | undefined;

  transitionIn: TransitionConfig;

  hotkey?: HotkeyBinding | undefined;

  sortOrder: number;
}

/**
 * Scene group for organizing scenes
 */
export interface SceneGroup {
  id: string;
  name: string;
  color?: number | undefined;
  sceneIds: string[];
  collapsed: boolean;
}

/**
 * State of a scene that is currently playing or transitioning
 */
export interface ActiveSceneState {
  sceneId: string;
  startedAt: number;
  startedAtBeat: number;
  startedAtBar: number;
  transitionProgress: number;
  isTransitioning: boolean;
  previousSceneId?: string | undefined;
}

/**
 * Export format for scenes
 */
export interface SceneExport {
  version: number;
  scenes: Scene[];
  sceneGroups: SceneGroup[];
}
