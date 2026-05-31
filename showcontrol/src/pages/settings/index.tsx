import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ColorPickerField } from '@/components/ui/color-picker-field';
import {
  type ColorSchemeSwatch,
  createColorSchemeSwatch,
  getDefaultColorScheme,
  MAX_COLOR_SCHEME_COLORS,
  MAX_COLOR_SCHEME_NAME_LENGTH,
} from '@/lib/colorScheme';
import { useColorSchemeStore } from '@/stores/colorSchemeStore';
import { routeTitles } from '../routeTitles';

const PAGE_TITLE = `${routeTitles.home} — Settings`;

type ScanState =
  | { phase: 'idle' }
  | { phase: 'scanning'; scannedFiles: number; indexedFiles: number; currentPath: string | null }
  | { phase: 'done'; indexedCount: number; scannedCount: number; scannedAt: string }
  | { phase: 'error'; message: string };

type SchemeSaveState = 'idle' | 'saving' | 'saved' | 'error';

function colorSchemesEqual(a: ColorSchemeSwatch[], b: ColorSchemeSwatch[]): boolean {
  if (a.length !== b.length) return false;

  return a.every((color, index) => {
    const other = b[index];
    return Boolean(
      other
      && color.id === other.id
      && color.name === other.name
      && color.hex === other.hex,
    );
  });
}

