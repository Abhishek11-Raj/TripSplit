'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2, Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { reconcileTimes } from '@/lib/route';
import { useInsertStop } from '@/lib/hooks/useStops';
import { rebaseEdit, saveStopEdit, type StopRow } from '@/lib/api/stops';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';
import { toDatetimeLocalValue } from '@/lib/format';

interface StopSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  timezone: string;
  afterId: string | null;
  editing?: StopRow | null;
}

export function StopSheet({ open, onOpenChange, tripId, timezone, afterId, editing }: StopSheetProps) {
  const qc = useQueryClient();
  const insertMut = useInsertStop(tripId);

  const [name, setName] = useState('');
  const [arriveLocal, setArriveLocal] = useState('');
  const [departLocal, setDepartLocal] = useState('');
  const [stayMinutes, setStayMinutes] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);

  const [prevKey, setPrevKey] = useState('');
  const currentKey = `${open}-${editing?.id ?? 'new'}-${editing?.version ?? 0}-${afterId ?? 'end'}`;
  if (open && currentKey !== prevKey) {
    setPrevKey(currentKey);
    setName(editing?.name ?? '');
    setArriveLocal(toDatetimeLocalValue(editing?.arrive_at ?? null, timezone));
    setDepartLocal(toDatetimeLocalValue(editing?.depart_at ?? null, timezone));
    setStayMinutes(editing?.stay_minutes ?? null);
    setNotes(editing?.notes ?? '');
    setWarning(null);
  }

  function toIsoOrNull(localStr: string): string | null {
    if (!localStr) return null;
    const ms = Date.parse(localStr);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }

  function applyReconcile(nextArrive: string, nextDepart: string, nextStay: number | null, changed: 'arrive' | 'depart' | 'stay') {
    const res = reconcileTimes(
      {
        arriveAt: toIsoOrNull(nextArrive),
        departAt: toIsoOrNull(nextDepart),
        stayMinutes: nextStay,
      },
      changed
    );
    setArriveLocal(toDatetimeLocalValue(res.arriveAt, timezone));
    setDepartLocal(toDatetimeLocalValue(res.departAt, timezone));
    setStayMinutes(res.stayMinutes);
    setWarning(res.warning);
  }

  function adjustStay(deltaMin: number) {
    const next = Math.max(0, (stayMinutes ?? 0) + deltaMin);
    setStayMinutes(next);
    applyReconcile(arriveLocal, departLocal, next, 'stay');
  }

  const trimmedName = name.trim();
  const canSave = trimmedName.length >= 1 && trimmedName.length <= 100 && !saving && !insertMut.isPending;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave) return;

    const patch = {
      name: trimmedName,
      arrive_at: toIsoOrNull(arriveLocal),
      depart_at: toIsoOrNull(departLocal),
      stay_minutes: stayMinutes,
      notes: notes.trim() || null,
    };

    if (editing) {
      setSaving(true);
      try {
        await saveStopEdit(editing.id, editing.version, patch);
        await qc.invalidateQueries({ queryKey: qk.stops(tripId) });
        onOpenChange(false);
        toast.success('Stop updated');
      } catch (err) {
        if ((err as { message?: string })?.message === 'VERSION_CONFLICT') {
          setConflictOpen(true);
        } else {
          toast.error(friendlyError(err));
        }
      } finally {
        setSaving(false);
      }
    } else {
      const id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2);
      await insertMut.mutateAsync({
        id,
        afterId,
        name: trimmedName,
        arriveAt: patch.arrive_at,
        departAt: patch.depart_at,
        stayMinutes: patch.stay_minutes,
        notes: patch.notes,
      });
      onOpenChange(false);
    }
  }

  async function handleKeepMine() {
    if (!editing) return;
    setConflictOpen(false);
    setSaving(true);
    try {
      await rebaseEdit(editing.id, {
        name: trimmedName,
        arrive_at: toIsoOrNull(arriveLocal),
        depart_at: toIsoOrNull(departLocal),
        stay_minutes: stayMinutes,
        notes: notes.trim() || null,
      });
      await qc.invalidateQueries({ queryKey: qk.stops(tripId) });
      onOpenChange(false);
      toast.success('Your changes were saved');
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleUseTheirs() {
    setConflictOpen(false);
    await qc.invalidateQueries({ queryKey: qk.stops(tripId) });
    onOpenChange(false);
  }

  const stayHours = stayMinutes != null ? Math.floor(stayMinutes / 60) : 0;
  const stayMins = stayMinutes != null ? stayMinutes % 60 : 0;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{editing ? 'Edit stop' : afterId ? 'Insert stop' : 'Add stop'}</SheetTitle>
          </SheetHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="stop-name">Place name</Label>
              <Input
                id="stop-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ajmer"
                maxLength={100}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="stop-arrive">Arrives</Label>
                <Input
                  id="stop-arrive"
                  type="datetime-local"
                  value={arriveLocal}
                  onChange={(e) => {
                    setArriveLocal(e.target.value);
                    applyReconcile(e.target.value, departLocal, stayMinutes, 'arrive');
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stop-depart">Departs</Label>
                <Input
                  id="stop-depart"
                  type="datetime-local"
                  value={departLocal}
                  onChange={(e) => {
                    setDepartLocal(e.target.value);
                    applyReconcile(arriveLocal, e.target.value, stayMinutes, 'depart');
                  }}
                />
              </div>
            </div>

            {warning && (
              <p className="flex items-center gap-1.5 rounded-lg bg-orange-50 px-3 py-2 text-sm font-medium text-foreground border border-orange-200">
                <AlertTriangle className="h-4 w-4 text-accent shrink-0" />
                {warning}
              </p>
            )}

            <div className="space-y-1.5">
              <Label>Stay length</Label>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <Button type="button" variant="outline" size="sm" onClick={() => adjustStay(-60)} aria-label="Decrease hours">
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <span className="w-14 text-center text-sm font-semibold tabular-nums">{stayHours} h</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => adjustStay(60)} aria-label="Increase hours">
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button type="button" variant="outline" size="sm" onClick={() => adjustStay(-15)} aria-label="Decrease minutes">
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <span className="w-14 text-center text-sm font-semibold tabular-nums">{stayMins} m</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => adjustStay(15)} aria-label="Increase minutes">
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="stop-notes">Notes</Label>
                <span className="text-sm text-muted-foreground tabular-nums">{notes.length}/1000</span>
              </div>
              <textarea
                id="stop-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Hotel check-in, train number, meeting spot…"
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <Button type="submit" className="w-full" disabled={!canSave}>
              {(saving || insertMut.isPending) && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Save stop' : 'Add stop'}
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={conflictOpen} onOpenChange={setConflictOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Someone edited this stop</DialogTitle>
            <DialogDescription>
              Another member saved changes to this stop while you were editing. Choose which version to keep.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={handleUseTheirs}>
              Use theirs
            </Button>
            <Button onClick={handleKeepMine}>Keep my changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
