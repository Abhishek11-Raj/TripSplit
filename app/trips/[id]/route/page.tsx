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
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  MoreVertical,
  Plane,
  Plus,
  RefreshCw,
  Sparkles,
  TrainFront,
} from 'lucide-react';
import { toast } from 'sonner';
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
import { useDeleteStop, useMoveStop, useSetMode, useSetStopCoords, useStops } from '@/lib/hooks/useStops';
import { ModeSheet } from '@/components/route/mode-sheet';
import { StopSheet } from '@/components/route/stop-sheet';
import { StopGuideSheet } from '@/components/route/stop-guide-sheet';
import { RouteMapView } from '@/components/route/route-map-view';
import type { MapStop } from '@/components/route/route-map';
import { MODES, sortStops, stopWarnings, type TravelMode } from '@/lib/route';
import { estimateBetween, geocode, isValidCoord, type LatLng } from '@/lib/route/geo';
import { dayNumber, tripDate } from '@/lib/finance';
import { formatDateTime } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';
import type { StopRow } from '@/lib/api/stops';

const AI_ENABLED = process.env.NEXT_PUBLIC_AI_ENABLED === '1';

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

function coordsOf(stop: StopRow): LatLng | null {
  if (stop.lat == null || stop.lng == null) return null;
  const coord = { lat: stop.lat, lng: stop.lng };
  return isValidCoord(coord) ? coord : null;
}

