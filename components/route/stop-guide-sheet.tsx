'use client';
import { useEffect, useState } from 'react';
import { Clock, Compass, Hourglass, Landmark, Lightbulb, MapPin, RefreshCw, Sparkles, Utensils } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase/client';

interface GuideItem {
  name: string;
  why: string;
}

interface StopGuideData {
  summary: string;
  whyVisit?: string;
  bestTime?: string;
  recommendedDuration?: string;
  places: GuideItem[];
  activities?: GuideItem[];
  food: GuideItem[];
  history?: string;
  tips: string[];
  model?: string;
}

interface StopGuideSheetProps {
  stop: { id: string; name: string } | null;
  open: boolean;
  onClose: () => void;
  onError?: (stopId: string) => void;
}

async function authToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('unauthorized');
  return token;
}

/** Load the cached guide first; only generate when none exists (or forced). */
async function fetchGuide(
  stopId: string,
  force: boolean
): Promise<{ guide: StopGuideData; cached: boolean }> {
  const token = await authToken();

  if (!force) {
    const existing = await fetch(`/api/ai/stop-guide?stopId=${encodeURIComponent(stopId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (existing.ok) {
      const json = (await existing.json()) as { guide: StopGuideData };
      return { guide: json.guide, cached: true };
    }
    if (existing.status !== 404) throw new Error('unavailable');
    // 404 = no saved guide yet: fall through and generate one.
  }

  const res = await fetch('/api/ai/stop-guide', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ stopId, regenerate: force }),
  });
  if (!res.ok) throw new Error('unavailable');
  const json = (await res.json()) as { guide: StopGuideData; cached?: boolean };
  return { guide: json.guide, cached: Boolean(json.cached) };
}

function ItemList({ items }: { items: GuideItem[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.name} className="rounded-xl border border-border bg-surface p-3">
          <p className="text-sm font-semibold text-foreground">{item.name}</p>
          <p className="text-sm text-muted-foreground">{item.why}</p>
        </li>
      ))}
    </ul>
  );
}

export function StopGuideSheet({ stop, open, onClose, onError }: StopGuideSheetProps) {
  const [guide, setGuide] = useState<StopGuideData | null>(null);
  const [cached, setCached] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!open || !stop) return;
    let cancelled = false;
    const stopId = stop.id;

    void (async () => {
      try {
        const result = await fetchGuide(stopId, false);
        if (cancelled) return;
        setGuide(result.guide);
        setCached(result.cached);
      } catch {
        if (cancelled) return;
        setFailed(true);
        onError?.(stopId);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, stop, onError, retryTick]);

  async function handleRegenerate() {
    if (!stop || regenerating) return;
    setRegenerating(true);
    setRegenError(null);
    try {
      const result = await fetchGuide(stop.id, true);
      setGuide(result.guide);
      setCached(result.cached);
    } catch {
      setRegenError('Could not regenerate — showing the saved guide.');
    } finally {
      setRegenerating(false);
    }
  }

  function handleRetry() {
    setFailed(false);
    setLoading(true);
    setRetryTick((t) => t + 1);
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>AI Travel Guide</SheetTitle>
          <SheetDescription>
            {stop?.name} · AI suggestion — double-check before you go.
          </SheetDescription>
        </SheetHeader>

        {loading ? (
          <div className="space-y-3" aria-label="Loading travel guide">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : failed || !guide ? (
          <div className="space-y-3 rounded-xl border border-border bg-surface p-4 text-center">
            <p className="text-sm text-muted-foreground">Ideas are unavailable right now</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" size="sm" onClick={handleRetry}>
                <RefreshCw className="h-4 w-4" />
                Try again
              </Button>
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">AI suggestion — double-check before you go.</Badge>
                {cached && <Badge variant="outline">Saved guide</Badge>}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleRegenerate()}
                disabled={regenerating}
                aria-label={`Regenerate travel guide for ${stop?.name ?? 'this stop'}`}
              >
                <RefreshCw className={`h-4 w-4 ${regenerating ? 'animate-spin' : ''}`} />
                {regenerating ? 'Regenerating…' : 'Regenerate'}
              </Button>
            </div>
            {regenError && <p className="text-sm text-muted-foreground">{regenError}</p>}

            <section className="space-y-1.5">
              <h3 className="text-sm font-bold text-foreground">Overview</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{guide.summary}</p>
            </section>

            {guide.whyVisit && (
              <section className="space-y-1.5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Why visit?
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{guide.whyVisit}</p>
              </section>
            )}

            {(guide.bestTime || guide.recommendedDuration) && (
              <div className="grid gap-2 sm:grid-cols-2">
                {guide.bestTime && (
                  <div className="flex items-start gap-2 rounded-xl bg-muted/60 p-3">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-semibold text-foreground">Best time</p>
                      <p className="text-sm text-muted-foreground">{guide.bestTime}</p>
                    </div>
                  </div>
                )}
                {guide.recommendedDuration && (
                  <div className="flex items-start gap-2 rounded-xl bg-muted/60 p-3">
                    <Hourglass className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-semibold text-foreground">Recommended duration</p>
                      <p className="text-sm text-muted-foreground">{guide.recommendedDuration}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {guide.places.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <MapPin className="h-4 w-4 text-primary" />
                  Top attractions
                </h3>
                <ItemList items={guide.places} />
              </section>
            )}

            {guide.activities && guide.activities.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Compass className="h-4 w-4 text-primary" />
                  Things to do
                </h3>
                <ItemList items={guide.activities} />
              </section>
            )}

            {guide.food.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Utensils className="h-4 w-4 text-primary" />
                  Local food
                </h3>
                <ItemList items={guide.food} />
              </section>
            )}

            {guide.history && (
              <section className="space-y-1.5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Landmark className="h-4 w-4 text-primary" />
                  History and culture
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{guide.history}</p>
              </section>
            )}

            {guide.tips.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Lightbulb className="h-4 w-4 text-primary" />
                  Travel tips
                </h3>
                <ul className="space-y-1.5">
                  {guide.tips.map((tip) => (
                    <li key={tip} className="flex items-start gap-2 text-sm text-muted-foreground">
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
