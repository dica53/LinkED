import { memo, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useDeckRealtimeStore } from '@/stores/deckRealtimeStore';
import { useWledControlStore } from '@/stores/wledControlStore';
import type {
  PatternId,
  ProfileSourceId,
  ResolvedPhraseAssignment,
  ResolvedSourceId,
  SongStructureView,
} from '@/stores/wledControlStore';
import { isVisibleResolvedPhraseSource } from '../../dashboard/components/PhraseTimeline';
import type { PhrasePatternHoverConfig } from '../../dashboard/components/PhraseTimeline';
import { normalizeKeyPart } from '../../songs/hooks/useSongEditorSync';
import { LedStripPreview } from './LedStripPreview';
import { DeckGrid } from '../../dashboard/components/DeckGrid';

interface ResolvedPhraseAutomation {
  patternByPhraseIndex: Record<number, PatternId>;
  configByPhraseIndex: Record<number, PhrasePatternHoverConfig>;
}

interface TimelineModel extends ResolvedPhraseAutomation {
  songStructure: SongStructureView | null;
  currentPhraseIndex: number | null;
  sourceLabel: string;
}

const EMPTY_RESOLVED_PHRASE_AUTOMATION: ResolvedPhraseAutomation = {
  patternByPhraseIndex: {},
  configByPhraseIndex: {},
};

const EMPTY_TIMELINE_MODEL: TimelineModel = {
  ...EMPTY_RESOLVED_PHRASE_AUTOMATION,
  songStructure: null,
  currentPhraseIndex: null,
  sourceLabel: 'No phrase profile',
};

function hasSongStructurePhrases(structure: SongStructureView | null | undefined): structure is SongStructureView {
  return Boolean(structure && structure.phrases.length > 0);
}

function buildResolvedPhraseAutomationFromBackend(
  resolvedPhraseMap: Record<number, ResolvedPhraseAssignment>,
): ResolvedPhraseAutomation {
  const patternByPhraseIndex: Record<number, PatternId> = {};
  const configByPhraseIndex: Record<number, PhrasePatternHoverConfig> = {};

  for (const [phraseIndexKey, assignment] of Object.entries(resolvedPhraseMap)) {
    const phraseIndex = Number(phraseIndexKey);
    if (!Number.isFinite(phraseIndex) || phraseIndex < 0) continue;

    const shouldShowPhrasePreview = isVisibleResolvedPhraseSource(assignment.source);
    if (!shouldShowPhrasePreview) continue;

    patternByPhraseIndex[phraseIndex] = assignment.pattern;
    configByPhraseIndex[phraseIndex] = {
      ...(assignment.rule_id ? { id: assignment.rule_id } : {}),
      source: assignment.source,
      ...(typeof assignment.start_beat === 'number' ? { start_beat: assignment.start_beat } : {}),
      ...(typeof assignment.end_beat === 'number' ? { end_beat: assignment.end_beat } : {}),
      pattern: assignment.pattern,
      ...(assignment.color ? { color: assignment.color } : {}),
      speed: assignment.speed,
      intensity: assignment.intensity,
      ...(typeof assignment.reverse === 'boolean' ? { reverse: assignment.reverse } : {}),
      enabled: assignment.enabled,
      priority: assignment.priority,
      ...(typeof assignment.off === 'boolean' ? { off: assignment.off } : {}),
      ...(assignment.segment_size !== undefined ? { segment_size: assignment.segment_size } : {}),
      ...(assignment.spacer_size !== undefined ? { spacer_size: assignment.spacer_size } : {}),
      ...(assignment.travel_size !== undefined ? { travel_size: assignment.travel_size } : {}),
      ...(assignment.fade_type !== undefined ? { fade_type: assignment.fade_type } : {}),
      ...(assignment.decay_ms !== undefined ? { decay_ms: assignment.decay_ms } : {}),
      ...(assignment.min_brightness !== undefined ? { min_brightness: assignment.min_brightness } : {}),
      ...(assignment.max_brightness !== undefined ? { max_brightness: assignment.max_brightness } : {}),
    };
  }

  return { patternByPhraseIndex, configByPhraseIndex };
}

function buildStructureFromSegments(
  config: SongConfig,
  fallbackStructure: SongStructureView | null,
): { structure: SongStructureView; segments: SongSegment[] } {
  const sorted = [...config.segments].sort((a, b) => a.startBeat - b.startBeat);
  return {
    segments: sorted,
    structure: {
      mood: fallbackStructure?.mood ?? '',
      bank: fallbackStructure?.bank ?? '',
      end_beat: config.endBeat || fallbackStructure?.end_beat || 0,
      phrases: sorted.map((seg, idx) => ({
        index: idx,
        start_beat: seg.startBeat,
        label: seg.label,
        has_fill: false,
        fill_start: 0,
      })),
    },
  };
}

