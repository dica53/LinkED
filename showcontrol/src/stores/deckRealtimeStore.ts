import { create } from 'zustand';
import {
  matchBeatgridFirstBeat,
  matchDeckTelemetry,
  matchMasterTelemetry,
  matchPhrase,
  matchSongStructure,
  parseDeckToken,
} from '@/realtime/oscAddresses';
import { debugLog, infoLog, warnLog } from '@/lib/debugLog';

const NUM_DECKS = 4;

export interface WaveformData {
  r: number[];
  g: number[];
  b: number[];
  h: number[];
}

export interface SongStructurePhrase {
  index: number;
  start_beat: number;
  label: string;
  has_fill: boolean;
  fill_start: number;
}

export interface SongStructureView {
  mood: string;
  bank: string;
  end_beat: number;
  phrases: SongStructurePhrase[];
}

export interface DeckState {
  beat: number;
  beatIndex: number | null;
  bpm: number;
  time: number;
  duration: number;
  waveform: WaveformData | null;
  title: string;
  artist: string;
  currentPhraseIndex: number | null;
  currentPhraseLabel: string;
  songStructure: SongStructureView | null;
  /**
   * Bar position (1-4) of the very first beat in the loaded Rekordbox
   * beatgrid. Surfaced from Rust at track-load time so the renderer can
   * compute the bar offset of a track without waiting for playback.
   * null until the beatgrid has been parsed; -1 means "no beatgrid".
   */
  beatgridFirstBeatNumber: number | null;
  lastUpdate: number;
}

interface DeckRealtimeState {
  masterDeck: number;
  authoritativeMasterDeck: boolean;
  masterTrackTitle: string;
  masterTrackArtist: string;
  decks: DeckState[];
  applyOscMessage: (address: string, value: unknown) => void;
  /** Reset all deck state to defaults. Call on WebSocket disconnect. */
  reset: () => void;
}

