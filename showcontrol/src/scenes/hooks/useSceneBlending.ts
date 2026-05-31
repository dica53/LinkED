import { useMemo } from 'react';
import { useSceneStore } from '../../stores/sceneStore';
import { useAppStore } from '../../stores/appStore';
import { EffectConfig } from '../../types';
import { TransitionEasing } from '../../types/scene';

/**
 * Fixture state containing both enabled status and effect config
 */
export interface FixtureState {
  enabled: boolean;
  effect: EffectConfig;
  /** Alpha for smooth enabled transitions (0-1) */
  enabledAlpha: number;
}

/**
 * Easing functions for transitions
 */
const easingFunctions: Record<TransitionEasing, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
};

/**
 * Blend two colors in RGB space
 */
function blendColors(from: number, to: number, factor: number): number {
  const fr = (from >> 16) & 0xff;
  const fg = (from >> 8) & 0xff;
  const fb = from & 0xff;
  const tr = (to >> 16) & 0xff;
  const tg = (to >> 8) & 0xff;
  const tb = to & 0xff;

  const r = Math.round(fr + (tr - fr) * factor);
  const g = Math.round(fg + (tg - fg) * factor);
  const b = Math.round(fb + (tb - fb) * factor);

  return (r << 16) | (g << 8) | b;
}

/**
 * Blend two effect configs based on blend factor
 */
function blendEffects(
  from: EffectConfig,
  to: EffectConfig,
  factor: number
): EffectConfig {
  if (factor >= 1) return to;
  if (factor <= 0) return from;

  const blendNumber = (
    a: number | undefined,
    b: number | undefined,
    defaultVal: number
  ): number => {
    const va = a ?? defaultVal;
    const vb = b ?? defaultVal;
    return va + (vb - va) * factor;
  };

  return {
    type: factor > 0.5 ? to.type : from.type,
    color: blendColors(from.color, to.color, factor),
    decayMs: blendNumber(from.decayMs, to.decayMs, 150),
    minBrightness: blendNumber(from.minBrightness, to.minBrightness, 0.2),
    maxBrightness: blendNumber(from.maxBrightness, to.maxBrightness, 1.0),
    speed: blendNumber(from.speed, to.speed, 1.0),
    intensity: blendNumber(from.intensity, to.intensity, 1.0),
  };
}

/**
 * Hook that returns blended effect configs for all fixtures (strips)
 * based on active scene and transition state.
 *
 * Returns a Map where each fixture has:
 * - enabled: Whether the fixture should output light
 * - effect: The current effect config (potentially blended during transition)
 * - enabledAlpha: Alpha value for smooth enabled transitions (0-1)
 */
