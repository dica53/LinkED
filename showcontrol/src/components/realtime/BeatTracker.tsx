import { memo } from 'react';
import { cn } from '@/lib/utils';

interface BeatTrackerProps {
  beat: number;
  isActive?: boolean;
  beatsPerMeasure?: number;
  showText?: boolean;
  className?: string;
}

function BeatTrackerComponent({
  beat,
  isActive = true,
  beatsPerMeasure = 4,
  showText = true,
  className,
}: BeatTrackerProps) {
  const totalBeats = Math.max(1, Math.floor(beatsPerMeasure));
  const beatInMeasure = ((Math.floor(beat) % totalBeats) + totalBeats) % totalBeats;
  const currentBeat = beatInMeasure + 1;

  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div className="flex gap-2">
        {Array.from({ length: totalBeats }, (_, i) => (
          <div
            key={i}
            className={cn(
              'h-4 w-4 rounded border transition-colors',
              i === beatInMeasure
                ? isActive
                  ? 'border-primary bg-primary'
                  : 'border-muted-foreground bg-muted-foreground'
                : 'border-border bg-muted',
            )}
          />
        ))}
      </div>
      {showText && (
        <div className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
          Beat {currentBeat}/{totalBeats}
        </div>
      )}
    </div>
  );
}

export const BeatTracker = memo(BeatTrackerComponent);
