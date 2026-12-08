import { Bed, Car, MoreHorizontal, ShoppingBag, Ticket, Utensils } from 'lucide-react';
import type { Category } from '@/lib/finance';

export const CATEGORY_META: Record<
  Category,
  { label: string; color: string; bg: string; icon: typeof Bed }
> = {
  stay: { label: 'Stay', color: '#1B1464', bg: 'bg-indigo-100 text-indigo-900', icon: Bed },
  food: { label: 'Food', color: '#FF8A2B', bg: 'bg-orange-100 text-orange-900', icon: Utensils },
  transport: { label: 'Transport', color: '#2A9D8F', bg: 'bg-teal-100 text-teal-900', icon: Car },
  activities: { label: 'Activities', color: '#7B61FF', bg: 'bg-violet-100 text-violet-900', icon: Ticket },
  shopping: { label: 'Shopping', color: '#E76F9A', bg: 'bg-pink-100 text-pink-900', icon: ShoppingBag },
  other: { label: 'Other', color: '#8A8AA3', bg: 'bg-slate-100 text-slate-700', icon: MoreHorizontal },
};

export const CATEGORIES: Category[] = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'];