function buildSegmentAutomation(segments: SongSegment[]): ResolvedPhraseAutomation {
  const patternByPhraseIndex: Record<number, PatternId> = {};
  const configByPhraseIndex: Record<number, PhrasePatternHoverConfig> = {};
  segments.forEach((seg, idx) => {
    const patternId = seg.pattern.patternId as PatternId;
    patternByPhraseIndex[idx] = patternId;
    configByPhraseIndex[idx] = {
      id: seg.id,
      source: 'saved_config',
      start_beat: seg.startBeat,
      end_beat: seg.endBeat,
      pattern: patternId,
      color: seg.pattern.color,
      speed: seg.pattern.speed,
      intensity: seg.pattern.intensity,
      reverse: seg.pattern.reverse ?? false,
      enabled: true,
      priority: 0,
      segment_size: seg.pattern.segmentSize ?? null,
      spacer_size: seg.pattern.spacerSize ?? null,
      travel_size: seg.pattern.travelSize ?? null,
      fade_type: seg.pattern.fadeType ?? null,
      decay_ms: seg.pattern.decayMs ?? null,
      min_brightness: seg.pattern.minBrightness ?? null,
      max_brightness: seg.pattern.maxBrightness ?? null,
    };
  });
  return { patternByPhraseIndex, configByPhraseIndex };
}

function getBackendSourceLabel(
  profileSource: ProfileSourceId,
  resolvedSource: ResolvedSourceId,
  runtimeHasSavedConfig: boolean,
  runtimeHasRekordboxPhraseProfile: boolean,
): string {
  if (profileSource === 'saved' || runtimeHasSavedConfig) return 'Backend saved config';
  if (profileSource === 'ephemeral' || runtimeHasRekordboxPhraseProfile) return 'Backend Rekordbox auto';
  if (resolvedSource === 'pending_runtime_profile') return 'Backend resolving';
  return 'Backend no phrase profile';
}

