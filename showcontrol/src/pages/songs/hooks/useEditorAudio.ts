import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const PEAK_BUCKETS = 320;

type EditorAudioStatus = 'idle' | 'resolving' | 'needs-pick' | 'ambiguous' | 'loading' | 'ready' | 'error';
type ResolutionSource = MusicLibraryResolveResult['source'] | null;

export interface EditorAudioState {
  status: EditorAudioStatus;
  audioPath: string | null;
  audioLabel: string | null;
  resolutionSource: ResolutionSource;
  candidates: MusicLibraryEntry[];
  peaks: number[];
  durationSec: number;
  currentTimeSec: number;
  currentBeat: number | null;
  totalBeats: number;
  isPlaying: boolean;
  error: string | null;
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  togglePlayback: () => Promise<void>;
  seekToBeat: (beat: number) => void;
}

interface UseEditorAudioArgs {
  enabled: boolean;
  title: string;
  artist: string;
  bpm: number;
  endBeat: number;
  beatOneTimeSec: number | null;
  firstDownbeatOffsetBeats: number;
}

function clampTime(value: number, durationSec: number): number {
  return Math.max(0, Math.min(durationSec, value));
}

function getSecondsPerBeat(bpm: number): number | null {
  return bpm > 0 ? 60 / bpm : null;
}

function getSnappedBeatAtTime(args: {
  currentTimeSec: number;
  totalBeats: number;
  bpm: number;
  beatOneTimeSec: number | null;
  firstDownbeatOffsetBeats: number;
}): number | null {
  const secondsPerBeat = getSecondsPerBeat(args.bpm);
  if (secondsPerBeat !== null) {
    const beatStartTimeSec = args.beatOneTimeSec ?? 0;
    const firstDownbeatOffsetBeats = ((Math.round(args.firstDownbeatOffsetBeats) % 4) + 4) % 4;
    const firstDownbeatTimeSec = beatStartTimeSec + firstDownbeatOffsetBeats * secondsPerBeat;
    if (args.currentTimeSec + 1e-6 < firstDownbeatTimeSec) return 0;

    const continuousBeat = 1 + (args.currentTimeSec - beatStartTimeSec) / secondsPerBeat;
    if (!Number.isFinite(continuousBeat)) return null;
    return Math.max(0, Math.min(args.totalBeats, Math.floor(continuousBeat + 1e-6)));
  }

  if (args.totalBeats > 0) {
    return 1;
  }

  return null;
}

function clampBeat(value: number, totalBeats: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(totalBeats, Math.round(value)));
}

function getTimeForBeat(args: {
  beat: number;
  durationSec: number;
  totalBeats: number;
  bpm: number;
  beatOneTimeSec: number | null;
}): number {
  const targetBeat = clampBeat(args.beat, args.totalBeats);
  if (targetBeat <= 0) return 0;

  const secondsPerBeat = getSecondsPerBeat(args.bpm);
  if (secondsPerBeat !== null && args.totalBeats > 0) {
    const beatStartTimeSec = args.beatOneTimeSec ?? 0;
    return clampTime(beatStartTimeSec + (targetBeat - 1) * secondsPerBeat, args.durationSec);
  }

  if (args.totalBeats > 1) {
    return clampTime(args.durationSec * ((targetBeat - 1) / (args.totalBeats - 1)), args.durationSec);
  }

  return 0;
}

function buildPeaks(buffer: AudioBuffer, buckets = PEAK_BUCKETS): number[] {
  const channelCount = Math.max(1, buffer.numberOfChannels);
  const sourceLength = buffer.length;
  const samplesPerBucket = Math.max(1, Math.floor(sourceLength / buckets));
  const peaks = new Array<number>(buckets).fill(0);

  for (let bucketIndex = 0; bucketIndex < buckets; bucketIndex += 1) {
    const start = bucketIndex * samplesPerBucket;
    const end = bucketIndex === buckets - 1 ? sourceLength : Math.min(sourceLength, start + samplesPerBucket);
    let peak = 0;

    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const channel = buffer.getChannelData(channelIndex);
      for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
        const magnitude = Math.abs(channel[sampleIndex] ?? 0);
        if (magnitude > peak) peak = magnitude;
      }
    }

    peaks[bucketIndex] = peak;
  }

  const maxPeak = peaks.reduce((max, value) => Math.max(max, value), 0);
  if (maxPeak <= 0) return peaks;
  return peaks.map((value) => value / maxPeak);
}

function getAudioLabel(audioPath: string | null): string | null {
  if (!audioPath) return null;
  const segments = audioPath.split(/[/\\]/);
  return segments[segments.length - 1] ?? audioPath;
}

function formatResolutionSource(source: ResolutionSource): string | null {
  switch (source) {
    case 'single':
      return 'library match';
    case 'filename-tiebreak':
      return 'filename match';
    case 'ambiguous':
      return 'multiple matches';
    case 'missing':
      return 'missing';
    default:
      return null;
  }
}

