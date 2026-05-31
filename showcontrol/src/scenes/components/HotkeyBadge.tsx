import { HotkeyBinding } from '../../types/scene';
import { formatHotkey } from '../utils/hotkeyUtils';
import { cn } from '@/lib/utils';
import { Keyboard } from 'lucide-react';

interface HotkeyBadgeProps {
  hotkey: HotkeyBinding;
  size?: 'sm' | 'md';
  className?: string;
}

export function HotkeyBadge({ hotkey, size = 'md', className }: HotkeyBadgeProps) {
  const formatted = formatHotkey(hotkey);

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded font-mono',
        'bg-muted/60 text-muted-foreground border border-muted-foreground/20',
        size === 'sm' && 'px-1.5 py-0.5 text-[10px]',
        size === 'md' && 'px-2 py-1 text-xs',
        className
      )}
    >
      <Keyboard className={cn(size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3')} />
      <span>{formatted}</span>
    </div>
  );
}
