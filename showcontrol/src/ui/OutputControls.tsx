import { useAppStore } from '../stores/appStore';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';

export function OutputControls() {
  const globalBrightness = useAppStore((s) => s.globalBrightness);
  const globalGamma = useAppStore((s) => s.globalGamma);
  const setGlobalBrightness = useAppStore((s) => s.setGlobalBrightness);
  const setGlobalGamma = useAppStore((s) => s.setGlobalGamma);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Label className="text-xs">Global Brightness</Label>
          <span className="text-xs text-muted-foreground tabular-nums font-medium">
            {Math.round(globalBrightness * 100)}%
          </span>
        </div>
        <Slider
          value={[Math.round(globalBrightness * 100)]}
          min={50}
          max={200}
          step={1}
          onValueChange={(values: number[]) => {
            const value = values[0];
            if (value !== undefined) setGlobalBrightness(value / 100);
          }}
        />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Label className="text-xs">Gamma Lift</Label>
          <span className="text-xs text-muted-foreground tabular-nums font-medium">
            {globalGamma.toFixed(2)}
          </span>
        </div>
        <Slider
          value={[Number(globalGamma.toFixed(2))]}
          min={0.6}
          max={1.4}
          step={0.01}
          onValueChange={(values: number[]) => {
            const value = values[0];
            if (value !== undefined) setGlobalGamma(value);
          }}
        />
      </div>
    </div>
  );
}
