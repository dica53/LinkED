import type { ConnectionStatus } from '../types';
import { Badge } from '@/components/ui/badge';

interface HeaderProps {
  connectionStatus: ConnectionStatus;
}

const statusLabels: Record<ConnectionStatus, string> = {
  connected: 'Connected',
  connecting: 'Connecting',
  disconnected: 'Disconnected',
};

const statusVariants: Record<ConnectionStatus, 'success' | 'info' | 'error'> = {
  connected: 'success',
  connecting: 'info',
  disconnected: 'error',
};

export function Header({ connectionStatus }: HeaderProps) {
  const isConnecting = connectionStatus === 'connecting';
  return (
    <header className="flex justify-between items-center px-2">
      <h1 className="font-mono text-lg font-semibold tracking-[0.2em] text-primary uppercase">
        Rekordbox Stream
      </h1>
      <Badge
        variant={statusVariants[connectionStatus]}
        className="flex items-center gap-2 px-3.5 py-1.5 text-xs uppercase tracking-wide"
      >
        <span className={`w-1.5 h-1.5 rounded-full bg-current ${isConnecting ? 'animate-pulse-dot' : ''}`} />
        {statusLabels[connectionStatus]}
      </Badge>
    </header>
  );
}
