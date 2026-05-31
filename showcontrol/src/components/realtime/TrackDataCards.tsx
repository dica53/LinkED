import { memo } from 'react';
import { BeatTracker } from '@/components/realtime/BeatTracker';
import { cn } from '@/lib/utils';

interface TrackMetaCardProps {
  title: string;
  artist: string;
  bpm?: number;
  time?: number;
  duration?: number;
  isActive?: boolean;
  className?: string;
  emptyTitleLabel?: string;
  emptyArtistLabel?: string;
}

interface TrackTransportCardProps {
  bpm: number;
  beat: number;
  time?: number;
  duration?: number;
  isActive?: boolean;
  className?: string;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatRemaining(time: number, duration: number): string {
  if (duration <= 0) return '-:--';
  const remaining = Math.max(0, duration - time);
  const mins = Math.floor(remaining / 60);
  const secs = Math.floor(remaining % 60);
  return `-${mins}:${secs.toString().padStart(2, '0')}`;
}

function TrackMetaCardComponent({
  title,
  artist,
  bpm,
  time,
  duration,
  isActive = true,
  className,
  emptyTitleLabel = 'No Track Loaded',
  emptyArtistLabel = '-',
}: TrackMetaCardProps) {
  const hasCurrentTime = typeof time === 'number' && Number.isFinite(time) && time >= 0;
  const hasDuration = typeof duration === 'number' && Number.isFinite(duration) && duration > 0;
  const currentTime = hasCurrentTime ? formatTime(time) : '--:--';
  const totalTime = hasDuration ? formatTime(duration) : '--:--';
  const timeline = `${currentTime} / ${totalTime}`;
  const bpmValue = typeof bpm === 'number' && bpm > 0 ? bpm.toFixed(1) : '---';

  return (
    <div
      className={cn(
        'rounded-xl border border-border/80 bg-[linear-gradient(120deg,oklch(0.26_0.01_255_/_0.9),oklch(0.22_0.012_265_/_0.96))] p-3.5 shadow-[inset_0_1px_0_oklch(0.98_0_0_/_0.06)]',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-base font-semibold leading-relaxed text-foreground">
            {title || emptyTitleLabel}
          </div>
          <div
            className={cn(
              'mt-0.5 truncate text-sm font-medium',
              isActive ? 'text-primary/90' : 'text-muted-foreground',
            )}
          >
            {artist || emptyArtistLabel}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em]">
          <span className="rounded-md border border-border/70 bg-background/50 px-2 py-1 text-muted-foreground">
            BPM <span className="ml-1 text-foreground">{bpmValue}</span>
          </span>
          <span className="rounded-md border border-border/70 bg-background/50 px-2 py-1 text-muted-foreground">
            Time <span className="ml-1 tabular-nums text-foreground">{timeline}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function TrackTransportCardComponent({
  bpm,
  beat,
  time,
  duration,
  isActive = true,
  className,
}: TrackTransportCardProps) {
  const hasTimeline = typeof time === 'number' && typeof duration === 'number';

  return (
    <div
      className={cn(
        'grid items-center gap-5 p-3 px-4 bg-muted rounded-lg border border-border',
        hasTimeline ? 'grid-cols-[auto_1fr_auto]' : 'grid-cols-[auto_1fr]',
        className,
      )}
    >
      <div className="flex items-baseline gap-1.5">
        <span className={cn('font-mono text-2xl font-bold tabular-nums leading-none', isActive ? 'text-primary' : 'text-muted-foreground')}>
          {bpm > 0 ? bpm.toFixed(1) : '---'}
        </span>
        <span className="font-mono text-[0.65rem] font-semibold text-muted-foreground uppercase tracking-wide">BPM</span>
      </div>

      <div className="flex justify-center">
        <BeatTracker beat={beat} isActive={isActive} showText={false} />
      </div>

      {hasTimeline ? (
        <div className="flex flex-col items-end gap-0.5">
          <div className="font-mono text-lg font-semibold tabular-nums text-foreground leading-none">{formatTime(time)}</div>
          <div className="font-mono text-sm font-medium tabular-nums text-muted-foreground leading-none">
            {formatRemaining(time, duration)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export const TrackMetaCard = memo(TrackMetaCardComponent);
export const TrackTransportCard = memo(TrackTransportCardComponent);
