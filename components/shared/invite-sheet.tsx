'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, RefreshCw, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { formatJoinCode } from '@/lib/format';
import { rotateJoinCode } from '@/lib/api/trips';
import { friendlyError } from '@/lib/api/errors';
import { qk } from '@/lib/api/keys';

interface InviteSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  tripName: string;
  joinCode: string;
  isAdmin: boolean;
}

export function InviteSheet({ open, onOpenChange, tripId, tripName, joinCode, isAdmin }: InviteSheetProps) {
  const qc = useQueryClient();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [rotating, setRotating] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const joinPath = `/j/${joinCode}`;
  const fullUrl = `${origin}${joinPath}`;
  const formattedCode = formatJoinCode(joinCode);

  async function copyText(text: string, which: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
      toast.success(which === 'code' ? 'Code copied' : 'Invite link copied');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  }

  async function handleShare() {
    const text = `Join "${tripName}" on TripSplit: ${fullUrl} (code: ${formattedCode})`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: `Join ${tripName}`, text, url: fullUrl });
        return;
      } catch {
        // User cancelled or share failed; fall back to WhatsApp link below
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }

  async function handleRotate() {
    setRotating(true);
    try {
      await rotateJoinCode(tripId);
      await qc.invalidateQueries({ queryKey: qk.trip(tripId) });
      toast.success('New invite code generated');
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setRotating(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Invite friends</SheetTitle>
          <SheetDescription>Anyone with this link or code can join {tripName}.</SheetDescription>
        </SheetHeader>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-background p-4 text-center">
            <p className="text-sm font-medium uppercase tracking-wider text-muted-foreground">Invite code</p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-primary tabular-nums">
              {formattedCode}
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => copyText(formattedCode, 'code')}>
                {copiedCode ? <Check className="h-4 w-4 text-positive" /> : <Copy className="h-4 w-4" />}
                Copy code
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => copyText(fullUrl, 'link')}>
                {copiedLink ? <Check className="h-4 w-4 text-positive" /> : <Copy className="h-4 w-4" />}
                Copy link
              </Button>
            </div>
          </div>

          <Button type="button" className="w-full" onClick={handleShare}>
            <Share2 className="h-4 w-4" />
            Share invite link
          </Button>

          {isAdmin && (
            <div className="border-t border-border pt-4">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full text-muted-foreground"
                onClick={handleRotate}
                disabled={rotating}
              >
                <RefreshCw className={`h-4 w-4 ${rotating ? 'animate-spin' : ''}`} />
                Generate new code
              </Button>
              <p className="mt-1 text-center text-sm text-muted-foreground">
                The old link and code will stop working immediately.
              </p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