function createInitialDeckState(): DeckState {
  return {
    beat: 0,
    beatIndex: null,
    bpm: 0,
    time: 0,
    duration: 0,
    waveform: null,
    title: '',
    artist: '',
    currentPhraseIndex: null,
    currentPhraseLabel: '',
    songStructure: null,
    beatgridFirstBeatNumber: null,
    lastUpdate: 0,
  };
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((v): v is number => typeof v === 'number');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isWaveformData(value: unknown): value is WaveformData {
  if (!isRecord(value)) return false;
  return isNumberArray(value.r) && isNumberArray(value.g) && isNumberArray(value.b) && isNumberArray(value.h);
}

function parseSongStructure(value: unknown): SongStructureView | null {
  let structure: unknown = value;
  if (typeof value === 'string') {
    try {
      structure = JSON.parse(value);
    } catch {
      return null;
    }
  }

  if (!isRecord(structure)) return null;
  if (typeof structure.mood !== 'string' || typeof structure.bank !== 'string' || typeof structure.end_beat !== 'number') {
    return null;
  }
  if (!Array.isArray(structure.phrases)) return null;

  return {
    mood: structure.mood,
    bank: structure.bank,
    end_beat: structure.end_beat,
    phrases: structure.phrases as SongStructurePhrase[],
  };
}

// Buffer for master-addressed messages that arrive before /master/deck_index.
// Once masterDeck is resolved, buffered messages are replayed and the buffer
// is cleared.  This prevents song structure / phrase data from being silently
// dropped due to the masterDeck → NaN race condition.
const pendingMasterMessages: Array<{ address: string; value: unknown }> = [];
const MAX_PENDING_MASTER_MESSAGES = 32;

export const useDeckRealtimeStore = create<DeckRealtimeState>((set) => ({
  masterDeck: -1,
  authoritativeMasterDeck: false,
  masterTrackTitle: '',
  masterTrackArtist: '',
  decks: Array.from({ length: NUM_DECKS }, createInitialDeckState),

  reset: () => {
    // Also clear the module-level pending message buffer so stale messages from
    // a previous connection are not replayed into a fresh session.
    pendingMasterMessages.length = 0;
    set({
      masterDeck: -1,
      authoritativeMasterDeck: false,
      masterTrackTitle: '',
      masterTrackArtist: '',
      decks: Array.from({ length: NUM_DECKS }, createInitialDeckState),
    });
  },

  // TODO(perf): applyOscMessage is called on every incoming OSC-over-WebSocket message.
  // The inner set() is only invoked when didUpdate is true (change-detection guards prevent
  // spurious renders), but beat/time messages still arrive many times per second per deck.
  // If profiling shows render pressure, consider coalescing messages per animation frame
  // before calling set() once per frame. Do not add batching without auditing all consumers.
  applyOscMessage: (address, value) => {
    set((prev) => {
      let didUpdate = false;
      let masterDeck = prev.masterDeck;
      let authoritativeMasterDeck = prev.authoritativeMasterDeck;
      let masterTrackTitle = prev.masterTrackTitle;
      let masterTrackArtist = prev.masterTrackArtist;
      const decks = [...prev.decks];

      if (address === '/master/deck_index') {
        const parsed = Number(value);
        const nextMaster = Number.isFinite(parsed) && parsed >= 0 && parsed < NUM_DECKS
          ? parsed
          : -1;
        if (masterDeck !== nextMaster || !authoritativeMasterDeck) {
          infoLog('renderer:deck-store', 'Updated master deck index', {
            previousMasterDeck: masterDeck,
            nextMasterDeck: nextMaster,
            authoritativeBefore: authoritativeMasterDeck,
          });
          masterDeck = nextMaster;
          authoritativeMasterDeck = true;
          didUpdate = true;
        }
      }

      const updateDeck = (deckIndex: number, updater: (deck: DeckState) => boolean): boolean => {
        if (deckIndex < 0 || deckIndex >= NUM_DECKS) return false;
        const current = prev.decks[deckIndex];
        if (!current) return false;
        const next = { ...current, lastUpdate: Date.now() };
        const updated = updater(next);
        if (!updated) return false;
        decks[deckIndex] = next;
        return true;
      };

      const clearDeckPhraseData = (deck: DeckState): void => {
        deck.songStructure = null;
        deck.currentPhraseIndex = null;
        deck.currentPhraseLabel = '';
      };

      const applyDeckTelemetry = (deckIndex: number, type: string, subtype: string | undefined): boolean =>
        updateDeck(deckIndex, (deck) => {
          switch (type) {
            case 'beat':
              if (typeof value !== 'number') return false;
              if (subtype === 'index') {
                const nextBeatIndex = Number.isFinite(value) && value >= 1 ? Math.floor(value) : null;
                if (deck.beatIndex === nextBeatIndex) return false;
                deck.beatIndex = nextBeatIndex;
                return true;
              }
              if (subtype && subtype !== 'div1' && subtype !== 'div2' && subtype !== 'div4') {
                return false;
              }
              if (deck.beat === value) return false;
              deck.beat = value;
              return true;
            case 'time':
              if (typeof value !== 'number') return false;
              if (deck.time === value) return false;
              deck.time = value;
              return true;
            case 'bpm':
              if (subtype && subtype !== 'current') return false;
              if (typeof value !== 'number') return false;
              if (deck.bpm === value) return false;
              deck.bpm = value;
              return true;
            case 'waveform':
              if (typeof value !== 'string') return false;
              try {
                const parsed: unknown = JSON.parse(value);
                if (!isWaveformData(parsed)) return false;
                deck.waveform = parsed;
                return true;
              } catch {
                return false;
              }
            case 'duration':
              if (typeof value !== 'number') return false;
              if (deck.duration === value) return false;
              deck.duration = value;
              return true;
            case 'track':
              if (typeof value !== 'string') return false;
                if (subtype === 'title') {
                  if (deck.title === value) return false;
                  deck.title = value;
                  if (value.trim() === '') {
                    warnLog('renderer:deck-store', 'Clearing deck phrase data because track title is empty', {
                      address,
                      deckIndex,
                    });
                    clearDeckPhraseData(deck);
                  }
                  return true;
                }
                if (subtype === 'artist') {
                  if (deck.artist === value) return false;
                  deck.artist = value;
                  return true;
                }
              return false;
            default:
              return false;
          }
        });

      const deckTelemetryMatch = matchDeckTelemetry(address);
      if (deckTelemetryMatch) {
        if (applyDeckTelemetry(deckTelemetryMatch.deckIndex, deckTelemetryMatch.type, deckTelemetryMatch.subtype)) {
          didUpdate = true;
        }
      }

      const masterMatch = matchMasterTelemetry(address);
      if (masterMatch) {
        if (masterMatch.type === 'track' && typeof value === 'string') {
          if (masterMatch.subtype === 'title') {
            if (masterTrackTitle !== value) {
              masterTrackTitle = value;
              didUpdate = true;
            }
          } else if (masterMatch.subtype === 'artist') {
            if (masterTrackArtist !== value) {
              masterTrackArtist = value;
              didUpdate = true;
            }
          }

        }
      }

      // Helper: apply a song structure message to a resolved deck index.
      const applySongStructure = (deckIndex: number, val: unknown): void => {
        if (!Number.isFinite(deckIndex)) return;
        const structure = parseSongStructure(val);
        debugLog('renderer:deck-store', 'Applying song structure to deck', {
          deckIndex,
          hasStructure: Boolean(structure),
          phraseCount: structure?.phrases.length ?? 0,
          mood: structure?.mood ?? null,
          bank: structure?.bank ?? null,
        });
        if (
          updateDeck(deckIndex, (deck) => {
            deck.songStructure = structure;
            if (!structure) {
              deck.currentPhraseIndex = null;
              deck.currentPhraseLabel = '';
            }
            return true;
          })
        ) {
          didUpdate = true;
        }
      };

      // Helper: apply a phrase message to a resolved deck index.
      const applyPhrase = (deckIndex: number, field: 'index' | 'label', val: unknown): void => {
        if (!Number.isFinite(deckIndex)) return;
        if (
          updateDeck(deckIndex, (deck) => {
            if (field === 'index') {
              const phraseIndex = Number(val);
              const nextPhraseIndex = Number.isFinite(phraseIndex) && phraseIndex >= 0 ? phraseIndex : null;
              if (deck.currentPhraseIndex === nextPhraseIndex) return false;
              debugLog('renderer:deck-store', 'Applying phrase index to deck', {
                deckIndex,
                previousPhraseIndex: deck.currentPhraseIndex,
                nextPhraseIndex,
              });
              deck.currentPhraseIndex = nextPhraseIndex;
            } else {
              const nextLabel = String(val ?? '');
              if (deck.currentPhraseLabel === nextLabel) return false;
              debugLog('renderer:deck-store', 'Applying phrase label to deck', {
                deckIndex,
                previousPhraseLabel: deck.currentPhraseLabel,
                nextPhraseLabel: nextLabel,
              });
              deck.currentPhraseLabel = nextLabel;
            }
            return true;
          })
        ) {
          didUpdate = true;
        }
      };

      const songStructureMatch = matchSongStructure(address);
      if (songStructureMatch) {
        const deckIndex = parseDeckToken(songStructureMatch.deckToken, masterDeck);
        if (Number.isFinite(deckIndex)) {
          applySongStructure(deckIndex, value);
        } else if (songStructureMatch.deckToken === 'master' && masterDeck < 0) {
          // masterDeck not yet known — buffer for replay
          warnLog('renderer:deck-store', 'Buffering master song structure until master deck is known', {
            address,
            bufferedCount: pendingMasterMessages.length + 1,
          });
          pendingMasterMessages.push({ address, value });
          if (pendingMasterMessages.length > MAX_PENDING_MASTER_MESSAGES) {
            pendingMasterMessages.shift();
          }
        }
      }

      const beatgridFirstBeatMatch = matchBeatgridFirstBeat(address);
      if (beatgridFirstBeatMatch) {
        const deckIndex = parseDeckToken(beatgridFirstBeatMatch.deckToken, masterDeck);
        const parsed = Number(value);
        if (Number.isFinite(deckIndex) && Number.isFinite(parsed)) {
          if (
            updateDeck(deckIndex, (deck) => {
              const next = parsed >= 1 && parsed <= 4 ? Math.floor(parsed) : null;
              if (deck.beatgridFirstBeatNumber === next) return false;
              deck.beatgridFirstBeatNumber = next;
              return true;
            })
          ) {
            didUpdate = true;
          }
        } else if (beatgridFirstBeatMatch.deckToken === 'master' && masterDeck < 0) {
          pendingMasterMessages.push({ address, value });
          if (pendingMasterMessages.length > MAX_PENDING_MASTER_MESSAGES) {
            pendingMasterMessages.shift();
          }
        }
      }

      const phraseMatch = matchPhrase(address);
      if (phraseMatch) {
        const deckIndex = parseDeckToken(phraseMatch.deckToken, masterDeck);
        if (Number.isFinite(deckIndex)) {
          applyPhrase(deckIndex, phraseMatch.field, value);
        } else if (phraseMatch.deckToken === 'master' && masterDeck < 0) {
          // masterDeck not yet known — buffer for replay
          warnLog('renderer:deck-store', 'Buffering master phrase update until master deck is known', {
            address,
            bufferedCount: pendingMasterMessages.length + 1,
          });
          pendingMasterMessages.push({ address, value });
          if (pendingMasterMessages.length > MAX_PENDING_MASTER_MESSAGES) {
            pendingMasterMessages.shift();
          }
        }
      }

      // When masterDeck just became valid, replay any buffered master messages.
      if (masterDeck >= 0 && prev.masterDeck < 0 && pendingMasterMessages.length > 0) {
        infoLog('renderer:deck-store', 'Replaying buffered master messages', {
          resolvedMasterDeck: masterDeck,
          bufferedCount: pendingMasterMessages.length,
        });
        const buffered = pendingMasterMessages.splice(0);
        for (const msg of buffered) {
          const ssMatch = matchSongStructure(msg.address);
          if (ssMatch && ssMatch.deckToken === 'master') {
            applySongStructure(masterDeck, msg.value);
            continue;
          }
          const pMatch = matchPhrase(msg.address);
          if (pMatch && pMatch.deckToken === 'master') {
            applyPhrase(masterDeck, pMatch.field, msg.value);
            continue;
          }
          const fbnMatch = matchBeatgridFirstBeat(msg.address);
          if (fbnMatch && fbnMatch.deckToken === 'master') {
            const parsed = Number(msg.value);
            if (Number.isFinite(parsed)) {
              if (updateDeck(masterDeck, (deck) => {
                const next = parsed >= 1 && parsed <= 4 ? Math.floor(parsed) : null;
                if (deck.beatgridFirstBeatNumber === next) return false;
                deck.beatgridFirstBeatNumber = next;
                return true;
              })) {
                didUpdate = true;
              }
            }
          }
        }
      }

      if (!didUpdate) return prev;

      return {
        ...prev,
        masterDeck,
        authoritativeMasterDeck,
        masterTrackTitle,
        masterTrackArtist,
        decks,
      };
    });
  },
}));
