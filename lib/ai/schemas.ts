import { z } from 'zod';

/** Bounded output schemas for AI responses. Anything oversized is rejected. */

const GuideItem = z.object({
  name: z.string().trim().min(1).max(80),
  why: z.string().trim().min(1).max(160),
});

export const StopGuideSchema = z.object({
  summary: z.string().trim().min(1).max(400),
  bestTime: z.string().trim().min(1).max(200).optional(),
  places: z.array(GuideItem).max(6),
  food: z.array(GuideItem).max(6),
  tips: z.array(z.string().trim().min(1).max(160)).max(4),
});

export type StopGuide = z.infer<typeof StopGuideSchema>;

const CategorySchema = z.enum(['stay', 'food', 'transport', 'activities', 'shopping', 'other']);

/** Names and text only — never UUIDs, never money amounts in minor units. */
export const ExpenseDraftSchema = z.object({
  amountText: z.string().trim().max(30).nullable(),
  payerName: z.string().trim().min(1).max(80).nullable(),
  title: z.string().trim().min(1).max(100).nullable(),
  category: CategorySchema.nullable(),
  participantNames: z.array(z.string().trim().min(1).max(80)).max(12),
  everyone: z.boolean(),
});

export type ExpenseDraftExtraction = z.infer<typeof ExpenseDraftSchema>;

export const StopGuideRequestSchema = z.object({
  stopId: z.string().uuid(),
});

export const ExpenseDraftRequestSchema = z.object({
  text: z.string().trim().min(1).max(300),
  tripId: z.string().uuid(),
});

/**
 * A cached guide is only usable while it validates and was generated for the
 * stop's current name. Renaming a stop therefore invalidates the old guide.
 */
export function validCachedGuide(
  guide: unknown,
  guideFor: string | null | undefined,
  currentName: string
): StopGuide | null {
  if (!guide || guideFor !== currentName) return null;
  const parsed = StopGuideSchema.safeParse(guide);
  return parsed.success ? parsed.data : null;
}
