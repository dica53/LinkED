import { useState } from 'react';
import { FeatureReadout } from './FeatureReadout';
import { StripList } from './StripList';
import { StripInspector } from './StripInspector';
import { OutputControls } from './OutputControls';
import { ScenePanel } from '@/scenes/components';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { PanelRight, Activity, Layers, Sliders, Sparkles, Film } from 'lucide-react';

function SectionHeader({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
      <Icon className="h-4 w-4 text-primary" />
      {children}
    </div>
  );
}

function SidebarSection({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`px-5 py-5 ${className ?? ''}`}>
      {children}
    </div>
  );
}

function SidebarContent() {
  return (
    <div className="flex flex-col">
      {/* Live Data */}
      <SidebarSection>
        <SectionHeader icon={Activity}>Live Data</SectionHeader>
        <FeatureReadout />
      </SidebarSection>

      <Separator />

      {/* Scenes */}
      <SidebarSection>
        <SectionHeader icon={Film}>Scenes</SectionHeader>
        <ScenePanel />
      </SidebarSection>

      <Separator />

      {/* Output */}
      <SidebarSection>
        <SectionHeader icon={Sparkles}>Output</SectionHeader>
        <OutputControls />
      </SidebarSection>

      <Separator />

      {/* Strips */}
      <SidebarSection>
        <SectionHeader icon={Layers}>Strips</SectionHeader>
        <StripList />
      </SidebarSection>

      <Separator />

      {/* Inspector */}
      <SidebarSection>
        <SectionHeader icon={Sliders}>Inspector</SectionHeader>
        <StripInspector />
      </SidebarSection>
    </div>
  );
}

export function Sidebar() {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-[320px] flex-col border-l border-sidebar-border bg-sidebar min-h-0">
        <div className="flex-1 min-h-0 overflow-y-scroll">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile sheet trigger */}
      <div className="lg:hidden fixed bottom-5 right-5 z-50">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button
              size="icon"
              className="h-12 w-12 rounded-full shadow-lg glow-cyan"
            >
              <PanelRight className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[320px] p-0 flex flex-col">
            <SheetHeader className="px-5 py-3 border-b border-sidebar-border">
              <SheetTitle className="text-sm font-medium">Controls</SheetTitle>
            </SheetHeader>
            <div className="flex-1 min-h-0 overflow-y-scroll">
              <SidebarContent />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
