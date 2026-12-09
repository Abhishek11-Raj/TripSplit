import type { Minor } from './types';

const DECIMALS: Record<string, number> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AED: 2,
  THB: 2,
  SGD: 2,
  JPY: 0,
};

export const decimalsOf = (currency: string): number => DECIMALS[currency.toUpperCase()] ?? 2;

export function assertMinor(n: number, label = 'amount'): void {
  if (!Number.isSafeInteger(n)) throw new Error(label + ' must be a safe integer, got ' + n);
}

/** Parses user text such as '1,234.5' into minor units (123450 for INR). Returns null if invalid. */
export function parseAmount(input: string, currency: string, opts: { allowZero?: boolean } = {}): Minor | null {
  const d = decimalsOf(currency);
  const clean = input.replace(/[, ]/g, '').replace(/^[^0-9.]+/, '');
  const m = /^([0-9]+)(?:\.([0-9]*))?$/.exec(clean);
  if (!m) return null;
  const frac = m[2] ?? '';
  if (frac.length > d) return null;
  const minor = Number(m[1]) * 10 ** d + Number((frac + '0'.repeat(d)).slice(0, d) || '0');
  if (!Number.isSafeInteger(minor)) return null;
  return minor === 0 && !opts.allowZero ? null : minor;
}

/**
 * Exact decimal string for exports and machine-readable output: no grouping, no
 * currency symbol, and no floating-point arithmetic. Uses string slicing so the
 * minor units are converted to major units with integer precision.
 */
export function formatMinorPlain(n: Minor, currency: string): string {
  assertMinor(n);
  const d = decimalsOf(currency);
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(n)).padStart(d + 1, '0');
  if (d === 0) return sign + digits;
  return sign + digits.slice(0, -d) + '.' + digits.slice(-d);
}

/**
 * Display only. The division here is the one place a float appears, and it is never stored.
 * Indian digit grouping is used for every currency, whole amounts hide trailing ".00",
 * and amounts with fraction units always show the currency's full decimal precision.
 */
export function formatMinor(n: Minor, currency: string, opts: { sign?: boolean; locale?: string } = {}): string {
  const d = decimalsOf(currency);
  const hasFraction = d > 0 && Math.abs(n) % 10 ** d !== 0;
  const text = new Intl.NumberFormat(opts.locale ?? 'en-IN', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: hasFraction ? d : 0,
    maximumFractionDigits: d,
  }).format(Math.abs(n) / 10 ** d);
  if (n < 0) return '−' + text;
  return opts.sign && n > 0 ? '+' + text : text;
}
