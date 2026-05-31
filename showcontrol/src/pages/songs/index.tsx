import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { Pause, Play } from 'lucide-react';
import { useRealtime } from '@/realtime/useRealtime';
import { useSongEditorStore, type SongEditorSegment, type SongEditorSegmentSettings } from '@/stores/songEditorStore';
import { routeTitles } from '../routeTitles';
import { useSongEditorSync, type SongEditorLaunchTrack } from './hooks/useSongEditorSync';
import { getEditorAudioStatusLabel, useEditorAudio } from './hooks/useEditorAudio';
import { TransportBar } from './components/TransportBar';
import { SegmentInspector } from './components/SegmentInspector';
import { AddInGapDialog, type GapRange } from './components/AddInGapDialog';
import { TrackLoadedGate } from './components/TrackLoadedGate';
import { WaveformTrack } from './components/WaveformTrack';
import { BarGridTimeline } from './components/BarGridTimeline';
import { SegmentLane } from './components/SegmentLane';
import { PhraseSegmentsBulkEditor } from './components/PhraseSegmentsBulkEditor';
import { getPlayheadX, getTimelineGeometry } from './lib/timelineMath';

const PAGE_TITLE = `${routeTitles.home} — Segment Editor`;
const PIXELS_PER_BEAT = 9;

interface SegmentSettingsClipboard {
  sourceLabel: string;
  settings: SongEditorSegmentSettings;
}

interface EditorToast {
  id: number;
  message: string;
  tone: 'success' | 'warning';
}

function isSongEditorLaunchTrack(value: unknown): value is SongEditorLaunchTrack {
  if (typeof value !== 'object' || value === null) return false;
  if (!(
    'title' in value
    && 'artist' in value
    && 'bpm' in value
    && 'beatIndex' in value
    && 'beatPhase' in value
    && 'timeSec' in value
    && 'songStructure' in value
  )) {
    return false;
  }

  return typeof value.title === 'string'
    && typeof value.artist === 'string'
    && typeof value.bpm === 'number'
    && Number.isFinite(value.bpm)
    && (value.beatIndex === null || typeof value.beatIndex === 'number')
    && typeof value.beatPhase === 'number'
    && Number.isFinite(value.beatPhase)
    && typeof value.timeSec === 'number'
    && Number.isFinite(value.timeSec)
    && (value.songStructure === null || typeof value.songStructure === 'object');
}

function getSongEditorLaunchTrack(state: unknown): SongEditorLaunchTrack | null {
  if (typeof state !== 'object' || state === null || !('songEditorTrack' in state)) return null;
  return isSongEditorLaunchTrack(state.songEditorTrack) ? state.songEditorTrack : null;
}

function buildSongConfigPayload(state: ReturnType<typeof useSongEditorStore.getState>): SongConfig {
  const now = new Date().toISOString();
  return {
    trackKey: {
      titleNormalized: state.titleNormalized,
      artistNormalized: state.artistNormalized,
    },
    displayTitle: state.displayTitle,
    displayArtist: state.displayArtist,
    endBeat: state.endBeat,
    bpm: state.bpm,
    beatOneTimeSec: state.beatOneTimeSec,
    segments: state.segments.map((segment) => ({
      id: segment.id,
      label: segment.label,
      sourcePhraseIndex: segment.sourcePhraseIndex,
      startBeat: segment.startBeat,
      endBeat: segment.endBeat,
      pattern: {
        patternId: segment.patternId,
        color: segment.color,
        speed: segment.speed,
        intensity: segment.intensity,
        ...(segment.reverse !== undefined ? { reverse: segment.reverse } : {}),
        ...(segment.segmentSize !== undefined ? { segmentSize: segment.segmentSize } : {}),
        ...(segment.spacerSize !== undefined ? { spacerSize: segment.spacerSize } : {}),
        ...(segment.travelSize !== undefined ? { travelSize: segment.travelSize } : {}),
        ...(segment.fadeType !== undefined ? { fadeType: segment.fadeType } : {}),
        ...(segment.decayMs !== undefined ? { decayMs: segment.decayMs } : {}),
        ...(segment.minBrightness !== undefined ? { minBrightness: segment.minBrightness } : {}),
        ...(segment.maxBrightness !== undefined ? { maxBrightness: segment.maxBrightness } : {}),
      },
    })),
    createdAt: state.lastLoadedAt ?? now,
    updatedAt: now,
    revision: state.configRevision + 1,
  };
}

