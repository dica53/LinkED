import { Vec2, EditorMode } from '../types';
import { distance, screenToImage, Transform } from '../stage/coord';
import { findNearestStrip, findDragHandle, DragHandle } from './stripModel';
import { useAppStore } from '../stores/appStore';

interface DragState {
  active: boolean;
  mode: 'create' | 'move';
  stripId: string | null;
  handle: DragHandle;
  startPos: Vec2 | null;
  snapAngle: number | null;
}

let dragState: DragState = {
  active: false,
  mode: 'create',
  stripId: null,
  handle: null,
  startPos: null,
  snapAngle: null,
};

const MAX_DEFAULT_LEDS = 300;
const SNAP_ANGLE_INCREMENT = Math.PI / 4;

function getDefaultLedCount(start: Vec2, end: Vec2, ledSize: number): number {
  const length = distance(start, end);
  if (length <= 0.001) return 1;

  const spacing = Math.max(10, ledSize * 1.6);
  const estimate = Math.round(length / spacing) + 1;

  return Math.min(MAX_DEFAULT_LEDS, Math.max(2, estimate));
}

function snapPointToAngle(
  anchor: Vec2,
  point: Vec2,
  lockAngle: boolean,
  snapAngle: number | null
): { point: Vec2; snapAngle: number | null } {
  if (!lockAngle) {
    return { point, snapAngle: null };
  }

  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const length = Math.hypot(dx, dy);

  if (length <= 0.001) {
    return { point, snapAngle };
  }

  const angle = Math.atan2(dy, dx);
  const lockedAngle =
    snapAngle ?? Math.round(angle / SNAP_ANGLE_INCREMENT) * SNAP_ANGLE_INCREMENT;

  return {
    point: {
      x: anchor.x + Math.cos(lockedAngle) * length,
      y: anchor.y + Math.sin(lockedAngle) * length,
    },
    snapAngle: lockedAngle,
  };
}

export function handlePointerDown(
  screenPos: Vec2,
  transform: Transform,
  editorMode: EditorMode
): void {
  const imagePos = screenToImage(screenPos, transform);
  const store = useAppStore.getState();

  if (editorMode === 'add') {
    // Start creating a new strip
    dragState = {
      active: true,
      mode: 'create',
      stripId: null,
      handle: null,
      startPos: imagePos,
      snapAngle: null,
    };
  } else if (editorMode === 'select') {
    const selectedId = store.selectedStripId;

    // Check if clicking on a handle of selected strip
    if (selectedId) {
      const selectedStrip = store.strips.find((s) => s.id === selectedId);
      if (selectedStrip) {
        const handle = findDragHandle(selectedStrip, imagePos, 20 / transform.scale);
        if (handle) {
          dragState = {
            active: true,
            mode: 'move',
            stripId: selectedId,
            handle,
            startPos: imagePos,
            snapAngle: null,
          };
          return;
        }
      }
    }

    // Try to select a strip
    const nearest = findNearestStrip(store.strips, imagePos, 30 / transform.scale);
    if (nearest) {
      store.selectStrip(nearest.id);

      // Check if we're on a handle
      const handle = findDragHandle(nearest, imagePos, 20 / transform.scale);
      if (handle) {
        dragState = {
          active: true,
          mode: 'move',
          stripId: nearest.id,
          handle,
          startPos: imagePos,
          snapAngle: null,
        };
      }
    } else {
      store.selectStrip(null);
    }
  }
}

export function handlePointerMove(
  screenPos: Vec2,
  transform: Transform,
  lockAngle = false
): void {
  if (!dragState.active) return;

  const imagePos = screenToImage(screenPos, transform);
  const store = useAppStore.getState();

  if (dragState.mode === 'create' && dragState.startPos) {
    // Creating a new strip - update preview or create if not exists
    const snapped = snapPointToAngle(
      dragState.startPos,
      imagePos,
      lockAngle,
      dragState.snapAngle
    );

    dragState.snapAngle = snapped.snapAngle;

    if (!dragState.stripId) {
      const id = store.addStrip(dragState.startPos, snapped.point);
      dragState.stripId = id;
      store.selectStrip(id);
    } else {
      store.updateStrip(dragState.stripId, { end: snapped.point });
    }
  } else if (dragState.mode === 'move' && dragState.stripId && dragState.handle) {
    // Moving a handle
    const strip = store.strips.find((s) => s.id === dragState.stripId);
    if (!strip) return;

    const anchor = dragState.handle === 'start' ? strip.end : strip.start;
    const snapped = snapPointToAngle(
      anchor,
      imagePos,
      lockAngle,
      dragState.snapAngle
    );

    dragState.snapAngle = snapped.snapAngle;

    store.updateStrip(dragState.stripId, {
      [dragState.handle]: snapped.point,
    });
  }
}

export function handlePointerUp(): void {
  if (dragState.active && dragState.mode === 'create' && dragState.stripId) {
    // Finalize strip creation
    const store = useAppStore.getState();
    const strip = store.strips.find((s) => s.id === dragState.stripId);
    if (strip) {
      const ledCount = getDefaultLedCount(strip.start, strip.end, strip.ledSize);
      store.updateStrip(strip.id, { ledCount });
    }
    store.setEditorMode('select');
  }

  dragState = {
    active: false,
    mode: 'create',
    stripId: null,
    handle: null,
    startPos: null,
    snapAngle: null,
  };
}

export function isDragging(): boolean {
  return dragState.active;
}
