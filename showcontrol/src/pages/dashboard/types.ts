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
  lastUpdate: number;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface DashboardState {
  masterBpm: number;
  masterDeck: number;
  decks: DeckState[];
  connectionStatus: ConnectionStatus;
}

export interface OscMessage {
  address: string;
  value: number | string;
}
