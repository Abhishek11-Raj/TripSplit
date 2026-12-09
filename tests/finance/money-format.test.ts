import { describe, expect, it } from 'vitest';
import { formatMinor } from '@/lib/finance';

describe('formatMinor display formatting', () => {
  it('hides trailing .00 for whole amounts', () => {
    expect(formatMinor(110300, 'INR')).toBe('₹1,103');
    expect(formatMinor(10000, 'INR')).toBe('₹100');
    expect(formatMinor(0, 'INR')).toBe('₹0');
  });

  it('shows two decimal places when paise exist', () => {
    expect(formatMinor(110350, 'INR')).toBe('₹1,103.50');
    expect(formatMinor(1005, 'INR')).toBe('₹10.05');
    expect(formatMinor(1, 'INR')).toBe('₹0.01');
  });

  it('uses Indian digit grouping for every currency', () => {
    expect(formatMinor(1000000, 'INR')).toBe('₹10,000');
    expect(formatMinor(10000000, 'INR')).toBe('₹1,00,000');
    expect(formatMinor(12345678, 'INR')).toBe('₹1,23,456.78');
    expect(formatMinor(12345678, 'EUR')).toBe('€1,23,456.78');
  });

  it('handles zero and large amounts without floating point drift', () => {
    expect(formatMinor(0, 'USD')).toBe('$0');
    expect(formatMinor(999999999999, 'INR')).toBe('₹9,99,99,99,999.99');
  });

  it('respects currency-specific precision', () => {
    expect(formatMinor(500, 'JPY')).toContain('500');
    expect(formatMinor(500, 'JPY')).not.toContain('.');
    expect(formatMinor(1999, 'USD')).toContain('19.99');
    expect(formatMinor(10000, 'USD')).toBe('$100');
    expect(formatMinor(10000, 'USD')).not.toContain('.00');
  });

  it('keeps signed output for balances and ledgers', () => {
    expect(formatMinor(-110300, 'INR')).toBe('−₹1,103');
    expect(formatMinor(110300, 'INR', { sign: true })).toBe('+₹1,103');
    expect(formatMinor(0, 'INR', { sign: true })).toBe('₹0');
  });
});
