import { useState } from 'react';
import { useSceneStore } from '../../stores/sceneStore';
import { SceneList } from './SceneList';
import { ActiveSceneIndicator } from './ActiveSceneIndicator';
import { SceneEditor } from './SceneEditor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Layers, StopCircle } from 'lucide-react';

export function ScenePanel() {
  const [isCreating, setIsCreating] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');

  const scenes = useSceneStore((s) => s.scenes);
  const activeScene = useSceneStore((s) => s.activeScene);
  const createScene = useSceneStore((s) => s.createScene);
  const stopScene = useSceneStore((s) => s.stopScene);

  const handleCreate = () => {
    if (newSceneName.trim()) {
      createScene(newSceneName.trim(), true);
      setNewSceneName('');
      setIsCreating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleCreate();
    } else if (e.key === 'Escape') {
      setIsCreating(false);
      setNewSceneName('');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Active Scene Indicator */}
      {(activeScene || useSceneStore.getState().queuedSceneId) && (
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <ActiveSceneIndicator />
          </div>
          {activeScene && (
            <Button
              variant="ghost"
              size="sm"
              onClick={stopScene}
              className="shrink-0 h-8"
            >
              <StopCircle className="h-3.5 w-3.5 mr-1.5" />
              Stop
            </Button>
          )}
        </div>
      )}

      {/* Scene List */}
      {scenes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-6 text-center">
          <div className="rounded-full bg-muted/50 p-3 mb-3">
            <Layers className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">No scenes yet</p>
          <p className="text-xs text-muted-foreground/60 mt-2 max-w-[180px]">
            Create a scene to save your current strip configuration
          </p>
        </div>
      ) : (
        <SceneList />
      )}

      {/* Create Scene */}
      {isCreating ? (
        <div className="flex gap-2">
          <Input
            placeholder="Scene name..."
            value={newSceneName}
            onChange={(e) => setNewSceneName(e.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
            className="h-9"
          />
          <Button size="sm" onClick={handleCreate} className="h-9 shrink-0">
            Create
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsCreating(true)}
          className="w-full h-9"
        >
          <Plus className="h-4 w-4 mr-2" />
          New Scene
        </Button>
      )}

      {/* Scene Editor Sheet */}
      <SceneEditor />
    </div>
  );
}