export default function SettingsPage() {
  useEffect(() => {
    document.title = PAGE_TITLE;
  }, []);

  const [root, setRoot] = useState<string | null>(null);
  const [indexInfo, setIndexInfo] = useState<MusicLibraryIndexInfo | null>(null);
  const [scanState, setScanState] = useState<ScanState>({ phase: 'idle' });
  const [electronAvailable, setElectronAvailable] = useState<boolean>(false);
  const [schemeDraft, setSchemeDraft] = useState<ColorSchemeSwatch[]>(() => getDefaultColorScheme());
  const [schemeSaveState, setSchemeSaveState] = useState<SchemeSaveState>('idle');
  const [schemeSaveError, setSchemeSaveError] = useState<string | null>(null);
  const colorScheme = useColorSchemeStore((state) => state.colors);
  const colorSchemeHydrationStatus = useColorSchemeStore((state) => state.hydrationStatus);
  const hydrateColorScheme = useColorSchemeStore((state) => state.hydrate);
  const saveColorScheme = useColorSchemeStore((state) => state.saveColors);

  const refresh = useCallback(async () => {
    const electron = window.electronAPI;
    if (!electron) return;
    const [nextRoot, nextInfo] = await Promise.all([
      electron.getMusicLibraryRoot(),
      electron.getMusicLibraryIndexInfo(),
    ]);
    setRoot(nextRoot);
    setIndexInfo(nextInfo);
  }, []);

  useEffect(() => {
    const electron = window.electronAPI;
    if (!electron) {
      setElectronAvailable(false);
      return;
    }
    setElectronAvailable(true);
    void refresh();
    const unsub = electron.onMusicLibraryScanProgress((progress) => {
      setScanState({
        phase: 'scanning',
        scannedFiles: progress.scannedFiles,
        indexedFiles: progress.indexedFiles,
        currentPath: progress.currentPath,
      });
    });
    return () => {
      unsub();
    };
  }, [refresh]);

  useEffect(() => {
    void hydrateColorScheme();
  }, [hydrateColorScheme]);

  useEffect(() => {
    setSchemeDraft(colorScheme.map((color) => ({ ...color })));
  }, [colorScheme]);

  const pickRoot = useCallback(async () => {
    const electron = window.electronAPI;
    if (!electron) return;
    try {
      const picked = await electron.pickMusicLibraryRoot();
      if (picked) {
        await electron.setMusicLibraryRoot(picked);
        await refresh();
      }
    } catch (err) {
      console.error('[settings] pickRoot failed', err);
    }
  }, [refresh]);

  const rescan = useCallback(async () => {
    const electron = window.electronAPI;
    if (!electron) return;
    setScanState({ phase: 'scanning', scannedFiles: 0, indexedFiles: 0, currentPath: null });
    try {
      const summary = await electron.scanMusicLibrary();
      setScanState({
        phase: 'done',
        indexedCount: summary.indexedCount,
        scannedCount: summary.scannedCount,
        scannedAt: summary.scannedAt,
      });
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Scan failed';
      setScanState({ phase: 'error', message });
    }
  }, [refresh]);

  const updateDraftColor = useCallback((id: string, updates: Partial<ColorSchemeSwatch>) => {
    setSchemeDraft((current) => current.map((color) => (
      color.id === id ? { ...color, ...updates } : color
    )));
    setSchemeSaveState('idle');
    setSchemeSaveError(null);
  }, []);

  const addDraftColor = useCallback(() => {
    setSchemeDraft((current) => {
      if (current.length >= MAX_COLOR_SCHEME_COLORS) return current;

      return [
        ...current,
        createColorSchemeSwatch({
          name: `Color ${current.length + 1}`,
          hex: current[current.length - 1]?.hex ?? '#ffffff',
        }),
      ];
    });
    setSchemeSaveState('idle');
    setSchemeSaveError(null);
  }, []);

  const removeDraftColor = useCallback((id: string) => {
    setSchemeDraft((current) => (
      current.length <= 1 ? current : current.filter((color) => color.id !== id)
    ));
    setSchemeSaveState('idle');
    setSchemeSaveError(null);
  }, []);

  const resetDraftColorScheme = useCallback(() => {
    setSchemeDraft(getDefaultColorScheme());
    setSchemeSaveState('idle');
    setSchemeSaveError(null);
  }, []);

  const saveDraftColorScheme = useCallback(async () => {
    setSchemeSaveState('saving');
    setSchemeSaveError(null);

    try {
      await saveColorScheme(schemeDraft);
      setSchemeSaveState('saved');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save color scheme';
      setSchemeSaveState('error');
      setSchemeSaveError(message);
    }
  }, [saveColorScheme, schemeDraft]);

  const schemeDirty = !colorSchemesEqual(schemeDraft, colorScheme);
  const schemeActionsDisabled = colorSchemeHydrationStatus === 'hydrating' || schemeSaveState === 'saving';

  if (!electronAvailable) {
    return (
      <div className="relative flex min-h-screen w-full items-center justify-center bg-background p-8 font-mono text-foreground">
        <div className="max-w-md rounded border border-amber-400/30 bg-amber-500/10 p-6 text-amber-200">
          Settings require the Electron desktop app — this page has no equivalent in the browser build.
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-background text-foreground">
      <div className="relative flex w-full flex-col gap-5 px-3 py-4 sm:px-4 sm:py-6 lg:px-5 lg:py-8 xl:px-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="font-mono text-2xl text-primary">Settings</h1>
            <p className="font-mono text-xs text-foreground/60">Music library and editor color settings.</p>
          </div>
          <nav className="flex gap-2 font-mono text-xs">
            <Link to="/" className="rounded border border-primary/20 px-3 py-1.5 text-primary hover:bg-primary/10">Home</Link>
            <Link to="/songs" className="rounded border border-primary/20 px-3 py-1.5 text-primary hover:bg-primary/10">Songs</Link>
          </nav>
        </header>

        <section className="rounded-md border border-primary/20 bg-background/40 p-4 font-mono text-xs">
          <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h2 className="text-sm text-primary">Color scheme</h2>
              <p className="mt-1 text-foreground/60">
                Reuse the same swatches anywhere you pick colors in strips, WLED, scenes, and song segments.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={addDraftColor}
                disabled={schemeActionsDisabled || schemeDraft.length >= MAX_COLOR_SCHEME_COLORS}
                className="rounded border border-primary/30 bg-primary/10 px-2 py-1 text-primary hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Add color
              </button>
              <button
                type="button"
                onClick={resetDraftColorScheme}
                disabled={schemeActionsDisabled}
                className="rounded border border-primary/20 px-2 py-1 text-foreground/75 hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Reset defaults
              </button>
              <button
                type="button"
                onClick={() => void saveDraftColorScheme()}
                disabled={schemeActionsDisabled || !schemeDirty}
                className="rounded border border-primary/30 bg-primary/10 px-2 py-1 text-primary hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {schemeSaveState === 'saving' ? 'Saving…' : 'Save scheme'}
              </button>
            </div>
          </div>

          {colorSchemeHydrationStatus === 'hydrating' ? (
            <p className="text-foreground/60">Loading saved color scheme…</p>
          ) : (
            <div className="flex flex-col gap-3">
              {schemeDraft.map((color) => (
                <div
                  key={color.id}
                  className="grid gap-3 rounded-md border border-primary/15 bg-background/30 p-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto]"
                >
                  <label className="flex flex-col gap-1">
                    <span className="text-foreground/65">Name</span>
                    <input
                      type="text"
                      maxLength={MAX_COLOR_SCHEME_NAME_LENGTH}
                      value={color.name}
                      onChange={(event) => updateDraftColor(color.id, { name: event.target.value })}
                      className="rounded border border-primary/20 bg-background/60 px-2 py-1 text-foreground"
                    />
                  </label>

                  <div className="flex flex-col gap-1">
                    <span className="text-foreground/65">Color</span>
                    <ColorPickerField
                      value={color.hex}
                      onChange={(nextColor) => updateDraftColor(color.id, { hex: nextColor })}
                      showScheme={false}
                      inputLabel={`Choose ${color.name || 'scheme'} color`}
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => removeDraftColor(color.id)}
                      disabled={schemeActionsDisabled || schemeDraft.length <= 1}
                      className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1 text-rose-200 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}

              <div className="text-foreground/50">
                {schemeDraft.length}/{MAX_COLOR_SCHEME_COLORS} saved colors available.
              </div>
            </div>
          )}

          {schemeSaveState === 'saved' && !schemeDirty && (
            <div className="mt-3 text-emerald-200">Color scheme saved.</div>
          )}
          {schemeSaveState === 'error' && schemeSaveError && (
            <div className="mt-3 text-rose-300">{schemeSaveError}</div>
          )}
        </section>

        <section className="rounded-md border border-primary/20 bg-background/40 p-4 font-mono text-xs">
          <h2 className="mb-3 text-sm text-primary">Music library</h2>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-foreground/70">Root:</span>
              <span className="truncate text-foreground/90">{root ?? '(none selected)'}</span>
              <button
                type="button"
                onClick={pickRoot}
                className="ml-auto rounded border border-primary/30 bg-primary/10 px-2 py-1 text-primary hover:bg-primary/20"
              >
                Choose folder…
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-foreground/70">Indexed:</span>
              <span className="text-foreground/90">{indexInfo?.entryCount ?? 0} files</span>
              <span className="text-foreground/50">
                {indexInfo?.scannedAt ? `scanned ${new Date(indexInfo.scannedAt).toLocaleString()}` : ''}
              </span>
              <button
                type="button"
                onClick={rescan}
                disabled={!root || scanState.phase === 'scanning'}
                className="ml-auto rounded border border-primary/30 bg-primary/10 px-2 py-1 text-primary hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {scanState.phase === 'scanning' ? 'Scanning…' : 'Rescan'}
              </button>
            </div>
            {scanState.phase === 'scanning' && (
              <div className="text-foreground/60">
                {scanState.scannedFiles} files scanned, {scanState.indexedFiles} indexed
                {scanState.currentPath ? ` — ${scanState.currentPath}` : ''}
              </div>
            )}
            {scanState.phase === 'done' && (
              <div className="text-emerald-200">Scan complete: {scanState.indexedCount}/{scanState.scannedCount} files indexed.</div>
            )}
            {scanState.phase === 'error' && <div className="text-rose-300">{scanState.message}</div>}
          </div>
        </section>

      </div>
    </div>
  );
}
