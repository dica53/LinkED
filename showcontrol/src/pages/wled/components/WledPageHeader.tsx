import { Link } from 'react-router-dom';
import type { ColorOrderId } from '@/stores/wledControlStore';
import { WledSettings } from './WledSettings';

interface WledPageHeaderProps {
  wsStatus: string;
  targetAddress: string;
  targetPort: number;
  commandPort: number;
  ledCount: number;
  colorOrder: ColorOrderId;
  controlsDisabled: boolean;
  onColorOrderChange: (colorOrder: ColorOrderId) => void;
}

export function WledPageHeader({
  wsStatus,
  targetAddress,
  targetPort,
  commandPort,
  ledCount,
  colorOrder,
  controlsDisabled,
  onColorOrderChange,
}: WledPageHeaderProps) {
  return (
    <header className="mb-6 flex flex-col gap-3 rounded-2xl border border-border/70 bg-card/75 px-4 py-3 backdrop-blur-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Link
          to="/"
          className="text-xs uppercase tracking-[0.2em] text-muted-foreground transition-colors hover:text-foreground"
        >
          &larr; Home
        </Link>
        <h1 className="text-base font-semibold uppercase tracking-[0.2em] text-foreground sm:text-lg sm:tracking-[0.3em]">
          WLED Control
        </h1>
      </div>
      <div className="flex items-center gap-2 text-xs">
        <span
          className={`flex items-center gap-2 rounded-full border border-border/70 bg-background/70 px-2.5 py-1 uppercase tracking-[0.14em] sm:tracking-[0.2em] ${
            wsStatus === 'connected'
              ? 'text-success'
              : wsStatus === 'connecting'
                ? 'text-warning'
                : 'text-error'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-current animate-pulse-dot" />
          {wsStatus}
        </span>
        <WledSettings
          targetAddress={targetAddress}
          targetPort={targetPort}
          commandPort={commandPort}
          ledCount={ledCount}
          colorOrder={colorOrder}
          controlsDisabled={controlsDisabled}
          onColorOrderChange={onColorOrderChange}
        />
      </div>
    </header>
  );
}
