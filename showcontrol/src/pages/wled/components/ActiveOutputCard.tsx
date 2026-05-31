import { memo } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import type { PatternId, ProfileSourceId, ResolvedSourceId } from '@/stores/wledControlStore';
import { PatternHoverLabel } from './PatternHoverLabel';

type BadgeVariant = 'secondary' | 'success' | 'warning' | 'info';

interface SourceMeta {
  label: string;
  reason: string;
  badge: BadgeVariant;
}

const BASE_SOURCE_META: Record<ResolvedSourceId, SourceMeta> = {
  manual: {
    label: 'Manual',
    reason: 'Manual mode is active, so output follows your selected manual pattern.',
    badge: 'secondary',
  },
  auto_override: {
    label: 'Auto Rule',
    reason: 'A phrase rule is active for the current section.',
    badge: 'success',
  },
  auto_override_empty: {
    label: 'Auto Off',
    reason: 'Auto is currently muted because no active phrase rules are available.',
    badge: 'warning',
  },
  auto_randomized: {
    label: 'Auto: Random',
    reason: 'No saved config for this track. Auto is using a per-track random phrase-to-pattern map that stays stable while the track remains loaded.',
    badge: 'info',
  },
  auto_fallback_manual: {
    label: 'Auto Fallback: Last Manual',
    reason: 'Auto has no active phrase rule for the current context, so output falls back to your last manual pattern.',
    badge: 'warning',
  },
  pending_runtime_profile: {
    label: 'Resolving Song Source',
    reason: 'The track changed and Auto is waiting for showcontrol to report whether saved config or Rekordbox phrases should drive output.',
    badge: 'info',
  },
  song_follow: {
    label: 'Saved Config',
    reason: 'Auto is playing from your saved song config for this track.',
    badge: 'success',
  },
  song_follow_gap: {
    label: 'Song Follow Gap',
    reason: 'Song Follow is active, but the current beat falls inside an intentional gap so output is dark.',
    badge: 'warning',
  },
  default: {
    label: 'Auto Default',
    reason: 'Backend selected the default automatic behavior.',
    badge: 'info',
  },
};

const UNKNOWN_SOURCE_META: SourceMeta = {
  label: 'Unknown Source',
  reason: 'Backend sent an unrecognized source id.',
  badge: 'warning',
};

function getSourceMeta(source: string, profileSource: ProfileSourceId): SourceMeta {
  const base = BASE_SOURCE_META[source as ResolvedSourceId] ?? UNKNOWN_SOURCE_META;
  if (source === 'auto_randomized') {
    if (profileSource === 'saved') {
      return {
        label: 'Auto: Random (config gap)',
        reason: 'The current phrase falls outside any saved segment — using a random pattern to fill the gap.',
        badge: 'warning',
      };
    }
    if (profileSource === 'ephemeral') {
      return {
        label: 'Auto: Random — no saved config',
        reason: 'No saved config for this track. Auto is using a per-phrase random pattern based on Rekordbox phrase data.',
        badge: 'info',
      };
    }
  }
  return base;
}

interface ActiveOutputCardProps {
  activePattern: PatternId;
  lastManualPattern: PatternId;
  source: ResolvedSourceId;
  profileSource: ProfileSourceId;
}

export const ActiveOutputCard = memo(function ActiveOutputCard({
  activePattern,
  lastManualPattern,
  source,
  profileSource,
}: ActiveOutputCardProps) {
  const meta = getSourceMeta(source, profileSource);
  const resolvedOff = source === 'auto_override_empty' || source === 'song_follow_gap';
  return (
    <TooltipProvider delayDuration={150}>
      <div className="mb-4 rounded-xl border border-border/60 bg-background/35 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Active Output</h3>
        <Badge variant={meta.badge} className="text-[11px] uppercase tracking-[0.12em]">
          {meta.label}
        </Badge>
      </div>
      <div className="grid gap-2 text-xs sm:grid-cols-2">
        <div>
          <div className="uppercase tracking-wider text-muted-foreground">Resolved Pattern</div>
          <div className="mt-1 font-medium text-foreground">
            {resolvedOff ? 'Off (intensity 0)' : <PatternHoverLabel pattern={activePattern} />}
          </div>
        </div>
        <div>
          <div className="uppercase tracking-wider text-muted-foreground">Last Manual Pattern</div>
          <div className="mt-1 font-medium text-foreground"><PatternHoverLabel pattern={lastManualPattern} /></div>
        </div>
      </div>
      <div className="mt-3 text-xs text-muted-foreground">{meta.reason}</div>
      </div>
    </TooltipProvider>
  );
});
