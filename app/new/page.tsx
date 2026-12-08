'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CURRENCIES, createTrip, tripSchema } from '@/lib/api/trips';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';
import { todayInTz } from '@/lib/format';

const NAME_STORAGE_KEY = 'tripsplit:name';

function addDaysLocal(dateStr: string, days: number): string {
  const ms = Date.parse(dateStr + 'T00:00:00Z') + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export default function NewTripPage() {
  const router = useRouter();
  const qc = useQueryClient();

  const today = todayInTz('Asia/Kolkata');
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(() => addDaysLocal(today, 2));
  const [currency, setCurrency] = useState<string>('INR');
  const [displayName, setDisplayName] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = tripSchema.safeParse({
      name,
      origin,
      destination,
      startDate,
      endDate,
      currency,
      displayName,
    });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setPending(true);
    try {
      const tripId = await createTrip(parsed.data);
      try {
        localStorage.setItem(NAME_STORAGE_KEY, parsed.data.displayName);
      } catch {
        // ignore storage errors
      }
      await qc.invalidateQueries({ queryKey: qk.myTrips });
      router.push(`/trips/${tripId}/route?invite=1`);
    } catch (err) {
      toast.error(friendlyError(err));
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-5 p-4 pb-10">
      <header className="flex items-center gap-2 pt-2">
        <Button asChild variant="ghost" size="icon" aria-label="Back to home">
          <Link href="/">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <h1 className="text-xl font-bold text-primary">Create a trip</h1>
      </header>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-border bg-surface p-4 shadow-xs">
        <div className="space-y-1.5">
          <Label htmlFor="trip-name">Trip name</Label>
          <Input
            id="trip-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Rajasthan Roadtrip"
            maxLength={80}
            aria-describedby={errors.name ? 'err-name' : undefined}
          />
          {errors.name && <p id="err-name" className="text-xs text-negative">{errors.name}</p>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="trip-origin">From</Label>
            <Input
              id="trip-origin"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Delhi"
              maxLength={100}
              aria-describedby={errors.origin ? 'err-origin' : undefined}
            />
            {errors.origin && <p id="err-origin" className="text-xs text-negative">{errors.origin}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trip-dest">To</Label>
            <Input
              id="trip-dest"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Udaipur"
              maxLength={100}
              aria-describedby={errors.destination ? 'err-dest' : undefined}
            />
            {errors.destination && <p id="err-dest" className="text-xs text-negative">{errors.destination}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="trip-start">Start date</Label>
            <Input
              id="trip-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-describedby={errors.startDate ? 'err-start' : undefined}
            />
            {errors.startDate && <p id="err-start" className="text-xs text-negative">{errors.startDate}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trip-end">End date</Label>
            <Input
              id="trip-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-describedby={errors.endDate ? 'err-end' : undefined}
            />
            {errors.endDate && <p id="err-end" className="text-xs text-negative">{errors.endDate}</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="trip-currency">Currency</Label>
          <Select value={currency} onValueChange={setCurrency}>
            <SelectTrigger id="trip-currency">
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
          <Label htmlFor="your-name">Your name</Label>
          <Input
            id="your-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Aman"
            maxLength={40}
            aria-describedby={errors.displayName ? 'err-displayName' : undefined}
          />
          {errors.displayName && <p id="err-displayName" className="text-xs text-negative">{errors.displayName}</p>}
        </div>

        <Button type="submit" className="w-full" disabled={pending}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Create trip
        </Button>
      </form>
    </main>
  );
}