function findGaps(segments: Array<{ startBeat: number; endBeat: number }>, endBeat: number): GapRange[] {
  const sorted = [...segments].sort((a, b) => a.startBeat - b.startBeat);
  const gaps: GapRange[] = [];
  let cursor = 1;

  for (const segment of sorted) {
    if (segment.startBeat > cursor) {
      gaps.push({ startBeat: cursor, endBeat: segment.startBeat - 1 });
    }
    cursor = Math.max(cursor, segment.endBeat + 1);
  }

  if (endBeat > 0 && cursor <= endBeat) {
    gaps.push({ startBeat: cursor, endBeat });
  }

  return gaps;
}

function getSegmentSettings(segment: SongEditorSegment): SongEditorSegmentSettings {
  return {
    patternId: segment.patternId,
    color: [...segment.color],
    speed: segment.speed,
    intensity: segment.intensity,
    ...(segment.reverse !== undefined ? { reverse: segment.reverse } : {}),
    ...(segment.segmentSize !== undefined ? { segmentSize: segment.segmentSize } : {}),
    ...(segment.spacerSize !== undefined ? { spacerSize: segment.spacerSize } : {}),
    ...(segment.travelSize !== undefined ? { travelSize: segment.travelSize } : {}),
    ...(segment.fadeType !== undefined ? { fadeType: segment.fadeType } : {}),
    ...(segment.decayMs !== undefined ? { decayMs: segment.decayMs } : {}),
    ...(segment.minBrightness !== undefined ? { minBrightness: segment.minBrightness } : {}),
    ...(segment.maxBrightness !== undefined ? { maxBrightness: segment.maxBrightness } : {}),
  };
}

