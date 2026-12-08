'use client';
import { createContext, useContext } from 'react';
import type { TripRow } from '@/lib/hooks/useTrip';
import type { MemberRow } from '@/lib/hooks/useMembers';

export type LiveStatus = 'connecting' | 'live' | 'offline';

export interface TripContextValue {
  trip: TripRow;
  members: MemberRow[];
  me: MemberRow | undefined;
  isAdmin: boolean;
  isActive: boolean;
  isClosed: boolean;
  liveStatus: LiveStatus;
  onlineIds: string[];
  openInvite: () => void;
}

export const TripContext = createContext<TripContextValue | null>(null);

export function useTripContext(): TripContextValue {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTripContext must be used inside TripShell');
  return ctx;
}
