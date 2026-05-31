import { useSceneStore } from '../../stores/sceneStore';
import { SceneListItem } from './SceneListItem';
import { ScrollArea } from '@/components/ui/scroll-area';

export function SceneList() {
  const scenes = useSceneStore((s) => s.scenes);

  const sortedScenes = [...scenes].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <ScrollArea className="max-h-[300px]">
      <div className="flex flex-col gap-1">
        {sortedScenes.map((scene) => (
          <SceneListItem key={scene.id} scene={scene} />
        ))}
      </div>
    </ScrollArea>
  );
}
