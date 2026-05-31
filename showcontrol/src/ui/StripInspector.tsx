import { useAppStore } from '../stores/appStore';
import { EffectType, STRIP_EFFECT_TYPES } from '../types';
import { ColorPickerField } from '@/components/ui/color-picker-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { hexColorToNumber, numberToHexColor } from '@/lib/color';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Settings2 } from 'lucide-react';
import { IntensityControl, LabeledSliderControl, ReverseControl, SpeedControl } from './EffectConfigControls';
import { getEffectDescription, getEffectUIConfig } from './effectControlConfig';
import { EFFECT_TYPE_DEFAULTS } from '../effects/effectTypes';

const isEffectType = (value: string): value is EffectType =>
  STRIP_EFFECT_TYPES.includes(value as EffectType);

const formatEffectLabel = (type: EffectType) =>
  type.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase());

export function StripInspector() {
  const selectedStripId = useAppStore((s) => s.selectedStripId);
  const strips = useAppStore((s) => s.strips);
  const updateStrip = useAppStore((s) => s.updateStrip);

  const strip = strips.find((s) => s.id === selectedStripId);

  if (!strip) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center">
        <div className="rounded-full bg-muted/50 p-3 mb-3">
          <Settings2 className="h-6 w-6 text-muted-foreground" />
        </div>
        <p className="text-sm font-medium text-muted-foreground">No strip selected</p>
        <p className="text-xs text-muted-foreground/60 mt-2">
          Select a strip from the list above
        </p>
      </div>
    );
  }

  const colorHex = numberToHexColor(strip.effect.color);
  const autoName = `${formatEffectLabel(strip.effect.type)} (${strip.ledCount})`;

  // Get UI config for current effect type
  const uiConfig = getEffectUIConfig(strip.effect.type);
  const effectDescription = getEffectDescription(strip.effect.type);

  return (
    <div className="flex flex-col gap-4">
        {/* Enabled Toggle */}
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="strip-enabled" className="text-xs">Enabled</Label>
            <span className="text-[10px] text-muted-foreground/70">
              Default output state (when no scene active)
            </span>
          </div>
          <Switch
            id="strip-enabled"
            checked={strip.enabled}
            onCheckedChange={(enabled: boolean) => updateStrip(strip.id, { enabled })}
          />
        </div>

        {/* Name */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="strip-name" className="text-xs">Name</Label>
          <Input
            id="strip-name"
            placeholder={autoName}
            value={strip.name ?? ''}
            onChange={(e) => {
              const nextName = e.target.value;
              updateStrip(strip.id, {
                name: nextName.trim().length > 0 ? nextName : undefined,
              });
            }}
          />
        </div>

        {/* LED Count & Size */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="led-count" className="text-xs">LED Count</Label>
            <Input
              id="led-count"
              type="number"
              min={1}
              max={200}
              value={strip.ledCount}
              onChange={(e) => updateStrip(strip.id, { ledCount: parseInt(e.target.value) || 1 })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="led-size" className="text-xs">LED Size</Label>
            <Input
              id="led-size"
              type="number"
              min={4}
              max={64}
              value={strip.ledSize}
              onChange={(e) => updateStrip(strip.id, { ledSize: parseInt(e.target.value) || 12 })}
            />
          </div>
        </div>

        {/* Effect Type */}
        <div className="flex flex-col gap-2">
          <Label className="text-xs">Effect</Label>
          <Select
            value={strip.effect.type}
            onValueChange={(value) => {
              if (isEffectType(value)) {
                updateStrip(strip.id, {
                  effect: {
                    ...strip.effect,
                    ...EFFECT_TYPE_DEFAULTS[value],
                    type: value,
                    color: strip.effect.color,
                  },
                });
              }
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STRIP_EFFECT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {formatEffectLabel(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[11px] leading-relaxed text-muted-foreground/80">{effectDescription}</p>
        </div>

        {/* Color */}
        <div className="flex flex-col gap-2">
          <Label className="text-xs">Color</Label>
          <ColorPickerField
            value={colorHex}
            onChange={(nextColor) => {
              const color = hexColorToNumber(nextColor);
              if (color === null) return;
              updateStrip(strip.id, {
                effect: { ...strip.effect, color },
              });
            }}
            inputLabel="Choose strip color"
          />
        </div>

        {/* Speed (config-driven) */}
        {uiConfig.showSpeed && (
          <SpeedControl
            speed={strip.effect.speed ?? 1}
            onChange={(nextSpeed) => {
              updateStrip(strip.id, {
                effect: { ...strip.effect, speed: nextSpeed },
              });
            }}
          />
        )}

        {/* Intensity (config-driven) */}
        {uiConfig.showIntensity && (
          <IntensityControl
            intensity={strip.effect.intensity ?? 1.0}
            onChange={(value) => {
              updateStrip(strip.id, {
                effect: { ...strip.effect, intensity: value },
              });
            }}
          />
        )}

        {/* Reverse (config-driven) */}
        {uiConfig.showReverse && (
          <ReverseControl
            reverse={strip.effect.reverse ?? false}
            onChange={(reverse) => {
              updateStrip(strip.id, {
                effect: { ...strip.effect, reverse },
              });
            }}
          />
        )}

        {/* Decay (config-driven) */}
        {uiConfig.showDecay && (
          <LabeledSliderControl
            label={uiConfig.decayLabel ?? 'Decay'}
            valueLabel={`${strip.effect.decayMs ?? 150}ms`}
            value={strip.effect.decayMs ?? 150}
            min={10}
            max={1000}
            step={10}
            onChange={(value) => {
              updateStrip(strip.id, {
                effect: { ...strip.effect, decayMs: value },
              });
            }}
          />
        )}

        {/* Brightness Range (config-driven) */}
        {uiConfig.showBrightnessRange && (
          <>
            <LabeledSliderControl
              label="Min Brightness"
              valueLabel={`${Math.round((strip.effect.minBrightness ?? 0.2) * 100)}%`}
              value={(strip.effect.minBrightness ?? 0.2) * 100}
              min={0}
              max={100}
              step={1}
              onChange={(value) => {
                updateStrip(strip.id, {
                  effect: { ...strip.effect, minBrightness: value / 100 },
                });
              }}
            />

            <LabeledSliderControl
              label="Max Brightness"
              valueLabel={`${Math.round((strip.effect.maxBrightness ?? 1.0) * 100)}%`}
              value={(strip.effect.maxBrightness ?? 1.0) * 100}
              min={0}
              max={100}
              step={1}
              onChange={(value) => {
                updateStrip(strip.id, {
                  effect: { ...strip.effect, maxBrightness: value / 100 },
                });
              }}
            />
          </>
        )}

        {uiConfig.showSegmentSize && (
          <LabeledSliderControl
            label="Segment Size"
            valueLabel={`${strip.effect.segmentSize ?? 6}px`}
            value={strip.effect.segmentSize ?? 6}
            min={1}
            max={50}
            step={1}
            onChange={(value) => {
              updateStrip(strip.id, {
                effect: { ...strip.effect, segmentSize: value },
              });
            }}
          />
        )}

        {uiConfig.showSpacerSize && (
          <LabeledSliderControl
            label="Spacer Size"
            valueLabel={`${strip.effect.spacerSize ?? 6}px`}
            value={strip.effect.spacerSize ?? 6}
            min={0}
            max={50}
            step={1}
            onChange={(value) => {
              updateStrip(strip.id, {
                effect: { ...strip.effect, spacerSize: value },
              });
            }}
          />
        )}

        {uiConfig.showTravelSize && (
          <div className="flex flex-col gap-2">
            <LabeledSliderControl
              label="Travel Pixels"
              valueLabel={strip.effect.travelSize === undefined ? `${strip.effect.segmentSize ?? 6}px (segment)` : `${strip.effect.travelSize}px`}
              value={strip.effect.travelSize ?? strip.effect.segmentSize ?? 6}
              min={1}
              max={50}
              step={1}
              onChange={(value) => {
                updateStrip(strip.id, {
                  effect: { ...strip.effect, travelSize: value },
                });
              }}
            />
            <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={strip.effect.travelSize === undefined}
                onChange={(event) => {
                  updateStrip(strip.id, {
                    effect: { ...strip.effect, travelSize: event.currentTarget.checked ? undefined : (strip.effect.segmentSize ?? 6) },
                  });
                }}
              />
              Match segment size
            </label>
          </div>
        )}

        {uiConfig.showFadeType && (
          <div className="flex flex-col gap-2">
            <Label className="text-xs">Fade Type</Label>
            <Select
              value={strip.effect.fadeType ?? 'smooth'}
              onValueChange={(value) => {
                if (value === 'smooth' || value === 'sharp') {
                  updateStrip(strip.id, {
                    effect: { ...strip.effect, fadeType: value },
                  });
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="smooth">Smooth</SelectItem>
                <SelectItem value="sharp">Sharp</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
    </div>
  );
}
