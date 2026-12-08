'use client';
import { useMemo, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  ChevronDown,
  Footprints,
  GripVertical,
  MoreVertical,
  Plane,
  Plus,
  RefreshCw,
  TrainFront,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTripContext } from '@/components/shared/trip-context';
import { useDeleteStop, useMoveStop, useSetMode, useStops } from '@/lib/hooks/useStops';
import { ModeSheet } from '@/components/route/mode-sheet';
import { StopSheet } from '@/components/route/stop-sheet';
import { MODES, sortStops, stopWarnings, type TravelMode } from '@/lib/route';
import { dayNumber, tripDate } from '@/lib/finance';
import { formatDateTime } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';
import type { StopRow } from '@/lib/api/stops';

const MODE_ICONS: Record<TravelMode, typeof Car> = {
  car: Car,
  bus: Bus,
  train: TrainFront,
  flight: Plane,
  bike: Bike,
  walk: Footprints,
};

function formatStay(min: number | null): string | null {
  if (min == null || min <= 0) return null;
  if (min >= 1440) {
    const nights = Math.round(min / 1440);
    return `${nights} ${nights === 1 ? 'night' : 'nights'}`;
  }
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h && m) return `${h} h ${m} m`;
  if (h) return `${h} h`;
  return `${m} m`;
}

function SortableStopCard({
  stop,
  index,
  total,
  tripStart,
  tripTz,
  warnings,
  readOnly,
  onEdit,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  stop: StopRow;
  index: number;
  total: number;
  tripStart: string;
  tripTz: string;
  warnings: string[];
  readOnly: boolean;
  onEdit: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: stop.id,
    disabled: readOnly,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const roleLabel = index === 0 ? 'START' : index === total - 1 ? 'DESTINATION' : `Stop ${index}`;
  const refIso = stop.arrive_at ?? stop.depart_at;
  const dNum = refIso ? dayNumber(tripDate(refIso, tripTz), tripStart) : null;
  const stayText = formatStay(stop.stay_minutes);
  const canDelete = total > 2;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border border-border bg-surface p-3.5 shadow-xs ${isDragging ? 'opacity-70 ring-2 ring-primary' : ''}`}
    >
      <div className="flex items-start gap-2">
        {!readOnly && (
          <button
            type="button"
            aria-label={`Reorder ${stop.name}`}
            style={{ touchAction: 'none' }}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/60 cursor-grab active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-5 w-5" />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-base font-bold text-foreground">{stop.name}</h3>
            <Badge variant={index === 0 || index === total - 1 ? 'default' : 'secondary'}>{roleLabel}</Badge>
            {dNum !== null && dNum >= 1 && <Badge variant="outline">Day {dNum}</Badge>}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            {stop.arrive_at && <span>Arr {formatDateTime(stop.arrive_at, tripTz)}</span>}
            {stop.depart_at && <span>Dep {formatDateTime(stop.depart_at, tripTz)}</span>}
            {stayText && <span className="font-medium text-foreground">{stayText}</span>}
          </div>

          {stop.notes && <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">{stop.notes}</p>}

          {warnings.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {warnings.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-medium text-foreground border border-orange-200"
                >
                  <AlertTriangle className="h-3 w-3 text-accent" />
                  {w}
                </span>
              ))}
            </div>
          )}
        </div>

        {!readOnly && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Options for ${stop.name}`}>
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
              <DropdownMenuItem disabled={index === 0} onClick={onMoveUp}>
                Move up
              </DropdownMenuItem>
              <DropdownMenuItem disabled={index === total - 1} onClick={onMoveDown}>
                Move down
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!canDelete}
                onClick={onDelete}
                className="text-negative focus:text-negative"
              >
                {canDelete ? 'Delete stop' : 'Keep at least 2 stops'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}

