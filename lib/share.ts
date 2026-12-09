/** Must match the server-side UPI validation in set_upi_id(). */
export const UPI_ID_RE = /^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/;

export function isValidUpiId(vpa: string): boolean {
  return UPI_ID_RE.test(vpa.trim());
}

/**
 * Build a UPI deep link. Amounts are integer minor units converted with
 * integer arithmetic only (no floating point). Opening this link does not
 * mean a payment succeeded; the user still confirms in TripSplit.
 */
export function upiLink(vpa: string, payeeName: string, amountMinor: number, note: string): string {
  const rupees = Math.trunc(amountMinor / 100);
  const paise = String(Math.abs(amountMinor % 100)).padStart(2, '0');

  const q = new URLSearchParams({
    pa: vpa,
    pn: payeeName,
    am: rupees + '.' + paise,
    cu: 'INR',
    tn: note,
  });

  return 'upi://pay?' + q.toString();
}

export function settlementText(
  tripName: string,
  lines: {
    from: string;
    to: string;
    amount: string;
  }[],
  url: string
): string {
  const body = lines.length
    ? lines.map((l) => l.from + ' pays ' + l.to + ' ' + l.amount).join('\n')
    : 'Everyone is settled up.';

  return tripName + ' settlement\n' + body + '\n' + url;
}

export const whatsappUrl = (text: string) =>
  'https://wa.me/?text=' + encodeURIComponent(text);
