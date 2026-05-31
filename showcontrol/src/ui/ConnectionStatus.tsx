import { useRealtimeStore } from '../stores/realtimeStore';
import { Badge } from '@/components/ui/badge';
import { Wifi, WifiOff, Loader2, LucideIcon } from 'lucide-react';
import { WsStatus } from '../types';

interface StatusConfigEntry {
  variant: 'success' | 'info' | 'error';
  label: string;
  icon: LucideIcon;
}

type StatusConfig = Record<WsStatus, StatusConfigEntry>;

export function ConnectionStatus() {
  const wsStatus = useRealtimeStore((s) => s.wsStatus);

  const statusConfig: StatusConfig = {
    connected: {
      variant: 'success',
      label: 'Connected',
      icon: Wifi,
    },
    connecting: {
      variant: 'info',
      label: 'connecting',
      icon: Loader2,
    },
    disconnected: {
      variant: 'error',
      label: 'Disconnected',
      icon: WifiOff,
    },
  };

  const config = statusConfig[wsStatus];
  const Icon = config.icon;

  return (
    <div className="flex items-center gap-2">
      <Badge variant={config.variant} className="gap-1.5 px-2 py-1">
        <Icon
          className={`h-3 w-3 ${wsStatus === 'connecting' ? 'animate-spin' : ''}`}
        />
        <span
          className={`text-[10px] tracking-wider ${
            wsStatus === 'connecting' ? 'lowercase' : 'uppercase'
          }`}
        >
          {config.label}
        </span>
      </Badge>
    </div>
  );
}
