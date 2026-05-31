import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import Settings2 from 'lucide-react/dist/esm/icons/settings-2';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ColorOrderId } from '@/stores/wledControlStore';
import { WLED_COLOR_ORDER_OPTIONS } from '../patternMeta';

interface WledSettingsProps {
  targetAddress: string;
  targetPort: number;
  commandPort: number;
  ledCount: number;
  colorOrder: ColorOrderId;
  controlsDisabled?: boolean;
  onColorOrderChange: (colorOrder: ColorOrderId) => void;
}

export function WledSettings({
  targetAddress,
  targetPort,
  commandPort,
  ledCount,
  colorOrder,
  controlsDisabled = false,
  onColorOrderChange,
}: WledSettingsProps) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/65 px-2.5 py-1 text-[11px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Open connection settings"
        >
          <Settings2 className="h-3.5 w-3.5" />
          Settings
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-[280px] rounded-xl border border-border/70 bg-card/95 p-3 text-card-foreground shadow-[0_8px_30px_rgba(0,0,0,0.3)] backdrop-blur-sm"
        >
          <div className="grid gap-2 text-xs text-foreground sm:grid-cols-2">
            <div className="rounded-lg border border-border/60 bg-background/60 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Target</div>
              <div className="mt-1 break-all text-[12px]">{targetAddress}</div>
            </div>
            <div className="rounded-lg border border-border/60 bg-background/60 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">LED Count</div>
              <div className="mt-1 text-[12px]">{ledCount}</div>
            </div>
            <div className="rounded-lg border border-border/60 bg-background/60 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Data Port</div>
              <div className="mt-1 text-[12px]">{targetPort}</div>
            </div>
            <div className="rounded-lg border border-border/60 bg-background/60 p-2.5">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Command Port</div>
              <div className="mt-1 text-[12px]">{commandPort}</div>
            </div>
          </div>
          <div className="mt-2 rounded-lg border border-border/60 bg-background/60 p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Color Order</div>
            <div className="mt-1">
              <Select
                value={colorOrder}
                onValueChange={(value) => onColorOrderChange(value as ColorOrderId)}
                disabled={controlsDisabled}
              >
                <SelectTrigger className="h-8 w-full text-xs">
                  <SelectValue placeholder="Select color order" />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  {WLED_COLOR_ORDER_OPTIONS.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
