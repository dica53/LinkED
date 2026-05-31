import { memo, useMemo, useState, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';
import type { PatternId } from '@/stores/wledControlStore';
import { WLED_PATTERN_OPTIONS } from '../../wled/patternMeta';
import type { SongStructureView } from '../types';

export interface PhrasePatternHoverConfig {
  id?: string;
  source?: string;
  start_beat?: number;
  end_beat?: number;
  pattern: PatternId;
  color?: [number, number, number];
  speed: number;
  intensity: number;
  reverse?: boolean;
  enabled: boolean;
  priority: number;
  off?: boolean;
  segment_size?: number | null;
  spacer_size?: number | null;
  travel_size?: number | null;
  fade_type?: 'sharp' | 'smooth' | null;
  decay_ms?: number | null;
  min_brightness?: number | null;
  max_brightness?: number | null;
}

interface PhraseTimelineProps {
  songStructure: SongStructureView | null;
  currentPhraseIndex: number | null;
  beatIndex: number | null;
  beat: number;
  time: number;
  duration: number;
  phrasePatternByPhraseIndex?: Record<number, PatternId> | undefined;
  phraseConfigByPhraseIndex?: Record<number, PhrasePatternHoverConfig> | undefined;
  phraseSourceLabel?: string | undefined;
  phraseSessionDisabled?: boolean;
  phraseSessionDisabledReason?: string | undefined;
}

const WLED_PATTERN_NAME_BY_ID: Record<PatternId, string> = WLED_PATTERN_OPTIONS.reduce(
  (acc, option) => {
    acc[option.id] = option.name;
    return acc;
  },
  {} as Record<PatternId, string>,
);

interface PhraseColorMeta {
  className: string;
  hex: string;
}

interface PhraseTooltipDetails {
  phraseLabel: string;
  patternType: string;
  patternColorHex: string | null;
  patternConfig: Record<string, unknown> | null;
}

interface PhraseTooltipState extends PhraseTooltipDetails {
  x: number;
  y: number;
}

const PHRASE_COLOR_META_BY_LABEL: Record<string, PhraseColorMeta> = {
  intro: { className: 'bg-blue-500/25 border-blue-500/50', hex: '#3B82F6' },
  verse: { className: 'bg-emerald-500/25 border-emerald-500/50', hex: '#10B981' },
  chorus: { className: 'bg-amber-500/25 border-amber-500/50', hex: '#F59E0B' },
  bridge: { className: 'bg-purple-500/25 border-purple-500/50', hex: '#A855F7' },
  outro: { className: 'bg-rose-500/25 border-rose-500/50', hex: '#F43F5E' },
  up: { className: 'bg-cyan-500/25 border-cyan-500/50', hex: '#06B6D4' },
  down: { className: 'bg-indigo-500/25 border-indigo-500/50', hex: '#6366F1' },
};

const DEFAULT_PHRASE_COLOR_META: PhraseColorMeta = {
  className: 'bg-muted/60 border-border',
  hex: '#94A3B8',
};

const getPhraseColorMeta = (label: string): PhraseColorMeta => {
  const normalizedLabel = label.trim().toLowerCase();
  return PHRASE_COLOR_META_BY_LABEL[normalizedLabel] ?? DEFAULT_PHRASE_COLOR_META;
};

const toHexColor = (color: [number, number, number]): string =>
  `#${color.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

export function isVisibleResolvedPhraseSource(source: string | undefined): boolean {
  return source === 'manual'
    || source === 'auto_override'
    || source === 'auto_override_empty'
    || source === 'auto_randomized'
    || source === 'auto_fallback_manual'
    || source === 'song_follow'
    || source === 'song_follow_gap'
    || source === 'saved_config';
}

function PhraseTimelineComponent({
  songStructure,
  currentPhraseIndex,
  beatIndex,
  beat,
  time,
  duration,
  phrasePatternByPhraseIndex,
  phraseConfigByPhraseIndex,
  phraseSourceLabel,
  phraseSessionDisabled = false,
  phraseSessionDisabledReason,
}: PhraseTimelineProps) {
  const [phraseTooltip, setPhraseTooltip] = useState<PhraseTooltipState | null>(null);

  const showPhraseTooltip = (
    event: PointerEvent<HTMLDivElement>,
    details: PhraseTooltipDetails,
  ) => {
    setPhraseTooltip({
      ...details,
      x: event.clientX,
      y: event.clientY,
    });
  };

  const phraseSegments = useMemo(() => {
    const phrases = Array.isArray(songStructure?.phrases) ? songStructure.phrases : [];
    const totalBeats = songStructure ? songStructure.end_beat + 1 : 0;
    if (!songStructure || phrases.length === 0 || totalBeats <= 0) {
      return [];
    }

    return phrases.map((phrase, idx) => {
      const next = phrases[idx + 1];
      const endBeat = next ? next.start_beat : totalBeats;
      const lengthBeats = Math.max(1, endBeat - phrase.start_beat);
      return {
        ...phrase,
        endBeat,
        widthPct: (lengthBeats / totalBeats) * 100,
      };
    });
  }, [songStructure]);

  const phraseProgressPct = useMemo(() => {
    if (phraseSegments.length === 0 || currentPhraseIndex == null) {
      return null;
    }

    let startPct = 0;
    for (const segment of phraseSegments) {
      if (segment.index === currentPhraseIndex) {
        return Math.max(0, Math.min(100, startPct));
      }
      startPct += segment.widthPct;
    }

    return null;
  }, [phraseSegments, currentPhraseIndex]);

  const timelineProgressPct = useMemo(() => {
    const totalBeats = songStructure ? Math.max(1, songStructure.end_beat + 1) : 0;
    if (totalBeats > 0 && beatIndex != null) {
      const beatPhase = Number.isFinite(beat) ? beat : 0;
      const beatFraction = beatPhase - Math.floor(beatPhase);
      const smoothedBeat = Math.max(1, Math.min(totalBeats, beatIndex + beatFraction));
      const byBeat = ((smoothedBeat - 1) / totalBeats) * 100;
      return Math.max(0, Math.min(100, byBeat));
    }

    if (phraseProgressPct != null) {
      return phraseProgressPct;
    }
    if (duration > 0 && Number.isFinite(time)) {
      const byTime = (time / duration) * 100;
      return Math.max(0, Math.min(100, byTime));
    }
    return 0;
  }, [phraseProgressPct, songStructure, beatIndex, beat, time, duration]);

  const timelineMarkerLeft = useMemo(() => {
    const clamped = Math.max(0, Math.min(100, timelineProgressPct));
    const markerWidthPx = 4;
    const edgeOffsetPx = (clamped / 100) * markerWidthPx;
    return `calc(${clamped}% - ${edgeOffsetPx}px)`;
  }, [timelineProgressPct]);

  return (
    <div className="rounded-lg border border-border bg-muted/35 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Song Phrases</span>
        <span className="text-[10px] text-muted-foreground">
          {songStructure
            ? `${phraseSourceLabel ? `${phraseSourceLabel} - ` : ''}${songStructure.mood} mood - ${Array.isArray(songStructure.phrases) ? songStructure.phrases.length : 0} phrases`
            : ''}
        </span>
      </div>

      {phraseSegments.length > 0 ? (
        <div className={cn('relative overflow-visible rounded border border-border/70 bg-background/60 pt-3', phraseSessionDisabled && 'opacity-55')}>
          <div className="pointer-events-none absolute inset-x-0 top-1 z-20 h-3 px-1">
            <div className="absolute inset-x-0 top-1 h-1 rounded-full bg-muted-foreground/30" />
            <div
              className="absolute left-0 top-1 h-1 rounded-full bg-primary/80"
              style={{ width: `${timelineProgressPct}%` }}
            />
            <div
              className="absolute top-px"
              style={{ left: timelineMarkerLeft }}
            >
              <div className="h-2.5 w-1 rounded-full bg-primary shadow-[0_0_10px_oklch(0.72_0.17_200_/_0.9)]" />
            </div>
          </div>
          <div className={cn('flex', phraseSessionDisabled && 'pointer-events-none select-none')}>
            {phraseSegments.map((phrase) => {
              const isCurrentPhrase = currentPhraseIndex === phrase.index;
              const phraseColor = getPhraseColorMeta(phrase.label);
              const phrasePattern = phrasePatternByPhraseIndex?.[phrase.index];
              const patternType = phrasePattern ? (WLED_PATTERN_NAME_BY_ID[phrasePattern] ?? phrasePattern) : 'None';
              const matchedRule = phraseConfigByPhraseIndex?.[phrase.index];
              const phrasePatternColorHex = matchedRule?.color ? toHexColor(matchedRule.color) : null;
              const showPhraseChip = Boolean(
                phrasePattern
                  && matchedRule
                  && isVisibleResolvedPhraseSource(matchedRule.source),
              );
              const patternConfig = matchedRule
                ? {
                    id: matchedRule.id,
                    source: matchedRule.source,
                    start_beat: matchedRule.start_beat,
                    end_beat: matchedRule.end_beat,
                    pattern: matchedRule.pattern,
                    pattern_type: WLED_PATTERN_NAME_BY_ID[matchedRule.pattern] ?? matchedRule.pattern,
                    speed: matchedRule.speed,
                    intensity: matchedRule.intensity,
                    reverse: matchedRule.reverse ?? null,
                    enabled: matchedRule.enabled,
                    priority: matchedRule.priority,
                    off: matchedRule.off ?? false,
                    segment_size: matchedRule.segment_size ?? null,
                    spacer_size: matchedRule.spacer_size ?? null,
                    travel_size: matchedRule.travel_size ?? null,
                    fade_type: matchedRule.fade_type ?? null,
                    decay_ms: matchedRule.decay_ms ?? null,
                    min_brightness: matchedRule.min_brightness ?? null,
                    max_brightness: matchedRule.max_brightness ?? null,
                    color_rgb: matchedRule.color ?? null,
                    color_hex: phrasePatternColorHex,
                  }
                : null;
              const tooltipDetails: PhraseTooltipDetails = {
                phraseLabel: phrase.label,
                patternType,
                patternColorHex: phrasePatternColorHex,
                patternConfig,
              };
              return (
                <div
                  key={phrase.index}
                  className={cn(
                    'min-w-8 border-r border-background/50 px-2 py-1.5 text-[10px] uppercase tracking-wide',
                    phraseColor.className,
                    isCurrentPhrase && 'ring-1 ring-primary'
                  )}
                  style={{ width: `${phrase.widthPct}%` }}
                  onPointerEnter={(event) => showPhraseTooltip(event, tooltipDetails)}
                  onPointerMove={(event) => showPhraseTooltip(event, tooltipDetails)}
                  onPointerLeave={() => setPhraseTooltip(null)}
                >
                  <div className="truncate font-semibold text-foreground">{phrase.label}</div>
                  <div className="flex items-center justify-between gap-1">
                    <div className="truncate text-muted-foreground">#{phrase.index}</div>
                    {showPhraseChip && (
                      <div className="truncate rounded-sm border border-primary/40 bg-primary/15 px-1 text-[9px] text-primary">
                        {patternType}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {phraseTooltip && (
            <div
              className="pointer-events-none fixed z-50 w-[320px] rounded-xl border border-border/70 bg-card/95 p-3 shadow-[0_8px_30px_rgba(0,0,0,0.3)] backdrop-blur-sm"
              style={{
                left: `min(${phraseTooltip.x + 12}px, calc(100vw - 336px))`,
                top: `${phraseTooltip.y - 12}px`,
                transform: 'translateY(-100%)',
              }}
            >
              <div className="mb-2 grid gap-2 text-xs text-foreground sm:grid-cols-3">
                <div className="rounded-lg border border-border/60 bg-background/60 p-2">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Phrase Type</div>
                  <div className="mt-1 truncate text-[12px]">{phraseTooltip.phraseLabel}</div>
                </div>
                <div className="rounded-lg border border-border/60 bg-background/60 p-2">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Pattern Color</div>
                  <div className="mt-1 flex items-center gap-2 text-[12px]">
                    {phraseTooltip.patternColorHex ? (
                      <>
                        <span
                          className="h-3 w-3 rounded-sm border border-border/70"
                          style={{ backgroundColor: phraseTooltip.patternColorHex }}
                        />
                        <span className="font-mono">{phraseTooltip.patternColorHex}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">N/A</span>
                    )}
                  </div>
                </div>
                <div className="rounded-lg border border-border/60 bg-background/60 p-2">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Pattern Type</div>
                  <div className="mt-1 truncate text-[12px]">{phraseTooltip.patternType}</div>
                </div>
              </div>
              <div className="rounded-lg border border-border/60 bg-background/60 p-2">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">Pattern Config</div>
                {phraseTooltip.patternConfig ? (
                  <pre className="max-h-44 overflow-auto rounded border border-border/60 bg-background/80 p-2 font-mono text-[10px] leading-relaxed text-foreground">
                    {JSON.stringify(phraseTooltip.patternConfig, null, 2)}
                  </pre>
                ) : (
                  <div className="rounded border border-border/60 bg-background/80 p-2 text-[11px] text-muted-foreground">
                    No resolved phrase mapping for this phrase.
                  </div>
                )}
              </div>
            </div>
          )}
          {phraseSessionDisabled && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/60 px-3 text-center">
              <div className="rounded border border-border/70 bg-background/90 px-3 py-2 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                {phraseSessionDisabledReason ?? 'Phrase automation preview is disabled.'}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">
          No phrase analysis
        </div>
      )}
    </div>
  );
}

export const PhraseTimeline = memo(PhraseTimelineComponent);
