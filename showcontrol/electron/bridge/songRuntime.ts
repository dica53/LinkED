import {
  type Segment,
  type SongConfig,
  getSongConfig,
  normalizeKeyPart,
} from '../db/songConfigStore';
import { sendSongRuntimeProfile } from './wledBridge';

interface DeckTrackState {
  title: string;
  artist: string;
}

interface SongStructurePhrase {
  index: number;
  start_beat: number;
  label: string;
}

interface SongStructurePayload {
  mood?: string;
  bank?: string;
  end_beat?: number;
  phrases?: SongStructurePhrase[];
}

interface SongStructureCandidate {
  structure: SongStructurePayload;
  receivedAt: number;
  trackAtReceipt: DeckTrackState;
  signature: string;
}

interface SongStructureSelectionTarget {
  titleKey: string;
  artistKey: string;
  displayTitle: string;
  displayArtist: string;
}

type RuntimeProfileSource = 'saved' | 'ephemeral' | 'none';
type RuntimeProfileMode = 'auto' | 'manual' | 'songFollow';

interface DeckRuntimeState {
  track: DeckTrackState;
  songStructure: SongStructurePayload | null;
  songStructureCandidate: SongStructureCandidate | null;
}

interface RuntimeProfileResolution {
  mode: RuntimeProfileMode;
  has_saved_config: boolean;
  has_rekordbox_phrase_profile: boolean;
  phrase_profile_source: 'rekordbox' | 'none';
  profile_source: RuntimeProfileSource;
}

interface RuntimeProfileBuildOptions {
  requestId?: number;
  titleKey?: string;
  artistKey?: string;
  mode?: RuntimeProfileMode;
}

export interface RuntimeSegment {
  id: string;
  label: string;
  start_beat: number;
  end_beat: number;
  pattern_id: string;
  color: [number, number, number];
  speed: number;
  intensity: number;
  reverse: boolean;
  segment_size: number | null;
  spacer_size: number | null;
  travel_size: number | null;
  fade_type: 'sharp' | 'smooth' | null;
  decay_ms: number | null;
  min_brightness: number | null;
  max_brightness: number | null;
}

export interface SongRuntimeProfile {
  type: 'song_runtime_profile';
  request_id?: number;
  track_epoch: number;
  title_key: string;
  artist_key: string;
  display_title: string;
  display_artist: string;
  end_beat: number;
  bpm: number;
  source: RuntimeProfileSource;
  resolution: RuntimeProfileResolution;
  segments: RuntimeSegment[];
}

const DEFAULT_PATTERN = 'alternating';
const DEFAULT_COLOR: [number, number, number] = [255, 255, 255];
const DEFAULT_SPEED = 1;
const DEFAULT_INTENSITY = 1;

let trackEpoch = 0;
let trackState: DeckTrackState = { title: '', artist: '' };
let latestSongStructure: SongStructurePayload | null = null;
let latestSongStructureReceivedAt = 0;
let latestSongStructureCandidate: SongStructureCandidate | null = null;
let recentValidSongStructure: SongStructureCandidate | null = null;
let deckStates = new Map<string, DeckRuntimeState>();
let masterDeck: string | null = null;
let latestProfile: SongRuntimeProfile | null = null;
let followEnabled = false;
let lastDecisionLogSignature = '';
let lastStructureLogSignature = '';
let lastEmptyFallbackLogSignature = '';
let lastDeferredFallbackLogSignature = '';
let lastBackendDeferredFallbackLogSignature = '';
let lastSourceFactsTimeoutLogSignature = '';
let lastRecoveredStructureLogSignature = '';
let lastRejectedStructureLogSignature = '';
let lastSavedConfigMissLogSignature = '';
let lastTrackChangeAt = 0;
const lastDeckPredictedSourceLog = new Map<string, string>();
const pendingDeckPredictionTimers = new Map<string, NodeJS.Timeout>();
const DECK_PREDICTION_DEBOUNCE_MS = 150;

// OSC delivers `/track/master/title`, `/track/master/artist`, and `/song_structure/master/json`
// as separate messages. Resolving on every individual message races: if title arrives first,
// state is {new_title, old_artist}, lookup misses the saved config, and an ephemeral profile
// gets pushed — which the Rust side treats as "no saved profile" and disengages song-follow.
// Coalesce nearby updates so we resolve once, after the burst settles.
const RESOLVE_DEBOUNCE_MS = 100;
const SOURCE_FACTS_WAIT_TIMEOUT_MS = 10000;
const PRE_TRACK_STRUCTURE_GRACE_MS = 1500;
const STRUCTURE_CANDIDATE_MAX_AGE_MS = 5000;
let pendingResolveTimer: NodeJS.Timeout | null = null;
let inflightResolve: Promise<SongRuntimeProfile | null> = Promise.resolve(null);
let sourceFactsVersion = 0;
let sourceFactsWaiters = new Set<() => void>();

