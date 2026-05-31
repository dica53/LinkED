import { TransitionConfig, TransitionType, TransitionEasing } from '../../types/scene';
import { DurationPicker } from './DurationPicker';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface TransitionSettingsProps {
  value: TransitionConfig;
  onChange: (config: TransitionConfig) => void;
}

const TRANSITION_TYPES: { value: TransitionType; label: string; description: string }[] = [
  { value: 'instant', label: 'Instant', description: 'Switch immediately' },
  { value: 'crossfade', label: 'Crossfade', description: 'Smooth blend between effects' },
  { value: 'beatSync', label: 'Beat Sync', description: 'Wait for next beat' },
  { value: 'barSync', label: 'Bar Sync', description: 'Wait for next bar' },
];

const EASING_OPTIONS: { value: TransitionEasing; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'easeIn', label: 'Ease In' },
  { value: 'easeOut', label: 'Ease Out' },
  { value: 'easeInOut', label: 'Ease In-Out' },
];

export function TransitionSettings({ value, onChange }: TransitionSettingsProps) {
  const showDuration = value.type === 'crossfade';
  const showEasing = value.type === 'crossfade';

  return (
    <div className="flex flex-col gap-4">
      {/* Transition Type */}
      <div className="flex flex-col gap-2">
        <Label className="text-xs text-muted-foreground uppercase tracking-wider">
          Transition Type
        </Label>
        <Select
          value={value.type}
          onValueChange={(type: TransitionType) =>
            onChange({ ...value, type })
          }
        >
          <SelectTrigger className="h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRANSITION_TYPES.map((t) => (
              <SelectItem key={t.value} value={t.value}>
                <div className="flex flex-col">
                  <span>{t.label}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {t.description}
                  </span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Duration - only for crossfade */}
      {showDuration && (
        <DurationPicker
          value={value.duration}
          onChange={(duration) => onChange({ ...value, duration })}
          label="Transition Duration"
        />
      )}

      {/* Easing - only for crossfade */}
      {showEasing && (
        <div className="flex flex-col gap-2">
          <Label className="text-xs text-muted-foreground uppercase tracking-wider">
            Easing
          </Label>
          <Select
            value={value.easing}
            onValueChange={(easing: TransitionEasing) =>
              onChange({ ...value, easing })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EASING_OPTIONS.map((e) => (
                <SelectItem key={e.value} value={e.value}>
                  {e.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