export function useSceneBlending(): Map<string, FixtureState> {
  const fixtures = useAppStore((s) => s.strips);
  const activeScene = useSceneStore((s) => s.activeScene);
  const scenes = useSceneStore((s) => s.scenes);

  return useMemo(() => {
    const result = new Map<string, FixtureState>();

    // No active scene - use base fixture configs
    if (!activeScene) {
      for (const fixture of fixtures) {
        result.set(fixture.id, {
          enabled: fixture.enabled,
          effect: fixture.effect,
          enabledAlpha: fixture.enabled ? 1 : 0,
        });
      }
      return result;
    }

    const currentScene = scenes.find((s) => s.id === activeScene.sceneId);
    const previousScene = activeScene.previousSceneId
      ? scenes.find((s) => s.id === activeScene.previousSceneId)
      : null;

    if (!currentScene) {
      for (const fixture of fixtures) {
        result.set(fixture.id, {
          enabled: fixture.enabled,
          effect: fixture.effect,
          enabledAlpha: fixture.enabled ? 1 : 0,
        });
      }
      return result;
    }

    // Calculate eased transition progress
    const easing = easingFunctions[currentScene.transitionIn.easing];
    const easedProgress = easing(activeScene.transitionProgress);

    for (const fixture of fixtures) {
      // Find fixture config in current scene (by fixtureId)
      const currentConfig = currentScene.fixtureConfigs.find(
        (c) => c.fixtureId === fixture.id
      );

      // Determine target enabled state:
      // 1. If scene has explicit override, use it
      // 2. Otherwise, use fixture default
      const targetEnabled = currentConfig?.enabled !== undefined
        ? currentConfig.enabled
        : fixture.enabled;

      // Determine previous enabled state for transitions
      let fromEnabled: boolean;
      if (previousScene && activeScene.isTransitioning) {
        const prevConfig = previousScene.fixtureConfigs.find(
          (c) => c.fixtureId === fixture.id
        );
        fromEnabled = prevConfig?.enabled !== undefined
          ? prevConfig.enabled
          : fixture.enabled;
      } else {
        // Transitioning from base fixture state
        fromEnabled = fixture.enabled;
      }

      // Calculate enabled alpha for smooth transitions
      let enabledAlpha: number;
      if (!activeScene.isTransitioning) {
        enabledAlpha = targetEnabled ? 1 : 0;
      } else {
        // Blend enabled state during transition
        const fromAlpha = fromEnabled ? 1 : 0;
        const toAlpha = targetEnabled ? 1 : 0;
        enabledAlpha = fromAlpha + (toAlpha - fromAlpha) * easedProgress;
      }

      // If fixture is disabled in scene and not transitioning, skip effect computation
      if (!targetEnabled && !activeScene.isTransitioning) {
        result.set(fixture.id, {
          enabled: false,
          effect: fixture.effect,
          enabledAlpha: 0,
        });
        continue;
      }

      // Get effect to transition from
      let fromEffect: EffectConfig;

      if (previousScene && activeScene.isTransitioning) {
        const prevConfig = previousScene.fixtureConfigs.find(
          (c) => c.fixtureId === fixture.id
        );
        fromEffect = prevConfig?.effect
          ? { ...fixture.effect, ...prevConfig.effect }
          : fixture.effect;
      } else if (activeScene.isTransitioning) {
        // Transitioning from base fixture config
        fromEffect = fixture.effect;
      } else {
        // Not transitioning
        fromEffect = fixture.effect;
      }

      // Get effect to transition to (merge scene config over base fixture)
      const toEffect: EffectConfig = currentConfig?.effect
        ? { ...fixture.effect, ...currentConfig.effect }
        : fixture.effect;

      // Blend effects during transition
      const blendedEffect = activeScene.isTransitioning
        ? blendEffects(fromEffect, toEffect, easedProgress)
        : toEffect;

      result.set(fixture.id, {
        enabled: enabledAlpha > 0, // Consider enabled if any alpha
        effect: blendedEffect,
        enabledAlpha,
      });
    }

    return result;
  }, [fixtures, activeScene, scenes]);
}

/**
 * Legacy hook that returns only effect configs (for backwards compatibility)
 * @deprecated Use useSceneBlending() which returns FixtureState with enabled info
 */
export function useSceneEffects(): Map<string, EffectConfig> {
  const fixtureStates = useSceneBlending();

  return useMemo(() => {
    const result = new Map<string, EffectConfig>();
    for (const [id, state] of fixtureStates) {
      result.set(id, state.effect);
    }
    return result;
  }, [fixtureStates]);
}

/**
 * Hook for blended global settings
 */
export function useSceneGlobalSettings(): {
  brightness: number;
  gamma: number;
} {
  const baseBrightness = useAppStore((s) => s.globalBrightness);
  const baseGamma = useAppStore((s) => s.globalGamma);
  const activeScene = useSceneStore((s) => s.activeScene);
  const scenes = useSceneStore((s) => s.scenes);

  return useMemo(() => {
    if (!activeScene) {
      return { brightness: baseBrightness, gamma: baseGamma };
    }

    const scene = scenes.find((s) => s.id === activeScene.sceneId);
    if (!scene) {
      return { brightness: baseBrightness, gamma: baseGamma };
    }

    const targetBrightness = scene.globalSettings.globalBrightness ?? baseBrightness;
    const targetGamma = scene.globalSettings.globalGamma ?? baseGamma;

    if (!activeScene.isTransitioning) {
      return { brightness: targetBrightness, gamma: targetGamma };
    }

    // Blend during transition
    const progress = activeScene.transitionProgress;
    return {
      brightness: baseBrightness + (targetBrightness - baseBrightness) * progress,
      gamma: baseGamma + (targetGamma - baseGamma) * progress,
    };
  }, [activeScene, scenes, baseBrightness, baseGamma]);
}