function scheduleResolve(): void {
  if (pendingResolveTimer) {
    clearTimeout(pendingResolveTimer);
  }

  pendingResolveTimer = setTimeout(() => {
    pendingResolveTimer = null;
    inflightResolve = inflightResolve.then(
      () => resolveAndPushCurrent(),
      () => resolveAndPushCurrent(),
    );
    inflightResolve.catch((err) => console.error('[bridge:songRuntime] resolve error:', err));
  }, RESOLVE_DEBOUNCE_MS);
}

async function predictDeckSource(deck: string): Promise<void> {
  const state = deckStates.get(deck);
  if (!state) return;
  const { title, artist } = state.track;
  if (!title) {
    const empty = 'empty';
    if (lastDeckPredictedSourceLog.get(deck) !== empty) {
      lastDeckPredictedSourceLog.set(deck, empty);
      console.info('[songRuntime] Deck predicted source (if it becomes master)', {
        deck,
        predictedSource: 'no_track',
        title: '',
        artist: '',
      });
    }
    return;
  }
  const titleKey = normalizeKeyPart(title);
  const artistKey = normalizeKeyPart(artist);
  const saved = await getSongConfig(titleKey, artistKey);
  const phraseCount = state.songStructure?.phrases?.length ?? 0;
  let predictedSource: 'saved_config' | 'rekordbox_phrases' | 'auto_manual_fallback';
  if (saved) {
    predictedSource = 'saved_config';
  } else if (phraseCount > 0) {
    predictedSource = 'rekordbox_phrases';
  } else {
    predictedSource = 'auto_manual_fallback';
  }
  const signature = `${titleKey}|${artistKey}|${predictedSource}|${phraseCount}`;
  if (lastDeckPredictedSourceLog.get(deck) === signature) return;
  lastDeckPredictedSourceLog.set(deck, signature);
  console.info('[songRuntime] Deck predicted source (if it becomes master)', {
    deck,
    predictedSource,
    title,
    artist,
    titleKey,
    artistKey,
    hasSavedConfig: Boolean(saved),
    phraseCount,
    isCurrentMaster: masterDeck === deck,
  });
}

function scheduleDeckSourcePrediction(deck: string): void {
  const existing = pendingDeckPredictionTimers.get(deck);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    pendingDeckPredictionTimers.delete(deck);
    predictDeckSource(deck).catch((err) => {
      console.error('[bridge:songRuntime] predict deck source error:', err);
    });
  }, DECK_PREDICTION_DEBOUNCE_MS);
  pendingDeckPredictionTimers.set(deck, timer);
}

function flushPendingResolve(): Promise<SongRuntimeProfile | null> {
  if (pendingResolveTimer) {
    clearTimeout(pendingResolveTimer);
    pendingResolveTimer = null;
  }
  inflightResolve = inflightResolve.then(() => resolveAndPushCurrent(), () => resolveAndPushCurrent());
  return inflightResolve;
}

function hasPhrases(structure: SongStructurePayload | null): structure is SongStructurePayload {
  return Boolean(structure && (structure.phrases?.length ?? 0) > 0);
}

function structureSignature(structure: SongStructurePayload): string {
  const phrases = structure.phrases ?? [];
  const first = phrases[0];
  const last = phrases[phrases.length - 1];
  return [
    structure.end_beat ?? 0,
    phrases.length,
    first?.index ?? '',
    first?.start_beat ?? '',
    first?.label ?? '',
    last?.index ?? '',
    last?.start_beat ?? '',
    last?.label ?? '',
  ].join('|');
}

function notifySourceFactsChanged(): void {
  sourceFactsVersion += 1;
  const waiters = sourceFactsWaiters;
  sourceFactsWaiters = new Set();
  for (const wake of waiters) wake();
}

