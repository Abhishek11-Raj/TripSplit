const MESSAGES: Record<string, string> = {
  INVALID_CODE: 'That code does not match any trip. Check it and try again.',
  TRIP_CLOSED: 'This trip is closed, so it can no longer be changed.',
  FORBIDDEN: 'Only a trip admin can do that.',
  LAST_ADMIN: 'A trip needs at least one active admin.',
  GUEST_CANNOT_ADMIN: 'Guests must join with the link before they can be admins.',
  DEMOTE_FIRST: 'Remove admin rights before unlinking this person.',
  LOCKED_AFTER_EXPENSES: 'Currency and timezone cannot change once expenses exist.',
  INVALID_DATES: 'The end date must be on or after the start date.',
  LEFT_BEFORE_JOINED: 'The leave time cannot be before the join time.',
  CLAIM_UNAVAILABLE: 'Someone else already claimed that name.',
  VERSION_CONFLICT: 'Someone changed this just now. Review the latest version.',
  NOT_ELIGIBLE: 'Some people were not part of the trip on that date.',
  SPLIT_SUM_MISMATCH: 'Split amounts must add up to the expense total.',
  UNEVEN_EQUAL_SPLIT: 'Equal split amounts must be within one minor unit of each other.',
  INVALID_MEMBER: 'One or more selected people are not members of this trip.',
  INVALID_BUDGET: 'Enter a budget of zero or more.',
  MIN_TWO_STOPS: 'A trip needs at least a start and an end.',
  NOT_FOUND: 'That item no longer exists.',
  INVALID_UPI: 'Please enter a valid UPI ID (for example name@upi).',
  INVALID_PAYMENT: 'Check the payment amount and try again.',
};

export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? '';
  const key = Object.keys(MESSAGES).find((k) => msg.includes(k));
  return key ? MESSAGES[key] : 'Something went wrong. Please try again.';
}
