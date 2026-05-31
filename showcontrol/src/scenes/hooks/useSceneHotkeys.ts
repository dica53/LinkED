import { useEffect } from 'react';
import { useSceneStore } from '../../stores/sceneStore';

/**
 * Hook that sets up a global keyboard listener for scene hotkeys.
 * Handles:
 * - Recording new hotkeys when in recording mode
 * - Triggering scenes via their assigned hotkeys
 */
export function useSceneHotkeys(): void {
  const handleKeyDown = useSceneStore((s) => s.handleKeyDown);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Don't capture if user is typing in an input
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        // But still allow hotkey recording in inputs when recording mode is active
        if (!useSceneStore.getState().isRecordingHotkey) {
          return;
        }
      }

      const handled = handleKeyDown(e);
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('keydown', handler, { capture: true });
    return () => window.removeEventListener('keydown', handler, { capture: true });
  }, [handleKeyDown]);
}
