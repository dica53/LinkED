import { create } from 'zustand';
import {
  type ColorSchemeSwatch,
  getDefaultColorScheme,
  normalizeColorScheme,
} from '@/lib/colorScheme';

type HydrationStatus = 'uninitialized' | 'hydrating' | 'ready';

interface ColorSchemeState {
  colors: ColorSchemeSwatch[];
  hydrationStatus: HydrationStatus;
  hydrate: () => Promise<void>;
  saveColors: (colors: ColorSchemeSwatch[]) => Promise<ColorSchemeSwatch[]>;
  resetColors: () => Promise<ColorSchemeSwatch[]>;
}

let hydrationPromise: Promise<void> | null = null;

export const useColorSchemeStore = create<ColorSchemeState>((set, get) => ({
  colors: getDefaultColorScheme(),
  hydrationStatus: 'uninitialized',
  hydrate: async () => {
    const state = useColorSchemeStore.getState();
    if (state.hydrationStatus === 'ready') return;
    if (hydrationPromise) return hydrationPromise;

    set({ hydrationStatus: 'hydrating' });

    hydrationPromise = (async () => {
      const electron = window.electronAPI;

      if (!electron) {
        set({ hydrationStatus: 'ready' });
        return;
      }

      try {
        const storedColors = await electron.getColorScheme();
        set({
          colors: storedColors ? normalizeColorScheme(storedColors) : getDefaultColorScheme(),
          hydrationStatus: 'ready',
        });
      } catch (err) {
        console.error('[color-scheme] Failed to hydrate color scheme', err);
        set({
          colors: getDefaultColorScheme(),
          hydrationStatus: 'ready',
        });
      } finally {
        hydrationPromise = null;
      }
    })();

    return hydrationPromise;
  },
  saveColors: async (colors) => {
    const normalized = normalizeColorScheme(colors);
    const electron = window.electronAPI;

    if (!electron) {
      set({ colors: normalized, hydrationStatus: 'ready' });
      return normalized;
    }

    const savedColors = normalizeColorScheme(await electron.setColorScheme(normalized));
    set({ colors: savedColors, hydrationStatus: 'ready' });
    return savedColors;
  },
  resetColors: async () => get().saveColors(getDefaultColorScheme()),
}));
