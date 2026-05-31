import { useEffect, useRef } from 'react';
import { useSceneStore } from '../../stores/sceneStore';

/**
 * Hook that runs the scene store tick function on every animation frame.
 * This handles:
 * - Updating transition progress
 * - Checking for queued scene sync points
 * - Auto-advancing to next scene after duration
 */
export function useSceneTicker(): void {
  const lastTime = useRef(performance.now());

  useEffect(() => {
    let animationId: number;

    const tick = () => {
      const now = performance.now();
      const dt = now - lastTime.current;
      lastTime.current = now;

      useSceneStore.getState().tick(dt);

      animationId = requestAnimationFrame(tick);
    };

    animationId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animationId);
    };
  }, []);
}
