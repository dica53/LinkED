import { MusicalDuration } from '../../types/scene';

/**
 * Convert musical duration (bars + beats) to milliseconds based on BPM
 */
export function musicalDurationToMs(duration: MusicalDuration, bpm: number): number {
  if (bpm <= 0) return 0;
  const msPerBeat = 60000 / bpm;
  const totalBeats = duration.bars * 4 + duration.beats;
  return totalBeats * msPerBeat;
}

/**
 * Convert milliseconds to musical duration based on BPM
 */
export function msToMusicalDuration(ms: number, bpm: number): MusicalDuration {
  if (bpm <= 0) return { bars: 0, beats: 0 };
  const msPerBeat = 60000 / bpm;
  const totalBeats = Math.round(ms / msPerBeat);
  return {
    bars: Math.floor(totalBeats / 4),
    beats: totalBeats % 4,
  };
}

/**
 * Format duration for display (e.g., "4 bars", "2 beats", "1 bar 2 beats")
 */
export function formatDuration(duration: MusicalDuration): string {
  const parts: string[] = [];

  if (duration.bars > 0) {
    parts.push(`${duration.bars} ${duration.bars === 1 ? 'bar' : 'bars'}`);
  }

  if (duration.beats > 0) {
    parts.push(`${duration.beats} ${duration.beats === 1 ? 'beat' : 'beats'}`);
  }

  if (parts.length === 0) {
    return 'instant';
  }

  return parts.join(' ');
}

/**
 * Compare two durations, returns negative if a < b, positive if a > b, 0 if equal
 */
export function compareDurations(a: MusicalDuration, b: MusicalDuration): number {
  const aTotal = a.bars * 4 + a.beats;
  const bTotal = b.bars * 4 + b.beats;
  return aTotal - bTotal;
}

/**
 * Check if duration is zero (instant)
 */
export function isInstantDuration(duration: MusicalDuration): boolean {
  return duration.bars === 0 && duration.beats === 0;
}

/**
 * Add two durations together
 */
export function addDurations(a: MusicalDuration, b: MusicalDuration): MusicalDuration {
  const totalBeats = a.bars * 4 + a.beats + b.bars * 4 + b.beats;
  return {
    bars: Math.floor(totalBeats / 4),
    beats: totalBeats % 4,
  };
}

/**
 * Common duration presets
 */
export const DURATION_PRESETS: { label: string; duration: MusicalDuration }[] = [
  { label: 'Instant', duration: { bars: 0, beats: 0 } },
  { label: '1 beat', duration: { bars: 0, beats: 1 } },
  { label: '2 beats', duration: { bars: 0, beats: 2 } },
  { label: '1 bar', duration: { bars: 1, beats: 0 } },
  { label: '2 bars', duration: { bars: 2, beats: 0 } },
  { label: '4 bars', duration: { bars: 4, beats: 0 } },
  { label: '8 bars', duration: { bars: 8, beats: 0 } },
  { label: '16 bars', duration: { bars: 16, beats: 0 } },
  { label: '32 bars', duration: { bars: 32, beats: 0 } },
];
