import { useCallback, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useSongEditorStore } from '@/stores/songEditorStore';

interface TransportBarProps {
  dirty: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onDelete: () => void;
  isSaving: boolean;
  hasSavedConfig: boolean;
  currentBeat: number | null;
  totalBeats: number;
}

function getBeatPositionReadout(currentBeat: number | null, totalBeats: number): { measure: string; beat: string } {
  if (currentBeat === null || !Number.isFinite(currentBeat)) {
    return { measure: '--', beat: '--' };
  }
  if (currentBeat < 1) {
    return { measure: 'PRE', beat: '--' };
  }

  const clampedBeat = Math.max(1, Math.min(totalBeats > 0 ? totalBeats : currentBeat, currentBeat));
  const zeroBased = Math.max(0, Math.floor(clampedBeat) - 1);
  return {
    measure: String(Math.floor(zeroBased / 4) + 1),
    beat: String(Math.floor(zeroBased % 4) + 1),
  };
}

function formatBeatOneTimeSec(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '';
  return `${Math.round(value * 1000) / 1000}`;
}

export function TransportBar({
  dirty,
  onSave,
  onDiscard,
  onDelete,
  isSaving,
  hasSavedConfig,
  currentBeat,
  totalBeats,
}: TransportBarProps) {
  const { measure, beat } = getBeatPositionReadout(currentBeat, totalBeats);
  const {
    displayTitle,
    displayArtist,
    persistenceStatus,
    persistenceError,
    beatOneTimeSec,
    barOffset,
  } = useSongEditorStore(
    useShallow((state) => ({
      displayTitle: state.displayTitle,
      displayArtist: state.displayArtist,
      persistenceStatus: state.persistenceStatus,
      persistenceError: state.persistenceError,
      beatOneTimeSec: state.beatOneTimeSec,
      barOffset: state.barOffset,
    })),
  );
  const setBeatOneTimeSec = useSongEditorStore((state) => state.setBeatOneTimeSec);
  const [beatOneTimeInput, setBeatOneTimeInput] = useState(() => formatBeatOneTimeSec(beatOneTimeSec));
  const titleLine = displayTitle || 'No track';
  const artistLine = displayArtist || '-';

  useEffect(() => {
    setBeatOneTimeInput(formatBeatOneTimeSec(beatOneTimeSec));
  }, [beatOneTimeSec]);

  const commitBeatOneTimeSec = useCallback((rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setBeatOneTimeInput(formatBeatOneTimeSec(beatOneTimeSec));
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setBeatOneTimeInput(formatBeatOneTimeSec(beatOneTimeSec));
      return;
    }

    setBeatOneTimeSec(parsed);
    setBeatOneTimeInput(formatBeatOneTimeSec(parsed));
  }, [beatOneTimeSec, setBeatOneTimeSec]);

  return (
    <div className="rounded-xl border border-primary/20 bg-[linear-gradient(180deg,rgba(11,16,28,0.88),rgba(8,12,22,0.72))] px-4 py-4">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate font-mono text-base text-primary">{titleLine}</span>
          <span className="truncate font-mono text-base text-primary/90">{artistLine}</span>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <div className="rounded border border-primary/10 bg-background/55 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-foreground/60">
              Measure {measure}
            </div>
            <div className="rounded border border-primary/10 bg-background/55 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-foreground/60">
              Beat {beat}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          <button
            type="button"
            onClick={onSave}
            disabled={!dirty || isSaving}
            className="rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 font-mono text-xs uppercase tracking-[0.16em] text-primary transition-colors hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            onClick={onDiscard}
            disabled={!dirty || isSaving}
            className="rounded-md border border-amber-300/30 bg-amber-400/10 px-3 py-1.5 font-mono text-xs uppercase tracking-[0.16em] text-amber-100 transition-colors hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Discard changes
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={!hasSavedConfig}
            className="rounded-md border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 font-mono text-xs uppercase tracking-[0.16em] text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Delete saved
          </button>

          <div className="ml-1 flex flex-wrap items-center gap-2 font-mono text-xs text-foreground/70">
            {persistenceStatus === 'saving' && <span className="text-amber-200">saving…</span>}
            {persistenceStatus === 'saved' && !dirty && <span className="text-emerald-200">saved</span>}
            {persistenceStatus === 'error' && <span className="text-rose-300">{persistenceError ?? 'save error'}</span>}
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-primary/10 bg-background/35 px-3 py-3">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-foreground/60">
          <label className="flex items-center gap-2 rounded border border-primary/10 bg-background/45 px-2 py-1.5">
            <span className="uppercase tracking-[0.14em] text-foreground/55">Beat 1 Offset (s)</span>
            <input
              type="number"
              min={0}
              step={0.001}
              value={beatOneTimeInput}
              onChange={(event) => setBeatOneTimeInput(event.currentTarget.value)}
              onBlur={(event) => commitBeatOneTimeSec(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  commitBeatOneTimeSec(event.currentTarget.value);
                  event.currentTarget.blur();
                }
                if (event.key === 'Escape') {
                  setBeatOneTimeInput(formatBeatOneTimeSec(beatOneTimeSec));
                  event.currentTarget.blur();
                }
              }}
              className="w-28 rounded border border-primary/20 bg-background/70 px-2 py-1 text-right text-foreground"
            />
          </label>
          <span>Aligns the first beat to the waveform for this song.</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-foreground/60">
          <label className="flex items-center gap-2 rounded border border-primary/10 bg-background/45 px-2 py-1.5">
            <span className="uppercase tracking-[0.14em] text-foreground/55">First Downbeat Offset (beats)</span>
            <span className="w-28 rounded border border-primary/20 bg-background/70 px-2 py-1 text-right text-foreground">
              {barOffset === 0 ? '0 (beat 1)' : `${barOffset} (beat ${barOffset + 1})`}
            </span>
          </label>
          <span>Beats from beat 1 to the first audio downbeat. Auto-detected from the live Rekordbox beatgrid; requires the track to be playing on the master deck.</span>
        </div>
      </div>
    </div>
  );
}
