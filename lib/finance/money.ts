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

/** Display only. The division here is the one place a float appears, and it is never stored. */
export function formatMinor(n: Minor, currency: string, opts: { sign?: boolean; locale?: string } = {}): string {
  const d = decimalsOf(currency);
  const text = new Intl.NumberFormat(opts.locale ?? 'en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  }).format(Math.abs(n) / 10 ** d);
  if (n < 0) return '−' + text;
  return opts.sign && n > 0 ? '+' + text : text;
}
