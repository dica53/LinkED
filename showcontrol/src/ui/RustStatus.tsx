import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Cpu, AlertTriangle, XCircle, RotateCw } from 'lucide-react';

const isElectron = () => !!window.electronAPI?.isElectron;

export function RustStatus() {
  const [status, setStatus] = useState<RustStatusInfo>({ status: 'stopped', error: null });

  useEffect(() => {
    if (!isElectron()) return;

    window.electronAPI!.getRustStatus().then(setStatus);
    const cleanup = window.electronAPI!.onRustStatus(setStatus);
    return cleanup;
  }, []);

  if (!isElectron()) return null;

  const handleRestart = () => {
    window.electronAPI!.restartRust();
  };

  const config = {
    running: { variant: 'success' as const, label: 'rkbx_link', Icon: Cpu },
    stopped: { variant: 'info' as const, label: 'rkbx_link stopped', Icon: XCircle },
    error: { variant: 'error' as const, label: 'rkbx_link error', Icon: AlertTriangle },
    'not-found': { variant: 'error' as const, label: 'rkbx_link not found', Icon: AlertTriangle },
  };

  const { variant, label, Icon } = config[status.status];

  return (
    <div className="flex items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant={variant} className="gap-1.5 px-2 py-1 cursor-default">
            <Icon className={`h-3 w-3 ${status.status === 'stopped' ? 'animate-pulse' : ''}`} />
            <span className="text-[10px] tracking-wider uppercase">{label}</span>
          </Badge>
        </TooltipTrigger>
        {status.error && (
          <TooltipContent>{status.error}</TooltipContent>
        )}
      </Tooltip>

      {status.status !== 'running' && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleRestart}>
              <RotateCw className="h-3 w-3" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Restart rkbx_link</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
