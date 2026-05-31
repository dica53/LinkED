import { useSceneStore } from '../../stores/sceneStore';
import { Scene } from '../../types/scene';
import { HotkeyBadge } from './HotkeyBadge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Play, Copy, Trash2, Edit2 } from 'lucide-react';

interface SceneListItemProps {
  scene: Scene;
}

export function SceneListItem({ scene }: SceneListItemProps) {
  const activeScene = useSceneStore((s) => s.activeScene);
  const selectedSceneId = useSceneStore((s) => s.selectedSceneId);
  const selectScene = useSceneStore((s) => s.selectScene);
  const triggerScene = useSceneStore((s) => s.triggerScene);
  const duplicateScene = useSceneStore((s) => s.duplicateScene);
  const deleteScene = useSceneStore((s) => s.deleteScene);
  const setEditingScene = useSceneStore((s) => s.setEditingScene);

  const isActive = activeScene?.sceneId === scene.id;
  const isSelected = selectedSceneId === scene.id;
  const isTransitioning = isActive && activeScene?.isTransitioning;

  const colorHex = scene.color
    ? `#${scene.color.toString(16).padStart(6, '0')}`
    : '#00c8ff';

  return (
    <div
      className={cn(
        'group relative flex items-center gap-3 rounded-lg',
        'px-3 py-2 cursor-pointer transition-all',
        'hover:bg-sidebar-accent/80 border border-transparent',
        isSelected && 'bg-sidebar-accent border-primary/30 shadow-sm',
        isActive && 'ring-2 ring-primary/50 glow-cyan'
      )}
      onClick={() => selectScene(scene.id)}
      onDoubleClick={() => triggerScene(scene.id)}
    >
      {/* Color indicator */}
      <div
        className={cn(
          'w-3.5 h-3.5 rounded-full ring-2 ring-white/10 shrink-0',
          isTransitioning && 'animate-pulse'
        )}
        style={{ backgroundColor: colorHex }}
      />

      {/* Scene info */}
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-foreground truncate">{scene.name}</div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[10px] text-muted-foreground/80 uppercase tracking-wider">
            {scene.fixtureConfigs.length} fixtures
          </span>
          {scene.hotkey && <HotkeyBadge hotkey={scene.hotkey} size="sm" />}
        </div>
      </div>

      {/* Actions - visible on hover */}
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={(e) => {
            e.stopPropagation();
            triggerScene(scene.id);
          }}
          title="Trigger scene"
        >
          <Play className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={(e) => {
            e.stopPropagation();
            setEditingScene(scene.id);
          }}
          title="Edit scene"
        >
          <Edit2 className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={(e) => {
            e.stopPropagation();
            duplicateScene(scene.id);
          }}
          title="Duplicate scene"
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 hover:bg-destructive hover:text-destructive-foreground"
          onClick={(e) => {
            e.stopPropagation();
            deleteScene(scene.id);
          }}
          title="Delete scene"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Active indicator */}
      {isActive && (
        <div
          className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full"
          style={{ backgroundColor: colorHex }}
        />
      )}
    </div>
  );
}
