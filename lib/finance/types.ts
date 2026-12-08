export type Minor = number; // integer minor units (paise, cents). Always a safe integer.
export type Category = 'stay' | 'food' | 'transport' | 'activities' | 'shopping' | 'other';

export interface MemberLite {
  id: string;
  joinedAt: string;
  leftAt: string | null;
}

export interface TripLite {
  startDate: string;
  timezone: string;
  currency: string;
}

export interface SplitRow {
  memberId: string;
  amountMinor: Minor;
  override?: boolean;
}

export interface ExpenseLite {
  id: string;
  paidBy: string;
  amountMinor: Minor;
  category: Category;
  date: string;
  splits: SplitRow[];
}

export interface Payment {
  from: string;
  to: string;
  amountMinor: Minor;
}

export interface Transfer {
  from: string;
  to: string;
  amountMinor: Minor;
}

export interface Balance {
  paid: Minor;
  consumed: Minor;
  net: Minor;
}
