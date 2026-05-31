import osc from 'osc';
import { StateCache } from './stateCache';
import {
  notifyDeckSongStructureChanged,
  notifyDeckTrackArtistChanged,
  notifyDeckTrackTitleChanged,
  notifyMasterDeckChanged,
  notifySongStructureChanged,
  notifyTrackArtistChanged,
  notifyTrackTitleChanged,
} from './songRuntime';

const OSC_PORT = 4460;
const DECK_TRACK_TITLE_RE = /^\/track\/(\d+)\/title$/;
const DECK_TRACK_ARTIST_RE = /^\/track\/(\d+)\/artist$/;
const DECK_SONG_STRUCTURE_RE = /^\/song_structure\/(\d+)\/json$/;

let udpPort: InstanceType<typeof osc.UDPPort> | null = null;

export function startOsc(
  stateCache: StateCache,
  broadcast: (data: { address: string; value: unknown }) => void,
): void {
  udpPort = new osc.UDPPort({
    localAddress: '127.0.0.1',
    localPort: OSC_PORT,
    metadata: true,
  });

  udpPort.on('message', (oscMsg: { address: string; args: Array<{ value: unknown }> }) => {
    const address = oscMsg.address;
    const value = oscMsg.args.length > 0 ? oscMsg.args[0].value : null;

    stateCache.set(address, value);
    broadcast({ address, value });

    if (address === '/master/deck_index') {
      const deckIndex = Number(value);
      notifyMasterDeckChanged(
        Number.isFinite(deckIndex) && deckIndex >= 0 ? Math.floor(deckIndex) : null,
      );
    } else if (address === '/track/master/title') {
      notifyTrackTitleChanged(typeof value === 'string' ? value : '');
    } else if (address === '/track/master/artist') {
      notifyTrackArtistChanged(typeof value === 'string' ? value : '');
    } else if (address === '/song_structure/master/json') {
      notifySongStructureChanged(typeof value === 'string' ? value : null);
    } else {
      const deckTitleMatch = DECK_TRACK_TITLE_RE.exec(address);
      if (deckTitleMatch) {
        notifyDeckTrackTitleChanged(deckTitleMatch[1], typeof value === 'string' ? value : '');
        return;
      }

      const deckArtistMatch = DECK_TRACK_ARTIST_RE.exec(address);
      if (deckArtistMatch) {
        notifyDeckTrackArtistChanged(deckArtistMatch[1], typeof value === 'string' ? value : '');
        return;
      }

      const deckStructureMatch = DECK_SONG_STRUCTURE_RE.exec(address);
      if (deckStructureMatch) {
        notifyDeckSongStructureChanged(deckStructureMatch[1], typeof value === 'string' ? value : null);
      }
    }
  });

  udpPort.on('ready', () => {
    // ready
  });

  udpPort.on('error', (err: Error) => {
    console.error('[bridge] OSC error:', err);
  });

  udpPort.open();
}

export function stopOsc(): void {
  if (udpPort) {
    try {
      udpPort.close();
    } catch {
      // ignore close errors
    }
    udpPort = null;
  }

}
