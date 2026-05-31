import { memo } from 'react';
import { getBeatStartX } from '../lib/timelineMath';

interface SongSegmentMarker {
  index: number;
  start_beat: number;
  label: string;
}

interface BarGridTimelineProps {
  width: number;
  totalBeats: number;
  pixelsPerBeat: number;
  segments: SongSegmentMarker[];
  /**
   * Beats from editor beat 1 to the first audio downbeat (0-3). When the
   * Rekordbox beatgrid has been re-aligned so grid.beats[0] is not a downbeat,
   * this shifts bar lines onto actual audio downbeats.
   */
  barOffset?: number;
}

export const BarGridTimeline = memo(function BarGridTimeline({ width, totalBeats, pixelsPerBeat, segments, barOffset = 0 }: BarGridTimelineProps) {
  const normalizedOffset = ((Math.round(barOffset) % 4) + 4) % 4;
  return (
    <div className="relative h-20 overflow-hidden rounded-xl border border-primary/20 bg-background/70" style={{ width }}>
      {Array.from({ length: totalBeats }).map((_, index) => {
        const beatNumber = index + 1;
        // Shift the modular zero-point so a bar starts at editor beat (1 + barOffset).
        const beatsFromFirstBar = index - normalizedOffset;
        const isBar = beatsFromFirstBar >= 0 && beatsFromFirstBar % 4 === 0;
        const barNumber = isBar ? Math.floor(beatsFromFirstBar / 4) + 1 : 0;
        return (
          <div key={beatNumber} className="absolute inset-y-0" style={{ left: getBeatStartX(beatNumber, pixelsPerBeat) }}>
            <div className={`h-full w-px ${isBar ? 'bg-primary/35' : 'bg-primary/12'}`} />
            {isBar && (
              <div className="absolute left-1 top-1 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground/45">
                {barNumber}
              </div>
            )}
          </div>
        );
      })}

      {segments.map((segment) => (
        <div
          key={`${segment.index}-${segment.start_beat}`}
          className="absolute top-0 max-w-36 -translate-x-1/2 rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-sky-100/80"
          style={{ left: getBeatStartX(segment.start_beat, pixelsPerBeat) }}
          title={`Segment ${segment.index}: ${segment.label}`}
        >
          {segment.label || `Segment ${segment.index}`}
        </div>
      ))}
    </div>
  );
});
