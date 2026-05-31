import { useEffect, useRef } from 'react';
import type { WaveformData } from '../types';

const WAVEFORM_COLORS = {
  low: '#3b82f6',   // Blue - bass
  mid: '#f8fafc',   // White - mids
  high: '#f97316',  // Orange - highs
};

const WAVEFORM_LOW_BOOST = 1.6;
const WAVEFORM_LOW_CURVE = 0.85;

interface WaveformProps {
  waveform: WaveformData | null;
  time: number;
  duration: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const result = hex.match(/\w\w/g);
  if (!result) return [0, 0, 0];
  return result.map((h) => parseInt(h, 16)) as [number, number, number];
}

function average(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function Waveform({ waveform, time, duration }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!waveform || !canvasRef.current || !containerRef.current) return;

    const canvas = canvasRef.current;
    const container = containerRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size to match container
    canvas.width = container.clientWidth;
    canvas.height = container.clientHeight;

    const width = canvas.width;
    const height = canvas.height;
    const wf = waveform;
    const len = wf.h.length;
    const maxHeight = 31;
    const barGroupSize = 2;

    const renderedHeights: number[] = [];
    const renderedR: number[] = [];
    const renderedG: number[] = [];
    const renderedB: number[] = [];

    for (let i = 0; i < len; i += barGroupSize) {
      const groupEnd = Math.min(i + barGroupSize, len);
      renderedHeights.push(average(wf.h.slice(i, groupEnd)) / maxHeight);
      renderedR.push(average(wf.r.slice(i, groupEnd)));
      renderedG.push(average(wf.g.slice(i, groupEnd)));
      renderedB.push(average(wf.b.slice(i, groupEnd)));
    }

    const renderedLen = renderedHeights.length;
    const barWidth = width / renderedLen;

    ctx.clearRect(0, 0, width, height);

    const lowRgb = hexToRgb(WAVEFORM_COLORS.low);
    const midRgb = hexToRgb(WAVEFORM_COLORS.mid);
    const highRgb = hexToRgb(WAVEFORM_COLORS.high);

    for (let i = 0; i < renderedLen; i++) {
      const h = renderedHeights[i] ?? 0;
      const barHeight = h * height;
      const x = i * barWidth;
      const y = height - barHeight;

      // Use Rekordbox RGB values as weights for 3-band palette
      // R=high, G=mid, B=low frequencies
      const rawLow = (renderedB[i] ?? 0) / 255;
      const rawMid = (renderedG[i] ?? 0) / 255;
      const rawHigh = (renderedR[i] ?? 0) / 255;
      const rawMidHigh = rawMid + rawHigh;
      const shapedLow = Math.pow(rawLow, WAVEFORM_LOW_CURVE) * WAVEFORM_LOW_BOOST;
      const totalWeight = Math.max(shapedLow + rawMidHigh, 0.0001);
      const normalizedLow = shapedLow / totalWeight;
      const normalizedMidHigh = rawMidHigh / totalWeight;
      const midHighSplit = rawMidHigh > 0 ? rawMid / rawMidHigh : 0.5;

      const midHeight = barHeight * normalizedMidHigh * midHighSplit;
      const highHeight = barHeight * normalizedMidHigh * (1 - midHighSplit);
      const lowHeight = barHeight * normalizedLow;
      const barPixelWidth = Math.max(barWidth - 0.5, 1);

      let segmentY = y + barHeight;

      segmentY -= midHeight;
      ctx.fillStyle = `rgb(${midRgb[0]}, ${midRgb[1]}, ${midRgb[2]})`;
      ctx.fillRect(x, segmentY, barPixelWidth, midHeight);

      segmentY -= highHeight;
      ctx.fillStyle = `rgb(${highRgb[0]}, ${highRgb[1]}, ${highRgb[2]})`;
      ctx.fillRect(x, segmentY, barPixelWidth, highHeight);

      segmentY -= lowHeight;
      ctx.fillStyle = `rgb(${lowRgb[0]}, ${lowRgb[1]}, ${lowRgb[2]})`;
      ctx.fillRect(x, segmentY, barPixelWidth, lowHeight);
    }
  }, [waveform]);

  const progress = duration > 0 ? Math.min(time / duration, 1) : 0;

  return (
    <div
      ref={containerRef}
      className="relative h-16 bg-gradient-to-b from-black/40 to-black/20 rounded-lg overflow-hidden border border-border"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div
        className="absolute top-0 bottom-0 w-0.5 bg-foreground shadow-[0_0_8px_rgba(255,255,255,0.6),0_0_2px_rgba(255,255,255,1)] pointer-events-none z-10"
        style={{ left: `${progress * 100}%` }}
      />
    </div>
  );
}
