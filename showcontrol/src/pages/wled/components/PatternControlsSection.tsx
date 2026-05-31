import { memo } from 'react';
import { ColorPickerField } from '@/components/ui/color-picker-field';
import { hexColorToRgb, rgbToHexColor } from '@/lib/color';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { PatternId, WledMode } from '@/stores/wledControlStore';
import { IntensityControl, LabeledSliderControl, ReverseControl, SpeedControl } from '@/ui/EffectConfigControls';
import { getWledPatternUIConfig, WLED_PATTERN_OPTIONS } from '../patternMeta';

interface PatternControlsSectionProps {
  mode: WledMode;
  disabled?: boolean;
  manualPattern: PatternId;
  color: [number, number, number];
  speed: number;
  intensity: number;
  reverse: boolean;
  decayMs: number;
  minBrightness: number;
  maxBrightness: number;
  segmentSize: number;
  spacerSize: number;
  travelSize: number | null;
  onPatternChange: (pattern: PatternId) => void;
  onColorChange: (color: [number, number, number]) => void;
  onSpeedChange: (speed: number) => void;
  onIntensityChange: (intensity: number) => void;
  onReverseChange: (reverse: boolean) => void;
  onDecayMsChange: (decayMs: number) => void;
  onMinBrightnessChange: (minBrightness: number) => void;
  onMaxBrightnessChange: (maxBrightness: number) => void;
  onSegmentSizeChange: (segmentSize: number) => void;
  onSpacerSizeChange: (spacerSize: number) => void;
  onTravelSizeChange: (travelSize: number | null) => void;
  fadeType: 'sharp' | 'smooth';
  onFadeTypeChange: (fadeType: 'sharp' | 'smooth') => void;
}

export const PatternControlsSection = memo(function PatternControlsSection({
  mode,
  disabled = false,
  manualPattern,
  color,
  speed,
  intensity,
  reverse,
  decayMs,
  minBrightness,
  maxBrightness,
  segmentSize,
  spacerSize,
  travelSize,
  fadeType,
  onPatternChange,
  onColorChange,
  onSpeedChange,
  onIntensityChange,
  onReverseChange,
  onDecayMsChange,
  onMinBrightnessChange,
  onMaxBrightnessChange,
  onSegmentSizeChange,
  onSpacerSizeChange,
  onTravelSizeChange,
  onFadeTypeChange,
}: PatternControlsSectionProps) {
  const uiConfig = getWledPatternUIConfig(manualPattern);
  const manualControlsDisabled = disabled || mode !== 'manual';
  const intensityDisabled = disabled;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">Manual Pattern</span>
        <Select
          value={manualPattern}
          onValueChange={(value) => onPatternChange(value as PatternId)}
          disabled={manualControlsDisabled}
        >
          <SelectTrigger className="h-9 w-full text-xs">
            <SelectValue placeholder="Select pattern" />
          </SelectTrigger>
          <SelectContent>
            {WLED_PATTERN_OPTIONS.map((pattern) => (
              <SelectItem key={pattern.id} value={pattern.id}>
                {pattern.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {mode !== 'manual' && (
          <div className="text-[11px] text-muted-foreground">Switch to Manual mode to change the manual pattern.</div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">Color</span>
        <ColorPickerField
          value={rgbToHexColor(color)}
          disabled={manualControlsDisabled}
          onChange={(nextColor) => {
            const rgb = hexColorToRgb(nextColor);
            if (rgb) onColorChange(rgb);
          }}
          inputLabel="Choose manual WLED color"
        />
      </div>
      {uiConfig.showSpeed && (
        <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <SpeedControl speed={speed} onChange={onSpeedChange} />
        </div>
      )}
      {uiConfig.showIntensity && (
        <div className={`flex min-w-0 flex-col gap-2 ${intensityDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <IntensityControl intensity={intensity} onChange={onIntensityChange} />
        </div>
      )}
      {uiConfig.showReverse && (
        <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <ReverseControl reverse={reverse} onChange={onReverseChange} />
        </div>
      )}
      {uiConfig.showDecay && (
        <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <LabeledSliderControl
            label={uiConfig.decayLabel ?? 'Decay'}
            valueLabel={`${decayMs}ms`}
            value={decayMs}
            min={10}
            max={1000}
            step={10}
            onChange={onDecayMsChange}
          />
          </div>
        )}
      {uiConfig.showBrightnessRange && (
        <>
          <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
            <LabeledSliderControl
              label="Min Brightness"
              valueLabel={`${Math.round(minBrightness * 100)}%`}
              value={minBrightness * 100}
              min={0}
              max={100}
              step={1}
              onChange={(value) => onMinBrightnessChange(value / 100)}
            />
          </div>
          <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
            <LabeledSliderControl
              label="Max Brightness"
              valueLabel={`${Math.round(maxBrightness * 100)}%`}
              value={maxBrightness * 100}
              min={0}
              max={100}
              step={1}
              onChange={(value) => onMaxBrightnessChange(value / 100)}
            />
          </div>
        </>
      )}
      {uiConfig.showSegmentSize && (
        <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <LabeledSliderControl
            label="Segment Size"
            valueLabel={`${segmentSize}px`}
            value={segmentSize}
            min={1}
            max={50}
            step={1}
            onChange={onSegmentSizeChange}
          />
        </div>
      )}
      {uiConfig.showSpacerSize && (
        <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <LabeledSliderControl
            label="Spacer Size"
            valueLabel={`${spacerSize}px`}
            value={spacerSize}
            min={0}
            max={50}
            step={1}
            onChange={onSpacerSizeChange}
          />
        </div>
      )}
      {uiConfig.showTravelSize && (
        <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <LabeledSliderControl
            label="Travel Pixels"
            valueLabel={travelSize === null ? `${segmentSize}px (segment)` : `${travelSize}px`}
            value={travelSize ?? segmentSize}
            min={1}
            max={50}
            step={1}
            onChange={onTravelSizeChange}
          />
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={travelSize === null}
              onChange={(event) => onTravelSizeChange(event.currentTarget.checked ? null : segmentSize)}
            />
            Match segment size
          </label>
        </div>
      )}
      {uiConfig.showFadeType && (
        <div className={`flex min-w-0 flex-col gap-2 ${manualControlsDisabled ? 'pointer-events-none opacity-50' : ''}`}>
          <span className="text-xs uppercase tracking-wider text-muted-foreground">Fade Type</span>
          <ToggleGroup
            type="single"
            value={fadeType}
            onValueChange={(value) => {
              if (value === 'smooth' || value === 'sharp') onFadeTypeChange(value);
            }}
            className="rounded-md border border-border/70 bg-background/60 p-1"
          >
            <ToggleGroupItem value="smooth" size="sm" className="text-[11px] uppercase tracking-[0.12em]">
              Smooth
            </ToggleGroupItem>
            <ToggleGroupItem value="sharp" size="sm" className="text-[11px] uppercase tracking-[0.12em]">
              Sharp
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}
    </div>
  );
});
