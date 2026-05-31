export interface TimelineGeometry {
  totalBeats: number;
  width: number;
  pixelsPerBeat: number;
}

export function getTimelineGeometry(totalBeats: number, minimumWidth: number, minimumPixelsPerBeat: number): TimelineGeometry {
  const safeTotalBeats = Math.max(1, Math.floor(totalBeats));
  const width = Math.max(minimumWidth, safeTotalBeats * minimumPixelsPerBeat);
  return {
    totalBeats: safeTotalBeats,
    width,
    pixelsPerBeat: width / safeTotalBeats,
  };
}

export function getTimelineWidth(totalBeats: number, pixelsPerBeat: number): number {
  return Math.max(0, totalBeats) * pixelsPerBeat;
}

export function getBeatStartX(beat: number, pixelsPerBeat: number): number {
  if (!Number.isFinite(beat) || !Number.isFinite(pixelsPerBeat) || pixelsPerBeat <= 0) return 0;
  return Math.max(0, beat - 1) * pixelsPerBeat;
}

export function getBeatSpanWidth(startBeat: number, endBeat: number, pixelsPerBeat: number): number {
  if (!Number.isFinite(startBeat) || !Number.isFinite(endBeat) || !Number.isFinite(pixelsPerBeat) || pixelsPerBeat <= 0) {
    return 0;
  }
  return Math.max(0, endBeat - startBeat + 1) * pixelsPerBeat;
}

export function getPlayheadX(currentBeat: number | null, totalBeats: number, pixelsPerBeat: number): number {
  if (currentBeat === null || !Number.isFinite(currentBeat) || totalBeats <= 0) return 0;
  const clampedBeat = Math.max(0, Math.min(totalBeats, Math.floor(currentBeat)));
  if (clampedBeat < 1) return 0;
  return Math.min(getTimelineWidth(totalBeats, pixelsPerBeat), getBeatStartX(clampedBeat, pixelsPerBeat));
}

export function getBeatAtTimelineX(x: number, totalBeats: number, pixelsPerBeat: number): number {
  if (!Number.isFinite(x) || totalBeats <= 0 || !Number.isFinite(pixelsPerBeat) || pixelsPerBeat <= 0) return 0;
  const clampedX = Math.max(0, Math.min(getTimelineWidth(totalBeats, pixelsPerBeat), x));
  const zeroBasedBeat = Math.floor(clampedX / pixelsPerBeat);
  return Math.max(1, Math.min(totalBeats, zeroBasedBeat + 1));
}
