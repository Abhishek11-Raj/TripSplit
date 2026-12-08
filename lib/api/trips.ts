import { z } from 'zod';
import { supabase } from '@/lib/supabase/client';
import type { MemberRole } from '@/lib/supabase/app-types';

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'THB', 'SGD', 'JPY'] as const;

export const tripSchema = z
  .object({
    name: z.string().trim().min(1, 'Give your trip a name').max(80),
    origin: z.string().trim().min(1, 'Where does it start?').max(100),
    destination: z.string().trim().min(1, 'Where does it end?').max(100),
    startDate: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 'Pick a start date'),
    endDate: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 'Pick an end date'),
    currency: z.string().length(3),
    displayName: z.string().trim().min(1, 'What should friends call you?').max(40),
  })
  .refine((v) => v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'End date must be on or after the start date',
  });

export type TripInput = z.infer<typeof tripSchema>;

export const updateTripSchema = z
  .object({
    name: z.string().trim().min(1, 'Give your trip a name').max(80),
    origin: z.string().trim().min(1, 'Where does it start?').max(100),
    destination: z.string().trim().min(1, 'Where does it end?').max(100),
    startDate: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 'Pick a start date'),
    endDate: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 'Pick an end date'),
    currency: z.string().length(3),
    timezone: z.string().min(1),
  })
  .refine((v) => v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'End date must be on or after the start date',
  });

export type UpdateTripInput = z.infer<typeof updateTripSchema>;

export interface TripPreview {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  status: 'open' | 'closed';
  already_member: boolean;
  member_count: number;
  unclaimed: { id: string; display_name: string }[];
}

export async function createTrip(v: TripInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_trip', {
    p_name: v.name,
    p_origin: v.origin,
    p_destination: v.destination,
    p_start: v.startDate,
    p_end: v.endDate,
    p_currency: v.currency,
    p_display_name: v.displayName,
  });
  if (error) throw error;
  return data as string;
}

export async function updateTrip(tripId: string, v: UpdateTripInput): Promise<void> {
  const { error } = await supabase.rpc('update_trip', {
    p_trip: tripId,
    p_name: v.name,
    p_origin: v.origin,
    p_destination: v.destination,
    p_start: v.startDate,
    p_end: v.endDate,
    p_currency: v.currency,
    p_timezone: v.timezone,
  });
  if (error) throw error;
}

export async function previewTrip(code: string): Promise<TripPreview | null> {
  const { data, error } = await supabase.rpc('preview_trip', { p_code: code });
  if (error) throw error;
  return data as unknown as TripPreview | null;
}

export async function joinTrip(code: string, name: string, claim?: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_trip', {
    p_code: code,
    p_display_name: name,
    p_claim: claim,
  });
  if (error) throw error;
  return data as string;
}

export async function addGuest(tripId: string, name: string, joinedAt?: string): Promise<string> {
  const { data, error } = await supabase.rpc('add_guest', {
    p_trip: tripId,
    p_name: name,
    p_joined_at: joinedAt,
  });
  if (error) throw error;
  return data as string;
}

export async function setMemberRole(memberId: string, role: MemberRole): Promise<void> {
  const { error } = await supabase.rpc('set_member_role', { p_member: memberId, p_role: role });
  if (error) throw error;
}

export async function setMemberLeft(memberId: string, leftAt: string | null): Promise<void> {
  // Generated Supabase types declare p_left_at as non-null, but the SQL
  // function accepts NULL to mean "rejoin". Preserve that runtime value.
  const { error } = await supabase.rpc('set_member_left', {
    p_member: memberId,
    p_left_at: leftAt as string,
  });
  if (error) throw error;
}

export async function setMemberJoined(memberId: string, joinedAt: string): Promise<void> {
  const { error } = await supabase.rpc('set_member_joined', { p_member: memberId, p_joined_at: joinedAt });
  if (error) throw error;
}

export async function unlinkMember(memberId: string): Promise<void> {
  const { error } = await supabase.rpc('unlink_member', { p_member: memberId });
  if (error) throw error;
}

export async function rotateJoinCode(tripId: string): Promise<string> {
  const { data, error } = await supabase.rpc('rotate_join_code', { p_trip: tripId });
  if (error) throw error;
  return data as string;
}

export async function closeTrip(tripId: string): Promise<void> {
  const { error } = await supabase.rpc('close_trip', { p_trip: tripId });
  if (error) throw error;
}

export async function reopenTrip(tripId: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_trip', { p_trip: tripId });
  if (error) throw error;
}

export async function seedDemoTrip(displayName = 'Aman'): Promise<string> {
  const { data, error } = await supabase.rpc('seed_demo_trip', { p_display_name: displayName });
  if (error) throw error;
  return data as string;
}

export async function resetDemoTrip(): Promise<string> {
  const { data, error } = await supabase.rpc('reset_demo_trip');
  if (error) throw error;
  return data as string;
}

export function extractJoinCode(input: string): string {
  const trimmed = input.trim();
  const match = /\/j\/([A-Za-z0-9-]+)/i.exec(trimmed);
  const raw = match ? match[1] : trimmed;
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}
