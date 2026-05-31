import { memo } from 'react';
import { Link } from 'react-router-dom';
import { SquareArrowOutUpRight } from 'lucide-react';
import { TrackMetaCard } from '@/components/realtime/TrackDataCards';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { PatternId } from '@/stores/wledControlStore';
import type { SongEditorLaunchTrack } from '@/pages/songs/hooks/useSongEditorSync';
import type { DeckState } from '../types';
import { Waveform } from './Waveform';
import { PhraseTimeline } from './PhraseTimeline';
import type { PhrasePatternHoverConfig } from './PhraseTimeline';

export type { PhrasePatternHoverConfig };

interface DeckProps {
  deckNum: number;
  deck: DeckState;
  isMaster: boolean;
  fullWidth?: boolean;
  phrasePatternByPhraseIndex?: Record<number, PatternId>;
  phraseConfigByPhraseIndex?: Record<number, PhrasePatternHoverConfig>;
  phraseSourceLabel?: string | undefined;
  phraseSessionDisabled?: boolean;
  phraseSessionDisabledReason?: string | undefined;
}

function DeckComponent({
  deckNum,
  deck,
  isMaster,
  fullWidth = false,
  phrasePatternByPhraseIndex,
  phraseConfigByPhraseIndex,
  phraseSourceLabel,
  phraseSessionDisabled = false,
  phraseSessionDisabledReason,
}: DeckProps) {
  const isActive = Date.now() - deck.lastUpdate < 1000;
  const canOpenSongEditor = deck.title.trim().length > 0;
  const songEditorState = {
    songEditorTrack: {
      title: deck.title,
      artist: deck.artist,
      bpm: deck.bpm,
      beatIndex: deck.beatIndex,
      beatPhase: deck.beat,
      timeSec: deck.time,
      songStructure: deck.songStructure,
    },
  } satisfies { songEditorTrack: SongEditorLaunchTrack };

  return (
    <Card
      className={cn(
        'flex flex-col gap-4 p-5 transition-all duration-200',
        fullWidth && 'w-full',
        isActive && 'border-primary/30',
        isMaster && 'border-primary ring-1 ring-primary/20 shadow-[0_0_40px_-10px_oklch(0.75_0.18_195_/_0.4)]',
        !isActive && 'opacity-35'
      )}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div
            className={cn(
              'font-mono text-sm font-bold w-7 h-7 flex items-center justify-center rounded-md border',
              isMaster
                ? 'bg-primary border-primary text-primary-foreground'
                : 'bg-muted border-border text-muted-foreground'
            )}
          >
            {deckNum + 1}
          </div>
          {isMaster && (
            <div className="font-mono text-[0.6rem] font-bold px-2 py-1 bg-primary/15 border border-primary text-primary rounded tracking-wider">
              MASTER
            </div>
          )}
        </div>
        {canOpenSongEditor ? (
          <Link
            to="/songs"
            state={songEditorState}
            aria-label={`Open ${deck.title} in Segment Editor`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary transition-colors hover:bg-primary/20"
          >
            <SquareArrowOutUpRight className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border/60 text-muted-foreground/50">
            <SquareArrowOutUpRight className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      <TrackMetaCard
        title={deck.title}
        artist={deck.artist}
        bpm={deck.bpm}
        time={deck.time}
        duration={deck.duration}
        isActive={isActive}
      />

      <Waveform waveform={deck.waveform} time={deck.time} duration={deck.duration} />

      <PhraseTimeline
        songStructure={deck.songStructure}
        currentPhraseIndex={deck.currentPhraseIndex}
        beatIndex={deck.beatIndex}
        beat={deck.beat}
        time={deck.time}
        duration={deck.duration}
        phrasePatternByPhraseIndex={phrasePatternByPhraseIndex}
        phraseConfigByPhraseIndex={phraseConfigByPhraseIndex}
        phraseSourceLabel={phraseSourceLabel}
        phraseSessionDisabled={phraseSessionDisabled}
        phraseSessionDisabledReason={phraseSessionDisabledReason}
      />
    </Card>
  );
}

export const Deck = memo(DeckComponent);
