import { useEffect, useRef } from 'react';
import { useSceneStore } from '../../stores/sceneStore';
import { HotkeyBinding } from '../../types/scene';
import { formatHotkey } from '../utils/hotkeyUtils';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Keyboard, X } from 'lucide-react';

interface HotkeyEditorProps {
  sceneId: string;
  currentHotkey?: HotkeyBinding | undefined;
}

export function HotkeyEditor({ sceneId, currentHotkey }: HotkeyEditorProps) {
  const isRecording = useSceneStore((s) => s.isRecordingHotkey);
  const hotkeyConflict = useSceneStore((s) => s.hotkeyConflict);
  const selectedSceneId = useSceneStore((s) => s.selectedSceneId);
  const scenes = useSceneStore((s) => s.scenes);
  const startRecording = useSceneStore((s) => s.startRecordingHotkey);
  const stopRecording = useSceneStore((s) => s.stopRecordingHotkey);
  const setHotkey = useSceneStore((s) => s.setSceneHotkey);

  const isRecordingThis = isRecording && selectedSceneId === sceneId;
  const inputRef = useRef<HTMLButtonElement>(null);

  const conflictingScene = hotkeyConflict
    ? scenes.find((s) => s.id === hotkeyConflict.sceneId)
    : null;

  useEffect(() => {
    if (isRecordingThis) {
      inputRef.current?.focus();
    }
  }, [isRecordingThis]);

  const handleClick = () => {
    if (isRecordingThis) {
      stopRecording();
    } else {
      startRecording(sceneId);
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setHotkey(sceneId, null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button
          ref={inputRef}
          variant={isRecordingThis ? 'default' : 'outline'}
          size="sm"
          onClick={handleClick}
          className={cn(
            'flex-1 justify-start font-mono text-xs h-9',
            isRecordingThis && 'animate-pulse'
          )}
        >
          <Keyboard className="h-3.5 w-3.5 mr-2" />
          {isRecordingThis
            ? 'Press a key...'
            : currentHotkey
              ? formatHotkey(currentHotkey)
              : 'Set hotkey'}
        </Button>

        {currentHotkey && (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={handleClear}
            title="Clear hotkey"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {hotkeyConflict && conflictingScene && (
        <p className="text-xs text-destructive">
          Already assigned to "{conflictingScene.name}"
        </p>
      )}
    </div>
  );
}
