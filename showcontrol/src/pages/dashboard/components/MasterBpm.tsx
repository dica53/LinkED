import { Card } from '@/components/ui/card';

interface MasterBpmProps {
  bpm: number;
}

export function MasterBpm({ bpm }: MasterBpmProps) {
  return (
    <Card className="flex items-baseline justify-center gap-3 py-5 px-8">
      <span className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">
        Master BPM
      </span>
      <span className="font-mono text-5xl font-bold text-primary tabular-nums">
        {bpm > 0 ? bpm.toFixed(1) : '---'}
      </span>
      <span className="font-mono text-base font-medium text-muted-foreground">
        BPM
      </span>
    </Card>
  );
}
