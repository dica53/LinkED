import { cn } from '@/lib/utils';
import { normalizeHexColor } from '@/lib/color';
import { useColorSchemeStore } from '@/stores/colorSchemeStore';

interface ColorPickerFieldProps {
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
  showScheme?: boolean;
  showValue?: boolean;
  className?: string;
  inputClassName?: string;
  inputLabel?: string;
}

export function ColorPickerField({
  value,
  onChange,
  disabled = false,
  showScheme = true,
  showValue = true,
  className,
  inputClassName,
  inputLabel = 'Choose color',
}: ColorPickerFieldProps) {
  const colors = useColorSchemeStore((state) => state.colors);
  const normalizedValue = normalizeHexColor(value);

  return (
    <div className={cn('flex flex-col gap-2', disabled && 'opacity-60', className)}>
      <input
        type="color"
        value={normalizedValue}
        disabled={disabled}
        aria-label={inputLabel}
        onChange={(event) => onChange(normalizeHexColor(event.target.value, normalizedValue))}
        className={cn('theme-color-input', inputClassName)}
      />

      {showValue && (
        <div className="rounded-md border border-primary/15 bg-background/55 px-2 py-1 font-mono text-[11px] tracking-[0.14em] text-foreground/70">
          {normalizedValue.toUpperCase()}
        </div>
      )}

      {showScheme && colors.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {colors.map((color) => {
            const selected = color.hex === normalizedValue;

            return (
              <button
                key={color.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange(color.hex)}
                title={`${color.name} (${color.hex.toUpperCase()})`}
                aria-label={`Use ${color.name} ${color.hex.toUpperCase()}`}
                className={cn(
                  'h-7 w-7 rounded-full ring-2 transition-transform',
                  selected
                    ? 'scale-110 ring-primary shadow-[0_0_0_1px_rgba(255,255,255,0.18)]'
                    : 'ring-white/15 hover:scale-105 hover:ring-primary/55',
                )}
                style={{ backgroundColor: color.hex }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
