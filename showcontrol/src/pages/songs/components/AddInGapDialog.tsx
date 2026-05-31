import { useState } from 'react';
import { ColorPickerField } from '@/components/ui/color-picker-field';
import { hexColorToRgb } from '@/lib/color';
import { useSongEditorStore, type SongEditorPatternId } from '@/stores/songEditorStore';
import { WLED_PATTERN_OPTIONS, getWledPatternUIConfig, isWledPatternId } from '@/pages/wled/patternMeta';

export interface GapRange {
  startBeat: number;
  endBeat: number;
}

interface AddInGapDialogProps {
  gap: GapRange;
  onClose: () => void;
}

const DEFAULT_PATTERN_ID: SongEditorPatternId = 'alternating';

export function AddInGapDialog({ gap, onClose }: AddInGapDialogProps) {
  const addSegmentInGap = useSongEditorStore((state) => state.addSegmentInGap);
  const [startBeat, setStartBeat] = useState(gap.startBeat);
  const [endBeat, setEndBeat] = useState(gap.endBeat);
  const [label, setLabel] = useState('');
  const [patternId, setPatternId] = useState<SongEditorPatternId>(DEFAULT_PATTERN_ID);
  const [colorHex, setColorHex] = useState('#ffffff');
  const [speed, setSpeed] = useState(1);
  const [intensity, setIntensity] = useState(1);
  const [reverse, setReverse] = useState(false);
  const [segmentSize, setSegmentSize] = useState(6);
  const [spacerSize, setSpacerSize] = useState(6);
  const [travelSize, setTravelSize] = useState<number | null>(null);
  const [fadeType, setFadeType] = useState<'smooth' | 'sharp'>('smooth');
  const [decayMs, setDecayMs] = useState(150);
  const [minBrightness, setMinBrightness] = useState(0.2);
  const [maxBrightness, setMaxBrightness] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const uiConfig = getWledPatternUIConfig(patternId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-primary/20 bg-[linear-gradient(180deg,rgba(8,12,20,0.98),rgba(12,16,26,0.96))] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h3 className="font-mono text-sm uppercase tracking-[0.18em] text-primary">Add Segment In Gap</h3>
            <p className="mt-1 font-mono text-xs text-foreground/55">
              Gap available from beat {gap.startBeat} to {gap.endBeat}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-primary/20 px-2 py-1 font-mono text-xs text-foreground/65 hover:bg-primary/10 hover:text-foreground"
          >
            Close
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 font-mono text-xs">
            <span className="text-foreground/65">Label</span>
            <input
              type="text"
              value={label}
              onChange={(event) => setLabel(event.currentTarget.value)}
              className="rounded border border-primary/20 bg-background/70 px-3 py-2 text-foreground"
              placeholder="Intro fill"
            />
          </label>

          <label className="flex flex-col gap-1 font-mono text-xs">
            <span className="text-foreground/65">Pattern</span>
            <select
              value={patternId}
              onChange={(event) => {
                const nextPatternId = event.currentTarget.value;
                if (isWledPatternId(nextPatternId)) {
                  setPatternId(nextPatternId);
                }
              }}
              className="rounded border border-primary/20 bg-background/70 px-3 py-2 text-foreground"
            >
              {WLED_PATTERN_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 font-mono text-xs">
            <span className="text-foreground/65">Start beat</span>
            <input
              type="number"
              min={gap.startBeat}
              max={gap.endBeat}
              value={startBeat}
              onChange={(event) => setStartBeat(Math.max(gap.startBeat, Math.min(gap.endBeat, Math.round(Number(event.currentTarget.value) || gap.startBeat))))}
              className="rounded border border-primary/20 bg-background/70 px-3 py-2 text-foreground"
            />
          </label>

          <label className="flex flex-col gap-1 font-mono text-xs">
            <span className="text-foreground/65">End beat</span>
            <input
              type="number"
              min={gap.startBeat}
              max={gap.endBeat}
              value={endBeat}
              onChange={(event) => setEndBeat(Math.max(gap.startBeat, Math.min(gap.endBeat, Math.round(Number(event.currentTarget.value) || gap.endBeat))))}
              className="rounded border border-primary/20 bg-background/70 px-3 py-2 text-foreground"
            />
          </label>

          <label className="flex flex-col gap-1 font-mono text-xs md:col-span-2">
            <span className="text-foreground/65">Color</span>
            <ColorPickerField
              value={colorHex}
              onChange={setColorHex}
              inputLabel="Choose new segment color"
            />
          </label>

          {uiConfig.showSpeed && (
            <label className="flex flex-col gap-1 font-mono text-xs">
              <span className="text-foreground/65">Speed</span>
              <select
                value={speed}
                onChange={(event) => setSpeed(Number(event.currentTarget.value))}
                className="rounded border border-primary/20 bg-background/70 px-3 py-2 text-foreground"
              >
                {[0.25, 0.5, 1, 2, 4].map((value) => (
                  <option key={value} value={value}>
                    {value}x
                  </option>
                ))}
              </select>
            </label>
          )}

          {uiConfig.showIntensity && (
            <label className="flex flex-col gap-1 font-mono text-xs">
              <span className="text-foreground/65">Intensity</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={intensity}
                onChange={(event) => setIntensity(Number(event.currentTarget.value))}
              />
              <span className="text-foreground/45">{Math.round(intensity * 100)}%</span>
            </label>
          )}

          {uiConfig.showReverse && (
            <label className="flex items-center justify-between gap-3 rounded border border-primary/20 bg-background/50 px-3 py-2 font-mono text-xs">
              <span className="text-foreground/65">Reverse</span>
              <input
                type="checkbox"
                checked={reverse}
                onChange={(event) => setReverse(event.currentTarget.checked)}
              />
            </label>
          )}

          {uiConfig.showFadeType && (
            <label className="flex flex-col gap-1 font-mono text-xs">
              <span className="text-foreground/65">Fade type</span>
              <select
                value={fadeType}
                onChange={(event) => {
                  const nextFadeType = event.currentTarget.value;
                  if (nextFadeType === 'smooth' || nextFadeType === 'sharp') setFadeType(nextFadeType);
                }}
                className="rounded border border-primary/20 bg-background/70 px-3 py-2 text-foreground"
              >
                <option value="smooth">Smooth</option>
                <option value="sharp">Sharp</option>
              </select>
            </label>
          )}

          {uiConfig.showDecay && (
            <label className="flex flex-col gap-1 font-mono text-xs">
              <span className="text-foreground/65">Decay</span>
              <input
                type="range"
                min={10}
                max={1000}
                step={10}
                value={decayMs}
                onChange={(event) => setDecayMs(Number(event.currentTarget.value))}
              />
              <span className="text-foreground/45">{decayMs}ms</span>
            </label>
          )}

          {uiConfig.showBrightnessRange && (
            <>
              <label className="flex flex-col gap-1 font-mono text-xs">
                <span className="text-foreground/65">Min brightness</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={minBrightness}
                  onChange={(event) => setMinBrightness(Number(event.currentTarget.value))}
                />
                <span className="text-foreground/45">{Math.round(minBrightness * 100)}%</span>
              </label>

              <label className="flex flex-col gap-1 font-mono text-xs">
                <span className="text-foreground/65">Max brightness</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={maxBrightness}
                  onChange={(event) => setMaxBrightness(Number(event.currentTarget.value))}
                />
                <span className="text-foreground/45">{Math.round(maxBrightness * 100)}%</span>
              </label>
            </>
          )}

          {uiConfig.showSegmentSize && (
            <label className="flex flex-col gap-1 font-mono text-xs">
              <span className="text-foreground/65">Segment size</span>
              <input
                type="range"
                min={1}
                max={50}
                step={1}
                value={segmentSize}
                onChange={(event) => setSegmentSize(Number(event.currentTarget.value))}
              />
              <span className="text-foreground/45">{segmentSize}px</span>
            </label>
          )}

          {uiConfig.showSpacerSize && (
            <label className="flex flex-col gap-1 font-mono text-xs">
              <span className="text-foreground/65">Spacer size</span>
              <input
                type="range"
                min={0}
                max={50}
                step={1}
                value={spacerSize}
                onChange={(event) => setSpacerSize(Number(event.currentTarget.value))}
              />
              <span className="text-foreground/45">{spacerSize}px</span>
            </label>
          )}

          {uiConfig.showTravelSize && (
            <label className="flex flex-col gap-1 font-mono text-xs">
              <span className="text-foreground/65">Travel pixels</span>
              <input
                type="range"
                min={1}
                max={50}
                step={1}
                value={travelSize ?? segmentSize}
                disabled={travelSize === null}
                onChange={(event) => setTravelSize(Number(event.currentTarget.value))}
              />
              <span className="text-foreground/45">
                {travelSize === null ? `${segmentSize}px (segment)` : `${travelSize}px`}
              </span>
              <label className="flex items-center gap-2 text-foreground/45">
                <input
                  type="checkbox"
                  checked={travelSize === null}
                  onChange={(event) => setTravelSize(event.currentTarget.checked ? null : segmentSize)}
                />
                Match segment size
              </label>
            </label>
          )}
        </div>

        {error && <div className="mt-4 rounded border border-rose-400/20 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-200">{error}</div>}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-primary/20 px-3 py-1.5 font-mono text-xs text-foreground/70 hover:bg-primary/10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const boundedStart = Math.max(gap.startBeat, Math.min(gap.endBeat, Math.round(startBeat)));
              const boundedEnd = Math.max(gap.startBeat, Math.min(gap.endBeat, Math.round(endBeat)));
              if (boundedStart > boundedEnd) {
                setError('Start beat must be before end beat.');
                return;
              }

              const color = hexColorToRgb(colorHex);
              if (!color) {
                setError('Color is invalid.');
                return;
              }

              const created = addSegmentInGap(boundedStart, boundedEnd, {
                label,
                patternId,
                color,
                speed,
                intensity,
                ...(uiConfig.showReverse ? { reverse } : {}),
                ...(uiConfig.showSegmentSize ? { segmentSize } : {}),
                ...(uiConfig.showSpacerSize ? { spacerSize } : {}),
                ...(uiConfig.showTravelSize && travelSize !== null ? { travelSize } : {}),
                ...(uiConfig.showFadeType ? { fadeType } : {}),
                ...(uiConfig.showDecay ? { decayMs } : {}),
                ...(uiConfig.showBrightnessRange ? { minBrightness, maxBrightness } : {}),
              });

              if (!created) {
                setError('The requested beat range overlaps an existing segment.');
                return;
              }

              onClose();
            }}
            className="rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 font-mono text-xs text-primary hover:bg-primary/20"
          >
            Add segment
          </button>
        </div>
      </div>
    </div>
  );
}
