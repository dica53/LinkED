import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { clampToAllowedSpeed, ALLOWED_SPEEDS } from '../effects/effectTypes';

interface LabeledSliderProps {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

export function LabeledSliderControl({
  label,
  valueLabel,
  value,
  min,
  max,
  step,
  onChange,
}: LabeledSliderProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Label className="text-xs">{label}</Label>
        <span className="text-xs text-muted-foreground tabular-nums font-medium">{valueLabel}</span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(values: number[]) => {
          const nextValue = values[0];
          if (nextValue !== undefined) {
            onChange(nextValue);
          }
        }}
      />
    </div>
  );
}

interface SpeedControlProps {
  speed?: number;
  onChange: (speed: number) => void;
}

interface IntensityControlProps {
  intensity?: number;
  onChange: (intensity: number) => void;
}

interface ReverseControlProps {
  reverse?: boolean;
  onChange: (reverse: boolean) => void;
}

const formatSpeedLabel = (speed: number) => {
  const rounded = clampToAllowedSpeed(speed);

  if (rounded < 1) {
    const denominator = Math.round(1 / rounded);
    return `1/${denominator}x`;
  }

  const label = Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(2);
  return `${label}x`;
};

export function SpeedControl({ speed = 1, onChange }: SpeedControlProps) {
  const clampedSpeed = clampToAllowedSpeed(speed);
  const speedIndex = ALLOWED_SPEEDS.reduce((closestIndex, candidate, index) => {
    const closestValue = ALLOWED_SPEEDS[closestIndex] ?? 0;
    return Math.abs(candidate - clampedSpeed) < Math.abs(closestValue - clampedSpeed)
      ? index
      : closestIndex;
  }, 0);

  return (
    <LabeledSliderControl
      label="Speed"
      valueLabel={formatSpeedLabel(speed)}
      value={speedIndex}
      min={0}
      max={ALLOWED_SPEEDS.length - 1}
      step={1}
      onChange={(index) => {
        const nextSpeed = ALLOWED_SPEEDS[Math.round(index)] ?? ALLOWED_SPEEDS[0] ?? 1;
        onChange(nextSpeed);
      }}
    />
  );
}

export function IntensityControl({ intensity = 1, onChange }: IntensityControlProps) {
  const normalizedIntensity = Math.min(1, Math.max(0, intensity));

  return (
    <LabeledSliderControl
      label="Intensity"
      valueLabel={`${Math.round(normalizedIntensity * 100)}%`}
      value={normalizedIntensity * 100}
      min={0}
      max={100}
      step={1}
      onChange={(value) => {
        onChange(Math.min(1, Math.max(0, value / 100)));
      }}
    />
  );
}

export function ReverseControl({ reverse = false, onChange }: ReverseControlProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-background/40 px-3 py-2">
      <div className="flex flex-col gap-0.5">
        <Label className="text-xs">Reverse</Label>
        <span className="text-[11px] text-muted-foreground">Start and move from the opposite end.</span>
      </div>
      <Switch checked={reverse} onCheckedChange={onChange} />
    </div>
  );
}
