import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ColorPickerField } from '@/components/ui/color-picker-field';
import { hexColorToRgb, rgbToHexColor } from '@/lib/color';
import { useSongEditorStore, type SongEditorCommonSegmentConfig, type SongEditorPatternId, type SongEditorSegment } from '@/stores/songEditorStore';
import { WLED_PATTERN_OPTIONS, WLED_RANDOM_PATTERN_IDS, getWledPatternUIConfig, isWledPatternId } from '@/pages/wled/patternMeta';

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4] as const;
const DEFAULT_COMMON_CONFIG: SongEditorCommonSegmentConfig = {
  patternId: 'alternating',
  color: [255, 255, 255],
  speed: 1,
  intensity: 1,
};

function getCommonConfig(segment: SongEditorSegment | null): SongEditorCommonSegmentConfig {
  if (!segment) return DEFAULT_COMMON_CONFIG;

  return {
    patternId: segment.patternId,
    color: [...segment.color],
    speed: segment.speed,
    intensity: segment.intensity,
  };
}

function getRandomPatternId(currentPatternId: SongEditorPatternId): SongEditorPatternId {
  const candidates = WLED_RANDOM_PATTERN_IDS.filter((patternId) => patternId !== currentPatternId);
  const options = candidates.length > 0 ? candidates : WLED_RANDOM_PATTERN_IDS;
  return options[Math.floor(Math.random() * options.length)] ?? currentPatternId;
}

export function PhraseSegmentsBulkEditor() {
  const { segments, selectedSegmentId } = useSongEditorStore(
    useShallow((state) => ({
      segments: state.segments,
      selectedSegmentId: state.selectedSegmentId,
    })),
  );
  const updatePhraseSegmentsCommonConfig = useSongEditorStore((state) => state.updatePhraseSegmentsCommonConfig);
  const updateSegment = useSongEditorStore((state) => state.updateSegment);
  const selectedSegment = useMemo(
    () => (selectedSegmentId ? segments.find((candidate) => candidate.id === selectedSegmentId) ?? null : null),
    [segments, selectedSegmentId],
  );
  const phraseSegments = useMemo(
    () => segments.filter((candidate) => candidate.sourcePhraseIndex !== null),
    [segments],
  );
  const phraseSeedSegment = selectedSegment?.sourcePhraseIndex !== null ? selectedSegment : (phraseSegments[0] ?? null);
  const [draft, setDraft] = useState<SongEditorCommonSegmentConfig>(() => getCommonConfig(phraseSeedSegment));
  const [assignRandomPatterns, setAssignRandomPatterns] = useState(false);
  const isDisabled = phraseSegments.length === 0;

  const handleApply = () => {
    if (!assignRandomPatterns) {
      updatePhraseSegmentsCommonConfig(draft);
      return;
    }

    phraseSegments.forEach((segment) => {
      const nextPatternId = getRandomPatternId(segment.patternId);
      const nextUiConfig = getWledPatternUIConfig(nextPatternId);
      updateSegment(segment.id, {
        patternId: nextPatternId,
        color: [...draft.color] as [number, number, number],
        ...(nextUiConfig.showBrightnessRange && segment.minBrightness === undefined ? { minBrightness: 0.2 } : {}),
        ...(nextUiConfig.showBrightnessRange && segment.maxBrightness === undefined ? { maxBrightness: 1 } : {}),
      });
    });
  };

  useEffect(() => {
    setDraft(getCommonConfig(phraseSeedSegment));
  }, [
    phraseSeedSegment?.id,
    phraseSeedSegment?.patternId,
    phraseSeedSegment?.speed,
    phraseSeedSegment?.intensity,
    phraseSeedSegment?.color[0],
    phraseSeedSegment?.color[1],
    phraseSeedSegment?.color[2],
  ]);

  return (
    <section className="relative overflow-hidden rounded-xl border border-primary/20 bg-background/35 p-4 font-mono text-xs">
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-48 opacity-40"
        style={{
          background: `linear-gradient(90deg, rgba(0,0,0,0), rgba(${draft.color[0]}, ${draft.color[1]}, ${draft.color[2]}, 0.16))`,
        }}
      />

      <div className="relative flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm uppercase tracking-[0.16em] text-primary">All phrase segments</h2>
              <span className="rounded-full border border-primary/20 bg-background/60 px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-foreground/60">
                {phraseSegments.length} target{phraseSegments.length === 1 ? '' : 's'}
              </span>
            </div>
            <p className="mt-1 text-foreground/60">
              Bulk-apply the common phrase config. This updates phrase-backed segments only and leaves custom gap segments untouched.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDraft(getCommonConfig(selectedSegment))}
              disabled={!selectedSegment}
              className="rounded border border-primary/25 bg-background/55 px-3 py-1.5 text-foreground/75 hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Use selected segment
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={isDisabled}
              className="rounded border border-primary/35 bg-primary/12 px-3 py-1.5 text-primary shadow-[0_0_18px_rgba(125,211,252,0.08)] hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Apply to phrase segments
            </button>
          </div>
        </div>

        <div className={assignRandomPatterns ? 'grid gap-3 lg:grid-cols-[1.2fr_1.2fr]' : 'grid gap-3 lg:grid-cols-[1.2fr_1.2fr_1fr_1.4fr]'}>
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-foreground/70">Pattern</span>
              <select
                value={draft.patternId}
                disabled={isDisabled || assignRandomPatterns}
                onChange={(event) => {
                  const nextPatternId = event.currentTarget.value;
                  if (isWledPatternId(nextPatternId)) {
                    setDraft({ ...draft, patternId: nextPatternId });
                  }
                }}
                className="rounded border border-primary/20 bg-background/60 px-2 py-1 text-foreground disabled:opacity-50"
              >
                {WLED_PATTERN_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center justify-between gap-3 rounded border border-primary/15 bg-background/45 px-3 py-2">
              <span className="text-foreground/70">Assign random patterns</span>
              <input
                type="checkbox"
                checked={assignRandomPatterns}
                disabled={isDisabled}
                onChange={(event) => setAssignRandomPatterns(event.currentTarget.checked)}
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-foreground/70">Color</span>
            <ColorPickerField
              value={rgbToHexColor(draft.color)}
              disabled={isDisabled}
              onChange={(nextColor) => {
                const rgb = hexColorToRgb(nextColor);
                if (rgb) setDraft({ ...draft, color: rgb });
              }}
              inputLabel="Choose color for all phrase segments"
            />
          </label>

          {!assignRandomPatterns && (
            <label className="flex flex-col gap-1">
              <span className="text-foreground/70">Speed</span>
              <select
                value={draft.speed}
                disabled={isDisabled}
                onChange={(event) => setDraft({ ...draft, speed: Number(event.currentTarget.value) })}
                className="rounded border border-primary/20 bg-background/60 px-2 py-1 text-foreground disabled:opacity-50"
              >
                {SPEED_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value}x
                  </option>
                ))}
              </select>
            </label>
          )}

          {!assignRandomPatterns && (
            <label className="flex flex-col gap-1">
              <span className="text-foreground/70">Intensity</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={draft.intensity}
                disabled={isDisabled}
                onChange={(event) => setDraft({ ...draft, intensity: Number(event.currentTarget.value) })}
              />
              <span className="text-foreground/50">{Math.round(draft.intensity * 100)}%</span>
            </label>
          )}
        </div>
      </div>
    </section>
  );
}