function isEditingFormField(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function AudioResolutionPanel({
  status,
  error,
}: {
  status: ReturnType<typeof useEditorAudio>['status'];
  error: string | null;
}) {
  if (status === 'ready' || status === 'idle' || status === 'resolving' || status === 'loading') return null;

  const warningTitle = status === 'ambiguous' ? 'Multiple matching audio files found' : 'Audio file not found in library';
  const warningBody = status === 'ambiguous'
    ? 'LightLink found more than one possible file for this track, so waveform playback is disabled until the library match is unambiguous.'
    : 'No matching audio file was found in your indexed music library, so waveform playback is currently unavailable for this track.';

  return (
    <div className="rounded-xl border border-amber-300/35 bg-amber-500/10 px-4 py-3 font-mono text-xs text-amber-100">
      <h2 className="text-sm uppercase tracking-[0.16em] text-amber-200">{warningTitle}</h2>
      <p className="mt-1 text-amber-100/90">{warningBody}</p>
      {error && <p className="mt-2 text-rose-200">{error}</p>}
    </div>
  );
}

const AUDIO_STATES_HELP = [
  'library match: one clear match found in your music library.',
  'filename match: multiple candidates, best match chosen by file name.',
  'Resolving / Loading: searching or decoding audio.',
  'Multiple matches: more than one possible library match exists.',
  'Audio not resolved: no library match found.',
  'Audio unavailable: loading or API error.',
  'No audio: no track loaded yet.',
].join('\n');

function AudioStateInfo({ audioStatusLabel, audioLabel }: { audioStatusLabel: string; audioLabel: string | null }) {
  return (
    <div className="mt-4 flex flex-col gap-2 rounded-xl border border-primary/15 bg-background/30 px-3 py-3 font-mono text-xs text-foreground/70 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="rounded bg-background/70 px-2 py-1">Audio: {audioStatusLabel}</span>
        <span className="min-w-0 truncate text-foreground/50">{audioLabel ?? 'No resolved audio file'}</span>
      </div>

      <span
        aria-label="Audio status label legend"
        title={AUDIO_STATES_HELP}
        className="cursor-help rounded border border-primary/25 bg-background/60 px-2 py-1 text-foreground/75 hover:bg-background/80"
      >
        Audio states
      </span>
    </div>
  );
}

const ACTIVE_SEGMENT_HELP = [
  'segment label: playhead is currently inside that mapped segment.',
  'gap / off: playhead is in an uncovered gap, so no segment output is active.',
].join('\n');

const CONFIG_SOURCE_HELP = [
  'saved config: this song has a saved segment map loaded from disk.',
  'segment-seeded: no saved map exists yet, so the editor started from detected phrases.',
].join('\n');

function EditorStateInfo({ hasSavedConfig, activeSegmentLabel }: { hasSavedConfig: boolean; activeSegmentLabel: string | null }) {
  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <div className="rounded-xl border border-primary/15 bg-background/30 px-3 py-3 font-mono text-xs text-foreground/70">
        <div className="flex items-center justify-between gap-3">
          <span className="uppercase tracking-[0.14em] text-foreground/55">Active segment</span>
          <span
            aria-label="Active segment state legend"
            title={ACTIVE_SEGMENT_HELP}
            className="cursor-help rounded border border-primary/25 bg-background/60 px-2 py-1 text-foreground/75 hover:bg-background/80"
          >
            States
          </span>
        </div>
        <div className="mt-2 rounded bg-background/70 px-2 py-1">{activeSegmentLabel ?? 'gap / off'}</div>
      </div>

      <div className="rounded-xl border border-primary/15 bg-background/30 px-3 py-3 font-mono text-xs text-foreground/70">
        <div className="flex items-center justify-between gap-3">
          <span className="uppercase tracking-[0.14em] text-foreground/55">Config source</span>
          <span
            aria-label="Config source state legend"
            title={CONFIG_SOURCE_HELP}
            className="cursor-help rounded border border-primary/25 bg-background/60 px-2 py-1 text-foreground/75 hover:bg-background/80"
          >
            States
          </span>
        </div>
        <div className="mt-2 rounded bg-background/70 px-2 py-1">{hasSavedConfig ? 'saved config' : 'segment-seeded'}</div>
      </div>
    </div>
  );
}