function waitForSourceFactsChange(observedVersion: number, timeoutMs: number): Promise<'changed' | 'timeout'> {
  if (sourceFactsVersion !== observedVersion) return Promise.resolve('changed');
  if (timeoutMs <= 0) return Promise.resolve('timeout');

  return new Promise((resolve) => {
    let settled = false;
    let timeout: NodeJS.Timeout | null = null;

    const cleanup = () => {
      if (timeout) clearTimeout(timeout);
      sourceFactsWaiters.delete(wake);
    };
    const settle = (result: 'changed' | 'timeout') => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };
    const wake = () => settle('changed');

    sourceFactsWaiters.add(wake);
    timeout = setTimeout(() => settle('timeout'), timeoutMs);
  });
}

function getDeckRuntimeState(deck: string): DeckRuntimeState {
  const existing = deckStates.get(deck);
  if (existing) return existing;

  const created: DeckRuntimeState = {
    track: { title: '', artist: '' },
    songStructure: null,
    songStructureCandidate: null,
  };
  deckStates.set(deck, created);
  return created;
}

function makeSongStructureCandidate(
  structure: SongStructurePayload,
  receivedAt: number,
  trackAtReceipt: DeckTrackState,
): SongStructureCandidate {
  return {
    structure,
    receivedAt,
    trackAtReceipt: { ...trackAtReceipt },
    signature: structureSignature(structure),
  };
}

function refreshDeckSongStructureCandidate(state: DeckRuntimeState): void {
  state.songStructureCandidate = null;
  if (!state.track.title || !hasPhrases(state.songStructure)) return;

  state.songStructureCandidate = makeSongStructureCandidate(
    state.songStructure,
    Date.now(),
    state.track,
  );
}

function parseSongStructurePayload(payload: string | SongStructurePayload | null): {
  parsed: SongStructurePayload | null;
  parseError: boolean;
} {
  let parsed: SongStructurePayload | null = null;
  let parseError = false;
  if (payload && typeof payload === 'string') {
    try {
      parsed = JSON.parse(payload) as SongStructurePayload;
    } catch {
      parsed = null;
      parseError = true;
    }
  } else if (payload && typeof payload === 'object') {
    parsed = payload;
  }

  return { parsed, parseError };
}

function segmentToRuntime(segment: Segment): RuntimeSegment {
  return {
    id: segment.id,
    label: segment.label,
    start_beat: segment.startBeat,
    end_beat: segment.endBeat,
    pattern_id: segment.pattern.patternId,
    color: segment.pattern.color,
    speed: segment.pattern.speed,
    intensity: segment.pattern.intensity,
    reverse: segment.pattern.reverse ?? false,
    segment_size: segment.pattern.segmentSize ?? null,
    spacer_size: segment.pattern.spacerSize ?? null,
    travel_size: segment.pattern.travelSize ?? null,
    fade_type: segment.pattern.fadeType ?? null,
    decay_ms: segment.pattern.decayMs ?? null,
    min_brightness: segment.pattern.minBrightness ?? null,
    max_brightness: segment.pattern.maxBrightness ?? null,
  };
}

function buildResolution(
  profileSource: RuntimeProfileSource,
  mode: RuntimeProfileMode,
  hasSavedConfig: boolean,
  hasRekordboxPhraseProfile: boolean,
): RuntimeProfileResolution {
  return {
    mode,
    has_saved_config: hasSavedConfig,
    has_rekordbox_phrase_profile: hasRekordboxPhraseProfile,
    phrase_profile_source: hasRekordboxPhraseProfile ? 'rekordbox' : 'none',
    profile_source: profileSource,
  };
}

function buildEphemeralProfileFromStructure(
  displayTitle: string,
  displayArtist: string,
  structure: SongStructurePayload,
  options: RuntimeProfileBuildOptions = {},
): SongRuntimeProfile | null {
  const phrases = structure.phrases ?? [];
  if (phrases.length === 0) return null;

  const endBeat = structure.end_beat ?? 0;
  const sorted = [...phrases].sort((a, b) => a.start_beat - b.start_beat);
  const segments: RuntimeSegment[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const current = sorted[i];
    const next = sorted[i + 1];
    const start = Math.max(1, current.start_beat);
    const end = next ? Math.max(start, next.start_beat - 1) : Math.max(start, endBeat || start);
    segments.push({
      id: `ephemeral-${current.index}`,
      label: current.label || `Phrase ${current.index}`,
      start_beat: start,
      end_beat: end,
      pattern_id: DEFAULT_PATTERN,
      color: DEFAULT_COLOR,
      speed: DEFAULT_SPEED,
      intensity: DEFAULT_INTENSITY,
      reverse: false,
      segment_size: null,
      spacer_size: null,
      travel_size: null,
      fade_type: null,
      decay_ms: null,
      min_brightness: null,
      max_brightness: null,
    });
  }

  trackEpoch += 1;
  return {
    type: 'song_runtime_profile',
    ...(options.requestId !== undefined ? { request_id: options.requestId } : {}),
    track_epoch: trackEpoch,
    title_key: options.titleKey ?? normalizeKeyPart(displayTitle),
    artist_key: options.artistKey ?? normalizeKeyPart(displayArtist),
    display_title: displayTitle,
    display_artist: displayArtist,
    end_beat: endBeat,
    bpm: 0,
    source: 'ephemeral',
    resolution: buildResolution('ephemeral', options.mode ?? 'auto', false, true),
    segments,
  };
}

