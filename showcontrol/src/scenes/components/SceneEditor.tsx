import { useSceneStore } from '../../stores/sceneStore';
import { useAppStore } from '../../stores/appStore';
import { useColorSchemeStore } from '@/stores/colorSchemeStore';
import { HotkeyEditor } from './HotkeyEditor';
import { DurationPicker } from './DurationPicker';
import { TransitionSettings } from './TransitionSettings';
import { Button } from '@/components/ui/button';
import { ColorPickerField } from '@/components/ui/color-picker-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { hexColorToNumber, numberToHexColor } from '@/lib/color';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Camera, Lightbulb, LightbulbOff } from 'lucide-react';

export function SceneEditor() {
  const editingSceneId = useSceneStore((s) => s.editingSceneId);
  const scenes = useSceneStore((s) => s.scenes);
  const updateScene = useSceneStore((s) => s.updateScene);
  const setEditingScene = useSceneStore((s) => s.setEditingScene);
  const captureCurrentFixtureConfigs = useSceneStore((s) => s.captureCurrentFixtureConfigs);
  const setFixtureEnabled = useSceneStore((s) => s.setFixtureEnabled);
  const fallbackSceneColorHex = useColorSchemeStore((state) => state.colors[0]?.hex ?? '#00c8ff');
  const strips = useAppStore((s) => s.strips); // fixtures

  const scene = editingSceneId ? scenes.find((s) => s.id === editingSceneId) : null;

  const handleClose = () => {
    setEditingScene(null);
  };

  if (!scene) {
    return (
      <Sheet open={false} onOpenChange={() => {}}>
        <SheetContent />
      </Sheet>
    );
  }

  const colorHex = scene.color !== undefined
    ? numberToHexColor(scene.color)
    : fallbackSceneColorHex;

  return (
    <Sheet open={!!editingSceneId} onOpenChange={(open) => !open && handleClose()}>
      <SheetContent side="right" className="w-[400px] p-0 flex flex-col">
        <SheetHeader className="px-5 py-4 border-b border-sidebar-border">
          <div className="flex items-center gap-3">
            <div
              className="w-4 h-4 rounded-full ring-2 ring-white/20"
              style={{ backgroundColor: colorHex }}
            />
            <SheetTitle className="text-base font-semibold">
              Edit Scene
            </SheetTitle>
          </div>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="flex flex-col gap-6 p-5">
            {/* Basic Info */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Name
                </Label>
                <Input
                  value={scene.name}
                  onChange={(e) => updateScene(scene.id, { name: e.target.value })}
                  placeholder="Scene name"
                  className="h-9"
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Color
                </Label>
                <ColorPickerField
                  value={colorHex}
                  onChange={(nextColor) => {
                    const color = hexColorToNumber(nextColor);
                    if (color === null) return;
                    updateScene(scene.id, { color });
                  }}
                  inputLabel="Choose scene color"
                />
              </div>
            </div>

            <Separator />

            {/* Hotkey */}
            <div className="flex flex-col gap-2">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                Trigger Hotkey
              </Label>
              <HotkeyEditor sceneId={scene.id} currentHotkey={scene.hotkey ?? undefined} />
            </div>

            <Separator />

            {/* Transition Settings */}
            <TransitionSettings
              value={scene.transitionIn}
              onChange={(transitionIn) => updateScene(scene.id, { transitionIn })}
            />

            <Separator />

            {/* Duration & Auto-advance */}
            <div className="flex flex-col gap-4">
              <DurationPicker
                value={scene.duration ?? { bars: 0, beats: 0 }}
                onChange={(duration) => updateScene(scene.id, { duration })}
                label="Scene Duration (hold time)"
              />

              <div className="flex items-center justify-between">
                <div className="flex flex-col gap-0.5">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                    Auto-advance
                  </Label>
                  <span className="text-[10px] text-muted-foreground/70">
                    Trigger next scene after duration
                  </span>
                </div>
                <Switch
                  checked={scene.autoAdvance}
                  onCheckedChange={(autoAdvance: boolean) =>
                    updateScene(scene.id, { autoAdvance })
                  }
                />
              </div>

              {scene.autoAdvance && (
                <div className="flex flex-col gap-2">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                    Next Scene
                  </Label>
                  <Select
                    value={scene.nextSceneId ?? ''}
                    onValueChange={(nextSceneId) =>
                      updateScene(scene.id, { nextSceneId: nextSceneId || undefined })
                    }
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="Select scene..." />
                    </SelectTrigger>
                    <SelectContent>
                      {scenes
                        .filter((s) => s.id !== scene.id)
                        .map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <Separator />

            {/* Fixture Configurations */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Fixture States
                </Label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => captureCurrentFixtureConfigs(scene.id)}
                  className="h-7 text-xs"
                >
                  <Camera className="h-3 w-3 mr-1.5" />
                  Capture Current
                </Button>
              </div>

              <p className="text-[10px] text-muted-foreground/70">
                Toggle fixtures on/off for this scene. Unchecked = use fixture default.
              </p>

              {/* Fixture list with enable/disable controls */}
              <div className="flex flex-col gap-2">
                {strips.map((fixture, index) => {
                  // Find config for this fixture in the scene
                  const config = scene.fixtureConfigs.find(
                    (c) => c.fixtureId === fixture.id
                  );

                  // Determine current enabled state:
                  // - If config has explicit enabled, use it
                  // - Otherwise, use fixture default
                  const isEnabled = config?.enabled !== undefined
                    ? config.enabled
                    : fixture.enabled;

                  // Check if the scene explicitly overrides the fixture default
                  const hasExplicitOverride = config?.enabled !== undefined;

                  const fixtureName = fixture.name ?? `Fixture ${index + 1}`;

                  return (
                    <div
                      key={fixture.id}
                      className="flex items-center gap-3 p-2 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        {isEnabled ? (
                          <Lightbulb className="h-3.5 w-3.5 text-yellow-400 shrink-0" />
                        ) : (
                          <LightbulbOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        )}
                        <span className="text-xs truncate">{fixtureName}</span>
                      </div>
                      {hasExplicitOverride && (
                        <span className="text-[9px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                          override
                        </span>
                      )}
                      <Switch
                        checked={isEnabled}
                        onCheckedChange={(checked: boolean) => {
                          setFixtureEnabled(scene.id, fixture.id, checked);
                        }}
                      />
                    </div>
                  );
                })}

                {strips.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    No fixtures defined yet
                  </p>
                )}
              </div>
            </div>
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-sidebar-border">
          <Button onClick={handleClose} className="w-full">
            Done
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
