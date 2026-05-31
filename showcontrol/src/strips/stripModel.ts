import { Strip, Vec2 } from '../types';
import { distance, lerp } from '../stage/coord';

export interface LedPosition {
  position: Vec2;
  index: number;
}

export function computeLedPositions(strip: Strip): LedPosition[] {
  const positions: LedPosition[] = [];
  const count = strip.ledCount;

  if (count <= 0) return positions;

  if (count === 1) {
    positions.push({
      position: lerp(strip.start, strip.end, 0.5),
      index: 0,
    });
    return positions;
  }

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    positions.push({
      position: lerp(strip.start, strip.end, t),
      index: i,
    });
  }

  return positions;
}

export function getStripLength(strip: Strip): number {
  return distance(strip.start, strip.end);
}

export function findNearestStrip(
  strips: Strip[],
  point: Vec2,
  maxDistance: number
): Strip | null {
  let nearest: Strip | null = null;
  let nearestDist = maxDistance;

  for (const strip of strips) {
    const dx = strip.end.x - strip.start.x;
    const dy = strip.end.y - strip.start.y;
    const lenSq = dx * dx + dy * dy;
    let t = 0;

    if (lenSq > 0) {
      t = ((point.x - strip.start.x) * dx + (point.y - strip.start.y) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const closest = {
      x: strip.start.x + dx * t,
      y: strip.start.y + dy * t,
    };

    const dist = distance(point, closest);

    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = strip;
    }
  }

  return nearest;
}

export type DragHandle = 'start' | 'end' | null;

export function findDragHandle(
  strip: Strip,
  point: Vec2,
  threshold: number
): DragHandle {
  const distStart = distance(point, strip.start);
  const distEnd = distance(point, strip.end);

  if (distStart <= threshold && distStart <= distEnd) {
    return 'start';
  }
  if (distEnd <= threshold) {
    return 'end';
  }

  return null;
}
