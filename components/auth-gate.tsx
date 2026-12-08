'use client';
import { useEffect, useState } from 'react';
import { hasSupabaseEnv, supabase } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!hasSupabaseEnv) {
        if (!cancelled) setState('error');
        return;
      }
      setState('loading');
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          const { error } = await supabase.auth.signInAnonymously();
          if (error) {
            if (!cancelled) setState('error');
            return;
          }
        }
        if (!cancelled) setState('ready');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (state === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-center text-muted-foreground">
        Getting things ready…
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-sm text-sm text-foreground">
          {hasSupabaseEnv
            ? 'We could not start your session. Check your connection and try again.'
            : 'Supabase environment variables are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.'}
        </p>
        <Button onClick={() => setAttempt((a) => a + 1)}>Retry</Button>
      </div>
    );
  }

  return <>{children}</>;
}
