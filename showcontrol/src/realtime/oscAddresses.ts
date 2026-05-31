const NUM_DECKS = 4;

export type DeckTelemetryType = 'beat' | 'time' | 'bpm' | 'waveform' | 'duration' | 'track';

const DECK_TELEMETRY_RE = /^\/(beat|time|bpm|waveform|duration|track)\/(\d+)(?:\/(.+))?$/;
const MASTER_TELEMETRY_RE = /^\/(beat|time|bpm|waveform|duration|track)\/master(?:\/(.+))?$/;
const SONG_STRUCTURE_RE = /^\/song_structure\/(master|\d+)\/json$/;
const PHRASE_RE = /^\/phrase\/(master|\d+)\/(index|label)$/;
const BEATGRID_FIRST_BEAT_RE = /^\/beatgrid\/(master|\d+)\/first_beat_number$/;

function parseDeckIndex(token: string): number {
  const idx = Number.parseInt(token, 10);
  if (!Number.isFinite(idx) || idx < 0 || idx >= NUM_DECKS) {
    return Number.NaN;
  }
  return idx;
}

export function getMasterDeckIndex(masterDeck: number): number {
  return masterDeck >= 0 && masterDeck < NUM_DECKS ? masterDeck : Number.NaN;
}

export function matchMasterTelemetry(address: string): {
  type: DeckTelemetryType;
  subtype?: string;
} | null {
  const match = address.match(MASTER_TELEMETRY_RE);
  if (!match) return null;
  const [, type, subtype] = match;
  if (!type) return null;
  return subtype
    ? { type: type as DeckTelemetryType, subtype }
    : { type: type as DeckTelemetryType };
}

export function matchDeckTelemetry(address: string): {
  type: DeckTelemetryType;
  deckIndex: number;
  subtype?: string;
} | null {
  const match = address.match(DECK_TELEMETRY_RE);
  if (!match) return null;
  const [, type, token, subtype] = match;
  if (!type || !token) return null;
  const deckIndex = parseDeckIndex(token);
  if (!Number.isFinite(deckIndex)) return null;
  return subtype
    ? { type: type as DeckTelemetryType, deckIndex, subtype }
    : { type: type as DeckTelemetryType, deckIndex };
}

export function parseDeckToken(token: string, masterDeck: number): number {
  if (token === 'master') return getMasterDeckIndex(masterDeck);
  return parseDeckIndex(token);
}

export function matchSongStructure(address: string): { deckToken: string } | null {
  const match = address.match(SONG_STRUCTURE_RE);
  if (!match) return null;
  const [, deckToken] = match;
  if (!deckToken) return null;
  return { deckToken };
}

export function matchPhrase(address: string): {
  deckToken: string;
  field: 'index' | 'label';
} | null {
  const match = address.match(PHRASE_RE);
  if (!match) return null;
  const [, deckToken, field] = match;
  if (!deckToken || !field) return null;
  return { deckToken, field: field as 'index' | 'label' };
}

export function matchBeatgridFirstBeat(address: string): { deckToken: string } | null {
  const match = address.match(BEATGRID_FIRST_BEAT_RE);
  if (!match) return null;
  const [, deckToken] = match;
  if (!deckToken) return null;
  return { deckToken };
}

export function isMasterBeatOrTime(address: string): boolean {
  return address === '/beat/master' || address === '/time/master';
}