function SegmentEditorToast({ toast }: { toast: EditorToast | null }) {
  if (!toast) return null;

  const toneClass = toast.tone === 'success'
    ? 'border-primary/35 bg-background/95 text-primary shadow-[0_0_28px_rgba(125,211,252,0.16)]'
    : 'border-amber-300/40 bg-background/95 text-amber-100 shadow-[0_0_28px_rgba(251,191,36,0.12)]';

  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed bottom-4 right-4 z-50 max-w-[min(22rem,calc(100vw-2rem))] rounded-lg border px-3 py-2 font-mono text-xs ${toneClass}`}
    >
      {toast.message}
    </div>
  );
}

function DeleteSavedConfigDialog({
  songLabel,
  onCancel,
  onConfirm,
}: {
  songLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-saved-config-title"
        className="w-full max-w-md rounded-2xl border border-rose-400/25 bg-[linear-gradient(180deg,rgba(20,10,16,0.98),rgba(10,12,20,0.96))] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
      >
        <div className="rounded-lg border border-rose-400/20 bg-rose-500/10 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.18em] text-rose-200">
          Destructive action
        </div>
        <h3 id="delete-saved-config-title" className="mt-4 font-mono text-base text-foreground">
          Delete saved segment map?
        </h3>
        <p className="mt-2 font-mono text-xs leading-5 text-foreground/65">
          This will delete the saved config for {songLabel} and reload phrase-seeded segments. Any unsaved editor changes will be lost.
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-primary/20 px-3 py-1.5 font-mono text-xs text-foreground/70 hover:bg-primary/10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-md border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 font-mono text-xs uppercase tracking-[0.16em] text-rose-100 hover:bg-rose-500/25"
          >
            Delete saved
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SongsPage() {
  useEffect(() => {
    document.title = PAGE_TITLE;
  }, []);

  useRealtime();
  const location = useLocation();
  const launchTrack = getSongEditorLaunchTrack(location.state);
  useSongEditorSync(launchTrack);

  const [selectedGap, setSelectedGap] = useState<GapRange | null>(null);
  const [segmentClipboard, setSegmentClipboard] = useState<SegmentSettingsClipboard | null>(null);
  const [toast, setToast] = useState<EditorToast | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const {
    dirty,
    persistenceStatus,
    titleNormalized,
    displayTitle,
    displayArtist,
    bpm,
    endBeat,
    beatOneTimeSec,
    barOffset,
    segments,
    referencePhrases: referenceSegments,
    selectedSegmentId,
    activeSegmentId,
    activeSegmentLabel,
    configRevision,
  } = useSongEditorStore(
    useShallow((state) => ({
      dirty: state.dirty,
      persistenceStatus: state.persistenceStatus,
      titleNormalized: state.titleNormalized,
      displayTitle: state.displayTitle,
      displayArtist: state.displayArtist,
      bpm: state.bpm,
      endBeat: state.endBeat,
      beatOneTimeSec: state.beatOneTimeSec,
      barOffset: state.barOffset,
      segments: state.segments,
      referencePhrases: state.referencePhrases,
      selectedSegmentId: state.selectedSegmentId,
      activeSegmentId: state.activeSegment.segmentId,
      activeSegmentLabel: state.activeSegment.label,
      configRevision: state.configRevision,
    })),
  );
  const selectSegment = useSongEditorStore((state) => state.selectSegment);
  const replaceSegmentSettings = useSongEditorStore((state) => state.replaceSegmentSettings);
  const addSegmentInGap = useSongEditorStore((state) => state.addSegmentInGap);
  const resizeSegmentEdge = useSongEditorStore((state) => state.resizeSegmentEdge);
  const loadEphemeralFromSegments = useSongEditorStore((state) => state.loadEphemeralFromPhrases);
  const discardUnsavedChanges = useSongEditorStore((state) => state.discardUnsavedChanges);

  const hasTrack = titleNormalized !== '';
  const hasSavedConfig = configRevision > 0;
  const { totalBeats, width: timelineWidth, pixelsPerBeat } = useMemo(
    () => getTimelineGeometry(endBeat, 720, PIXELS_PER_BEAT),
    [endBeat],
  );
  const gaps = useMemo(() => findGaps(segments, totalBeats), [segments, totalBeats]);
  const timelineSegments = useMemo(
    () => referenceSegments.map((segment) => ({
      index: segment.index,
      start_beat: segment.startBeat,
      label: segment.label,
    })),
    [referenceSegments],
  );

  useEffect(() => {
    if (!selectedGap) return;
    const stillExists = gaps.some((gap) => gap.startBeat === selectedGap.startBeat && gap.endBeat === selectedGap.endBeat);
    if (!stillExists) {
      setSelectedGap(null);
    }
  }, [gaps, selectedGap]);

  useEffect(() => {
    if (!toast) return undefined;

    const timeout = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 1800);

    return () => window.clearTimeout(timeout);
  }, [toast]);

  const showToast = useCallback((message: string, tone: EditorToast['tone'] = 'success') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  const handleCopySegmentSettings = useCallback((segmentId: string | null) => {
    if (!segmentId) {
      showToast('Select a segment to copy pattern settings.', 'warning');
      return;
    }

    const segment = useSongEditorStore.getState().segments.find((candidate) => candidate.id === segmentId);
    if (!segment) {
      showToast('That segment is no longer available.', 'warning');
      return;
    }

    setSegmentClipboard({
      sourceLabel: segment.label,
      settings: getSegmentSettings(segment),
    });
    showToast(`Copied pattern settings from "${segment.label}".`);
  }, [showToast]);

  const handlePasteSegmentSettings = useCallback((segmentId: string | null) => {
    if (!segmentClipboard) {
      showToast('Copy a segment before pasting pattern settings.', 'warning');
      return;
    }

    if (!segmentId) {
      showToast('Select a segment to paste pattern settings.', 'warning');
      return;
    }

    const targetSegment = useSongEditorStore.getState().segments.find((candidate) => candidate.id === segmentId);
    if (!targetSegment) {
      showToast('That segment is no longer available.', 'warning');
      return;
    }

    replaceSegmentSettings(segmentId, segmentClipboard.settings);
    showToast(`Pasted "${segmentClipboard.sourceLabel}" pattern settings to "${targetSegment.label}".`);
  }, [replaceSegmentSettings, segmentClipboard, showToast]);

  const audio = useEditorAudio({
    enabled: hasTrack,
    title: displayTitle,
    artist: displayArtist,
    bpm,
    endBeat: totalBeats,
    beatOneTimeSec,
    firstDownbeatOffsetBeats: barOffset,
  });

  const transportTotalBeats = audio.totalBeats || totalBeats;
  const playheadX = getPlayheadX(audio.currentBeat, totalBeats, pixelsPerBeat);
  const showPlayhead = audio.currentBeat !== null && audio.currentBeat >= 1;
  const audioStatusLabel = getEditorAudioStatusLabel(audio.status, audio.resolutionSource);
  const songLabel = [displayArtist, displayTitle].filter(Boolean).join(' - ') || 'this song';

  const handleSave = useCallback(async () => {
    const electron = window.electronAPI;
    if (!electron) {
      useSongEditorStore.getState().setPersistenceStatus('error', 'Electron API unavailable');
      return;
    }

    useSongEditorStore.getState().setPersistenceStatus('saving');

    try {
      const payload = buildSongConfigPayload(useSongEditorStore.getState());
      const saved = await electron.saveSongConfig(payload);
      useSongEditorStore.getState().markSaved(saved.revision);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Save failed';
      useSongEditorStore.getState().setPersistenceStatus('error', message);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;

      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();

        const state = useSongEditorStore.getState();
        if (!state.titleNormalized || !state.dirty || state.persistenceStatus === 'saving') return;

        void handleSave();
        return;
      }

      if (isEditingFormField(event.target)) return;

      if (key === 'c') {
        event.preventDefault();
        handleCopySegmentSettings(selectedSegmentId);
      } else if (key === 'v') {
        event.preventDefault();
        handlePasteSegmentSettings(selectedSegmentId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCopySegmentSettings, handlePasteSegmentSettings, handleSave, selectedSegmentId]);

  const handleDelete = useCallback(async () => {
    const electron = window.electronAPI;
    if (!electron) return;

    const state = useSongEditorStore.getState();
    if (!state.titleNormalized) return;

    try {
      const removed = await electron.deleteSongConfig(state.titleNormalized, state.artistNormalized);
      if (!removed) return;

      loadEphemeralFromSegments({
        titleNormalized: state.titleNormalized,
        artistNormalized: state.artistNormalized,
        displayTitle: state.displayTitle,
        displayArtist: state.displayArtist,
        bpm: state.bpm,
        endBeat: state.endBeat,
        beatOneTimeSec: state.beatOneTimeSec,
        phrases: state.referencePhrases,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Delete failed';
      useSongEditorStore.getState().setPersistenceStatus('error', message);
    }
  }, [loadEphemeralFromSegments]);

  const handleDiscard = useCallback(() => {
    if (!dirty) return;

    const confirmed = window.confirm(`Discard unsaved changes for ${songLabel}?`);
    if (!confirmed) return;

    discardUnsavedChanges();
    setSelectedGap(null);
  }, [dirty, discardUnsavedChanges, songLabel]);

  const handleQuickAddGap = useCallback((gap: GapRange) => {
    addSegmentInGap(gap.startBeat, gap.endBeat);
  }, [addSegmentInGap]);

  const handleConfirmDelete = useCallback(() => {
    setDeleteConfirmOpen(false);
    void handleDelete();
  }, [handleDelete]);

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-background text-foreground">
      <div className="relative flex w-full flex-col gap-5 px-3 py-4 sm:px-4 sm:py-6 lg:px-5 lg:py-8 xl:px-6">
        <header className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="font-mono text-2xl text-primary">Segment Editor</h1>
          </div>
          <nav className="flex gap-2 font-mono text-xs">
            <Link to="/" className="rounded border border-primary/20 px-3 py-1.5 text-primary hover:bg-primary/10">Home</Link>
            <Link to="/wled" className="rounded border border-primary/20 px-3 py-1.5 text-primary hover:bg-primary/10">WLED</Link>
            <Link to="/settings" className="rounded border border-primary/20 px-3 py-1.5 text-primary hover:bg-primary/10">Settings</Link>
          </nav>
        </header>

        {!hasTrack ? (
          <TrackLoadedGate />
        ) : (
          <>
            <AudioResolutionPanel
              status={audio.status}
              error={audio.error}
            />

            <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
              <div className="flex flex-col gap-4">
                <TransportBar
                  dirty={dirty}
                  onSave={handleSave}
                  onDiscard={handleDiscard}
                  onDelete={() => setDeleteConfirmOpen(true)}
                  isSaving={persistenceStatus === 'saving'}
                  hasSavedConfig={hasSavedConfig}
                  currentBeat={audio.currentBeat}
                  totalBeats={transportTotalBeats}
                />
              </div>
              <SegmentInspector />
            </div>

            <section className="rounded-xl border border-primary/20 bg-background/35 p-4">
              <div className="mb-3 flex justify-center">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void audio.togglePlayback()}
                    disabled={audio.status !== 'ready'}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-primary/35 bg-primary/12 text-primary transition hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
                    title={audio.isPlaying ? 'Pause playback' : 'Play audio'}
                    aria-label={audio.isPlaying ? 'Pause playback' : 'Play audio'}
                  >
                    {audio.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <div className="relative min-w-max" style={{ width: timelineWidth }}>
                  <div className="flex min-w-max flex-col gap-2" style={{ width: timelineWidth }}>
                    <WaveformTrack
                      peaks={audio.peaks}
                      width={timelineWidth}
                      totalBeats={totalBeats}
                      pixelsPerBeat={pixelsPerBeat}
                      durationSec={audio.durationSec}
                      bpm={bpm}
                      beatOneTimeSec={beatOneTimeSec}
                      onSeekBeat={audio.seekToBeat}
                    />
                    <BarGridTimeline
                      width={timelineWidth}
                      totalBeats={totalBeats}
                      pixelsPerBeat={pixelsPerBeat}
                      segments={timelineSegments}
                      barOffset={barOffset}
                    />
                    <SegmentLane
                      width={timelineWidth}
                      totalBeats={totalBeats}
                      pixelsPerBeat={pixelsPerBeat}
                      segments={segments}
                      gaps={gaps}
                      selectedSegmentId={selectedSegmentId}
                      activeSegmentId={activeSegmentId}
                      onSelectSegment={selectSegment}
                      onAddGap={setSelectedGap}
                      onQuickAddGap={handleQuickAddGap}
                      onResizeSegmentEdge={resizeSegmentEdge}
                      onCopySegment={handleCopySegmentSettings}
                      onPasteSegment={handlePasteSegmentSettings}
                      canPasteSegment={segmentClipboard !== null}
                    />
                  </div>
                  {showPlayhead && (
                    <div
                      className="pointer-events-none absolute inset-y-0 z-30 w-px bg-white/90 shadow-[0_0_14px_rgba(255,255,255,0.55)]"
                      style={{ left: playheadX }}
                    />
                  )}
                </div>
              </div>

              <AudioStateInfo audioStatusLabel={audioStatusLabel} audioLabel={audio.audioLabel} />
              <EditorStateInfo hasSavedConfig={hasSavedConfig} activeSegmentLabel={activeSegmentLabel} />
            </section>

            <PhraseSegmentsBulkEditor />

            {selectedGap && <AddInGapDialog gap={selectedGap} onClose={() => setSelectedGap(null)} />}
            {deleteConfirmOpen && (
              <DeleteSavedConfigDialog
                songLabel={songLabel}
                onCancel={() => setDeleteConfirmOpen(false)}
                onConfirm={handleConfirmDelete}
              />
            )}
          </>
        )}
      </div>
      <SegmentEditorToast toast={toast} />
    </div>
  );
}
