'use client';
import { Bike, Bus, Car, Footprints, Plane, TrainFront } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { MODES, type TravelMode } from '@/lib/route';

const ICON_MAP: Record<TravelMode, typeof Car> = {
  car: Car,
  bus: Bus,
  train: TrainFront,
  flight: Plane,
  bike: Bike,
  walk: Footprints,
};

interface ModeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentMode: TravelMode | null;
  fromName: string;
  toName: string;
  onSelect: (mode: TravelMode) => void;
}

export function ModeSheet({ open, onOpenChange, currentMode, fromName, toName, onSelect }: ModeSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>How are you travelling?</SheetTitle>
          <SheetDescription>
            {fromName} → {toName}
          </SheetDescription>
        </SheetHeader>

        <div className="grid grid-cols-3 gap-2.5">
          {MODES.map((m) => {
            const Icon = ICON_MAP[m.id];
            const active = currentMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onSelect(m.id);
                  onOpenChange(false);
                }}
                className={`flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                  active
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border bg-surface text-foreground hover:bg-muted/50'
                }`}
              >
                <Icon className="h-6 w-6" />
                <span className="text-center leading-tight">{m.label}</span>
              </button>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
