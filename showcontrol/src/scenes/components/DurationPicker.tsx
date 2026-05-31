import { MusicalDuration } from '../../types/scene';
import { DURATION_PRESETS, formatDuration } from '../utils/durationUtils';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface DurationPickerProps {
  value: MusicalDuration;
  onChange: (duration: MusicalDuration) => void;
  label?: string;
  showCustom?: boolean;
}

export function DurationPicker({
  value,
  onChange,
  label,
  showCustom = true,
}: DurationPickerProps) {
  const isCustom = !DURATION_PRESETS.some(
    (p) => p.duration.bars === value.bars && p.duration.beats === value.beats
  );

  const currentPreset = isCustom ? 'custom' : `${value.bars}:${value.beats}`;

  const handlePresetChange = (preset: string) => {
    if (preset === 'custom') {
      // Switch to custom with current values
      return;
    }

    const [barsStr, beatsStr] = preset.split(':');
    const bars = parseInt(barsStr ?? '0', 10);
    const beats = parseInt(beatsStr ?? '0', 10);
    onChange({ bars, beats });
  };

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <Label className="text-xs text-muted-foreground uppercase tracking-wider">
          {label}
        </Label>
      )}

      <Select value={currentPreset} onValueChange={handlePresetChange}>
        <SelectTrigger className="h-9">
          <SelectValue>
            {isCustom ? formatDuration(value) : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {DURATION_PRESETS.map((preset) => (
            <SelectItem
              key={`${preset.duration.bars}:${preset.duration.beats}`}
              value={`${preset.duration.bars}:${preset.duration.beats}`}
            >
              {preset.label}
            </SelectItem>
          ))}
          {showCustom && <SelectItem value="custom">Custom</SelectItem>}
        </SelectContent>
      </Select>

      {isCustom && showCustom && (
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">Bars</Label>
            <Input
              type="number"
              min={0}
              max={999}
              value={value.bars}
              onChange={(e) =>
                onChange({ ...value, bars: parseInt(e.target.value, 10) || 0 })
              }
              className="h-8"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">Beats</Label>
            <Input
              type="number"
              min={0}
              max={3}
              value={value.beats}
              onChange={(e) =>
                onChange({ ...value, beats: parseInt(e.target.value, 10) || 0 })
              }
              className="h-8"
            />
          </div>
        </div>
      )}
    </div>
  );
}
