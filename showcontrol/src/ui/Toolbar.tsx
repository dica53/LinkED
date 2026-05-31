import { useEffect, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useAppStore } from '../stores/appStore';
import {
  getConfigDirectoryHandle,
  getConfigFileHandle,
  setConfigDirectoryHandle,
  setConfigFileHandle,
  supportsFileSystemAccess,
  isElectronEnvironment,
} from '../config/configStorage';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Separator } from '@/components/ui/separator';
import { ConnectionStatus } from './ConnectionStatus';
import { RustStatus } from './RustStatus';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ImagePlus,
  ImageOff,
  MousePointer2,
  PenLine,
  FolderOpen,
  Save,
  FileUp,
  FileJson,
  FileCode2,
} from 'lucide-react';
import { importSvgLines } from '../svg/svgImport';

const LAST_CONFIG_NAME_KEY = 'showcontrol.lastConfigName';
const LAST_CONFIG_CONTENT_KEY = 'showcontrol.lastConfigContent';

export function Toolbar() {
  const backgroundImage = useAppStore((s) => s.backgroundImage);
  const backgroundSize = useAppStore((s) => s.backgroundSize);
  const editorMode = useAppStore((s) => s.editorMode);
  const setEditorMode = useAppStore((s) => s.setEditorMode);
  const setBackgroundImage = useAppStore((s) => s.setBackgroundImage);
  const importSvgStrips = useAppStore((s) => s.importSvgStrips);
  const exportConfig = useAppStore((s) => s.exportConfig);
  const loadConfig = useAppStore((s) => s.loadConfig);
  const [configName, setConfigName] = useState<string | null>(null);
  const [configDirectory, setConfigDirectory] = useState<FileSystemDirectoryHandle | null>(null);
  const [configFileHandle, setConfigFileHandleState] = useState<FileSystemFileHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const fsSupported = supportsFileSystemAccess();
  const isSelectMode = editorMode === 'select';
  const isAddMode = editorMode === 'add';

  useEffect(() => {
    const savedName = localStorage.getItem(LAST_CONFIG_NAME_KEY);
    const savedContents = localStorage.getItem(LAST_CONFIG_CONTENT_KEY);
    let isMounted = true;

    const initConfigElectron = async () => {
      try {
        const lastPath = await window.electronAPI!.getLastOpenedPath();
        if (!lastPath) {
          setConfigName(null);
          return;
        }
        const contents = await window.electronAPI!.readFile(lastPath);
        const parsed = JSON.parse(contents) as unknown;
        await loadConfig(parsed);
        if (isMounted) {
          const fileName = lastPath.split(/[\\/]/).pop() ?? lastPath;
          updateConfigName(fileName);
        }
        console.debug('[config] loaded from electron path', { lastPath });
      } catch (error) {
        console.error('Failed to auto-load last config (electron).', error);
        if (isMounted) setConfigName(null);
      }
    };

    const initConfig = async () => {
      if (isElectronEnvironment()) {
        await initConfigElectron();
        return;
      }

      try {
        const [fileHandle, directoryHandle] = await Promise.all([
          getConfigFileHandle(),
          getConfigDirectoryHandle(),
        ]);
        if (!isMounted) return;
        setConfigDirectory(directoryHandle);
        setConfigFileHandleState(fileHandle);
        console.debug('[config] init handles', {
          fsSupported,
          savedName,
          hasSavedContents: Boolean(savedContents),
          hasFileHandle: Boolean(fileHandle),
          hasDirectoryHandle: Boolean(directoryHandle),
        });

        if (!fsSupported) {
          if (savedContents) {
            const parsed = JSON.parse(savedContents) as unknown;
            await loadConfig(parsed);
            if (isMounted) {
              setConfigName(savedName);
            }
          } else {
            setConfigName(null);
          }
          console.debug('[config] init fs unsupported', {
            savedName,
            hasSavedContents: Boolean(savedContents),
          });
          return;
        }

        const tryLoadFromFileHandle = async (handle: FileSystemFileHandle | null) => {
          if (!handle) return false;
          let permission = await handle.queryPermission({ mode: 'read' });
          if (permission === 'prompt') {
            permission = await handle.requestPermission({ mode: 'read' });
          }
          if (permission !== 'granted') return false;

          const file = await handle.getFile();
          const contents = await file.text();
          const parsed = JSON.parse(contents) as unknown;
          await loadConfig(parsed);
          if (isMounted) {
            updateConfigName(file.name);
            localStorage.setItem(LAST_CONFIG_CONTENT_KEY, contents);
          }
          setConfigFileHandleState(handle);
          console.debug('[config] loaded from handle', {
            fileName: file.name,
          });
          return true;
        };

        if (await tryLoadFromFileHandle(fileHandle)) {
          return;
        }

        if (savedName && directoryHandle) {
          let permission = await directoryHandle.queryPermission({ mode: 'read' });
          if (permission === 'prompt') {
            permission = await directoryHandle.requestPermission({ mode: 'read' });
          }
          if (permission === 'granted') {
            const namedFileHandle = await directoryHandle.getFileHandle(savedName);
            const file = await namedFileHandle.getFile();
            const contents = await file.text();
            const parsed = JSON.parse(contents) as unknown;
            await loadConfig(parsed);
            if (isMounted) {
              setConfigName(savedName);
              localStorage.setItem(LAST_CONFIG_CONTENT_KEY, contents);
            }
            await setConfigFileHandle(namedFileHandle);
            setConfigFileHandleState(namedFileHandle);
            console.debug('[config] loaded from directory', {
              savedName,
            });
            return;
          }
        }

        if (savedContents) {
          const parsed = JSON.parse(savedContents) as unknown;
          await loadConfig(parsed);
          if (isMounted) {
            setConfigName(savedName);
          }
          console.debug('[config] loaded from local storage', {
            savedName,
          });
          return;
        }

        setConfigName(null);
        console.debug('[config] no config loaded');
      } catch (error) {
        console.error('Failed to auto-load last config.', error);
        if (isMounted) {
          setConfigName(null);
          if (error instanceof DOMException && error.name === 'NotFoundError') {
            localStorage.removeItem(LAST_CONFIG_NAME_KEY);
          }
        }
        console.debug('[config] init error', {
          error,
        });
      }
    };

    initConfig();

    return () => {
      isMounted = false;
    };
  }, [fsSupported, loadConfig]);

  const updateConfigName = (name: string) => {
    setConfigName(name);
    localStorage.setItem(LAST_CONFIG_NAME_KEY, name);
  };

  const resolveConfigDirectory = async (): Promise<FileSystemDirectoryHandle | null> => {
    if (!fsSupported) return null;
    if (configDirectory) return configDirectory;

    try {
      const handle = await window.showDirectoryPicker({
        id: 'showcontrol-configs',
        mode: 'readwrite',
      });
      await setConfigDirectoryHandle(handle);
      setConfigDirectory(handle);
      return handle;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return null;
      }
      console.error('Failed to select configs folder.', error);
      return null;
    }
  };

  const handlePickConfigFolder = async () => {
    if (!fsSupported) {
      window.alert('This browser does not support saving to a folder.');
      return;
    }

    await resolveConfigDirectory();
  };

  const handleImageUpload = () => {
    imageInputRef.current?.click();
  };

  const handleSvgUpload = () => {
    svgInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setBackgroundImage(url, { x: img.naturalWidth, y: img.naturalHeight });
    };
    img.src = url;
    e.target.value = '';
  };

  const handleSvgChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const contents = await file.text();
      const { strips, size } = importSvgLines(contents);
      importSvgStrips(strips, size);
    } catch (error) {
      console.error('Failed to import SVG.', error);
      window.alert('Failed to import SVG lines.');
    } finally {
      e.target.value = '';
    }
  };

  const createConfigPayload = async () => {
    const config = await exportConfig();
    const fallbackName = configName ?? 'showcontrol-config.json';
    const data = JSON.stringify(config, null, 2);
    return { data, fallbackName };
  };

  const writeToHandle = async (handle: FileSystemFileHandle, data: string): Promise<boolean> => {
    let permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission === 'prompt') {
      permission = await handle.requestPermission({ mode: 'readwrite' });
    }
    if (permission !== 'granted') return false;

    const writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
    await setConfigFileHandle(handle);
    setConfigFileHandleState(handle);
    updateConfigName(handle.name);
    localStorage.setItem(LAST_CONFIG_CONTENT_KEY, data);
    return true;
  };

  const handleSaveToCurrentConfig = async () => {
    const { data, fallbackName } = await createConfigPayload();

    if (isElectronEnvironment()) {
      try {
        const result = await window.electronAPI!.saveFile(data, {
          defaultName: configName ?? fallbackName,
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (result) {
          updateConfigName(result.fileName);
        } else {
          // No known file, fall back to save-as
          await handleSaveAsNewConfig();
        }
      } catch (error) {
        console.error('Failed to save config (electron).', error);
      }
      return;
    }

    if (!fsSupported) {
      const name = configName ?? fallbackName;
      const blob = new Blob([data], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name.endsWith('.json') ? name : `${name}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
      updateConfigName(link.download);
      localStorage.setItem(LAST_CONFIG_CONTENT_KEY, data);
      return;
    }

    try {
      if (configFileHandle) {
        await writeToHandle(configFileHandle, data);
        return;
      }

      const storedHandle = await getConfigFileHandle();
      if (storedHandle) {
        await writeToHandle(storedHandle, data);
        return;
      }

      const targetDirectory = configDirectory ?? (await getConfigDirectoryHandle());
      if (targetDirectory) {
        const name = configName ?? fallbackName;
        const fileName = name.endsWith('.json') ? name : `${name}.json`;
        const namedHandle = await targetDirectory.getFileHandle(fileName, { create: true });
        await writeToHandle(namedHandle, data);
        return;
      }

      window.alert('No config loaded to overwrite.');
    } catch (error) {
      console.error('Failed to save to current config file.', error);
      window.alert('Failed to save config file.');
    }
  };

  const handleSaveAsNewConfig = async () => {
    const { data, fallbackName } = await createConfigPayload();

    if (isElectronEnvironment()) {
      try {
        const result = await window.electronAPI!.saveFileAs(data, {
          defaultName: fallbackName.endsWith('.json') ? fallbackName : `${fallbackName}.json`,
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (result) {
          updateConfigName(result.fileName);
        }
      } catch (error) {
        console.error('Failed to save config (electron).', error);
      }
      return;
    }

    if (!fsSupported) {
      const name = fallbackName;
      const blob = new Blob([data], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name.endsWith('.json') ? name : `${name}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
      updateConfigName(link.download);
      localStorage.setItem(LAST_CONFIG_CONTENT_KEY, data);
      return;
    }

    const directory = await resolveConfigDirectory();
    if (!directory) {
      window.alert('Select a configs folder to save into.');
      return;
    }

    try {
      const fileHandle = await window.showSaveFilePicker({
        suggestedName: fallbackName.endsWith('.json') ? fallbackName : `${fallbackName}.json`,
        startIn: directory,
        types: [
          {
            description: 'Showcontrol config',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      await writeToHandle(fileHandle, data);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      console.error('Failed to save config.', error);
      window.alert('Failed to save config file.');
    }
  };

  const handleLoadConfig = async () => {
    if (isElectronEnvironment()) {
      try {
        const result = await window.electronAPI!.openFile({
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (!result) return;
        const parsed = JSON.parse(result.content) as unknown;
        await loadConfig(parsed);
        updateConfigName(result.fileName);
      } catch (error) {
        console.error('Failed to load config (electron).', error);
      }
      return;
    }

    if (!fsSupported) {
      fileInputRef.current?.click();
      return;
    }

    const directory = await resolveConfigDirectory();
    if (!directory) {
      window.alert('Select a configs folder to load from.');
      return;
    }

    try {
      const [fileHandle] = await window.showOpenFilePicker({
        multiple: false,
        startIn: directory,
        types: [
          {
            description: 'Showcontrol config',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      if (!fileHandle) return;
      await setConfigFileHandle(fileHandle);
      setConfigFileHandleState(fileHandle);
      const file = await fileHandle.getFile();
      const contents = await file.text();
      const parsed = JSON.parse(contents) as unknown;
      await loadConfig(parsed);
      updateConfigName(file.name);
      localStorage.setItem(LAST_CONFIG_CONTENT_KEY, contents);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      console.error('Failed to load config.', error);
      window.alert('Failed to load config file.');
    }
  };

  const handleConfigUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const contents = await file.text();
      const parsed = JSON.parse(contents) as unknown;
      await loadConfig(parsed);
      updateConfigName(file.name);
      localStorage.setItem(LAST_CONFIG_CONTENT_KEY, contents);
    } catch (error) {
      console.error('Failed to load config.', error);
      window.alert('Failed to load config file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex items-center gap-3 px-2.5 py-1.5 bg-sidebar border-b border-sidebar-border">
        {/* Image controls */}
        <div className="flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={handleImageUpload}>
                <ImagePlus className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Upload stage image</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={handleSvgUpload}>
                <FileCode2 className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Import SVG lines</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={() => setBackgroundImage(null, backgroundSize)}
                disabled={!backgroundImage}
              >
                <ImageOff className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Remove image</TooltipContent>
          </Tooltip>
        </div>

        <Separator orientation="vertical" className="h-7" />

        {/* Editor mode */}
        <ToggleGroup
          type="single"
          value={editorMode}
          onValueChange={(value: string) => {
            if (value === 'select' || value === 'add') setEditorMode(value);
          }}
          size="icon"
          className="bg-muted/50 rounded-lg p-1 gap-1"
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <ToggleGroupItem
                value="select"
                aria-label="Select mode"
                className={cn(
                  'data-[state=on]:shadow-sm data-[state=on]:glow-cyan data-[state=on]:ring-1 data-[state=on]:ring-primary/40',
                  isSelectMode && 'bg-primary/20 text-primary ring-1 ring-primary/40'
                )}
              >
                <MousePointer2 className="h-4 w-4" />
              </ToggleGroupItem>
            </TooltipTrigger>
            <TooltipContent>Select strips</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <ToggleGroupItem
                value="add"
                aria-label="Add strip mode"
                className={cn(
                  'data-[state=on]:shadow-sm data-[state=on]:glow-cyan data-[state=on]:ring-1 data-[state=on]:ring-primary/40',
                  isAddMode && 'bg-primary/20 text-primary ring-1 ring-primary/40'
                )}
              >
                <PenLine className="h-4 w-4" />
              </ToggleGroupItem>
            </TooltipTrigger>
            <TooltipContent>Draw new strip</TooltipContent>
          </Tooltip>
        </ToggleGroup>

        <Separator orientation="vertical" className="h-7" />

        {/* Config controls */}
        <div className="flex items-center gap-1.5">
          {!isElectronEnvironment() && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9" onClick={handlePickConfigFolder}>
                  <FolderOpen className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Set configs folder</TooltipContent>
            </Tooltip>
          )}

          <DropdownMenu.Root>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenu.Trigger asChild>
                  <Button variant="ghost" size="icon" className="h-9 w-9">
                    <Save className="h-4 w-4" />
                  </Button>
                </DropdownMenu.Trigger>
              </TooltipTrigger>
              <TooltipContent>Save config</TooltipContent>
            </Tooltip>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="start"
                sideOffset={8}
                className="z-50 min-w-[180px] rounded-md border border-border bg-card p-1.5 text-card-foreground shadow-md"
              >
                {configName && (
                  <DropdownMenu.Item
                    onSelect={(event) => {
                      event.preventDefault();
                      void handleSaveToCurrentConfig();
                    }}
                    className="flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground"
                  >
                    Save to current
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Item
                  onSelect={(event) => {
                    event.preventDefault();
                    void handleSaveAsNewConfig();
                  }}
                  className="flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground"
                >
                  Save as new config
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={handleLoadConfig}>
                <FileUp className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Load config</TooltipContent>
          </Tooltip>
        </div>

        {/* Config status */}
        {configName && (
          <>
            <Separator orientation="vertical" className="h-7" />
            <div className="flex items-center gap-2 text-xs text-muted-foreground px-2 py-1.5 bg-muted/30 rounded-md flex-1 min-w-0">
              <FileJson className="h-3.5 w-3.5 text-primary/70" />
              <span className="truncate font-medium">{configName}</span>
            </div>
          </>
        )}

        <div className="ml-auto flex items-center gap-2">
          <RustStatus />
          <ConnectionStatus />
        </div>

        {/* Hidden file inputs */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={svgInputRef}
          type="file"
          accept=".svg,image/svg+xml"
          onChange={handleSvgChange}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={handleConfigUpload}
          className="hidden"
        />
      </div>
    </TooltipProvider>
  );
}