export default function RoutePage() {
  const { trip, isActive, isClosed } = useTripContext();
  const { data: stops, isLoading, isError, error, refetch } = useStops(trip.id);
  const moveStop = useMoveStop(trip.id);
  const setModeMut = useSetMode(trip.id);
  const deleteStopMut = useDeleteStop(trip.id);

  const readOnly = isClosed || !isActive;

  const [modeTarget, setModeTarget] = useState<{ stop: StopRow; nextStop: StopRow } | null>(null);
  const [stopSheetOpen, setStopSheetOpen] = useState(false);
  const [afterId, setAfterId] = useState<string | null>(null);
  const [editingStop, setEditingStop] = useState<StopRow | null>(null);

  const sorted = useMemo(() => sortStops(stops ?? []), [stops]);
  const warningsMap = useMemo(
    () => stopWarnings(sorted.map((s) => ({ id: s.id, arriveAt: s.arrive_at, departAt: s.depart_at }))),
    [sorted]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const to = sorted.findIndex((s) => s.id === over.id);
    if (to >= 0) moveStop.mutate({ id: String(active.id), toIndex: to });
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-border bg-surface p-6 text-center space-y-3">
        <p className="text-sm text-foreground">{friendlyError(error)}</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={sorted.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          {sorted.map((stop, idx) => {
            const next = sorted[idx + 1];
            const modeMeta = stop.mode_to_next ? MODES.find((m) => m.id === stop.mode_to_next) : null;
            const ModeIcon = stop.mode_to_next ? MODE_ICONS[stop.mode_to_next] : null;

            return (
              <div key={stop.id} className="space-y-1">
                <SortableStopCard
                  stop={stop}
                  index={idx}
                  total={sorted.length}
                  tripStart={trip.start_date}
                  tripTz={trip.timezone}
                  warnings={warningsMap.get(stop.id) ?? []}
                  readOnly={readOnly}
                  onEdit={() => {
                    setEditingStop(stop);
                    setAfterId(null);
                    setStopSheetOpen(true);
                  }}
                  onMoveUp={() => moveStop.mutate({ id: stop.id, toIndex: idx - 1 })}
                  onMoveDown={() => moveStop.mutate({ id: stop.id, toIndex: idx + 1 })}
                  onDelete={() => deleteStopMut.mutate(stop.id)}
                />

                {next && (
                  <div className="flex flex-col items-start gap-1.5 pl-6 py-1">
                    <div
                      className={`flex flex-wrap items-center gap-2 border-l-2 pl-4 py-1 ${
                        modeMeta ? 'border-border' : 'border-dashed border-accent'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => setModeTarget({ stop, nextStop: next })}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                          modeMeta
                            ? 'border border-border bg-surface text-foreground hover:bg-muted/50'
                            : 'bg-accent text-accent-foreground hover:opacity-90'
                        } ${readOnly ? 'cursor-default' : 'cursor-pointer'}`}
                      >
                        {ModeIcon && <ModeIcon className="h-3.5 w-3.5" />}
                        <span>{modeMeta ? modeMeta.label : 'Choose how you travel'}</span>
                        {!readOnly && <ChevronDown className="h-3.5 w-3.5 opacity-60" />}
                      </button>

                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStop(null);
                            setAfterId(stop.id);
                            setStopSheetOpen(true);
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-primary hover:bg-primary-soft cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add stop here
                        </button>
                      )}
                    </div>

                    {sorted.length === 2 && idx === 0 && !readOnly && (
                      <p className="pl-4 text-xs text-muted-foreground">
                        Add stops in between, like Jaipur or Pushkar.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </SortableContext>
      </DndContext>

      {!readOnly && (
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => {
            setEditingStop(null);
            setAfterId(null);
            setStopSheetOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Add a stop at the end
        </Button>
      )}

      <ModeSheet
        open={Boolean(modeTarget)}
        onOpenChange={(o) => !o && setModeTarget(null)}
        currentMode={modeTarget?.stop.mode_to_next ?? null}
        fromName={modeTarget?.stop.name ?? ''}
        toName={modeTarget?.nextStop.name ?? ''}
        onSelect={(mode) => {
          if (modeTarget) {
            setModeMut.mutate({ stopId: modeTarget.stop.id, mode });
          }
        }}
      />

      <StopSheet
        open={stopSheetOpen}
        onOpenChange={setStopSheetOpen}
        tripId={trip.id}
        timezone={trip.timezone}
        afterId={afterId}
        editing={editingStop}
      />
    </div>
  );
}
