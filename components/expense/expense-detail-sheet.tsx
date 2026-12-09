'use client';
import { Pencil, Trash2 } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CATEGORY_META } from '@/lib/categories';
import { dayNumber, formatMinor } from '@/lib/finance';
import { formatDateTime, formatDayHeader } from '@/lib/format';
import type { ExpenseRow } from '@/lib/api/expenses';
import type { MemberRow } from '@/lib/hooks/useMembers';
import type { TripRow } from '@/lib/hooks/useTrip';

interface ExpenseDetailSheetProps {
  expense: ExpenseRow | null;
  onClose: () => void;
  trip: TripRow;
  members: MemberRow[];
  canEdit: boolean;
  onEdit: (e: ExpenseRow) => void;
  onDelete: (e: ExpenseRow) => void;
}

export function ExpenseDetailSheet({
  expense,
  onClose,
  trip,
  members,
  canEdit,
  onEdit,
  onDelete,
}: ExpenseDetailSheetProps) {
  if (!expense) return null;

  const memberMap = new Map(members.map((m) => [m.id, m.display_name]));
  const payerName = memberMap.get(expense.paid_by) ?? 'Someone';
  const dNum = dayNumber(expense.expense_date, trip.start_date);
  const meta = CATEGORY_META[expense.category];

  return (
    <Sheet open={Boolean(expense)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <span>{expense.title}</span>
            {expense.is_fixed && <Badge variant="secondary">Pre-booked</Badge>}
          </SheetTitle>
          <SheetDescription>
            {meta.label} · {dNum < 1 ? 'Before the trip' : `Day ${dNum}`} ({formatDayHeader(expense.expense_date)})
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4">
          <div className="rounded-xl bg-background p-4">
            <p className="text-2xl font-extrabold text-foreground tabular-nums">
              {formatMinor(expense.amount_minor, trip.currency)}
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">Paid by {payerName}</p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Split ({expense.split_type})
            </h3>
            <div className="divide-y divide-border rounded-xl border border-border bg-surface">
              {expense.splits.map((s) => (
                <div key={s.member_id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{memberMap.get(s.member_id) ?? 'Member'}</span>
                    {s.override && <Badge variant="outline">Added by admin</Badge>}
                  </div>
                  <span className="font-semibold tabular-nums">
                    {formatMinor(s.amount_minor, trip.currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {expense.notes && (
            <div className="rounded-xl border border-border bg-background p-3 text-sm text-foreground">
              {expense.notes}
            </div>
          )}

          <p className="text-sm text-muted-foreground">
            Added {formatDateTime(expense.created_at, trip.timezone)}
          </p>

          {canEdit && (
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  onClose();
                  onEdit(expense);
                }}
              >
                <Pencil className="h-4 w-4" />
                Edit
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={() => {
                  onClose();
                  onDelete(expense);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
