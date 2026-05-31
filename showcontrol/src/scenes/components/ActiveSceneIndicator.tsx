import { useSceneStore } from '../../stores/sceneStore';
import { cn } from '@/lib/utils';
import { Zap, Clock } from 'lucide-react';

export function ActiveSceneIndicator() {
  const activeScene = useSceneStore((s) => s.activeScene);
  const queuedSceneId = useSceneStore((s) => s.queuedSceneId);
  const scenes = useSceneStore((s) => s.scenes);

  const activeSceneData = activeScene
    ? scenes.find((s) => s.id === activeScene.sceneId)
    : null;

  const queuedSceneData = queuedSceneId
    ? scenes.find((s) => s.id === queuedSceneId)
    : null;

  if (!activeSceneData && !queuedSceneData) {
    return null;
  }

  const colorHex = activeSceneData?.color
    ? `#${activeSceneData.color.toString(16).padStart(6, '0')}`
    : '#00c8ff';

  const transitionProgress = activeScene?.transitionProgress ?? 1;
  const isTransitioning = activeScene?.isTransitioning ?? false;

  return (
    <div className="flex flex-col gap-2 p-2 rounded-lg bg-muted/30 border border-primary/20">
      {activeSceneData && (
        <div className="flex items-center gap-2">
          <div
            className={cn(
              'w-2.5 h-2.5 rounded-full shrink-0',
              isTransitioning && 'animate-pulse'
            )}
            style={{ backgroundColor: colorHex }}
          />
          <Zap className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-medium text-foreground truncate flex-1">
            {activeSceneData.name}
          </span>
          {isTransitioning && (
            <span className="text-[10px] text-muted-foreground tabular-nums">
              {Math.round(transitionProgress * 100)}%
            </span>
          )}
        </div>
      )}

      {/* Transition progress bar */}
      {isTransitioning && (
        <div className="h-1 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-100"
            style={{ width: `${transitionProgress * 100}%` }}
          />
        </div>
      )}

      {/* Queued scene */}
      {queuedSceneData && (
        <div className="flex items-center gap-2 opacity-60">
          <Clock className="h-3 w-3 text-muted-foreground" />
          <span className="text-[10px] text-muted-foreground">
            Queued: {queuedSceneData.name}
          </span>
        </div>
      )}
    </div>
  );
}
