import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useWledControlStore } from '../../../stores/wledControlStore';

const DEFAULT_LED_COLOR: [number, number, number] = [6, 12, 18];
const MAX_PREVIEW_LEDS = 900;
const STROKE_PREVIEW_LED_LIMIT = 240;
const STRIP_COUNT = 2;
const STRIP_ONE_LED_COUNT = 300;
const LED_WIDTH = 10;
const LED_HEIGHT = 16;
const LED_RADIUS = 1.75;
const LED_GAP = 3;
const DEFAULT_CANVAS_HEIGHT = 72;
const STRIP_SEPARATION_PX = 12;

interface PreviewLayout {
  width: number;
  columns: number;
  dpr: number;
  cssHeight: number;
}

function toRgb([r, g, b]: number[]): string {
  return `rgb(${r}, ${g}, ${b})`;
}

function drawRoundedLed(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, LED_WIDTH, LED_HEIGHT, LED_RADIUS);
  ctx.fill();
}

export const LedStripPreview = memo(function LedStripPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const latestPreviewLedsRef = useRef<number[][]>([]);
  const drawFrameRef = useRef<number | null>(null);
  const layoutRef = useRef<PreviewLayout>({
    width: 1,
    columns: 1,
    dpr: 1,
    cssHeight: DEFAULT_CANVAS_HEIGHT,
  });
  const { ledSnapshot, ledCount } = useWledControlStore(
    useShallow((state) => ({
      ledSnapshot: state.ledSnapshot,
      ledCount: state.ledCount,
    })),
  );

  const leds = useMemo(() => {
    if (ledSnapshot.length > 0) {
      return ledSnapshot;
    }
    return Array.from({ length: ledCount }, () => DEFAULT_LED_COLOR);
  }, [ledSnapshot, ledCount]);

  const previewLeds = useMemo(() => {
    if (leds.length <= MAX_PREVIEW_LEDS) {
      return leds;
    }

    const stride = Math.ceil(leds.length / MAX_PREVIEW_LEDS);
    const sampled: number[][] = [];

    for (let index = 0; index < leds.length; index += stride) {
      sampled.push(leds[index] ?? DEFAULT_LED_COLOR);
    }

    return sampled;
  }, [leds]);

  const drawPreview = useCallback((snapshot: number[][]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const layout = layoutRef.current;
    const firstStripLength = Math.min(STRIP_ONE_LED_COUNT, snapshot.length);
    const secondStripLength = Math.max(0, snapshot.length - firstStripLength);
    const firstStripRows = Math.max(1, Math.ceil(firstStripLength / layout.columns));
    const secondStripRows = secondStripLength > 0 ? Math.ceil(secondStripLength / layout.columns) : 0;
    const secondStripStartY = firstStripRows * (LED_HEIGHT + LED_GAP) + STRIP_SEPARATION_PX;
    const contentHeight = secondStripRows > 0
      ? secondStripStartY + secondStripRows * (LED_HEIGHT + LED_GAP) - LED_GAP
      : firstStripRows * (LED_HEIGHT + LED_GAP) - LED_GAP;
    const cssHeight = Math.max(DEFAULT_CANVAS_HEIGHT, contentHeight);
    const targetHeight = Math.floor(cssHeight * layout.dpr);

    if (layout.cssHeight !== cssHeight || canvas.height !== targetHeight) {
      layout.cssHeight = cssHeight;
      canvas.height = targetHeight;
      canvas.style.height = `${cssHeight}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.width, cssHeight);

    const drawStroke = snapshot.length <= STROKE_PREVIEW_LED_LIMIT;

    for (let idx = 0; idx < snapshot.length; idx += 1) {
      const color = snapshot[idx] ?? DEFAULT_LED_COLOR;
      const r = color[0] ?? 0;
      const g = color[1] ?? 0;
      const b = color[2] ?? 0;
      const rgb = toRgb([r, g, b]);
      const isSecondStrip = idx >= firstStripLength;
      const localIndex = isSecondStrip ? idx - firstStripLength : idx;
      const x = (localIndex % layout.columns) * (LED_WIDTH + LED_GAP);
      const y = isSecondStrip
        ? secondStripStartY + Math.floor(localIndex / layout.columns) * (LED_HEIGHT + LED_GAP)
        : Math.floor(localIndex / layout.columns) * (LED_HEIGHT + LED_GAP);

      ctx.fillStyle = rgb;
      drawRoundedLed(ctx, x, y);

      if (drawStroke) {
        if (r + g + b > 360) {
          ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        } else {
          ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        }
        ctx.strokeRect(x + 0.5, y + 0.5, LED_WIDTH - 1, LED_HEIGHT - 1);
      }
    }

    if (secondStripRows > 0) {
      const separatorY = secondStripStartY - STRIP_SEPARATION_PX / 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, separatorY);
      ctx.lineTo(layout.width, separatorY);
      ctx.stroke();
    }
  }, []);

  const scheduleDraw = useCallback(() => {
    if (drawFrameRef.current !== null) {
      return;
    }
    drawFrameRef.current = window.requestAnimationFrame(() => {
      drawFrameRef.current = null;
      drawPreview(latestPreviewLedsRef.current);
    });
  }, [drawPreview]);

  useEffect(() => {
    latestPreviewLedsRef.current = previewLeds;
    scheduleDraw();
  }, [previewLeds, scheduleDraw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const updateLayout = () => {
      const nextDpr = window.devicePixelRatio || 1;
      const nextWidth = Math.max(1, container.clientWidth - 1);
      const nextColumns = Math.max(1, Math.floor((nextWidth + LED_GAP) / (LED_WIDTH + LED_GAP)));
      const layout = layoutRef.current;

      const widthChanged = layout.width !== nextWidth;
      const dprChanged = layout.dpr !== nextDpr;
      const columnChanged = layout.columns !== nextColumns;

      if (!widthChanged && !dprChanged && !columnChanged) {
        return;
      }

      layout.width = nextWidth;
      layout.dpr = nextDpr;
      layout.columns = nextColumns;

      canvas.width = Math.floor(nextWidth * nextDpr);
      canvas.style.width = `${nextWidth}px`;

      scheduleDraw();
    };

    updateLayout();

    const resizeObserver = new ResizeObserver(() => {
      updateLayout();
    });
    resizeObserver.observe(container);

    window.addEventListener('resize', updateLayout);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateLayout);
    };
  }, [scheduleDraw]);

  useEffect(() => () => {
    if (drawFrameRef.current !== null) {
      window.cancelAnimationFrame(drawFrameRef.current);
      drawFrameRef.current = null;
    }
  }, []);

  return (
    <div className="min-w-0 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-[0_10px_28px_rgba(0,0,0,0.24)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm uppercase tracking-[0.2em] text-muted-foreground sm:tracking-[0.3em]">
          LED Strip Preview
        </h2>
        <span className="text-xs text-muted-foreground">
          {previewLeds.length === leds.length
            ? `${STRIP_COUNT} strips · ${leds.length} LEDs`
            : `${STRIP_COUNT} strips · ${previewLeds.length} of ${leds.length} LEDs`}
        </span>
      </div>
      <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-muted-foreground/85">
        <span>Strip 1 · 300 LEDs</span>
        <span>Strip 2 · 300 LEDs</span>
      </div>
      <div className="rounded-xl border border-border/60 bg-background/60 p-3 shadow-inner">
        <div ref={containerRef} className="max-h-44 overflow-y-auto pr-1">
          <canvas ref={canvasRef} className="block max-w-full" />
        </div>
      </div>
    </div>
  );
});
