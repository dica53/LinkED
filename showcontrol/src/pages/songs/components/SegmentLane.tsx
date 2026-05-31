import { memo, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { SongEditorSegment, SongEditorSegmentEdge } from '@/stores/songEditorStore';
import { getBeatSpanWidth, getBeatStartX, getTimelineWidth } from '../lib/timelineMath';

interface GapRange {
  startBeat: number;
  endBeat: number;
}

interface SegmentLaneProps {
  width: number;
  totalBeats: number;
  pixelsPerBeat: number;
  segments: SongEditorSegment[];
  gaps: GapRange[];
  selectedSegmentId: string | null;
  activeSegmentId: string | null;
  onSelectSegment: (id: string) => void;
  onAddGap: (gap: GapRange) => void;
  onQuickAddGap: (gap: GapRange) => void;
  onResizeSegmentEdge: (id: string, edge: SongEditorSegmentEdge, beat: number) => void;
  onCopySegment: (id: string) => void;
  onPasteSegment: (id: string) => void;
  canPasteSegment: boolean;
}

interface SegmentDragState {
  segmentId: string;
  edge: SongEditorSegmentEdge;
}

interface SegmentContextMenuState {
  segmentId: string;
  x: number;
  y: number;
}

const SEGMENT_HEIGHT_PX = 44;
const SEGMENT_TOP_OFFSET_PX = 12;
const SEGMENT_RESIZER_HEIGHT_RATIO = 1 / 3;
const SEGMENT_RESIZER_HEIGHT_PX = SEGMENT_HEIGHT_PX * SEGMENT_RESIZER_HEIGHT_RATIO;
const LANE_HEIGHT_PX = SEGMENT_TOP_OFFSET_PX * 2 + SEGMENT_HEIGHT_PX;
const CONTEXT_MENU_WIDTH_PX = 216;
const CONTEXT_MENU_HEIGHT_PX = 88;

function toSegmentFill([r, g, b]: [number, number, number], alpha: number): string {
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getDraggedBeatFromPointer(
  clientX: number,
  lane: HTMLDivElement,
  totalBeats: number,
  pixelsPerBeat: number,
  edge: SongEditorSegmentEdge,
): number {
  const rect = lane.getBoundingClientRect();
  const maxTimelineX = Math.max(getTimelineWidth(totalBeats, pixelsPerBeat), pixelsPerBeat);
  const relativeX = Math.max(0, Math.min(maxTimelineX, clientX - rect.left));
  if (edge === 'start') {
    return Math.max(1, Math.round(relativeX / pixelsPerBeat) + 1);
  }
  return Math.max(1, Math.round(relativeX / pixelsPerBeat));
}

export const SegmentLane = memo(function SegmentLane({
  width,
  totalBeats,
  pixelsPerBeat,
  segments,
  gaps,
  selectedSegmentId,
  activeSegmentId,
  onSelectSegment,
  onAddGap,
  onQuickAddGap,
  onResizeSegmentEdge,
  onCopySegment,
  onPasteSegment,
  canPasteSegment,
}: SegmentLaneProps) {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<SegmentDragState | null>(null);
  const [contextMenu, setContextMenu] = useState<SegmentContextMenuState | null>(null);
  const selectedSegment = selectedSegmentId
    ? segments.find((segment) => segment.id === selectedSegmentId) ?? null
    : null;

  useEffect(() => {
    if (!contextMenu) return undefined;

    const closeMenu = () => setContextMenu(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };

    window.addEventListener('pointerdown', closeMenu);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', closeMenu, true);

    return () => {
      window.removeEventListener('pointerdown', closeMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [contextMenu]);

  const updateDraggedSegment = (
    clientX: number,
    segmentId: string,
    edge: SongEditorSegmentEdge,
  ) => {
    const lane = laneRef.current;
    if (!lane) return;

    const beat = getDraggedBeatFromPointer(
      clientX,
      lane,
      totalBeats,
      pixelsPerBeat,
      edge,
    );
    onResizeSegmentEdge(segmentId, edge, beat);
  };

  const handleResizePointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    segmentId: string,
    edge: SongEditorSegmentEdge,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    onSelectSegment(segmentId);
    setDragState({ segmentId, edge });
  };

  const handleResizePointerMove = (
    event: ReactPointerEvent<HTMLButtonElement>,
    segmentId: string,
    edge: SongEditorSegmentEdge,
  ) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.preventDefault();
    updateDraggedSegment(event.clientX, segmentId, edge);
  };

  const handleResizePointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragState(null);
  };

  const handleSegmentContextMenu = (
    event: ReactMouseEvent<HTMLButtonElement>,
    segmentId: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    onSelectSegment(segmentId);

    const maxX = Math.max(8, window.innerWidth - CONTEXT_MENU_WIDTH_PX - 8);
    const maxY = Math.max(8, window.innerHeight - CONTEXT_MENU_HEIGHT_PX - 8);
    setContextMenu({
      segmentId,
      x: Math.min(event.clientX, maxX),
      y: Math.min(event.clientY, maxY),
    });
  };

  return (
    <div
      ref={laneRef}
      className="relative overflow-hidden rounded-xl border border-primary/20 bg-background/65"
      style={{ width, height: LANE_HEIGHT_PX }}
    >
      {gaps.map((gap) => {
        const left = getBeatStartX(gap.startBeat, pixelsPerBeat);
        const gapWidth = getBeatSpanWidth(gap.startBeat, gap.endBeat, pixelsPerBeat);
        return (
          <div
            key={`gap-${gap.startBeat}-${gap.endBeat}`}
            className="group absolute"
            style={{
              left,
              top: SEGMENT_TOP_OFFSET_PX,
              width: Math.max(gapWidth, 2),
              height: SEGMENT_HEIGHT_PX,
            }}
          >
            <button
              type="button"
              onClick={() => onAddGap(gap)}
              className="absolute inset-0 overflow-hidden rounded-lg border border-dashed border-primary/20 text-left transition group-hover:border-primary/45 group-hover:bg-primary/5"
              title={`Customize gap ${gap.startBeat}-${gap.endBeat}`}
            >
              <div className="absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(125,211,252,0.06),rgba(125,211,252,0.06)_6px,rgba(0,0,0,0)_6px,rgba(0,0,0,0)_12px)]" />
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onQuickAddGap(gap);
              }}
              className="absolute left-1/2 top-1/2 z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-primary/35 bg-background/90 font-mono text-sm leading-none text-primary shadow-[0_0_18px_rgba(125,211,252,0.18)] transition group-hover:border-primary/55 group-hover:bg-primary/12"
              title={`Add default segment in gap ${gap.startBeat}-${gap.endBeat}`}
              aria-label={`Add default segment in gap ${gap.startBeat}-${gap.endBeat}`}
            >
              +
            </button>
          </div>
        );
      })}

      {segments.map((segment) => {
        const left = getBeatStartX(segment.startBeat, pixelsPerBeat);
        const segmentWidth = getBeatSpanWidth(segment.startBeat, segment.endBeat, pixelsPerBeat);
        const isSelected = segment.id === selectedSegmentId;
        const isActive = segment.id === activeSegmentId;
        return (
          <div
            key={segment.id}
            className="absolute"
            style={{
              left,
              width: Math.max(segmentWidth, 8),
              top: SEGMENT_TOP_OFFSET_PX,
              height: SEGMENT_HEIGHT_PX,
            }}
          >
            <button
              type="button"
              onClick={() => onSelectSegment(segment.id)}
              onContextMenu={(event) => handleSegmentContextMenu(event, segment.id)}
              className={`absolute inset-0 overflow-hidden rounded-lg border text-left transition ${
                isSelected
                  ? 'border-primary/60 shadow-[0_0_0_1px_rgba(125,211,252,0.35)]'
                  : 'border-primary/20 hover:border-primary/35'
              } ${isActive ? 'ring-2 ring-emerald-300/80 ring-offset-0' : ''}`}
              style={{
                background: `linear-gradient(180deg, ${toSegmentFill(segment.color, 0.38)}, ${toSegmentFill(segment.color, 0.18)})`,
              }}
              title={`${segment.label} (${segment.startBeat}-${segment.endBeat})`}
            >
              <div className="flex h-full min-w-0 flex-col justify-between overflow-hidden px-2 py-2">
                {segmentWidth >= 28 && (
                  <div className="truncate font-mono text-[11px] uppercase tracking-[0.14em] text-foreground/90">
                    {segment.label}
                  </div>
                )}
                {segmentWidth >= 70 && (
                  <div className="truncate font-mono text-[10px] text-foreground/60">
                    {segment.patternId} • {segment.startBeat}-{segment.endBeat}
                  </div>
                )}
              </div>
            </button>
          </div>
        );
      })}

      {selectedSegment && (
        <div
          className="pointer-events-none absolute overflow-visible"
          style={{
            left: getBeatStartX(selectedSegment.startBeat, pixelsPerBeat),
            width: Math.max(getBeatSpanWidth(selectedSegment.startBeat, selectedSegment.endBeat, pixelsPerBeat), 8),
            top: SEGMENT_TOP_OFFSET_PX,
            height: SEGMENT_HEIGHT_PX,
          }}
        >
          <button
            type="button"
            onPointerDown={(event) => handleResizePointerDown(event, selectedSegment.id, 'start')}
            onPointerMove={(event) => handleResizePointerMove(event, selectedSegment.id, 'start')}
            onPointerUp={handleResizePointerEnd}
            onPointerCancel={handleResizePointerEnd}
            onLostPointerCapture={() => setDragState(null)}
            onClick={(event) => event.stopPropagation()}
            className={`pointer-events-auto absolute left-0 top-1/2 z-10 w-1.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-full border border-primary/35 bg-background/85 shadow-[0_0_10px_rgba(8,12,20,0.35)] transition ${
              dragState?.segmentId === selectedSegment.id && dragState.edge === 'start' ? 'border-primary/60 bg-primary/20' : ''
            }`}
            style={{ height: SEGMENT_RESIZER_HEIGHT_PX }}
            title={`Resize start of ${selectedSegment.label}`}
            aria-label={`Resize start of ${selectedSegment.label}`}
          />
          <button
            type="button"
            onPointerDown={(event) => handleResizePointerDown(event, selectedSegment.id, 'end')}
            onPointerMove={(event) => handleResizePointerMove(event, selectedSegment.id, 'end')}
            onPointerUp={handleResizePointerEnd}
            onPointerCancel={handleResizePointerEnd}
            onLostPointerCapture={() => setDragState(null)}
            onClick={(event) => event.stopPropagation()}
            className={`pointer-events-auto absolute right-0 top-1/2 z-10 w-1.5 translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-full border border-primary/35 bg-background/85 shadow-[0_0_10px_rgba(8,12,20,0.35)] transition ${
              dragState?.segmentId === selectedSegment.id && dragState.edge === 'end' ? 'border-primary/60 bg-primary/20' : ''
            }`}
            style={{ height: SEGMENT_RESIZER_HEIGHT_PX }}
            title={`Resize end of ${selectedSegment.label}`}
            aria-label={`Resize end of ${selectedSegment.label}`}
          />
        </div>
      )}

      {contextMenu && (
        <div
          role="menu"
          aria-label="Segment actions"
          className="fixed z-50 w-[216px] overflow-hidden rounded-lg border border-primary/25 bg-background/95 p-1 font-mono text-xs text-foreground shadow-[0_12px_34px_rgba(0,0,0,0.42)] backdrop-blur"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopySegment(contextMenu.segmentId);
              setContextMenu(null);
            }}
            className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-foreground/85 transition hover:bg-primary/12 hover:text-primary"
          >
            Copy pattern settings
            <span className="text-[10px] uppercase tracking-[0.14em] text-foreground/40">Ctrl C</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canPasteSegment}
            onClick={() => {
              if (!canPasteSegment) return;
              onPasteSegment(contextMenu.segmentId);
              setContextMenu(null);
            }}
            className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-foreground/85 transition hover:bg-primary/12 hover:text-primary disabled:cursor-not-allowed disabled:text-foreground/35 disabled:hover:bg-transparent"
          >
            Paste pattern settings
            <span className="text-[10px] uppercase tracking-[0.14em] text-foreground/40">Ctrl V</span>
          </button>
        </div>
      )}

    </div>
  );
});
