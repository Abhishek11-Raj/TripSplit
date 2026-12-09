'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, ArrowRight, Compass, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useMyTrips } from '@/lib/hooks/useMyTrips';
import { extractJoinCode, seedDemoTrip } from '@/lib/api/trips';
import { qk } from '@/lib/api/keys';
import { formatShortDate, initials, initialsColor } from '@/lib/format';
import { friendlyError } from '@/lib/api/errors';

export default function HomePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: trips, isLoading, isError, error, refetch } = useMyTrips();
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [demoPending, setDemoPending] = useState(false);

  async function handleTryDemo() {
    setDemoPending(true);
    try {
      const id = await seedDemoTrip('Aman');
      await qc.invalidateQueries({ queryKey: qk.myTrips });
      router.push(`/trips/${id}/route`);
    } catch (err) {
      toast.error(friendlyError(err));
      setDemoPending(false);
    }
  }

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const code = extractJoinCode(codeInput);
    if (code.length < 4) {
      setCodeError('Enter an 8-character join code or paste an invite link.');
      return;
    }
    setCodeError(null);
    router.push(`/j/${code}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-4 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 pt-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Compass className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">TripSplit</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleTryDemo} disabled={demoPending}>
            {demoPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Try demo
          </Button>
          <Button asChild size="sm">
            <Link href="/new">
              <Plus className="h-4 w-4" />
              New trip
            </Link>
          </Button>
        </div>
      </header>

      <section aria-label="Join a trip" className="rounded-xl border border-border bg-surface p-4 shadow-xs">
        <form onSubmit={handleJoinSubmit} className="space-y-2">
          <label htmlFor="join-code-input" className="block text-sm font-semibold text-foreground">
            Join with a code or link
          </label>
          <div className="flex gap-2">
            <Input
              id="join-code-input"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                if (codeError) setCodeError(null);
              }}
              placeholder="Paste link or enter XXXX-XXXX"
              aria-describedby={codeError ? 'join-code-error' : undefined}
              className="flex-1"
            />
            <Button type="submit" variant="secondary">
              Join
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
          {codeError && (
            <p id="join-code-error" className="text-sm text-negative">
              {codeError}
            </p>
          )}
        </form>
      </section>

      <section aria-label="Your trips" className="space-y-3">
        <h2 className="text-base font-bold text-foreground">Your trips</h2>

        {isLoading && (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}

        {isError && (
          <div className="rounded-xl border border-border bg-surface p-6 text-center space-y-3">
            <p className="text-sm text-foreground">{friendlyError(error)}</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4" />
              Retry
            </Button>
          </div>
        )}

        {!isLoading && !isError && trips && trips.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center space-y-4">
            <p className="text-sm text-muted-foreground">
              No trips yet. Plan your first one or join with a code.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link href="/new">
                  <Plus className="h-4 w-4" />
                  New trip
                </Link>
              </Button>
              <Button type="button" variant="outline" onClick={handleTryDemo} disabled={demoPending}>
                {demoPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Try demo trip
              </Button>
            </div>
          </div>
        )}

        {!isLoading && !isError && trips && trips.length > 0 && (
          <div className="space-y-3">
            {trips.map((trip) => (
              <Link
                key={trip.id}
                href={`/trips/${trip.id}/route`}
                className="block rounded-xl border border-border bg-surface p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-foreground">{trip.name}</h3>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {trip.origin} → {trip.destination}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {formatShortDate(trip.start_date)} – {formatShortDate(trip.end_date)} · {trip.currency}
                    </p>
                  </div>
                  <Badge variant={trip.status === 'open' ? 'secondary' : 'muted'}>
                    {trip.status === 'open' ? 'Open' : 'Closed'}
                  </Badge>
                </div>

                {trip.members && trip.members.length > 0 && (
                  <div className="mt-3 flex items-center gap-1.5">
                    {trip.members.slice(0, 6).map((m) => (
                      <span
                        key={m.id}
                        title={m.display_name}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${initialsColor(m.display_name)}`}
                      >
                        {initials(m.display_name)}
                      </span>
                    ))}
                    {trip.members.length > 6 && (
                      <span className="text-sm font-medium text-muted-foreground">
                        +{trip.members.length - 6}
                      </span>
                    )}
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