function buildEmptyProfile(
  displayTitle: string,
  displayArtist: string,
  options: RuntimeProfileBuildOptions = {},
): SongRuntimeProfile {
  trackEpoch += 1;
  return {
    type: 'song_runtime_profile',
    ...(options.requestId !== undefined ? { request_id: options.requestId } : {}),
    track_epoch: trackEpoch,
    title_key: options.titleKey ?? normalizeKeyPart(displayTitle),
    artist_key: options.artistKey ?? normalizeKeyPart(displayArtist),
    display_title: displayTitle,
    display_artist: displayArtist,
    end_beat: 0,
    bpm: 0,
    source: 'none',
    resolution: buildResolution('none', options.mode ?? 'auto', false, false),
    segments: [],
  };
}

function buildSavedProfile(
  config: SongConfig,
  displayTitle: string,
  displayArtist: string,
  fallbackEndBeat: number,
  hasRekordboxPhraseProfile: boolean,
  options: RuntimeProfileBuildOptions = {},
): SongRuntimeProfile {
  trackEpoch += 1;
  return {
    type: 'song_runtime_profile',
    ...(options.requestId !== undefined ? { request_id: options.requestId } : {}),
    track_epoch: trackEpoch,
    title_key: config.trackKey.titleNormalized,
    artist_key: config.trackKey.artistNormalized,
    display_title: displayTitle || config.displayTitle,
    display_artist: displayArtist || config.displayArtist,
    end_beat: config.endBeat || fallbackEndBeat,
    bpm: config.bpm,
    source: 'saved',
    resolution: buildResolution(
      'saved',
      options.mode ?? 'auto',
      true,
      hasRekordboxPhraseProfile,
    ),
    segments: [...config.segments]
      .sort((a, b) => a.startBeat - b.startBeat)
      .map(segmentToRuntime),
  };
}

function logSourceDecision(profile: SongRuntimeProfile): void {
  if (!profile.display_title) return;

  const sourceLabel = profile.source === 'saved'
    ? 'saved config'
    : profile.source === 'ephemeral' && profile.segments.length > 0
      ? 'auto random'
      : 'no phrase profile fallback';
  const signature = [
    profile.title_key,
    profile.artist_key,
    profile.source,
    profile.segments.length,
    profile.end_beat,
  ].join('|');

  if (signature === lastDecisionLogSignature) return;
  lastDecisionLogSignature = signature;

  console.info('[songRuntime] Master song source decision', {
    title: profile.display_title,
    artist: profile.display_artist,
    source: sourceLabel,
    segmentCount: profile.segments.length,
    phraseCount: latestSongStructure?.phrases?.length ?? 0,
    hasSongStructure: Boolean(latestSongStructure),
  });
}

function logSongStructureUpdate(
  status: 'valid' | 'empty' | 'invalid',
  parseError: boolean,
): void {
  const phraseCount = latestSongStructure?.phrases?.length ?? 0;
  const signature = [
    normalizeKeyPart(trackState.title),
    normalizeKeyPart(trackState.artist),
    status,
    parseError,
    phraseCount,
    latestSongStructure?.end_beat ?? '',
    latestSongStructure?.mood ?? '',
    latestSongStructure?.bank ?? '',
  ].join('|');

  if (signature === lastStructureLogSignature) return;
  lastStructureLogSignature = signature;

  const payload = {
    title: trackState.title,
    artist: trackState.artist,
    status,
    parseError,
    phraseCount,
    endBeat: latestSongStructure?.end_beat ?? null,
    mood: latestSongStructure?.mood ?? null,
    bank: latestSongStructure?.bank ?? null,
  };

  if (status === 'valid') {
    console.info('[songRuntime] Master song structure update', payload);
  } else {
    console.warn('[songRuntime] Master song structure unavailable', payload);
  }
}

