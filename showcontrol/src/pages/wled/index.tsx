import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useRealtime } from '@/realtime/useRealtime';
import { useRealtimeStore } from '@/stores/realtimeStore';
import { useWledControlStore } from '@/stores/wledControlStore';
import { routeTitles } from '../routeTitles';
import { WledPageHeader } from './components/WledPageHeader';
import { RealtimeTimelinePanel } from './components/RealtimeTimelinePanel';
import { PatternControlPanel } from './components/PatternControlPanel';

const PAGE_TITLE = routeTitles.wled;

export default function WledControlPage() {
  useEffect(() => {
    document.title = PAGE_TITLE;
  }, []);

  useRealtime();

  const wsStatus = useRealtimeStore((state) => state.wsStatus);
  const {
    targetAddress,
    targetPort,
    commandPort,
    ledCount,
    hydrationStatus,
    colorOrder,
    setColorOrder,
  } = useWledControlStore(
    useShallow((state) => ({
      targetAddress: state.targetAddress,
      targetPort: state.targetPort,
      commandPort: state.commandPort,
      ledCount: state.ledCount,
      hydrationStatus: state.hydrationStatus,
      colorOrder: state.colorOrder,
      setColorOrder: state.setColorOrder,
    })),
  );
  const wledControlsDisabled = hydrationStatus !== 'ready';

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-background text-foreground">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,oklch(0.26_0.06_215_/_0.32),transparent_48%),radial-gradient(circle_at_bottom_left,oklch(0.24_0.05_155_/_0.24),transparent_45%)]"
      />
      <div className="relative w-full px-3 py-4 sm:px-4 sm:py-6 lg:px-5 lg:py-8 xl:px-6">
        <WledPageHeader
          wsStatus={wsStatus}
          targetAddress={targetAddress}
          targetPort={targetPort}
          commandPort={commandPort}
          ledCount={ledCount}
          colorOrder={colorOrder}
          controlsDisabled={wledControlsDisabled}
          onColorOrderChange={setColorOrder}
        />

        <div className="grid gap-5 lg:gap-6">
          <RealtimeTimelinePanel />
          <PatternControlPanel />
        </div>
      </div>
    </div>
  );
}
