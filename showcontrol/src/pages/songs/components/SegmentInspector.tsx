import { useShallow } from 'zustand/react/shallow';
import { ColorPickerField } from '@/components/ui/color-picker-field';
import { hexColorToRgb, rgbToHexColor } from '@/lib/color';
import { useSongEditorStore } from '@/stores/songEditorStore';
import { WLED_PATTERN_OPTIONS, getWledPatternUIConfig, isWledPatternId } from '@/pages/wled/patternMeta';

export function SegmentInspector() {
  const { segment } = useSongEditorStore(
    useShallow((state) => ({
      segment: state.selectedSegmentId
        ? state.segments.find((candidate) => candidate.id === state.selectedSegmentId) ?? null
        : null,
    })),
  );
  const updateSegment = useSongEditorStore((state) => state.updateSegment);
  const removeSegment = useSongEditorStore((state) => state.removeSegment);

  if (!segment) {
    return (
      <div className="rounded-md border border-primary/20 bg-background/40 p-4 font-mono text-xs text-foreground/60">
        Select a segment to edit its label and pattern settings.
      </div>
    );
  }

  const uiConfig = getWledPatternUIConfig(segment.patternId);

  return (
    <div className="flex flex-col gap-3 rounded-md border border-primary/20 bg-background/40 p-4 font-mono text-xs">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm uppercase tracking-[0.16em] text-primary">
            {segment.sourcePhraseIndex !== null ? `Segment ${segment.sourcePhraseIndex}` : 'Segment Inspector'}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => removeSegment(segment.id)}
          className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1 text-rose-200 hover:bg-rose-500/20"
        >
          Delete segment
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">Label</span>
          <input
            type="text"
            value={segment.label}
            onChange={(event) => updateSegment(segment.id, { label: event.currentTarget.value })}
            className="rounded border border-primary/20 bg-background/60 px-2 py-1 text-foreground"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">Start beat</span>
          <input
            type="number"
            value={segment.startBeat}
            readOnly
            className="rounded border border-primary/10 bg-background/45 px-2 py-1 text-foreground/70"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">End beat</span>
          <input
            type="number"
            value={segment.endBeat}
            readOnly
            className="rounded border border-primary/10 bg-background/45 px-2 py-1 text-foreground/70"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">Pattern</span>
          <select
            value={segment.patternId}
            onChange={(event) => {
              const nextPatternId = event.currentTarget.value;
              if (isWledPatternId(nextPatternId)) {
                const nextUiConfig = getWledPatternUIConfig(nextPatternId);
                updateSegment(segment.id, {
                  patternId: nextPatternId,
                  ...(nextUiConfig.showBrightnessRange && segment.minBrightness === undefined ? { minBrightness: 0.2 } : {}),
                  ...(nextUiConfig.showBrightnessRange && segment.maxBrightness === undefined ? { maxBrightness: 1 } : {}),
                });
              }
            }}
            className="rounded border border-primary/20 bg-background/60 px-2 py-1 text-foreground"
          >
            {WLED_PATTERN_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">Color</span>
          <ColorPickerField
            value={rgbToHexColor(segment.color)}
            onChange={(nextColor) => {
              const rgb = hexColorToRgb(nextColor);
              if (rgb) updateSegment(segment.id, { color: rgb });
            }}
            inputLabel="Choose segment color"
          />
        </label>
      </div>

      {(uiConfig.showSpeed || uiConfig.showIntensity) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {uiConfig.showSpeed && (
            <label className="flex flex-col gap-1">
              <span className="text-foreground/70">Speed</span>
              <select
                value={segment.speed}
                onChange={(event) => updateSegment(segment.id, { speed: Number(event.currentTarget.value) })}
                className="rounded border border-primary/20 bg-background/60 px-2 py-1 text-foreground"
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
            <label className="flex flex-col gap-1">
              <span className="text-foreground/70">Intensity</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={segment.intensity}
                onChange={(event) => updateSegment(segment.id, { intensity: Number(event.currentTarget.value) })}
              />
              <span className="text-foreground/50">{Math.round(segment.intensity * 100)}%</span>
            </label>
          )}
        </div>
      )}

      {uiConfig.showReverse && (
        <label className="flex items-center justify-between gap-3 rounded border border-primary/20 bg-background/45 px-3 py-2">
          <span className="text-foreground/70">Reverse</span>
          <input
            type="checkbox"
            checked={segment.reverse ?? false}
            onChange={(event) => updateSegment(segment.id, { reverse: event.currentTarget.checked })}
          />
        </label>
      )}

      {uiConfig.showFadeType && (
        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">Fade type</span>
          <select
            value={segment.fadeType ?? 'smooth'}
            onChange={(event) => {
              const nextFadeType = event.currentTarget.value;
              if (nextFadeType === 'smooth' || nextFadeType === 'sharp') {
                updateSegment(segment.id, { fadeType: nextFadeType });
              }
            }}
            className="rounded border border-primary/20 bg-background/60 px-2 py-1 text-foreground"
          >
            <option value="smooth">Smooth</option>
            <option value="sharp">Sharp</option>
          </select>
        </label>
      )}

      {uiConfig.showDecay && (
        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">Decay</span>
          <input
            type="range"
            min={10}
            max={1000}
            step={10}
            value={segment.decayMs ?? 150}
            onChange={(event) => updateSegment(segment.id, { decayMs: Number(event.currentTarget.value) })}
          />
          <span className="text-foreground/50">{segment.decayMs ?? 150}ms</span>
        </label>
      )}

      {uiConfig.showBrightnessRange && (
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-foreground/70">Min brightness</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={segment.minBrightness ?? 0.2}
              onChange={(event) => updateSegment(segment.id, { minBrightness: Number(event.currentTarget.value) })}
            />
            <span className="text-foreground/50">{Math.round((segment.minBrightness ?? 0.2) * 100)}%</span>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-foreground/70">Max brightness</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={segment.maxBrightness ?? 1}
              onChange={(event) => updateSegment(segment.id, { maxBrightness: Number(event.currentTarget.value) })}
            />
            <span className="text-foreground/50">{Math.round((segment.maxBrightness ?? 1) * 100)}%</span>
          </label>
        </div>
      )}

      {(uiConfig.showSegmentSize || uiConfig.showSpacerSize) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {uiConfig.showSegmentSize && (
            <label className="flex flex-col gap-1">
              <span className="text-foreground/70">Segment size</span>
              <input
                type="range"
                min={1}
                max={50}
                step={1}
                value={segment.segmentSize ?? 6}
                onChange={(event) => updateSegment(segment.id, { segmentSize: Number(event.currentTarget.value) })}
              />
              <span className="text-foreground/50">{segment.segmentSize ?? 6}px</span>
            </label>
          )}

          {uiConfig.showSpacerSize && (
            <label className="flex flex-col gap-1">
              <span className="text-foreground/70">Spacer size</span>
              <input
                type="range"
                min={0}
                max={50}
                step={1}
                value={segment.spacerSize ?? 6}
                onChange={(event) => updateSegment(segment.id, { spacerSize: Number(event.currentTarget.value) })}
              />
              <span className="text-foreground/50">{segment.spacerSize ?? 6}px</span>
            </label>
          )}
        </div>
      )}

      {uiConfig.showTravelSize && (
        <label className="flex flex-col gap-1">
          <span className="text-foreground/70">Travel pixels</span>
          <input
            type="range"
            min={1}
            max={50}
            step={1}
            value={segment.travelSize ?? segment.segmentSize ?? 6}
            disabled={segment.travelSize === undefined}
            onChange={(event) => updateSegment(segment.id, { travelSize: Number(event.currentTarget.value) })}
          />
          <span className="text-foreground/50">
            {segment.travelSize === undefined ? `${segment.segmentSize ?? 6}px (segment)` : `${segment.travelSize}px`}
          </span>
          <label className="flex items-center gap-2 text-foreground/55">
            <input
              type="checkbox"
              checked={segment.travelSize === undefined}
              onChange={(event) => updateSegment(segment.id, { travelSize: event.currentTarget.checked ? undefined : (segment.segmentSize ?? 6) })}
            />
            Match segment size
          </label>
        </label>
      )}
    </div>
  );
}
