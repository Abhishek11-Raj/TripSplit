'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  Lock,
  MapPin,
  MoreVertical,
  Receipt,
  RefreshCw,
  Scale,
  Users,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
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
import { InviteSheet } from '@/components/shared/invite-sheet';
import { TripContext } from '@/components/shared/trip-context';
import { useTrip } from '@/lib/hooks/useTrip';
import { useMembers, useSessionUserId } from '@/lib/hooks/useMembers';
import { useExpenses } from '@/lib/hooks/useExpenses';
import { useStops } from '@/lib/hooks/useStops';
import { useTripRealtime } from '@/lib/hooks/useTripRealtime';
import { describeActivity, useActivity } from '@/lib/hooks/useActivity';
import { closeTrip, reopenTrip, resetDemoTrip } from '@/lib/api/trips';
import { qk } from '@/lib/api/keys';
import { formatDateTime, formatJoinCode, initials, initialsColor } from '@/lib/format';
import { formatMinor } from '@/lib/finance';
import { friendlyError } from '@/lib/api/errors';

export default function TripLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const tripId = params.id;

  const userId = useSessionUserId();
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const liveStatusRef = useRef<'connecting' | 'live' | 'offline'>('connecting');
  const headerRef = useRef<HTMLElement | null>(null);
  const pollMs: number | false = 8000;

  const tripQuery = useTrip(tripId, () => (liveStatusRef.current === 'live' ? false : pollMs));
  const membersQuery = useMembers(tripId, () => (liveStatusRef.current === 'live' ? false : pollMs));
  const expensesQuery = useExpenses(tripId, () => (liveStatusRef.current === 'live' ? false : pollMs));
  useStops(tripId, () => (liveStatusRef.current === 'live' ? false : pollMs));
  const activityQuery = useActivity(tripId, () => (liveStatusRef.current === 'live' ? false : pollMs));

  const meForRt = userId && membersQuery.data ? membersQuery.data.find((m) => m.user_id === userId) : undefined;
  const { status: liveStatus, onlineIds } = useTripRealtime(tripId, meForRt?.id);

  useEffect(() => {
    liveStatusRef.current = liveStatus;
  }, [liveStatus]);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const update = () => {
      root.style.setProperty('--trip-header-height', `${Math.round(header.getBoundingClientRect().height)}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      root.style.setProperty('--trip-header-height', '65px');
    };
  }, [tripQuery.data, membersQuery.data]);

  const [inviteOpen, setInviteOpen] = useState(() => searchParams.get('invite') === '1');
  const [closeOpen, setCloseOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  if (tripQuery.isLoading || membersQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (tripQuery.isError || membersQuery.isError) {
    const err = tripQuery.error ?? membersQuery.error;
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-foreground">{friendlyError(err)}</p>
        <Button
          variant="outline"
          onClick={() => {
            tripQuery.refetch();
            membersQuery.refetch();
          }}
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  const trip = tripQuery.data;
  if (!trip) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-foreground">You do not have access to this trip</h1>
        <p className="text-sm text-muted-foreground">
          Ask a friend for the invite link or join with a trip code.
        </p>
        <Button asChild>
          <Link href="/">Join by code</Link>
        </Button>
      </div>
    );
  }

  const members = membersQuery.data ?? [];
  const me = userId ? members.find((m) => m.user_id === userId) : undefined;
  const isClosed = trip.status === 'closed';
  const isActive = Boolean(me && !me.left_at);
  const isAdmin = Boolean(me && me.role === 'admin' && !me.left_at);

  const liveStatusText =
    liveStatus === 'live'
      ? 'Live updates on'
      : liveStatus === 'offline'
      ? 'Live updates paused — retrying'
      : 'Connecting to live updates';

  const inviteCode = formatJoinCode(trip.join_code);

  async function copyInviteCode() {
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCodeCopied(true);
      toast.success('Invite code copied');
      window.setTimeout(() => setCodeCopied(false), 1800);
    } catch {
      toast.error('Could not copy invite code');
    }
  }

  const tabs = [
    { href: `/trips/${tripId}/route`, label: 'Route', icon: MapPin },
    { href: `/trips/${tripId}/expenses`, label: 'Expenses', icon: Receipt },
    { href: `/trips/${tripId}/balances`, label: 'Balances', icon: Scale },
    { href: `/trips/${tripId}/people`, label: 'People', icon: Users },
    ...(isClosed ? [{ href: `/trips/${tripId}/summary`, label: 'Summary', icon: BarChart3 }] : []),
  ];

  return (
    <TripContext.Provider
      value={{
        trip,
        members,
        me,
        isAdmin,
        isActive,
        isClosed,
        liveStatus,
        onlineIds,
        openInvite: () => setInviteOpen(true),
      }}
    >
      <div className="min-h-dvh bg-background md:flex">
        {/* Desktop left rail */}
        <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-surface md:p-4">
          <Link
            href="/"
            className="mb-6 flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ArrowLeft className="h-4 w-4" />
            All trips
          </Link>
          <nav aria-label="Trip sections" className="space-y-1">
            {tabs.map((t) => {
              const active = pathname === t.href;
              const Icon = t.icon;
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                    active ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </Link>
              );
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Sticky top bar */}
          <header
            ref={headerRef}
            data-trip-header
            className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-xs"
          >
            <div className="mx-auto flex max-w-[720px] items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Button asChild variant="ghost" size="icon" className="shrink-0 md:hidden" aria-label="All trips">
                  <Link href="/">
                    <ArrowLeft className="h-5 w-5" />
                  </Link>
                </Button>
                <div className="min-w-0">
                  <h1 className="truncate text-base font-bold text-foreground">{trip.name}</h1>
                  <p className="truncate text-sm text-muted-foreground">
                    {trip.origin} → {trip.destination}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {/* Presence avatars */}
                {onlineIds.length > 0 && (
                  <div
                    className="hidden sm:flex -space-x-1.5 mr-1"
                    aria-label={
                      onlineIds
                        .map((id) => members.find((m) => m.id === id)?.display_name)
                        .filter(Boolean)
                        .join(', ') + ' online'
                    }
                  >
                    {onlineIds.slice(0, 4).map((id) => {
                      const m = members.find((x) => x.id === id);
                      if (!m) return null;
                      return (
                        <span
                          key={id}
                          title={`${m.display_name} (online)`}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface text-sm font-bold ${initialsColor(
                            m.display_name
                          )}`}
                        >
                          {initials(m.display_name)}
                        </span>
                      );
                    })}
                  </div>
                )}

                <span
                  role="status"
                  title={liveStatusText}
                  aria-label={liveStatusText}
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    liveStatus === 'live' ? 'bg-positive' : 'bg-accent animate-pulse'
                  }`}
                />

                <div className="flex shrink-0 items-center rounded-full bg-primary-soft">
                  <button
                    type="button"
                    onClick={() => setInviteOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-l-full px-2.5 hover:bg-primary-soft/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                    aria-label={`Invite code ${inviteCode}. Open invite options`}
                  >
                    <span className="flex flex-col items-start leading-tight">
                      <span className="text-sm font-semibold uppercase tracking-wide text-primary/80">Invite code</span>
                      <span className="font-mono text-sm font-bold text-primary tabular-nums">
                        {inviteCode}
                      </span>
                    </span>
                  </button>
                  <span aria-hidden className="h-5 w-px bg-primary/15" />
                  <button
                    type="button"
                    onClick={copyInviteCode}
                    aria-label="Copy invite code"
                    title="Copy invite code"
                    className="flex h-11 w-11 items-center justify-center rounded-r-full text-primary hover:bg-primary-soft/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                  >
                    {codeCopied ? <Check className="h-4 w-4 text-positive" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="shrink-0" aria-label="Trip menu">
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => router.push(`/trips/${tripId}/summary`)}>
                      {isClosed ? 'View summary' : 'Preview summary'}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setActivityOpen(true)}>
                      <Activity className="h-4 w-4" />
                      Activity
                    </DropdownMenuItem>
                    {trip.is_demo && isAdmin && (
                      <DropdownMenuItem
                        onClick={async () => {
                          try {
                            const newId = await resetDemoTrip();
                            await qc.invalidateQueries({ queryKey: qk.myTrips });
                            toast.success('Demo trip reset');
                            router.replace(`/trips/${newId}/route`);
                          } catch (err) {
                            toast.error(friendlyError(err));
                          }
                        }}
                      >
                        <RefreshCw className="h-4 w-4" />
                        Reset demo
                      </DropdownMenuItem>
                    )}
                    {isAdmin && !isClosed && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setCloseOpen(true)}>Close trip…</DropdownMenuItem>
                      </>
                    )}
                    {isAdmin && isClosed && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={async () => {
                            try {
                              await reopenTrip(tripId);
                              await qc.invalidateQueries({ queryKey: qk.trip(tripId) });
                              await qc.invalidateQueries({ queryKey: qk.myTrips });
                              toast.success('Trip reopened');
                            } catch (err) {
                              toast.error(friendlyError(err));
                            }
                          }}
                        >
                          Reopen trip
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {!isOnline && (
              <div className="flex items-center justify-center gap-2 border-t border-border bg-orange-50 px-3 py-1.5 text-sm font-medium text-foreground">
                <WifiOff className="h-3.5 w-3.5 text-accent" />
                <span>You are offline. Changes will not save until you reconnect.</span>
              </div>
            )}

            {isClosed && (
              <div className="flex items-center justify-center gap-3 border-t border-border bg-muted px-3 py-1.5 text-sm font-medium text-foreground">
                <span>This trip is closed (read-only)</span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await reopenTrip(tripId);
                        await qc.invalidateQueries({ queryKey: qk.trip(tripId) });
                        await qc.invalidateQueries({ queryKey: qk.myTrips });
                        toast.success('Trip reopened');
                      } catch (err) {
                        toast.error(friendlyError(err));
                      }
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-md px-1 font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                  >
                    Reopen
                  </button>
                )}
              </div>
            )}
          </header>

          {/* Main content */}
          <main className="mx-auto w-full max-w-[720px] flex-1 p-4 pb-24 md:pb-10">{children}</main>
        </div>

        {/* Mobile bottom tab bar */}
        <nav
          aria-label="Trip sections"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {tabs.map((t) => {
            const active = pathname === t.href;
            const Icon = t.icon;
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${
                  active ? 'text-primary' : 'text-muted-foreground'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{t.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <InviteSheet
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        tripId={trip.id}
        tripName={trip.name}
        joinCode={trip.join_code}
        isAdmin={isAdmin}
      />

      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Close this trip?</DialogTitle>
            <DialogDescription>
              Everyone will see the final settlement (total{' '}
              {formatMinor(
                (expensesQuery.data ?? []).reduce((s, e) => s + e.amount_minor, 0),
                trip.currency
              )}
              ). Expenses, route, and members become read-only until an admin reopens it.
            </DialogDescription>
          </DialogHeader>
          <div className="text-sm">
            <Link
              href={`/trips/${tripId}/summary`}
              onClick={() => setCloseOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-md font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Preview the summary first
            </Link>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloseOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={closing}
              onClick={async () => {
                setClosing(true);
                try {
                  await closeTrip(tripId);
                  await qc.invalidateQueries({ queryKey: qk.trip(tripId) });
                  await qc.invalidateQueries({ queryKey: qk.myTrips });
                  setCloseOpen(false);
                  toast.success('Trip closed');
                  router.push(`/trips/${tripId}/summary`);
                } catch (err) {
                  toast.error(friendlyError(err));
                } finally {
                  setClosing(false);
                }
              }}
            >
              Close trip
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Sheet open={activityOpen} onOpenChange={setActivityOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Trip activity</SheetTitle>
            <SheetDescription>Recent changes in {trip.name}.</SheetDescription>
          </SheetHeader>
          {activityQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !activityQuery.data || activityQuery.data.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing has happened yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {activityQuery.data.map((row) => {
                const map = new Map(members.map((m) => [m.id, m.display_name]));
                return (
                  <div key={row.id} className="py-2.5 text-sm">
                    <p className="text-foreground">{describeActivity(row, map, trip.currency)}</p>
                    <p className="text-sm text-muted-foreground">{formatDateTime(row.created_at, trip.timezone)}</p>
                  </div>
                );
              })}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </TripContext.Provider>
  );
}
