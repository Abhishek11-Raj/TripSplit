'use client';
import { useEffect, useState } from 'react';
import { Clock, Lightbulb, MapPin, Sparkles, Utensils } from 'lucide-react';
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
  bestTime?: string;
  places: GuideItem[];
  food: GuideItem[];
  tips: string[];
}

interface StopGuideSheetProps {
  stop: { id: string; name: string } | null;
  open: boolean;
  onClose: () => void;
  onError?: (stopId: string) => void;
}

export function StopGuideSheet({ stop, open, onClose, onError }: StopGuideSheetProps) {
  const [guide, setGuide] = useState<StopGuideData | null>(null);
  const [cached, setCached] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || !stop) return;
    let cancelled = false;
    const stopId = stop.id;

    void (async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error('unauthorized');

        const res = await fetch('/api/ai/stop-guide', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ stopId }),
        });
        if (!res.ok) throw new Error('unavailable');

        const json = (await res.json()) as { guide: StopGuideData; cached?: boolean };
        if (cancelled) return;
        setGuide(json.guide);
        setCached(Boolean(json.cached));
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
  }, [open, stop, onError]);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="break-words">Ideas for {stop?.name}</SheetTitle>
          <SheetDescription>AI suggestion — double-check before you go.</SheetDescription>
        </SheetHeader>

        {loading ? (
          <div className="space-y-3" aria-label="Loading ideas">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : failed || !guide ? (
          <div className="space-y-3 rounded-xl border border-border bg-surface p-4 text-center">
            <p className="text-sm text-muted-foreground">Ideas are unavailable right now</p>
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Badge variant="secondary">AI suggestion — double-check before you go.</Badge>
              {cached && <Badge variant="outline">Saved guide</Badge>}
            </div>

            <p className="text-sm leading-relaxed text-foreground">{guide.summary}</p>

            {guide.bestTime && (
              <div className="flex items-start gap-2 rounded-xl bg-muted/60 p-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-sm font-semibold text-foreground">Best time</p>
                  <p className="text-sm text-muted-foreground">{guide.bestTime}</p>
                </div>
              </div>
            )}

            {guide.places.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <MapPin className="h-4 w-4 text-primary" />
                  Places to visit
                </h3>
                <ul className="space-y-2">
                  {guide.places.map((p) => (
                    <li key={p.name} className="rounded-xl border border-border bg-surface p-3">
                      <p className="text-sm font-semibold text-foreground">{p.name}</p>
                      <p className="text-sm text-muted-foreground">{p.why}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {guide.food.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Utensils className="h-4 w-4 text-primary" />
                  Local food
                </h3>
                <ul className="space-y-2">
                  {guide.food.map((f) => (
                    <li key={f.name} className="rounded-xl border border-border bg-surface p-3">
                      <p className="text-sm font-semibold text-foreground">{f.name}</p>
                      <p className="text-sm text-muted-foreground">{f.why}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {guide.tips.length > 0 && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  <Lightbulb className="h-4 w-4 text-primary" />
                  Tips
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