function logEmptyFallbackDecision(
  title: string,
  artist: string,
  reason: string,
): void {
  const signature = [normalizeKeyPart(title), normalizeKeyPart(artist), reason].join('|');
  if (signature === lastEmptyFallbackLogSignature) return;
  lastEmptyFallbackLogSignature = signature;

  console.warn('[songRuntime] Empty auto-random profile fallback', {
    title,
    artist,
    reason,
    hasSongStructure: Boolean(latestSongStructure),
    phraseCount: latestSongStructure?.phrases?.length ?? 0,
    endBeat: latestSongStructure?.end_beat ?? null,
  });
}

function logSavedConfigMiss(
  title: string,
  artist: string,
  titleKey: string,
  artistKey: string,
  reason: string,
): void {
  const signature = [titleKey, artistKey, reason].join('|');
  if (signature === lastSavedConfigMissLogSignature) return;
  lastSavedConfigMissLogSignature = signature;

  console.info('[songRuntime] Saved song config lookup missed', {
    title,
    artist,
    titleKey,
    artistKey,
    reason,
    hasSongStructure: Boolean(latestSongStructure),
    phraseCount: latestSongStructure?.phrases?.length ?? 0,
    recentValidPhraseCount: recentValidSongStructure?.structure.phrases?.length ?? 0,
    recentValidAgeMs: recentValidSongStructure ? Date.now() - recentValidSongStructure.receivedAt : null,
  });
}

function logDeferredFallbackDecision(title: string, artist: string, reason: string, retryInMs: number): void {
  const signature = [normalizeKeyPart(title), normalizeKeyPart(artist), reason, retryInMs].join('|');
  if (signature === lastDeferredFallbackLogSignature) return;
  lastDeferredFallbackLogSignature = signature;

  console.info('[songRuntime] Deferring empty auto-random fallback', {
    title,
    artist,
    reason,
    retryInMs,
    msSinceTrackChange: Date.now() - lastTrackChangeAt,
    hasSongStructure: Boolean(latestSongStructure),
    phraseCount: latestSongStructure?.phrases?.length ?? 0,
    recentValidPhraseCount: recentValidSongStructure?.structure.phrases?.length ?? 0,
    recentValidAgeMs: recentValidSongStructure ? Date.now() - recentValidSongStructure.receivedAt : null,
  });
}

function logBackendDeferredFallbackDecision(
  title: string,
  artist: string,
  titleKey: string,
  artistKey: string,
  requestId: number | undefined,
  reason: string,
  retryInMs: number,
): void {
  const signature = [titleKey, artistKey, requestId ?? '', reason].join('|');
  if (signature === lastBackendDeferredFallbackLogSignature) return;
  lastBackendDeferredFallbackLogSignature = signature;

  console.info('[songRuntime] Deferring backend-key empty profile until source facts settle', {
    title,
    artist,
    requestedTitleKey: titleKey,
    requestedArtistKey: artistKey,
    requestId: requestId ?? null,
    reason,
    retryInMs,
    hasSongStructure: Boolean(latestSongStructure),
    phraseCount: latestSongStructure?.phrases?.length ?? 0,
    recentValidPhraseCount: recentValidSongStructure?.structure.phrases?.length ?? 0,
    recentValidAgeMs: recentValidSongStructure ? Date.now() - recentValidSongStructure.receivedAt : null,
    masterDeck,
  });
}

function logSourceFactsTimeout(
  title: string,
  artist: string,
  titleKey: string,
  artistKey: string,
  requestId: number | undefined,
): void {
  const signature = [titleKey, artistKey, requestId ?? '', SOURCE_FACTS_WAIT_TIMEOUT_MS].join('|');
  if (signature === lastSourceFactsTimeoutLogSignature) return;
  lastSourceFactsTimeoutLogSignature = signature;

  console.warn('[songRuntime] Timed out waiting for Rekordbox phrase structure', {
    title,
    artist,
    titleKey,
    artistKey,
    requestId: requestId ?? null,
    elapsedMs: SOURCE_FACTS_WAIT_TIMEOUT_MS,
    hasSongStructure: Boolean(latestSongStructure),
    phraseCount: latestSongStructure?.phrases?.length ?? 0,
    recentValidPhraseCount: recentValidSongStructure?.structure.phrases?.length ?? 0,
    recentValidAgeMs: recentValidSongStructure ? Date.now() - recentValidSongStructure.receivedAt : null,
  });
}

