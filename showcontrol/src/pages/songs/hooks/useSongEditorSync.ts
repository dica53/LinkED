import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  useSongEditorStore,
  type SongEditorReferencePhrase,
} from '@/stores/songEditorStore';
import { useDeckRealtimeStore } from '@/stores/deckRealtimeStore';
import { useRealtimeStore } from '@/stores/realtimeStore';
import { useWledControlStore } from '@/stores/wledControlStore';

export function normalizeKeyPart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N} ]+/gu, '');
}

interface CurrentTrackSnapshot {
  key: string;
  titleNormalized: string;
  artistNormalized: string;
  displayTitle: string;
  displayArtist: string;
  bpm: number;
  endBeat: number;
  beatOneTimeSec: number | null;
  barOffset: number | null;
  segments: SongEditorReferencePhrase[];
}

export interface SongEditorLaunchTrack {
  title: string;
  artist: string;
  bpm: number;
  beatIndex: number | null;
  beatPhase: number;
  timeSec: number;
  songStructure: ReturnType<typeof useWledControlStore.getState>['songStructure'];
}

function areReferenceSegmentsEqual(a: SongEditorReferencePhrase[], b: SongEditorReferencePhrase[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;

  return a.every((segment, index) => {
    const other = b[index];
    return Boolean(
      other
      && segment.index === other.index
      && Object.is(segment.startBeat, other.startBeat)
      && segment.label === other.label,
    );
  });
}

function buildCurrentTrackSnapshot(args: {
  trackTitle: string;
  trackArtist: string;
  bpm: number;
  originalBpm: number;
  beatIndex: number | null;
  beatPhase: number;
  timeSec: number;
  firstBeatNumber: number | null;
  songStructure: ReturnType<typeof useWledControlStore.getState>['songStructure'];
}): CurrentTrackSnapshot | null {
  const title = args.trackTitle.trim();
  if (!title) return null;

  const artist = args.trackArtist.trim();
  const titleNormalized = normalizeKeyPart(title);
  const artistNormalized = normalizeKeyPart(artist);
  // The editor works against the source audio file timeline, so prefer the
  // track's original beatgrid BPM over the deck's current playback BPM.
  const trackBpm = args.originalBpm > 0 ? args.originalBpm : args.bpm;
  const segments = (args.songStructure?.phrases ?? []).map((rawSegment) => ({
    index: rawSegment.index,
    startBeat: rawSegment.start_beat,
    label: rawSegment.label,
  }));

  return {
    key: `${titleNormalized}::${artistNormalized}`,
    titleNormalized,
    artistNormalized,
    displayTitle: title,
    displayArtist: artist,
    bpm: trackBpm,
    endBeat: args.songStructure?.end_beat ?? 0,
    beatOneTimeSec: computeBeatOneTimeSec({
      bpm: trackBpm,
      beatIndex: args.beatIndex,
      beatPhase: args.beatPhase,
      timeSec: args.timeSec,
    }),
    barOffset: computeBarOffsetFromFirstBeatNumber(args.firstBeatNumber)
      ?? computeBarOffset({
        beatIndex: args.beatIndex,
        beatPhase: args.beatPhase,
      }),
    segments,
  };
}

/**
 * Preferred path: derive barOffset directly from the beatgrid's first
 * beat_number (1-4), surfaced by Rust at track-load time. No playback required.
 * Returns null if Rust hasn't sent a valid beat_number yet.
 */
function computeBarOffsetFromFirstBeatNumber(firstBeatNumber: number | null): number | null {
  if (firstBeatNumber == null) return null;
  if (!Number.isFinite(firstBeatNumber)) return null;
  if (firstBeatNumber < 1 || firstBeatNumber > 4) return null;
  // beat_number is 1-4 representing bar position. barOffset is the number of
  // beats from grid.beats[0] forward to the next downbeat (beat_number == 1).
  return (4 - (firstBeatNumber - 1)) % 4;
}

/**
 * Determine how many beats the editor's beat 1 (= grid.beats[0]) sits *after*
 * the most recent audio downbeat. Equivalently: editor beat (1 + barOffset) is
 * the first whole audio downbeat. Returns null when the inputs aren't trustworthy.
 *
 * Math: at any beat, beatPhase's integer part is the true bar position (0-3)
 * from Rekordbox's beat_number. The editor's claimed bar position is
 * (beatIndex - 1) % 4. The offset between them is constant for the track and
 * tells us where the real downbeats fall in editor beat-coords.
 */
function computeBarOffset(args: {
  beatIndex: number | null;
  beatPhase: number;
}): number | null {
  if (args.beatIndex == null || args.beatIndex < 1) return null;
  if (!Number.isFinite(args.beatPhase)) return null;
  const wrappedPhase = ((args.beatPhase % 4) + 4) % 4;
  const realBarPos = Math.floor(wrappedPhase);
  const editorBarPos = ((args.beatIndex - 1) % 4 + 4) % 4;
  // bar position of grid.beats[0] in Rekordbox bar coords
  const gridZeroBarPos = ((realBarPos - editorBarPos) % 4 + 4) % 4;
  // beats from editor beat 1 forward to the first downbeat
  return (4 - gridZeroBarPos) % 4;
}

function computeBeatOneTimeSec(args: {
  bpm: number;
  beatIndex: number | null;
  beatPhase: number;
  timeSec: number;
}): number | null {
  if (!(args.bpm > 0) || args.beatIndex == null || args.beatIndex < 1) return null;
  if (!Number.isFinite(args.beatPhase) || !Number.isFinite(args.timeSec)) return null;

  // beatPhase encodes Rekordbox's true bar position (integer part 0-3 from
  // grid.beats[].beat_number, fractional part from time-within-beat). Derive
  // the in-beat fraction directly from beatPhase rather than assuming
  // beatIndex==1 is a downbeat — that assumption breaks when a re-analyzed
  // beatgrid in Rekordbox starts at a non-downbeat (grid[0].beat_number != 1),
  // causing the audio waveform to drift relative to the editor grid.
  const wrappedPhase = ((args.beatPhase % 4) + 4) % 4;
  const phaseWithinBeat = wrappedPhase - Math.floor(wrappedPhase);

  const secondsPerBeat = 60 / args.bpm;
  const continuousBeat = args.beatIndex + phaseWithinBeat;
  return Math.max(0, args.timeSec - (continuousBeat - 1) * secondsPerBeat);
}

/**
 * Watches the realtime Rekordbox track and hydrates the editor from either a
 * saved SongConfig or the current segment breakdown. Once the editor is loaded,
 * it stays pinned to that song until a new requested track is supplied.
 */
export function useSongEditorSync(launchTrack: SongEditorLaunchTrack | null = null): void {
  const { trackTitle, trackArtist, bpm, originalBpm } = useRealtimeStore(
    useShallow((state) => ({
      trackTitle: state.features.trackTitle,
      trackArtist: state.features.trackArtist,
      bpm: state.features.bpm,
      originalBpm: state.features.originalBpm,
    })),
  );
  const { masterBeatIndex, masterBeatPhase, masterTimeSec, masterFirstBeatNumber } = useDeckRealtimeStore(
    useShallow((state) => {
      const masterDeck = state.masterDeck >= 0 && state.masterDeck < state.decks.length
        ? state.decks[state.masterDeck]
        : null;
      return {
        masterBeatIndex: masterDeck?.beatIndex ?? null,
        masterBeatPhase: masterDeck?.beat ?? 0,
        masterTimeSec: masterDeck?.time ?? 0,
        masterFirstBeatNumber: masterDeck?.beatgridFirstBeatNumber ?? null,
      };
    }),
  );
  const songStructure = useWledControlStore((state) => state.songStructure);
  const {
    editorTitleNormalized,
    editorArtistNormalized,
    dirty,
    editorBeatOneTimeSec,
    configRevision,
    segmentsLength,
    referencePhrases: referenceSegments,
  } = useSongEditorStore(
    useShallow((state) => ({
      editorTitleNormalized: state.titleNormalized,
      editorArtistNormalized: state.artistNormalized,
      dirty: state.dirty,
      editorBeatOneTimeSec: state.beatOneTimeSec,
      configRevision: state.configRevision,
      segmentsLength: state.segments.length,
      referencePhrases: state.referencePhrases,
    })),
  );

  const lastHydratedKeyRef = useRef('');
  const inFlightHydrationKeyRef = useRef('');

  const currentTrack = useMemo(
    () => buildCurrentTrackSnapshot({
      trackTitle: trackTitle ?? '',
      trackArtist: trackArtist ?? '',
      bpm,
      originalBpm,
      beatIndex: masterBeatIndex,
      beatPhase: masterBeatPhase,
      timeSec: masterTimeSec,
      firstBeatNumber: masterFirstBeatNumber,
      songStructure,
    }),
    [bpm, masterBeatIndex, masterBeatPhase, masterTimeSec, masterFirstBeatNumber, originalBpm, songStructure, trackArtist, trackTitle],
  );

  // Continuously seed barOffset into the store from the live master deck.
  // This is a derived property of the current track's beatgrid (not user
  // edit state), so it should track live data rather than being persisted.
  useEffect(() => {
    if (currentTrack?.barOffset == null) return;
    if (!editorTitleNormalized) return;
    if (currentTrack.titleNormalized !== editorTitleNormalized) return;
    if (currentTrack.artistNormalized !== editorArtistNormalized) return;
    useSongEditorStore.getState().setBarOffset(currentTrack.barOffset);
  }, [currentTrack, editorArtistNormalized, editorTitleNormalized]);

  const requestedTrack = useMemo(
    () => (launchTrack
      ? buildCurrentTrackSnapshot({
          trackTitle: launchTrack.title,
          trackArtist: launchTrack.artist,
          bpm: launchTrack.bpm,
          originalBpm: launchTrack.bpm,
          beatIndex: launchTrack.beatIndex,
          beatPhase: launchTrack.beatPhase,
          timeSec: launchTrack.timeSec,
          firstBeatNumber: null,
          songStructure: launchTrack.songStructure,
        })
      : null),
    [launchTrack],
  );

  const hydrateTrack = useCallback(async (
    track: CurrentTrackSnapshot,
    isCancelled: () => boolean = () => false,
  ): Promise<void> => {
    const electron = window.electronAPI;
    const saved = electron
      ? await electron.getSongConfig(track.titleNormalized, track.artistNormalized)
      : null;

    if (isCancelled()) return;

    const store = useSongEditorStore.getState();

    if (saved) {
      store.loadFromConfig(saved, track.segments, track.beatOneTimeSec, track.bpm);
    } else if (track.segments.length > 0) {
      store.loadEphemeralFromPhrases({
        titleNormalized: track.titleNormalized,
        artistNormalized: track.artistNormalized,
        displayTitle: track.displayTitle,
        displayArtist: track.displayArtist,
        bpm: track.bpm,
        endBeat: track.endBeat,
        beatOneTimeSec: track.beatOneTimeSec,
        phrases: track.segments,
      });
    } else {
      // Phrases haven't arrived yet (e.g. songStructure cache replay ordering
      // on refresh). Leave the editor unhydrated so the effect re-runs once
      // currentTrack.segments populates.
      return;
    }

    lastHydratedKeyRef.current = track.key;
  }, []);

  useEffect(() => {
    const editorKey = editorTitleNormalized
      ? `${editorTitleNormalized}::${editorArtistNormalized}`
      : '';
    const shouldClearEditor = Boolean(
      editorKey
      || dirty
      || configRevision !== 0
      || segmentsLength > 0
      || referenceSegments.length > 0
      || editorBeatOneTimeSec != null,
    );

    if (requestedTrack) {
      const sameAsRequested = requestedTrack.key === editorKey;

      if (sameAsRequested && requestedTrack.segments.length > 0 && !areReferenceSegmentsEqual(referenceSegments, requestedTrack.segments)) {
        useSongEditorStore.getState().setReferencePhrases(requestedTrack.segments);
      }
      if (sameAsRequested && editorBeatOneTimeSec == null && requestedTrack.beatOneTimeSec != null) {
        useSongEditorStore.getState().seedBeatOneTimeSec(requestedTrack.beatOneTimeSec);
      }

      if (sameAsRequested) {
        // Don't also process currentTrack below — it would ping-pong setReferencePhrases
        // between requestedTrack.segments and currentTrack.segments if they differ.
        return;
      }

      if (inFlightHydrationKeyRef.current === requestedTrack.key) {
        return;
      }

      let cancelled = false;
      inFlightHydrationKeyRef.current = requestedTrack.key;

      void (async () => {
        try {
          await hydrateTrack(requestedTrack, () => cancelled);
        } catch (err) {
          if (!cancelled) {
            console.error('[songs] Failed to hydrate editor from requested track', err);
          }
        } finally {
          if (inFlightHydrationKeyRef.current === requestedTrack.key) {
            inFlightHydrationKeyRef.current = '';
          }
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    if (!currentTrack) {
      if (!editorKey) {
        lastHydratedKeyRef.current = '';
        if (shouldClearEditor) {
          useSongEditorStore.getState().clearEditor();
        }
      }
      return;
    }

    const sameAsEditor = currentTrack.key === editorKey;
    const shouldLoadInitialTrack = editorKey === '';
    const shouldReseedEmptyEphemeral = sameAsEditor
      && configRevision === 0
      && !dirty
      && segmentsLength === 0
      && currentTrack.segments.length > 0;

    if (sameAsEditor && currentTrack.segments.length > 0 && !areReferenceSegmentsEqual(referenceSegments, currentTrack.segments)) {
      useSongEditorStore.getState().setReferencePhrases(currentTrack.segments);
    }
    if (sameAsEditor && editorBeatOneTimeSec == null && currentTrack.beatOneTimeSec != null) {
      useSongEditorStore.getState().seedBeatOneTimeSec(currentTrack.beatOneTimeSec);
    }

    if (!shouldLoadInitialTrack && !shouldReseedEmptyEphemeral) {
      return;
    }

    if (inFlightHydrationKeyRef.current === currentTrack.key) {
      return;
    }

    let cancelled = false;
    inFlightHydrationKeyRef.current = currentTrack.key;

    void (async () => {
      try {
        await hydrateTrack(currentTrack, () => cancelled);
      } catch (err) {
        if (!cancelled) {
          console.error('[songs] Failed to hydrate editor', err);
        }
      } finally {
        if (inFlightHydrationKeyRef.current === currentTrack.key) {
          inFlightHydrationKeyRef.current = '';
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    configRevision,
    currentTrack,
    dirty,
    editorBeatOneTimeSec,
    editorArtistNormalized,
    editorTitleNormalized,
    hydrateTrack,
    requestedTrack,
    referenceSegments,
    segmentsLength,
  ]);

}