export const RealtimeTimelinePanel = memo(function RealtimeTimelinePanel() {
  const { decks, masterDeck, masterTrackTitle, masterTrackArtist } = useDeckRealtimeStore(
    useShallow((state) => ({
      decks: state.decks,
      masterDeck: state.masterDeck,
      masterTrackTitle: state.masterTrackTitle,
      masterTrackArtist: state.masterTrackArtist,
    })),
  );
  const {
    resolvedPhraseMap,
    hydrationStatus,
    backendSongStructure,
    backendCurrentPhraseIndex,
    profileSource,
    resolvedSource,
    runtimeHasSavedConfig,
    runtimeHasRekordboxPhraseProfile,
  } = useWledControlStore(
    useShallow((state) => ({
      resolvedPhraseMap: state.resolvedPhraseMap,
      hydrationStatus: state.hydrationStatus,
      backendSongStructure: state.songStructure,
      backendCurrentPhraseIndex: state.currentPhraseIndex,
      profileSource: state.profileSource,
      resolvedSource: state.resolvedSource,
      runtimeHasSavedConfig: state.runtimeHasSavedConfig,
      runtimeHasRekordboxPhraseProfile: state.runtimeHasRekordboxPhraseProfile,
    })),
  );
  const deckTrackKeys = useMemo(
    () => decks.map((d) => `${normalizeKeyPart(d.title)}::${normalizeKeyPart(d.artist)}`),
    [decks],
  );
  const deckTrackKeysSig = deckTrackKeys.join('||');
  const effectiveMasterDeckIndex = useMemo(() => {
    if (masterDeck >= 0 && masterDeck < decks.length) {
      return masterDeck;
    }

    const masterTrackKey = `${normalizeKeyPart(masterTrackTitle)}::${normalizeKeyPart(masterTrackArtist)}`;
    if (masterTrackKey === '::') {
      return -1;
    }

    return deckTrackKeys.findIndex((trackKey) => trackKey === masterTrackKey);
  }, [masterDeck, decks.length, masterTrackTitle, masterTrackArtist, deckTrackKeys]);

  const [configsByDeck, setConfigsByDeck] = useState<Record<number, SongConfig | null>>({});

  useEffect(() => {
    const electron = window.electronAPI;
    if (!electron) return;
    let cancelled = false;
    const entries = deckTrackKeys.map((key, idx) => {
      if (!key || key === '::') return Promise.resolve<[number, SongConfig | null]>([idx, null]);
      const [titleKey, artistKey] = key.split('::');
      return electron.getSongConfig(titleKey ?? '', artistKey ?? '')
        .then((config): [number, SongConfig | null] => [idx, config ?? null])
        .catch((): [number, SongConfig | null] => [idx, null]);
    });
    void Promise.all(entries).then((results) => {
      if (cancelled) return;
      const next: Record<number, SongConfig | null> = {};
      for (const [idx, config] of results) {
        next[idx] = config;
      }
      setConfigsByDeck(next);
    });
    return () => { cancelled = true; };
  }, [deckTrackKeysSig, deckTrackKeys]);

  const perDeckSegments = useMemo(() => {
    const out: Record<number, { structure: SongStructureView; segments: SongSegment[] } | null> = {};
    decks.forEach((deck, idx) => {
      const config = configsByDeck[idx];
      if (!config || !config.segments.length) {
        out[idx] = null;
        return;
      }
      out[idx] = buildStructureFromSegments(config, deck.songStructure);
    });
    return out;
  }, [decks, configsByDeck]);

  const wledBackendReady = hydrationStatus === 'ready';

  const timelineModels = useMemo(() => {
    const backendAutomation = buildResolvedPhraseAutomationFromBackend(resolvedPhraseMap);
    const backendSourceLabel = getBackendSourceLabel(
      profileSource,
      resolvedSource,
      runtimeHasSavedConfig,
      runtimeHasRekordboxPhraseProfile,
    );

    return decks.map((deck, index): TimelineModel => {
      if (
        index === effectiveMasterDeckIndex
        && wledBackendReady
        && hasSongStructurePhrases(backendSongStructure)
      ) {
        return {
          songStructure: backendSongStructure,
          currentPhraseIndex: backendCurrentPhraseIndex,
          sourceLabel: backendSourceLabel,
          ...backendAutomation,
        };
      }

      const override = perDeckSegments[index];
      if (override) {
        const absoluteBeat = deck.beatIndex;
        const idx = absoluteBeat != null
          ? override.segments.findIndex(
              (seg) => absoluteBeat >= seg.startBeat && absoluteBeat <= seg.endBeat,
            )
          : -1;
        return {
          songStructure: override.structure,
          currentPhraseIndex: idx === -1 ? null : idx,
          sourceLabel: 'Preview saved config',
          ...buildSegmentAutomation(override.segments),
        };
      }

      if (hasSongStructurePhrases(deck.songStructure)) {
        return {
          ...EMPTY_RESOLVED_PHRASE_AUTOMATION,
          songStructure: deck.songStructure,
          currentPhraseIndex: deck.currentPhraseIndex,
          sourceLabel: 'Preview Rekordbox',
        };
      }

      return EMPTY_TIMELINE_MODEL;
    });
  }, [
    backendCurrentPhraseIndex,
    backendSongStructure,
    decks,
    effectiveMasterDeckIndex,
    perDeckSegments,
    profileSource,
    resolvedPhraseMap,
    resolvedSource,
    runtimeHasRekordboxPhraseProfile,
    runtimeHasSavedConfig,
    wledBackendReady,
  ]);

  const displayDecks = useMemo(() => decks.map((deck, index) => {
    const model = timelineModels[index];
    if (!model) return deck;
    if (deck.songStructure === model.songStructure && deck.currentPhraseIndex === model.currentPhraseIndex) return deck;
    return {
      ...deck,
      songStructure: model.songStructure,
      currentPhraseIndex: model.currentPhraseIndex,
    };
  }), [decks, timelineModels]);

  const phrasePatternByDeckIndex = useMemo(() => {
    const out: Record<number, Record<number, PatternId>> = {};
    timelineModels.forEach((model, index) => {
      out[index] = model.patternByPhraseIndex;
    });
    return out;
  }, [timelineModels]);

  const phraseConfigByDeckIndex = useMemo(() => {
    const out: Record<number, Record<number, PhrasePatternHoverConfig>> = {};
    timelineModels.forEach((model, index) => {
      out[index] = model.configByPhraseIndex;
    });
    return out;
  }, [timelineModels]);

  const phraseSourceLabelByDeckIndex = useMemo(() => {
    const out: Record<number, string> = {};
    timelineModels.forEach((model, index) => {
      out[index] = model.sourceLabel;
    });
    return out;
  }, [timelineModels]);

  return (
    <>
      <LedStripPreview />

      <div className="min-w-0 rounded-2xl border border-border/70 bg-card/80 p-4 shadow-[0_8px_30px_rgba(0,0,0,0.2)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm uppercase tracking-[0.2em] text-muted-foreground sm:tracking-[0.3em]">
            Decks
          </h2>
        </div>
        <DeckGrid
          decks={displayDecks}
          masterDeck={effectiveMasterDeckIndex >= 0 ? effectiveMasterDeckIndex : masterDeck}
          fullWidthRows
          phrasePatternByDeckIndex={phrasePatternByDeckIndex}
          phraseConfigByDeckIndex={phraseConfigByDeckIndex}
          phraseSourceLabelByDeckIndex={phraseSourceLabelByDeckIndex}
        />
      </div>
    </>
  );
});