function logRejectedStructureCandidate(
  target: SongStructureSelectionTarget,
  candidate: SongStructureCandidate,
  reason: string,
): void {
  const signature = [target.titleKey, target.artistKey, candidate.signature, reason].join('|');
  if (signature === lastRejectedStructureLogSignature) return;
  lastRejectedStructureLogSignature = signature;

  console.info('[songRuntime] Rejecting stale song structure candidate', {
    title: target.displayTitle,
    artist: target.displayArtist,
    titleKey: target.titleKey,
    artistKey: target.artistKey,
    reason,
    candidateTrackAtReceipt: candidate.trackAtReceipt,
    candidateAgeMs: Date.now() - candidate.receivedAt,
    candidatePhraseCount: candidate.structure.phrases?.length ?? 0,
    candidateEndBeat: candidate.structure.end_beat ?? null,
  });
}

function candidateMatchesRequestedTrack(
  candidate: SongStructureCandidate,
  target: SongStructureSelectionTarget,
): boolean {
  const receiptTitleKey = normalizeKeyPart(candidate.trackAtReceipt.title);
  const receiptArtistKey = normalizeKeyPart(candidate.trackAtReceipt.artist);
  if (receiptTitleKey !== target.titleKey) return false;
  return !target.artistKey || !receiptArtistKey || receiptArtistKey === target.artistKey;
}

function selectDeckSongStructureForTrack(target: SongStructureSelectionTarget): SongStructurePayload | null {
  let best: { deck: string; candidate: SongStructureCandidate } | null = null;

  for (const [deck, state] of deckStates) {
    const candidate = state.songStructureCandidate;
    if (!candidate || !hasPhrases(candidate.structure)) continue;
    if (!candidateMatchesRequestedTrack(candidate, target)) continue;
    if (masterDeck !== null && deck === masterDeck) {
      best = { deck, candidate };
      break;
    }
    if (!best || candidate.receivedAt > best.candidate.receivedAt) {
      best = { deck, candidate };
    }
  }

  if (!best) return null;

  const signature = [`deck:${best.deck}`, target.titleKey, target.artistKey, best.candidate.signature].join('|');
  if (signature !== lastRecoveredStructureLogSignature) {
    lastRecoveredStructureLogSignature = signature;
    console.info('[songRuntime] Using deck song structure candidate', {
      deck: best.deck,
      title: target.displayTitle,
      artist: target.displayArtist,
      phraseCount: best.candidate.structure.phrases?.length ?? 0,
      endBeat: best.candidate.structure.end_beat ?? null,
      candidateAgeMs: Date.now() - best.candidate.receivedAt,
      candidateTrackAtReceipt: best.candidate.trackAtReceipt,
    });
  }

  return best.candidate.structure;
}

function selectSongStructureForTrack(target: SongStructureSelectionTarget): SongStructurePayload | null {
  if (hasPhrases(latestSongStructure) && latestSongStructureCandidate) {
    if (!candidateMatchesRequestedTrack(latestSongStructureCandidate, target)) {
      logRejectedStructureCandidate(target, latestSongStructureCandidate, 'latest structure receipt track does not match requested track');
    } else {
      return latestSongStructure;
    }
  }

  const deckStructure = selectDeckSongStructureForTrack(target);
  if (deckStructure) return deckStructure;

  const candidate = recentValidSongStructure;
  if (!candidate) return null;

  const now = Date.now();
  if (now - candidate.receivedAt > STRUCTURE_CANDIDATE_MAX_AGE_MS) return null;
  if (candidate.receivedAt < lastTrackChangeAt - PRE_TRACK_STRUCTURE_GRACE_MS) return null;

  if (!candidateMatchesRequestedTrack(candidate, target)) {
    logRejectedStructureCandidate(target, candidate, 'recent structure receipt track does not match requested track');
    return null;
  }

  const signature = [target.titleKey, target.artistKey, candidate.signature].join('|');
  if (signature !== lastRecoveredStructureLogSignature) {
    lastRecoveredStructureLogSignature = signature;
    console.info('[songRuntime] Using recent pre-track song structure candidate', {
      title: target.displayTitle,
      artist: target.displayArtist,
      phraseCount: candidate.structure.phrases?.length ?? 0,
      endBeat: candidate.structure.end_beat ?? null,
      candidateAgeMs: now - candidate.receivedAt,
      candidateTrackAtReceipt: candidate.trackAtReceipt,
    });
  }

  return candidate.structure;
}

function clearCurrentSongStructureForTrackChange(): void {
  latestSongStructure = null;
  latestSongStructureCandidate = null;
  latestSongStructureReceivedAt = Date.now();
}

