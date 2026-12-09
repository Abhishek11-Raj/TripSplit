'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { joinTrip, previewTrip } from '@/lib/api/trips';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';
import { formatShortDate } from '@/lib/format';

const NAME_STORAGE_KEY = 'tripsplit:name';

export default function JoinTripPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const code = params.code ?? '';

  const { data: preview, isLoading, isError, refetch } = useQuery({
    queryKey: ['preview', code],
    queryFn: () => previewTrip(code),
    enabled: Boolean(code),
  });

  const [displayName, setDisplayName] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [claimId, setClaimId] = useState<string>('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (preview?.already_member) {
      router.replace(`/trips/${preview.id}/route`);
    }
  }, [preview, router]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!claimId && trimmed.length === 0) {
      setNameError('Enter your name so friends know who you are.');
      return;
    }
    setNameError(null);
    setPending(true);
    try {
      const claimName = claimId
        ? preview?.unclaimed.find((u) => u.id === claimId)?.display_name ?? trimmed
        : trimmed;
      const tripId = await joinTrip(code, claimName || 'Member', claimId || undefined);
      if (trimmed) {
        try {
          localStorage.setItem(NAME_STORAGE_KEY, trimmed);
        } catch {
          // ignore
        }
      }
      await qc.invalidateQueries({ queryKey: qk.myTrips });
      router.replace(`/trips/${tripId}/route`);
    } catch (err) {
      toast.error(friendlyError(err));
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center p-4">
      {isLoading && (
        <div className="space-y-4 rounded-xl border border-border bg-surface p-6">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      )}

      {isError && (
        <div className="space-y-4 rounded-xl border border-border bg-surface p-6 text-center">
          <p className="text-sm text-foreground">Could not check that invite code right now.</p>
          <Button variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}

      {!isLoading && !isError && !preview && (
        <div className="space-y-4 rounded-xl border border-border bg-surface p-6 text-center">
          <h1 className="text-lg font-bold text-foreground">Trip not found</h1>
          <p className="text-sm text-muted-foreground">
            We could not find that trip. Ask your friend to resend the link.
          </p>
          <Button asChild variant="outline">
            <Link href="/">Back to home</Link>
          </Button>
        </div>
      )}

      {!isLoading && !isError && preview && preview.already_member && (
        <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">
          Opening {preview.name}…
        </div>
      )}

      {!isLoading && !isError && preview && !preview.already_member && preview.status === 'closed' && (
        <div className="space-y-4 rounded-xl border border-border bg-surface p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-bold text-foreground">{preview.name}</h1>
          <p className="text-sm text-muted-foreground">
            This trip has ended and is not accepting new members.
          </p>
          <Button asChild variant="outline">
            <Link href="/">Back to home</Link>
          </Button>
        </div>
      )}

      {!isLoading && !isError && preview && !preview.already_member && preview.status === 'open' && (
        <form onSubmit={handleJoin} className="space-y-5 rounded-xl border border-border bg-surface p-6 shadow-xs">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">You&apos;re invited</p>
            <h1 className="mt-1 text-xl font-bold text-foreground">{preview.name}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {preview.origin} → {preview.destination}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatShortDate(preview.start_date)} – {formatShortDate(preview.end_date)} · {preview.member_count}{' '}
              {preview.member_count === 1 ? 'person' : 'people'}
            </p>
          </div>

          {preview.unclaimed.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-foreground">Are you one of these people?</legend>
              <div className="space-y-2">
                {preview.unclaimed.map((u) => (
                  <label
                    key={u.id}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ${
                      claimId === u.id ? 'border-primary bg-primary-soft font-semibold' : 'border-border bg-background'
                    }`}
                  >
                    <input
                      type="radio"
                      name="claim"
                      value={u.id}
                      checked={claimId === u.id}
                      onChange={() => {
                        setClaimId(u.id);
                        setNameError(null);
                      }}
                    />
                    <span>{u.display_name}</span>
                  </label>
                ))}
                <label
                  className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ${
                    claimId === '' ? 'border-primary bg-primary-soft font-semibold' : 'border-border bg-background'
                  }`}
                >
                  <input
                    type="radio"
                    name="claim"
                    value=""
                    checked={claimId === ''}
                    onChange={() => setClaimId('')}
                  />
                  <span>None of these, I am new</span>
                </label>
              </div>
            </fieldset>
          )}

          {claimId === '' && (
            <div className="space-y-1.5">
              <Label htmlFor="join-name">Your name</Label>
              <Input
                id="join-name"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="Riya"
                maxLength={40}
                aria-describedby={nameError ? 'join-name-error' : undefined}
              />
              {nameError && (
                <p id="join-name-error" className="text-sm text-negative">
                  {nameError}
                </p>
              )}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Join {preview.name}
          </Button>
        </form>
      )}
    </main>
  );
}
