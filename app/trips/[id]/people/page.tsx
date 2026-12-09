'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, MoreVertical, Settings, UserPlus, Share2, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTripContext } from '@/components/shared/trip-context';
import { useSetUpiId } from '@/lib/hooks/usePayments';
import { isValidUpiId } from '@/lib/share';
import {
  CURRENCIES,
  addGuest,
  setMemberJoined,
  setMemberLeft,
  setMemberRole,
  unlinkMember,
  updateTrip,
  updateTripSchema,
} from '@/lib/api/trips';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';
import { formatDateTime, initials, initialsColor, toDatetimeLocalValue } from '@/lib/format';
import type { MemberRow } from '@/lib/hooks/useMembers';

export default function PeoplePage() {
  const { trip, members, me, isAdmin, isClosed, openInvite } = useTripContext();
  const qc = useQueryClient();
  const setUpiMut = useSetUpiId(trip.id);

  const savedUpi = me?.upi_id ?? '';
  const [upiDraft, setUpiDraft] = useState(savedUpi);
  const [upiError, setUpiError] = useState('');
  const [prevSavedUpi, setPrevSavedUpi] = useState(savedUpi);

  // Keep the draft in sync when the saved UPI ID changes underneath us
  // (for example after a save), without clobbering an in-progress edit.
  if (savedUpi !== prevSavedUpi) {
    setPrevSavedUpi(savedUpi);
    if (upiDraft.trim() === prevSavedUpi.trim()) {
      setUpiDraft(savedUpi);
      setUpiError('');
    }
  }

  const [guestOpen, setGuestOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestWhen, setGuestWhen] = useState<'start' | 'now' | 'custom'>('start');
  const [guestCustom, setGuestCustom] = useState('');
  const [guestPending, setGuestPending] = useState(false);

  const [leaveTarget, setLeaveTarget] = useState<MemberRow | null>(null);
  const [joinedTarget, setJoinedTarget] = useState<MemberRow | null>(null);
  const [joinedValue, setJoinedValue] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sName, setSName] = useState(trip.name);
  const [sOrigin, setSOrigin] = useState(trip.origin);
  const [sDest, setSDest] = useState(trip.destination);
  const [sStart, setSStart] = useState(trip.start_date);
  const [sEnd, setSEnd] = useState(trip.end_date);
  const [sCurrency, setSCurrency] = useState(trip.currency);
  const [sTimezone, setSTimezone] = useState(trip.timezone);
  const [sPending, setSPending] = useState(false);

  async function refreshMembers() {
    await qc.invalidateQueries({ queryKey: qk.members(trip.id) });
  }

  const upiDirty = upiDraft.trim() !== savedUpi.trim();

  async function handleSaveUpi(e: React.FormEvent) {
    e.preventDefault();
    if (!me) return;
    const trimmed = upiDraft.trim();
    if (trimmed && !isValidUpiId(trimmed)) {
      setUpiError('Enter a valid UPI ID (for example name@upi).');
      return;
    }
    setUpiError('');
    try {
      await setUpiMut.mutateAsync({ memberId: me.id, upi: trimmed || null });
      toast.success(trimmed ? 'UPI ID saved' : 'UPI ID cleared');
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function handleClearUpi() {
    if (!me) return;
    setUpiDraft('');
    setUpiError('');
    if (!savedUpi) return;
    try {
      await setUpiMut.mutateAsync({ memberId: me.id, upi: null });
      toast.success('UPI ID cleared');
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function copyUpi(upi: string) {
    try {
      await navigator.clipboard.writeText(upi);
      toast.success('UPI ID copied');
    } catch {
      toast.error('Could not copy. Copy it manually instead.');
    }
  }

  async function handleAddGuest(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = guestName.trim();
    if (!trimmed) {
      toast.error('Enter a name for the guest');
      return;
    }
    setGuestPending(true);
    try {
      let joinedAt: string | null = null;
      if (guestWhen === 'now') joinedAt = new Date().toISOString();
      else if (guestWhen === 'custom' && guestCustom) joinedAt = new Date(guestCustom).toISOString();

      await addGuest(trip.id, trimmed, joinedAt ?? undefined);
      await refreshMembers();
      setGuestName('');
      setGuestOpen(false);
      toast.success(`${trimmed} added as a guest`);
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setGuestPending(false);
    }
  }

  async function handleRole(m: MemberRow, role: 'admin' | 'member') {
    try {
      await setMemberRole(m.id, role);
      await refreshMembers();
      toast.success(role === 'admin' ? `${m.display_name} is now an admin` : `Removed admin from ${m.display_name}`);
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function handleLeave(m: MemberRow) {
    try {
      await setMemberLeft(m.id, new Date().toISOString());
      await refreshMembers();
      setLeaveTarget(null);
      toast.success(`${m.display_name} marked as left`);
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function handleRejoin(m: MemberRow) {
    try {
      await setMemberLeft(m.id, null);
      await refreshMembers();
      toast.success(`${m.display_name} rejoined the trip`);
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function handleSaveJoined(e: React.FormEvent) {
    e.preventDefault();
    if (!joinedTarget || !joinedValue) return;
    try {
      await setMemberJoined(joinedTarget.id, new Date(joinedValue).toISOString());
      await refreshMembers();
      setJoinedTarget(null);
      toast.success('Updated join time');
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function handleUnlink(m: MemberRow) {
    try {
      await unlinkMember(m.id);
      await refreshMembers();
      toast.success(`${m.display_name} unlinked — they can claim their name again via the invite link`);
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const parsed = updateTripSchema.safeParse({
      name: sName,
      origin: sOrigin,
      destination: sDest,
      startDate: sStart,
      endDate: sEnd,
      currency: sCurrency,
      timezone: sTimezone,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Check trip settings');
      return;
    }
    setSPending(true);
    try {
      await updateTrip(trip.id, parsed.data);
      await qc.invalidateQueries({ queryKey: qk.trip(trip.id) });
      await qc.invalidateQueries({ queryKey: qk.myTrips });
      setSettingsOpen(false);
      toast.success('Trip settings updated');
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setSPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          People are only charged for expenses dated while they are part of the trip.
        </p>
        {!isClosed && (
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSName(trip.name);
                    setSOrigin(trip.origin);
                    setSDest(trip.destination);
                    setSStart(trip.start_date);
                    setSEnd(trip.end_date);
                    setSCurrency(trip.currency);
                    setSTimezone(trip.timezone);
                    setSettingsOpen(true);
                  }}
                >
                  <Settings className="h-4 w-4" />
                  Settings
                </Button>
                <Button size="sm" variant="outline" onClick={() => setGuestOpen(true)}>
                  <UserPlus className="h-4 w-4" />
                  Add guest
                </Button>
              </>
            )}
            <Button size="sm" onClick={openInvite}>
              <Share2 className="h-4 w-4" />
              Invite
            </Button>
          </div>
        )}
      </div>

      {me?.user_id && (
        <section aria-label="My UPI ID" className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-foreground">My UPI ID</h2>
            {savedUpi && !upiDirty && <Badge variant="secondary">Saved</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            Trip members use this to pay you back. Only you can change it.
          </p>
          <form onSubmit={handleSaveUpi} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="my-upi">My UPI ID</Label>
              <Input
                id="my-upi"
                value={upiDraft}
                onChange={(e) => setUpiDraft(e.target.value)}
                placeholder="name@okaxis"
                autoComplete="off"
                aria-describedby={upiError ? 'my-upi-error' : undefined}
              />
              {upiError && (
                <p id="my-upi-error" className="text-sm text-negative">
                  {upiError}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={setUpiMut.isPending || !upiDirty}>
                {setUpiMut.isPending ? 'Saving…' : 'Save UPI ID'}
              </Button>
              {(savedUpi || upiDraft) && (
                <Button type="button" variant="outline" onClick={() => void handleClearUpi()} disabled={setUpiMut.isPending}>
                  Clear
                </Button>
              )}
            </div>
          </form>
        </section>
      )}

      <div className="divide-y divide-border rounded-xl border border-border bg-surface">
        {members.map((m) => {
          const isMe = me?.id === m.id;
          const isLeft = Boolean(m.left_at);
          const isGuest = !m.user_id;
          const canManage = isAdmin && !isClosed;
          const canLeaveSelf = isMe && !isLeft && !isClosed;

          return (
            <div
              key={m.id}
              className={`flex items-center justify-between gap-3 p-3.5 ${isLeft ? 'opacity-60' : ''}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${initialsColor(
                    m.display_name
                  )}`}
                >
                  {initials(m.display_name)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-semibold text-foreground">{m.display_name}</span>
                    {isMe && <Badge variant="secondary">You</Badge>}
                    {m.role === 'admin' && <Badge variant="default">Admin</Badge>}
                    {isGuest && <Badge variant="outline">Guest</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {isLeft && m.left_at
                      ? `Left ${formatDateTime(m.left_at, trip.timezone)}`
                      : `Joined ${formatDateTime(m.joined_at, trip.timezone)}`}
                  </p>
                  {m.upi_id && (
                    <p className="mt-0.5 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                      <span className="tabular-nums">UPI {m.upi_id}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="px-2"
                        onClick={() => void copyUpi(m.upi_id as string)}
                        aria-label={`Copy ${m.display_name}'s UPI ID`}
                      >
                        <Copy className="h-4 w-4" />
                        Copy
                      </Button>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1">
                {canLeaveSelf && !canManage && (
                  <Button size="sm" variant="ghost" onClick={() => setLeaveTarget(m)}>
                    <LogOut className="h-4 w-4" />
                    Leave trip
                  </Button>
                )}

                {canManage && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`Actions for ${m.display_name}`}>
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {!isGuest && m.role === 'member' && (
                        <DropdownMenuItem onClick={() => handleRole(m, 'admin')}>Make admin</DropdownMenuItem>
                      )}
                      {m.role === 'admin' && (
                        <DropdownMenuItem onClick={() => handleRole(m, 'member')}>Remove admin</DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        onClick={() => {
                          setJoinedTarget(m);
                          setJoinedValue(toDatetimeLocalValue(m.joined_at, trip.timezone));
                        }}
                      >
                        Charge from…
                      </DropdownMenuItem>
                      {!isLeft ? (
                        <DropdownMenuItem onClick={() => setLeaveTarget(m)}>Mark as left…</DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onClick={() => handleRejoin(m)}>Rejoin</DropdownMenuItem>
                      )}
                      {!isGuest && m.role !== 'admin' && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleUnlink(m)}>Unlink account</DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Guest Sheet */}
      <Sheet open={guestOpen} onOpenChange={setGuestOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Add guest</SheetTitle>
            <SheetDescription>Add someone who has not joined with a phone yet. They can claim their name later.</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleAddGuest} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="guest-name">Name</Label>
              <Input
                id="guest-name"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Neha"
                maxLength={40}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="guest-when">Joined from</Label>
              <Select value={guestWhen} onValueChange={(v) => setGuestWhen(v as 'start' | 'now' | 'custom')}>
                <SelectTrigger id="guest-when">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="start">Trip start</SelectItem>
                  <SelectItem value="now">Now</SelectItem>
                  <SelectItem value="custom">Pick date &amp; time</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {guestWhen === 'custom' && (
              <div className="space-y-1.5">
                <Label htmlFor="guest-custom">Join date &amp; time</Label>
                <Input
                  id="guest-custom"
                  type="datetime-local"
                  value={guestCustom}
                  onChange={(e) => setGuestCustom(e.target.value)}
                />
              </div>
            )}
            <Button type="submit" className="w-full" disabled={guestPending}>
              Add guest
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      {/* Confirm Leave Dialog */}
      <Dialog open={Boolean(leaveTarget)} onOpenChange={(o) => !o && setLeaveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {leaveTarget?.id === me?.id ? 'Leave this trip?' : `Mark ${leaveTarget?.display_name} as left?`}
            </DialogTitle>
            <DialogDescription>
              They will still be included in expenses up to today, and excluded from expenses dated tomorrow onwards.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeaveTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => leaveTarget && handleLeave(leaveTarget)}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Charge From Dialog */}
      <Dialog open={Boolean(joinedTarget)} onOpenChange={(o) => !o && setJoinedTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Charge {joinedTarget?.display_name} from</DialogTitle>
            <DialogDescription>
              Expenses dated before this day will lock {joinedTarget?.display_name} out by default.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveJoined} className="space-y-4">
            <Input
              type="datetime-local"
              value={joinedValue}
              onChange={(e) => setJoinedValue(e.target.value)}
              required
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setJoinedTarget(null)}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Trip Settings Sheet */}
      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Trip settings</SheetTitle>
            <SheetDescription>Update trip details. Currency and timezone lock after the first expense.</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="s-name">Trip name</Label>
              <Input id="s-name" value={sName} onChange={(e) => setSName(e.target.value)} maxLength={80} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="s-origin">From</Label>
                <Input id="s-origin" value={sOrigin} onChange={(e) => setSOrigin(e.target.value)} maxLength={100} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-dest">To</Label>
                <Input id="s-dest" value={sDest} onChange={(e) => setSDest(e.target.value)} maxLength={100} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="s-start">Start date</Label>
                <Input id="s-start" type="date" value={sStart} onChange={(e) => setSStart(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-end">End date</Label>
                <Input id="s-end" type="date" value={sEnd} onChange={(e) => setSEnd(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="s-currency">Currency</Label>
                <Select value={sCurrency} onValueChange={setSCurrency}>
                  <SelectTrigger id="s-currency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-tz">Timezone</Label>
                <Input id="s-tz" value={sTimezone} onChange={(e) => setSTimezone(e.target.value)} />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={sPending}>
              Save settings
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