function pushResolvedProfile(profile: SongRuntimeProfile): void {
  logSourceDecision(profile);
  sendSongRuntimeProfile(profile);
}

async function buildProfileCandidate(
  target: SongStructureSelectionTarget,
  options: RuntimeProfileBuildOptions,
  savedConfigMissReason: string,
): Promise<SongRuntimeProfile | null> {
  const selectedStructure = selectSongStructureForTrack(target);
  if (selectedStructure) {
    latestSongStructure = selectedStructure;
  }

  const saved = await getSongConfig(target.titleKey, target.artistKey);
  if (saved) {
    const endBeatFromStructure = selectedStructure?.end_beat ?? latestSongStructure?.end_beat ?? 0;
    return buildSavedProfile(
      saved,
      target.displayTitle || saved.displayTitle,
      target.displayArtist || saved.displayArtist,
      endBeatFromStructure,
      hasPhrases(selectedStructure),
      options,
    );
  }

  logSavedConfigMiss(
    target.displayTitle,
    target.displayArtist,
    target.titleKey,
    target.artistKey,
    savedConfigMissReason,
  );

  if (!selectedStructure) return null;

  return buildEphemeralProfileFromStructure(
    target.displayTitle,
    target.displayArtist,
    selectedStructure,
    options,
  );
}

async function resolveAndPushCurrent(): Promise<SongRuntimeProfile | null> {
  const startedAt = Date.now();
  let observedVersion = sourceFactsVersion;

  while (true) {
    const { title, artist } = trackState;

    if (!title) {
      latestProfile = buildEmptyProfile('', '');
      pushResolvedProfile(latestProfile);
      return latestProfile;
    }

    const titleKey = normalizeKeyPart(title);
    const artistKey = normalizeKeyPart(artist);
    const options: RuntimeProfileBuildOptions = {};
    const profile = await buildProfileCandidate(
      { titleKey, artistKey, displayTitle: title, displayArtist: artist },
      options,
      'current track metadata lookup',
    );
    if (profile) {
      latestProfile = profile;
      pushResolvedProfile(profile);
      return profile;
    }

    const elapsedMs = Date.now() - startedAt;
    const remainingMs = SOURCE_FACTS_WAIT_TIMEOUT_MS - elapsedMs;
    const emptyReason = latestSongStructure
      ? 'song structure received with zero phrases'
      : 'no song structure received yet';

    if (remainingMs <= 0) {
      logSourceFactsTimeout(title, artist, titleKey, artistKey, undefined);
      logEmptyFallbackDecision(title, artist, emptyReason);
      latestProfile = buildEmptyProfile(title, artist);
      pushResolvedProfile(latestProfile);
      return latestProfile;
    }

    logDeferredFallbackDecision(
      title,
      artist,
      `${emptyReason}; waiting for Rekordbox phrase structure`,
      remainingMs,
    );
    await waitForSourceFactsChange(observedVersion, remainingMs);
    observedVersion = sourceFactsVersion;
  }
}

export async function setFollowEnabled(enabled: boolean): Promise<SongRuntimeProfile | null> {
  if (followEnabled === enabled) return latestProfile;
  followEnabled = enabled;
  if (enabled) {
    return flushPendingResolve();
  }
  return latestProfile;
}

export function isFollowEnabled(): boolean {
  return followEnabled;
}

export function getLatestProfile(): SongRuntimeProfile | null {
  return latestProfile;
}

export function notifyTrackTitleChanged(title: string): void {
  const next = title.trim();
  if (trackState.title === next) return;
  trackState = { ...trackState, title: next };
  lastTrackChangeAt = Date.now();
  clearCurrentSongStructureForTrackChange();
  notifySourceFactsChanged();
  scheduleResolve();
}

export function notifyTrackArtistChanged(artist: string): void {
  const next = artist.trim();
  if (trackState.artist === next) return;
  trackState = { ...trackState, artist: next };
  lastTrackChangeAt = Date.now();
  clearCurrentSongStructureForTrackChange();
  notifySourceFactsChanged();
  scheduleResolve();
}