export function useEditorAudio({
  enabled,
  title,
  artist,
  bpm,
  endBeat,
  beatOneTimeSec,
  firstDownbeatOffsetBeats,
}: UseEditorAudioArgs): EditorAudioState {
  const [status, setStatus] = useState<EditorAudioStatus>('idle');
  const [audioPath, setAudioPath] = useState<string | null>(null);
  const [resolutionSource, setResolutionSource] = useState<ResolutionSource>(null);
  const [candidates, setCandidates] = useState<MusicLibraryEntry[]>([]);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [durationSec, setDurationSec] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const playbackStartedAtRef = useRef(0);
  const pausedAtRef = useRef(0);
  const isPlayingRef = useRef(false);
  const currentBeatRef = useRef<number | null>(null);

  const totalBeats = useMemo(() => {
    if (endBeat > 0) return endBeat;
    if (bpm > 0 && durationSec > 0) {
      return Math.max(1, Math.round((durationSec * bpm) / 60));
    }
    return 0;
  }, [bpm, durationSec, endBeat]);

  const currentBeat = useMemo(() => {
    if (totalBeats <= 0) return null;
    return getSnappedBeatAtTime({
      currentTimeSec,
      totalBeats,
      bpm,
      beatOneTimeSec,
      firstDownbeatOffsetBeats,
    });
  }, [beatOneTimeSec, bpm, currentTimeSec, firstDownbeatOffsetBeats, totalBeats]);

  useEffect(() => {
    currentBeatRef.current = currentBeat;
  }, [currentBeat]);

  const syncCurrentTime = useCallback((nextTimeSec: number, force = false) => {
    const nextBeat = totalBeats > 0
      ? getSnappedBeatAtTime({
        currentTimeSec: nextTimeSec,
        totalBeats,
        bpm,
        beatOneTimeSec,
        firstDownbeatOffsetBeats,
      })
      : null;

    if (!force && currentBeatRef.current === nextBeat) {
      return;
    }

    currentBeatRef.current = nextBeat;
    setCurrentTimeSec(nextTimeSec);
  }, [beatOneTimeSec, bpm, firstDownbeatOffsetBeats, totalBeats]);

  const stopAnimationFrame = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const stopSourceNode = () => {
    const source = sourceRef.current;
    if (!source) return;
    source.onended = null;
    try {
      source.stop();
    } catch {
      // Ignore stop calls after the source has already ended.
    }
    try {
      source.disconnect();
    } catch {
      // Ignore disconnect errors during teardown.
    }
    sourceRef.current = null;
  };

  const resetLoadedAudio = () => {
    stopAnimationFrame();
    stopSourceNode();
    bufferRef.current = null;
    pausedAtRef.current = 0;
    playbackStartedAtRef.current = 0;
    currentBeatRef.current = null;
    setAudioPath(null);
    setCandidates([]);
    setPeaks([]);
    setDurationSec(0);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    isPlayingRef.current = false;
    setError(null);
    setResolutionSource(null);
  };

  const ensureAudioContext = () => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext();
    }
    return audioContextRef.current;
  };

  const readPlaybackTime = useCallback(() => {
    if (!isPlayingRef.current || !audioContextRef.current || !bufferRef.current) {
      return pausedAtRef.current;
    }
    return clampTime(audioContextRef.current.currentTime - playbackStartedAtRef.current, bufferRef.current.duration);
  }, []);

  useEffect(() => {
    syncCurrentTime(readPlaybackTime(), true);
  }, [readPlaybackTime, syncCurrentTime]);

  const tickPlayback = () => {
    stopAnimationFrame();

    const update = () => {
      const buffer = bufferRef.current;
      if (!buffer) return;

      const nextTime = readPlaybackTime();
      syncCurrentTime(nextTime);

      if (nextTime >= buffer.duration - 0.01) {
        stopSourceNode();
        pausedAtRef.current = 0;
        syncCurrentTime(0, true);
        setIsPlaying(false);
        isPlayingRef.current = false;
        return;
      }

      rafRef.current = window.requestAnimationFrame(update);
    };

    rafRef.current = window.requestAnimationFrame(update);
  };

  const startPlaybackAt = async (nextTimeSec: number) => {
    const buffer = bufferRef.current;
    if (!buffer) return;

    const context = ensureAudioContext();
    if (context.state === 'suspended') {
      await context.resume();
    }

    stopSourceNode();

    const clampedStart = clampTime(nextTimeSec, buffer.duration);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    sourceRef.current = source;
    playbackStartedAtRef.current = context.currentTime - clampedStart;
    pausedAtRef.current = clampedStart;
    syncCurrentTime(clampedStart, true);
    setIsPlaying(true);
    isPlayingRef.current = true;

    source.onended = () => {
      if (sourceRef.current !== source) return;
      stopSourceNode();
      stopAnimationFrame();
      const elapsed = readPlaybackTime();
      if (elapsed >= buffer.duration - 0.01) {
        pausedAtRef.current = 0;
        syncCurrentTime(0, true);
      } else {
        pausedAtRef.current = clampTime(elapsed, buffer.duration);
        syncCurrentTime(pausedAtRef.current, true);
      }
      setIsPlaying(false);
      isPlayingRef.current = false;
    };

    source.start(0, clampedStart);
    tickPlayback();
  };

  const loadAudioPath = async (
    nextPath: string,
    nextSource: ResolutionSource,
    isCancelled: () => boolean = () => false,
  ) => {
    const electron = window.electronAPI;
    if (!electron) {
      setStatus('error');
      setError('Electron audio APIs are unavailable');
      return;
    }

    setStatus('loading');
    setError(null);
    stopAnimationFrame();
    stopSourceNode();
    pausedAtRef.current = 0;
    syncCurrentTime(0, true);
    setIsPlaying(false);
    isPlayingRef.current = false;

    try {
      const binary = await electron.readFileBinary(nextPath);
      if (isCancelled()) return;
      const decodeBuffer = binary.slice(0);
      const context = ensureAudioContext();
      const decoded = await context.decodeAudioData(decodeBuffer);
      if (isCancelled()) return;

      bufferRef.current = decoded;
      setAudioPath(nextPath);
      setResolutionSource(nextSource);
      setCandidates([]);
      setPeaks(buildPeaks(decoded));
      setDurationSec(decoded.duration);
      setStatus('ready');
    } catch (err) {
      bufferRef.current = null;
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Failed to load audio file');
    }
  };

  useEffect(() => {
    let cancelled = false;

    if (!enabled || !title.trim()) {
      resetLoadedAudio();
      setStatus('idle');
      return () => {
        cancelled = true;
      };
    }

    const electron = window.electronAPI;
    if (!electron) {
      resetLoadedAudio();
      setStatus('error');
      setError('Electron audio APIs are unavailable');
      return () => {
        cancelled = true;
      };
    }

    resetLoadedAudio();
    setStatus('resolving');

    void (async () => {
      try {
        const result = await electron.resolveAudioForSong(title, artist);
        if (cancelled) return;

        setCandidates(result.candidates);
        setResolutionSource(result.source);

        if (result.audioPath) {
          await loadAudioPath(result.audioPath, result.source, () => cancelled);
          return;
        }

        setStatus(result.source === 'ambiguous' ? 'ambiguous' : 'needs-pick');
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setError(err instanceof Error ? err.message : 'Failed to resolve audio file');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [artist, enabled, title]);

  useEffect(() => () => {
    stopAnimationFrame();
    stopSourceNode();
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context) {
      void context.close().catch(() => undefined);
    }
  }, []);

  return {
    status,
    audioPath,
    audioLabel: getAudioLabel(audioPath),
    resolutionSource,
    candidates,
    peaks,
    durationSec,
    currentTimeSec,
    currentBeat,
    totalBeats,
    isPlaying,
    error,
    play: async () => {
      if (!bufferRef.current) return;
      await startPlaybackAt(pausedAtRef.current);
    },
    pause: () => {
      const buffer = bufferRef.current;
      if (!buffer) return;
      pausedAtRef.current = clampTime(readPlaybackTime(), buffer.duration);
      syncCurrentTime(pausedAtRef.current, true);
      stopAnimationFrame();
      stopSourceNode();
      setIsPlaying(false);
      isPlayingRef.current = false;
    },
    stop: () => {
      stopAnimationFrame();
      stopSourceNode();
      pausedAtRef.current = 0;
      syncCurrentTime(0, true);
      setIsPlaying(false);
      isPlayingRef.current = false;
    },
    togglePlayback: async () => {
      if (isPlayingRef.current) {
        const buffer = bufferRef.current;
        if (!buffer) return;
        pausedAtRef.current = clampTime(readPlaybackTime(), buffer.duration);
        syncCurrentTime(pausedAtRef.current, true);
        stopAnimationFrame();
        stopSourceNode();
        setIsPlaying(false);
        isPlayingRef.current = false;
        return;
      }

      if (!bufferRef.current) return;
      await startPlaybackAt(pausedAtRef.current);
    },
    seekToBeat: (beat) => {
      const buffer = bufferRef.current;
      if (!buffer) return;

      const nextTime = getTimeForBeat({
        beat,
        durationSec: buffer.duration,
        totalBeats,
        bpm,
        beatOneTimeSec,
      });
      pausedAtRef.current = nextTime;
      syncCurrentTime(nextTime, true);

      if (isPlayingRef.current) {
        void startPlaybackAt(nextTime);
      }
    },
  };
}

export function getEditorAudioStatusLabel(status: EditorAudioStatus, source: ResolutionSource): string {
  switch (status) {
    case 'resolving':
      return 'Resolving audio';
    case 'loading':
      return 'Loading audio';
    case 'ready':
      return formatResolutionSource(source) ?? 'Ready';
    case 'ambiguous':
      return 'Multiple matches';
    case 'needs-pick':
      return 'Audio not resolved';
    case 'error':
      return 'Audio unavailable';
    default:
      return 'No audio';
  }
}
