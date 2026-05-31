import { memo } from 'react';
import { Deck } from './Deck';
import { cn } from '@/lib/utils';
import type { DeckState } from '../types';
import type { PatternId } from '@/stores/wledControlStore';
import type { PhrasePatternHoverConfig } from './Deck';

interface DeckGridProps {
  decks: DeckState[];
  masterDeck: number;
  fullWidthRows?: boolean;
  phrasePatternByDeckIndex?: Record<number, Record<number, PatternId>>;
  phraseConfigByDeckIndex?: Record<number, Record<number, PhrasePatternHoverConfig>>;
  phraseSourceLabelByDeckIndex?: Record<number, string>;
  masterPhrasePatternByPhraseIndex?: Record<number, PatternId>;
  masterPhraseConfigByPhraseIndex?: Record<number, PhrasePatternHoverConfig>;
  phraseSessionDisabled?: boolean;
  phraseSessionDisabledReason?: string | undefined;
}

function DeckGridComponent({
  decks,
  masterDeck,
  fullWidthRows = false,
  phrasePatternByDeckIndex,
  phraseConfigByDeckIndex,
  phraseSourceLabelByDeckIndex,
  masterPhrasePatternByPhraseIndex,
  masterPhraseConfigByPhraseIndex,
  phraseSessionDisabled = false,
  phraseSessionDisabledReason,
}: DeckGridProps) {
  return (
    <div className={cn('grid gap-5 flex-1', fullWidthRows ? 'grid-cols-1' : 'grid-cols-2 max-lg:grid-cols-1')}>
      {decks.map((deck, index) => {
        const phrasePatternByPhraseIndex = phrasePatternByDeckIndex?.[index]
          ?? (index === masterDeck ? masterPhrasePatternByPhraseIndex : undefined);
        const phraseConfigByPhraseIndex = phraseConfigByDeckIndex?.[index]
          ?? (index === masterDeck ? masterPhraseConfigByPhraseIndex : undefined);

        return (
          <Deck
            key={index}
            deckNum={index}
            deck={deck}
            isMaster={index === masterDeck}
            fullWidth={fullWidthRows}
            {...(phrasePatternByPhraseIndex ? { phrasePatternByPhraseIndex } : {})}
            {...(phraseConfigByPhraseIndex ? { phraseConfigByPhraseIndex } : {})}
            {...(phraseSourceLabelByDeckIndex?.[index] ? { phraseSourceLabel: phraseSourceLabelByDeckIndex[index] } : {})}
            phraseSessionDisabled={phraseSessionDisabled}
            phraseSessionDisabledReason={phraseSessionDisabledReason}
          />
        );
      })}
    </div>
  );
}

export const DeckGrid = memo(DeckGridComponent);