export function notifySongStructureChanged(payload: string | SongStructurePayload | null): void {
  const { parsed, parseError } = parseSongStructurePayload(payload);
  latestSongStructure = parsed;
  latestSongStructureReceivedAt = Date.now();
  latestSongStructureCandidate = null;
  const phraseCount = parsed?.phrases?.length ?? 0;
  if (parsed && phraseCount > 0) {
    latestSongStructureCandidate = makeSongStructureCandidate(
      parsed,
      latestSongStructureReceivedAt,
      trackState,
    );
    recentValidSongStructure = latestSongStructureCandidate;
  }
  logSongStructureUpdate(phraseCount > 0 ? 'valid' : parseError ? 'invalid' : 'empty', parseError);
  notifySourceFactsChanged();
  scheduleResolve();
}

export function notifyMasterDeckChanged(deck: number | string | null): void {
  const next = deck === null ? null : String(deck);
  if (masterDeck === next) return;
  masterDeck = next;
  notifySourceFactsChanged();
}

export function notifyDeckTrackTitleChanged(deck: string, title: string): void {
  const state = getDeckRuntimeState(deck);
  const next = title.trim();
  if (state.track.title === next) return;
  state.track = { ...state.track, title: next };
  if (!next) {
    state.songStructure = null;
    state.songStructureCandidate = null;
  } else {
    refreshDeckSongStructureCandidate(state);
  }
  notifySourceFactsChanged();
  scheduleDeckSourcePrediction(deck);
}

export function notifyDeckTrackArtistChanged(deck: string, artist: string): void {
  const state = getDeckRuntimeState(deck);
  const next = artist.trim();
  if (state.track.artist === next) return;
  state.track = { ...state.track, artist: next };
  refreshDeckSongStructureCandidate(state);
  notifySourceFactsChanged();
  scheduleDeckSourcePrediction(deck);
}

export function notifyDeckSongStructureChanged(
  deck: string,
  payload: string | SongStructurePayload | null,
): void {
  const state = getDeckRuntimeState(deck);
  const { parsed } = parseSongStructurePayload(payload);
  state.songStructure = parsed;
  refreshDeckSongStructureCandidate(state);

  notifySourceFactsChanged();
  scheduleDeckSourcePrediction(deck);
}

export function getCurrentTrackSnapshot(): { title: string; artist: string } {
  return { ...trackState };
}

export async function refreshCurrentConfig(): Promise<void> {
  await flushPendingResolve();
}

export async function resolveRuntimeProfileFromBackendKeys(
  titleKey: string,
  artistKey: string,
  requestId?: number,
  mode: RuntimeProfileMode = 'auto',
  allowEmptyFallback = true,
): Promise<SongRuntimeProfile | null> {
  if (!titleKey) return null;

  const startedAt = Date.now();
  let observedVersion = sourceFactsVersion;
  const options: RuntimeProfileBuildOptions = { requestId, titleKey, artistKey, mode };

  while (true) {
    const currentTitleKey = normalizeKeyPart(trackState.title);
    const currentArtistKey = normalizeKeyPart(trackState.artist);
    const backendKeysMatchCurrentTrack = currentTitleKey === titleKey && currentArtistKey === artistKey;
    const displayTitle = backendKeysMatchCurrentTrack && trackState.title ? trackState.title : titleKey;
    const displayArtist = backendKeysMatchCurrentTrack && trackState.artist ? trackState.artist : artistKey;
    const target = { titleKey, artistKey, displayTitle, displayArtist };

    const profile = await buildProfileCandidate(
      target,
      options,
      'backend requested current master keys',
    );
    if (profile) {
      latestProfile = profile;
      pushResolvedProfile(profile);
      return profile;
    }

    const elapsedMs = Date.now() - startedAt;
    const remainingMs = SOURCE_FACTS_WAIT_TIMEOUT_MS - elapsedMs;
    const emptyReason = latestSongStructure
      ? 'song structure received with zero phrases'
      : 'no song structure received yet';

    if (remainingMs <= 0) {
      if (!allowEmptyFallback) return null;

      logSourceFactsTimeout(displayTitle, displayArtist, titleKey, artistKey, requestId);
      logEmptyFallbackDecision(displayTitle, displayArtist, emptyReason);
      latestProfile = buildEmptyProfile(displayTitle, displayArtist, options);
      pushResolvedProfile(latestProfile);
      return latestProfile;
    }

    logBackendDeferredFallbackDecision(
      displayTitle,
      displayArtist,
      titleKey,
      artistKey,
      requestId,
      `${emptyReason}; waiting for Rekordbox phrase structure (currentTitleKey=${currentTitleKey}, currentArtistKey=${currentArtistKey})`,
      remainingMs,
    );

    await waitForSourceFactsChange(observedVersion, remainingMs);
    observedVersion = sourceFactsVersion;
  }
}
