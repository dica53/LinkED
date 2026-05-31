import { useAppStore } from '../stores/appStore';
import { EffectType } from '../types';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { X, Lightbulb } from 'lucide-react';

const formatEffectLabel = (type: EffectType) =>
  type.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase());

export function StripList() {
  const strips = useAppStore((s) => s.strips);
  const selectedStripId = useAppStore((s) => s.selectedStripId);
  const selectStrip = useAppStore((s) => s.selectStrip);
  const removeStrip = useAppStore((s) => s.removeStrip);

  if (strips.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center">
        <div className="rounded-full bg-muted/50 p-3 mb-3">
          <Lightbulb className="h-6 w-6 text-muted-foreground" />
        </div>
        <p className="text-sm font-medium text-muted-foreground">No strips yet</p>
        <p className="text-xs text-muted-foreground/60 mt-2 max-w-[180px] leading-relaxed">
          Click the pen icon and drag on the canvas to create a strip
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {strips.map((strip) => {
        const autoName = `${formatEffectLabel(strip.effect.type)} (${strip.ledCount})`;
        const displayName = strip.name && strip.name.trim().length > 0 ? strip.name : autoName;
        const isSelected = strip.id === selectedStripId;
        const colorHex = '#' + strip.effect.color.toString(16).padStart(6, '0');

        return (
          <div
            key={strip.id}
            className={cn(
              "group relative flex items-center gap-3 rounded-lg",
              "px-3 py-2 cursor-pointer transition-all",
              "hover:bg-sidebar-accent/80 border border-transparent",
              isSelected && "bg-sidebar-accent border-primary/30 shadow-sm glow-cyan"
            )}
            onClick={() => selectStrip(strip.id)}
          >
            {/* Color indicator */}
            <div
              className="w-3.5 h-3.5 rounded-full ring-2 ring-white/10 shrink-0 shadow-sm"
              style={{
                backgroundColor: colorHex,
                boxShadow: `0 0 8px ${colorHex}40`
              }}
            />

            {/* Strip info */}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-foreground truncate leading-tight">
                {displayName}
              </div>
              <div className="text-[10px] text-muted-foreground/80 uppercase tracking-wider mt-0.5">
                {strip.ledCount} LEDs · {formatEffectLabel(strip.effect.type)}
              </div>
            </div>

            {/* Delete button */}
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity",
                "hover:bg-destructive hover:text-destructive-foreground"
              )}
              onClick={(e) => {
                e.stopPropagation();
                removeStrip(strip.id);
              }}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}
