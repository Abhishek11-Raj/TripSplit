import { describe, it, expect } from 'vitest';
import { isValidUpiId, settlementText, upiLink, whatsappUrl } from '@/lib/share';

describe('upiLink', () => {
  it('formats whole rupees with .00', () => {
    const url = new URL(upiLink('aman@okaxis', 'Aman Sharma', 290000, 'Goa settlement'));
    expect(url.protocol).toBe('upi:');
    expect(url.searchParams.get('pa')).toBe('aman@okaxis');
    expect(url.searchParams.get('pn')).toBe('Aman Sharma');
    expect(url.searchParams.get('am')).toBe('2900.00');
    expect(url.searchParams.get('cu')).toBe('INR');
    expect(url.searchParams.get('tn')).toBe('Goa settlement');
  });

  it('formats paise with exact integer math', () => {
    expect(new URL(upiLink('a@ok', 'A', 5, 'n')).searchParams.get('am')).toBe('0.05');
    expect(new URL(upiLink('a@ok', 'A', 50, 'n')).searchParams.get('am')).toBe('0.50');
    expect(new URL(upiLink('a@ok', 'A', 105, 'n')).searchParams.get('am')).toBe('1.05');
    expect(new URL(upiLink('a@ok', 'A', 100000001, 'n')).searchParams.get('am')).toBe('1000000.01');
  });

  it('URL-encodes payee, note and special characters', () => {
    const link = upiLink('first.last+tag@okhdfc', 'Aman & Sons', 100, 'Dinner & drinks');
    const url = new URL(link);
    expect(url.searchParams.get('pa')).toBe('first.last+tag@okhdfc');
    expect(url.searchParams.get('pn')).toBe('Aman & Sons');
    expect(url.searchParams.get('tn')).toBe('Dinner & drinks');
    expect(link).not.toContain(' ');
  });
});

describe('isValidUpiId', () => {
  it('accepts valid handles', () => {
    for (const v of ['name@upi', 'first.last@okaxis', 'a1_b-2@okhdfc', 'ab@Yo']) {
      expect(isValidUpiId(v), v).toBe(true);
    }
  });

  it('rejects invalid handles', () => {
    for (const v of ['', 'a@upi', 'name@u', 'name@upi1', 'name@@upi', 'name upi', 'name@', '@upi', 'name@upi.']) {
      expect(isValidUpiId(v), v).toBe(false);
    }
  });
});

describe('settlementText', () => {
  it('joins multiple transfers with trip name and url', () => {
    const text = settlementText(
      'Goa Getaway',
      [
        { from: 'Riya', to: 'Aman', amount: '₹1,700' },
        { from: 'Neha', to: 'Aman', amount: '₹300' },
      ],
      'https://tripsplit.example/trips/abc/balances'
    );
    expect(text).toBe(
      'Goa Getaway settlement\nRiya pays Aman ₹1,700\nNeha pays Aman ₹300\nhttps://tripsplit.example/trips/abc/balances'
    );
  });

  it('uses the settled-up line for an empty plan', () => {
    expect(settlementText('Goa', [], 'https://x/y')).toBe('Goa settlement\nEveryone is settled up.\nhttps://x/y');
  });
});

describe('whatsappUrl', () => {
  it('percent-encodes the message', () => {
    const url = whatsappUrl('Goa settlement\nRiya pays Aman ₹1,700');
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(url.slice('https://wa.me/?text='.length))).toBe('Goa settlement\nRiya pays Aman ₹1,700');
    expect(url).not.toContain(' ');
    expect(url).not.toContain('\n');
  });
});