function formatEstimateTime(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} m` : `${h} h`;
}

function SortableStopCard({
  stop,
  index,
  total,
  tripStart,
  tripTz,
  warnings,
  readOnly,
  hasCoords,
  geocoding,
  onEdit,
  onMoveUp,
  onMoveDown,
  onDelete,
  onFindOnMap,
  showGuide,
  onGuide,
}: {
  stop: StopRow;
  index: number;
  total: number;
  tripStart: string;
  tripTz: string;
  warnings: string[];
  readOnly: boolean;
  hasCoords: boolean;
  geocoding: boolean;
  onEdit: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onFindOnMap: () => void;
  showGuide: boolean;
  onGuide: () => void;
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
  const derivedStay =
    stop.stay_minutes ??
    (stop.arrive_at && stop.depart_at
      ? Math.max(0, Math.round((Date.parse(stop.depart_at) - Date.parse(stop.arrive_at)) / 60000))
      : null);
  const stayText = formatStay(derivedStay);
  const arrivalText = stop.arrive_at ? `Arrive ${formatDateTime(stop.arrive_at, tripTz)}` : null;
  const departureText = stop.depart_at ? `Leave ${formatDateTime(stop.depart_at, tripTz)}` : null;
  const timesText = [arrivalText, departureText].filter(Boolean).join(' · ');
  const canDelete = total > 2;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border border-border bg-surface p-3 shadow-xs ${isDragging ? 'opacity-70 ring-2 ring-primary' : ''}`}
    >
      <div className="flex items-start gap-1.5">
        {!readOnly && (
          <button
            type="button"
            aria-label={`Reorder ${stop.name}`}
            style={{ touchAction: 'none' }}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-grab active:cursor-grabbing"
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

          {(timesText || stayText) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {timesText && <span className="tabular-nums">{timesText}</span>}
              {stayText && (
                <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-sm font-semibold text-foreground">
                  Stay · {stayText}
                </span>
              )}
            </div>
          )}

          {stop.notes && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{stop.notes}</p>}

          {warnings.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {warnings.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-sm font-medium text-foreground border border-orange-200"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-accent" />
                  {w}
                </span>
              ))}
            </div>
          )}

          {!readOnly && !hasCoords && (
            <button
              type="button"
              onClick={onFindOnMap}
              disabled={geocoding}
              className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-1 text-sm font-semibold text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {geocoding ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
              {geocoding ? 'Finding…' : 'Find on map'}
            </button>
          )}

          {showGuide && (
            <button
              type="button"
              onClick={onGuide}
              aria-label={`AI Travel Guide for ${stop.name}`}
              className="mt-1 inline-flex max-w-full min-h-[44px] items-center gap-1.5 rounded-md px-1 text-sm font-semibold text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="truncate">AI Travel Guide</span>
            </button>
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
              {showGuide && (
                <DropdownMenuItem onClick={onGuide}>
                  <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                  AI Travel Guide
                </DropdownMenuItem>
              )}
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
  const setCoordsMut = useSetStopCoords(trip.id);
  const deleteStopMut = useDeleteStop(trip.id);

  const readOnly = isClosed || !isActive;

  const [modeTarget, setModeTarget] = useState<{ stop: StopRow; nextStop: StopRow } | null>(null);
  const [stopSheetOpen, setStopSheetOpen] = useState(false);
  const [afterId, setAfterId] = useState<string | null>(null);
  const [editingStop, setEditingStop] = useState<StopRow | null>(null);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [geocodingId, setGeocodingId] = useState<string | null>(null);
  const [guideStop, setGuideStop] = useState<StopRow | null>(null);
  const [guideHidden, setGuideHidden] = useState<Record<string, boolean>>({});

  const sorted = useMemo(() => sortStops(stops ?? []), [stops]);
  const warningsMap = useMemo(
    () => stopWarnings(sorted.map((s) => ({ id: s.id, arriveAt: s.arrive_at, departAt: s.depart_at }))),
    [sorted]
  );
  const mapStops = useMemo<MapStop[]>(
    () =>
      sorted.flatMap((s) => {
        const coord = coordsOf(s);
        return coord ? [{ id: s.id, name: s.name, lat: coord.lat, lng: coord.lng, mode: s.mode_to_next }] : [];
      }),
    [sorted]
  );

  const stopsMissingLocation = sorted.length - mapStops.length;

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

  async function handleFindOnMap(stop: StopRow) {
    if (geocodingId) return;
    setGeocodingId(stop.id);
    try {
      const coord = await geocode(stop.name);
      if (!coord) {
        toast.error('We could not find that place on the map. Try a more specific name.');
        return;
      }
      await setCoordsMut.mutateAsync({ id: stop.id, version: stop.version, lat: coord.lat, lng: coord.lng });
      toast.success(`${stop.name} added to the map`);
    } catch {
      // useSetStopCoords surfaces the storage error in a toast.
    } finally {
      setGeocodingId(null);
    }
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Route view"
          className="inline-flex rounded-full border border-border bg-surface p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'list'}
            onClick={() => setView('list')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              view === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'map'}
            onClick={() => setView('map')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              view === 'map' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            Map
          </button>
        </div>
        <span className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {stopsMissingLocation > 0
            ? `${stopsMissingLocation} ${stopsMissingLocation === 1 ? 'stop needs' : 'stops need'} a location`
            : 'All stops on map'}
        </span>
      </div>

      {view === 'map' && (
        <div className="space-y-2">
          <RouteMapView stops={mapStops} />
          <p className="text-sm text-muted-foreground">
            Map data © OpenStreetMap contributors. Line colour shows the travel mode. Travel times and distances are
            rough estimates, not live navigation directions.
          </p>
          {stopsMissingLocation > 0 && (
            <p className="text-sm text-muted-foreground">
              {stopsMissingLocation} {stopsMissingLocation === 1 ? 'stop is' : 'stops are'} hidden until {stopsMissingLocation === 1 ? 'it has' : 'they have'} a location. Switch to List and use &ldquo;Find on map&rdquo; for each stop.
            </p>
          )}
        </div>
      )}

      {view === 'list' && (
        <>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={sorted.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          {sorted.map((stop, idx) => {
            const next = sorted[idx + 1];
            const modeMeta = stop.mode_to_next ? MODES.find((m) => m.id === stop.mode_to_next) : null;
            const ModeIcon = stop.mode_to_next ? MODE_ICONS[stop.mode_to_next] : null;
            const fromCoord = coordsOf(stop);
            const toCoord = next ? coordsOf(next) : null;
            const legEstimate =
              fromCoord && toCoord ? estimateBetween(fromCoord, toCoord, stop.mode_to_next ?? 'car') : null;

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
                  hasCoords={Boolean(fromCoord)}
                  geocoding={geocodingId === stop.id}
                  onEdit={() => {
                    setEditingStop(stop);
                    setAfterId(null);
                    setStopSheetOpen(true);
                  }}
                  onMoveUp={() => moveStop.mutate({ id: stop.id, toIndex: idx - 1 })}
                  onMoveDown={() => moveStop.mutate({ id: stop.id, toIndex: idx + 1 })}
                  onDelete={() => deleteStopMut.mutate(stop.id)}
                  onFindOnMap={() => handleFindOnMap(stop)}
                  showGuide={AI_ENABLED && !guideHidden[stop.id]}
                  onGuide={() => setGuideStop(stop)}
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
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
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
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add stop here
                        </button>
                      )}

                      {legEstimate && (
                        <span className="text-sm font-medium text-muted-foreground tabular-nums">
                          ≈ {formatEstimateTime(legEstimate.minutes)} · {legEstimate.km} km (estimate)
                        </span>
                      )}
                    </div>

                    {sorted.length === 2 && idx === 0 && !readOnly && (
                      <p className="pl-4 text-sm text-muted-foreground">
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
        </>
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

      <StopGuideSheet
        key={guideStop?.id ?? 'none'}
        stop={guideStop}
        open={Boolean(guideStop)}
        onClose={() => setGuideStop(null)}
        onError={(stopId) => {
          setGuideHidden((prev) => (prev[stopId] ? prev : { ...prev, [stopId]: true }));
          setTimeout(() => {
            setGuideHidden((prev) => {
              if (!prev[stopId]) return prev;
              const next = { ...prev };
              delete next[stopId];
              return next;
            });
          }, 5 * 60_000);
        }}
      />
    </div>
  );
}
