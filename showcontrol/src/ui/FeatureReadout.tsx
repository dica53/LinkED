import { useRealtimeStore } from '../stores/realtimeStore';
import { BeatTracker } from '@/components/realtime/BeatTracker';
import { cn } from '@/lib/utils';

interface ReadoutRowProps {
  label: string;
  value: string;
  mono?: boolean;
}

export function FeatureReadout() {
  const featuresHydration = useRealtimeStore((s) => s.featuresHydration);
  const features = useRealtimeStore((s) => s.features);
  const ready = featuresHydration === 'ready';

  return (
    <div className="flex flex-col gap-3">
      <ReadoutRow label="BPM" value={ready ? features.bpm.toFixed(1) : '--'} />
      <ReadoutRow
        label="Energy"
        value={ready ? `${(features.waveformHeight * 100).toFixed(0)}%` : '--'}
        mono
      />
      <div className="flex items-center justify-between pt-1">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Measure</span>
        <BeatTracker beat={ready ? features.beat : 0} />
      </div>
    </div>
  );
}

function ReadoutRow({ label, value, mono = false }: ReadoutRowProps) {
  return (
    <div className="flex items-center justify-between text-xs py-0.5">
      <span className="text-muted-foreground uppercase tracking-wider font-medium">{label}</span>
      <span
        className={cn(
          "text-foreground tabular-nums font-semibold",
          mono && "font-mono"
        )}
      >
        {value}
      </span>
    </div>
  );
}
