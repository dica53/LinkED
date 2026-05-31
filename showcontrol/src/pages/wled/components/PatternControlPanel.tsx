import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  PatternId,
  ProfileSourceId,
  ResolvedSourceId,
  WledMode,
  useWledControlStore,
} from '@/stores/wledControlStore';
import { ActiveOutputCard } from './ActiveOutputCard';
import { PatternControlsSection } from './PatternControlsSection';

interface PatternControlState {
  hydrationStatus: 'uninitialized' | 'hydrating' | 'ready';
  mode: WledMode;
  setMode: (mode: WledMode) => void;
  activePattern: PatternId;
  setPattern: (pattern: PatternId) => void;
  lastManualPattern: PatternId;
  manualColor: [number, number, number];
  setColor: (color: [number, number, number]) => void;
  manualSpeed: number;
  setSpeed: (speed: number) => void;
  manualIntensity: number;
  setIntensity: (intensity: number) => void;
  manualReverse: boolean;
  setReverse: (reverse: boolean) => void;
  decayMs: number;
  setDecayMs: (decayMs: number) => void;
  minBrightness: number;
  setMinBrightness: (minBrightness: number) => void;
  maxBrightness: number;
  setMaxBrightness: (maxBrightness: number) => void;
  segmentSize: number;
  setSegmentSize: (segmentSize: number) => void;
  spacerSize: number;
  setSpacerSize: (spacerSize: number) => void;
  travelSize: number | null;
  setTravelSize: (travelSize: number | null) => void;
  fadeType: 'sharp' | 'smooth';
  setFadeType: (fadeType: 'sharp' | 'smooth') => void;
  resolvedSource: ResolvedSourceId;
  profileSource: ProfileSourceId;
}

function usePatternControlState(): PatternControlState {
  return useWledControlStore(
    useShallow((state) => ({
      hydrationStatus: state.hydrationStatus,
      mode: state.mode,
      setMode: state.setMode,
      activePattern: state.activePattern,
      setPattern: state.setPattern,
      lastManualPattern: state.lastManualPattern,
      manualColor: state.manualColor,
      setColor: state.setColor,
      manualSpeed: state.manualSpeed,
      setSpeed: state.setSpeed,
      manualIntensity: state.manualIntensity,
      setIntensity: state.setIntensity,
      manualReverse: state.manualReverse,
      setReverse: state.setReverse,
      decayMs: state.decayMs,
      setDecayMs: state.setDecayMs,
      minBrightness: state.minBrightness,
      setMinBrightness: state.setMinBrightness,
      maxBrightness: state.maxBrightness,
      setMaxBrightness: state.setMaxBrightness,
      segmentSize: state.segmentSize,
      setSegmentSize: state.setSegmentSize,
      spacerSize: state.spacerSize,
      setSpacerSize: state.setSpacerSize,
      travelSize: state.travelSize,
      setTravelSize: state.setTravelSize,
      fadeType: state.fadeType,
      setFadeType: state.setFadeType,
      resolvedSource: state.resolvedSource,
      profileSource: state.profileSource,
    })),
  );
}

interface AutomationModeSectionProps {
  mode: WledMode;
  onModeChange: (mode: WledMode) => void;
  disabled?: boolean;
}

const AutomationModeSection = memo(function AutomationModeSection({
  mode,
  onModeChange,
  disabled = false,
}: AutomationModeSectionProps) {
  return (
    <div className={`flex items-center gap-3 ${disabled ? 'pointer-events-none opacity-50' : ''}`}>
      <span className="text-xs uppercase tracking-wider text-muted-foreground">Mode</span>
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={(value) => {
            if (disabled) return;
            if (value === 'manual' || value === 'auto') onModeChange(value);
          }}
          className="rounded-md border border-border/70 bg-background/60 p-1"
        >
        <ToggleGroupItem value="manual" size="sm" className="text-[11px] uppercase tracking-[0.12em]">
          Manual
        </ToggleGroupItem>
        <ToggleGroupItem value="auto" size="sm" className="text-[11px] uppercase tracking-[0.12em]">
          Auto
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
});

export const PatternControlPanel = memo(function PatternControlPanel() {
  const {
    hydrationStatus,
    mode,
    setMode,
    activePattern,
    setPattern,
    lastManualPattern,
    manualColor,
    setColor,
    manualSpeed,
    setSpeed,
    manualIntensity,
    setIntensity,
    manualReverse,
    setReverse,
    decayMs,
    setDecayMs,
    minBrightness,
    setMinBrightness,
    maxBrightness,
    setMaxBrightness,
    segmentSize,
    setSegmentSize,
    spacerSize,
    setSpacerSize,
    travelSize,
    setTravelSize,
    fadeType,
    setFadeType,
    resolvedSource,
    profileSource,
  } = usePatternControlState();
  const controlsDisabled = hydrationStatus !== 'ready';

  return (
    <div className="min-w-0 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-[0_8px_30px_rgba(0,0,0,0.2)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm uppercase tracking-[0.2em] text-muted-foreground sm:tracking-[0.3em]">Pattern</h2>
        <AutomationModeSection mode={mode} onModeChange={setMode} disabled={controlsDisabled} />
      </div>

      {controlsDisabled && (
        <div className="mb-4 rounded-lg border border-border/60 bg-background/55 px-3 py-2 text-xs text-muted-foreground">
          Awaiting backend WLED state...
        </div>
      )}

      <ActiveOutputCard
        activePattern={activePattern}
        lastManualPattern={lastManualPattern}
        source={resolvedSource}
        profileSource={profileSource}
      />

      <PatternControlsSection
        mode={mode}
        disabled={controlsDisabled}
        manualPattern={lastManualPattern}
        color={manualColor}
        speed={manualSpeed}
        intensity={manualIntensity}
        reverse={manualReverse}
        decayMs={decayMs}
        minBrightness={minBrightness}
        maxBrightness={maxBrightness}
        segmentSize={segmentSize}
        spacerSize={spacerSize}
        travelSize={travelSize}
        fadeType={fadeType}
        onPatternChange={setPattern}
        onColorChange={setColor}
        onSpeedChange={setSpeed}
        onIntensityChange={setIntensity}
        onReverseChange={setReverse}
        onDecayMsChange={setDecayMs}
        onMinBrightnessChange={setMinBrightness}
        onMaxBrightnessChange={setMaxBrightness}
        onSegmentSizeChange={setSegmentSize}
        onSpacerSizeChange={setSpacerSize}
        onTravelSizeChange={setTravelSize}
        onFadeTypeChange={setFadeType}
      />
    </div>
  );
});
