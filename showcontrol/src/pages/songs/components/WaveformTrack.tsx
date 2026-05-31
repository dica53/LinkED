import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { getBeatAtTimelineX } from '../lib/timelineMath';

interface WaveformTrackProps {
  peaks: number[];
  width: number;
  totalBeats: number;
  pixelsPerBeat: number;
  durationSec: number;
  bpm: number;
  beatOneTimeSec: number | null;
  onSeekBeat: (beat: number) => void;
}

const WAVEFORM_COLORS = {
  low: '#3b82f6',
  mid: '#f8fafc',
  high: '#f97316',
};

const WAVEFORM_LOW_BOOST = 1.6;
const WAVEFORM_LOW_CURVE = 0.85;

interface SyntheticWaveformBar {
  peak: number;
  low: number;
  mid: number;
  high: number;
  startTimeSec: number;
  endTimeSec: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const result = hex.match(/\w\w/g);
  if (!result) return [0, 0, 0];
  return [
    parseInt(result[0] ?? '00', 16),
    parseInt(result[1] ?? '00', 16),
    parseInt(result[2] ?? '00', 16),
  ];
}

const WAVEFORM_LOW_RGB = hexToRgb(WAVEFORM_COLORS.low);
const WAVEFORM_MID_RGB = hexToRgb(WAVEFORM_COLORS.mid);
const WAVEFORM_HIGH_RGB = hexToRgb(WAVEFORM_COLORS.high);

function getWaveformPosition(args: {
  timeSec: number;
  durationSec: number;
  totalBeats: number;
  bpm: number;
  beatOneTimeSec: number | null;
  width: number;
  pixelsPerBeat: number;
}): number {
  if (args.durationSec <= 0 || args.width <= 0) return 0;

  if (args.beatOneTimeSec !== null && args.bpm > 0 && args.totalBeats > 0) {
    const beat = 1 + (args.timeSec - args.beatOneTimeSec) / (60 / args.bpm);
    return Math.max(0, Math.min(args.width, Math.max(0, beat - 1) * args.pixelsPerBeat));
  }

  return Math.max(0, Math.min(args.width, (args.timeSec / args.durationSec) * args.width));
}

function buildSyntheticWaveformBars(peaks: number[], durationSec: number): SyntheticWaveformBar[] {
  if (!peaks.length) return [];

  return peaks.map((peak, index) => {
    const boundedPeak = Math.max(0, Math.min(1, peak));
    const previousPeak = peaks[index - 1] ?? boundedPeak;
    const nextPeak = peaks[index + 1] ?? boundedPeak;
    const transient = Math.min(1, Math.abs(nextPeak - previousPeak) * 2.2);

    return {
      peak: boundedPeak,
      low: Math.max(0.08, Math.min(1, Math.pow(boundedPeak, 0.82))),
      mid: Math.max(0.08, Math.min(1, Math.pow(boundedPeak, 0.95) + transient * 0.1)),
      high: Math.max(0.04, Math.min(1, Math.pow(boundedPeak, 1.2) + transient * 0.65)),
      startTimeSec: durationSec > 0 ? (index / peaks.length) * durationSec : 0,
      endTimeSec: durationSec > 0 ? ((index + 1) / peaks.length) * durationSec : 0,
    };
  });
}

export const WaveformTrack = memo(function WaveformTrack({
  peaks,
  width,
  totalBeats,
  pixelsPerBeat,
  durationSec,
  bpm,
  beatOneTimeSec,
  onSeekBeat,
}: WaveformTrackProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLButtonElement>(null);
  const waveformBars = useMemo(
    () => buildSyntheticWaveformBars(peaks, durationSec),
    [durationSec, peaks],
  );

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = container.clientWidth;
    canvas.height = container.clientHeight;

    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    if (!waveformBars.length) return;

    for (const bar of waveformBars) {
      const barHeight = Math.max(1, bar.peak * canvasHeight);
      const y = canvasHeight - barHeight;
      const x = getWaveformPosition({
        timeSec: bar.startTimeSec,
        durationSec,
        totalBeats,
        bpm,
        beatOneTimeSec,
        width: canvasWidth,
        pixelsPerBeat,
      });
      const nextX = getWaveformPosition({
        timeSec: bar.endTimeSec,
        durationSec,
        totalBeats,
        bpm,
        beatOneTimeSec,
        width: canvasWidth,
        pixelsPerBeat,
      });

      const rawLow = bar.low;
      const rawMid = bar.mid;
      const rawHigh = bar.high;
      const rawMidHigh = rawMid + rawHigh;
      const shapedLow = Math.pow(rawLow, WAVEFORM_LOW_CURVE) * WAVEFORM_LOW_BOOST;
      const totalWeight = Math.max(shapedLow + rawMidHigh, 0.0001);
      const normalizedLow = shapedLow / totalWeight;
      const normalizedMidHigh = rawMidHigh / totalWeight;
      const midHighSplit = rawMidHigh > 0 ? rawMid / rawMidHigh : 0.5;

      const midHeight = barHeight * normalizedMidHigh * midHighSplit;
      const highHeight = barHeight * normalizedMidHigh * (1 - midHighSplit);
      const lowHeight = barHeight * normalizedLow;
      const barPixelWidth = Math.max(nextX - x - 0.5, 1);

      let segmentY = y + barHeight;

      segmentY -= midHeight;
      ctx.fillStyle = `rgb(${WAVEFORM_MID_RGB[0]}, ${WAVEFORM_MID_RGB[1]}, ${WAVEFORM_MID_RGB[2]})`;
      ctx.fillRect(x, segmentY, barPixelWidth, midHeight);

      segmentY -= highHeight;
      ctx.fillStyle = `rgb(${WAVEFORM_HIGH_RGB[0]}, ${WAVEFORM_HIGH_RGB[1]}, ${WAVEFORM_HIGH_RGB[2]})`;
      ctx.fillRect(x, segmentY, barPixelWidth, highHeight);

      segmentY -= lowHeight;
      ctx.fillStyle = `rgb(${WAVEFORM_LOW_RGB[0]}, ${WAVEFORM_LOW_RGB[1]}, ${WAVEFORM_LOW_RGB[2]})`;
      ctx.fillRect(x, segmentY, barPixelWidth, lowHeight);
    }
  }, [beatOneTimeSec, bpm, durationSec, pixelsPerBeat, totalBeats, waveformBars, width]);

  return (
    <button
      ref={containerRef}
      type="button"
      onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = bounds.width > 0 ? event.clientX - bounds.left : 0;
        onSeekBeat(getBeatAtTimelineX(x, totalBeats, pixelsPerBeat));
      }}
      className="relative block h-16 overflow-hidden rounded-lg border border-border bg-gradient-to-b from-black/40 to-black/20 text-left"
      style={{ width }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />

      {peaks.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center font-mono text-xs text-foreground/40">
          Audio waveform will appear after a track file is resolved.
        </div>
      )}
    </button>
  );
});
