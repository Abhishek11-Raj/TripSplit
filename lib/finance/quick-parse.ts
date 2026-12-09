import type { Category } from './types';

/**
 * Deterministic quick-expense parser. Pure text extraction only: it never
 * calculates shares, never converts money to minor units (amounts stay as
 * text for the existing form parser), and never guesses an unknown payer or
 * an ambiguous participant. User text is data, never instructions.
 */

export interface QuickParseMember {
  id: string;
  name: string;
}

export interface NameResolution {
  memberId: string | null;
  /** Set when more than one member matches (never pick the first). */
  ambiguous: boolean;
  matchedName: string | null;
}

export interface QuickParseResult {
  /** Normalized decimal string (commas removed), or null when absent/malformed. */
  amountText: string | null;
  payerId: string | null;
  payerName: string | null;
  title: string;
  category: Category;
  everyone: boolean;
  participantIds: string[];
  unmatchedNames: string[];
  ambiguousNames: string[];
  confidence: 'high' | 'low';
}

const WORDS: Record<Category, string[]> = {
  stay: ['hotel', 'stay', 'hostel', 'room', 'airbnb', 'resort'],
  food: ['dinner', 'lunch', 'breakfast', 'food', 'cafe', 'snacks', 'chai', 'meal'],
  transport: ['cab', 'taxi', 'uber', 'ola', 'fuel', 'petrol', 'train', 'bus', 'flight', 'scooter', 'rental', 'toll', 'metro'],
  activities: ['ticket', 'tickets', 'entry', 'safari', 'museum', 'fort', 'tour', 'trek'],
  shopping: ['shopping', 'souvenir', 'gift'],
  other: [],
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wordPattern(phrase: string): RegExp {
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(phrase)}([^a-z0-9]|$)`);
}

function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/**
 * Resolve a plain-text name to a member: exact, then case-insensitive exact,
 * then a prefix that matches exactly one member. Multiple matches are
 * reported as ambiguous and never resolved to the first result.
 */
export function resolveMemberName(name: string, members: QuickParseMember[]): NameResolution {
  const needle = name.trim().toLowerCase();
  if (!needle) return { memberId: null, ambiguous: false, matchedName: null };

  const exact = members.filter((m) => m.name === name.trim());
  if (exact.length === 1) return { memberId: exact[0].id, ambiguous: false, matchedName: exact[0].name };
  if (exact.length > 1) return { memberId: null, ambiguous: true, matchedName: null };

  const ci = members.filter((m) => m.name.toLowerCase() === needle);
  if (ci.length === 1) return { memberId: ci[0].id, ambiguous: false, matchedName: ci[0].name };
  if (ci.length > 1) return { memberId: null, ambiguous: true, matchedName: null };

  const prefix = members.filter((m) => m.name.toLowerCase().startsWith(needle));
  if (prefix.length === 1) return { memberId: prefix[0].id, ambiguous: false, matchedName: prefix[0].name };
  if (prefix.length > 1) return { memberId: null, ambiguous: true, matchedName: null };

  return { memberId: null, ambiguous: false, matchedName: null };
}

function extractAmount(text: string): string | null {
  const re = /\d[\d,]*(?:\.\d+)?/g;
  const candidates: { raw: string; index: number; currencyMarked: boolean }[] = [];
  for (const m of text.matchAll(re)) {
    const raw = m[0];
    const frac = /\.(\d+)$/.exec(raw)?.[1];
    if (frac && frac.length > 2) continue; // malformed for sub-unit precision
    const before = text.slice(Math.max(0, (m.index ?? 0) - 4), m.index ?? 0);
    candidates.push({
      raw: raw.replace(/,/g, ''),
      index: m.index ?? 0,
      currencyMarked: /(₹|rs\.?|inr)\s*$/i.test(before),
    });
  }
  if (candidates.length === 0) return null;
  const marked = candidates.find((c) => c.currencyMarked);
  return (marked ?? candidates[0]).raw;
}

export function parseQuickExpense(
  text: string,
  members: QuickParseMember[],
  meId: string | null
): QuickParseResult {
  const raw = text ?? '';
  const lower = raw.toLowerCase();
  const unmatchedNames: string[] = [];
  const ambiguousNames: string[] = [];
  const addUnique = (list: string[], value: string) => {
    if (value && !list.includes(value)) list.push(value);
  };

  const amountText = raw.trim() ? extractAmount(raw) : null;

  // --- Payer ---------------------------------------------------------------
  let payerId: string | null = null;
  let payerName: string | null = null;

  const paidByMatch = /paid by\s+([A-Za-z][A-Za-z .'-]*)/i.exec(raw);
  const iPaid =
    /(^|[^a-z0-9])(i|me)\s+paid\b/i.test(raw) ||
    /paid by me\b/i.test(raw) ||
    (paidByMatch?.[1]?.trim().toLowerCase() === 'me');
  const beforePaid = paidByMatch || iPaid
    ? null
    : /(?:^|[^A-Za-z0-9])([A-Za-z][A-Za-z .'-]*?)\s+paid\b/i.exec(raw);

  if (iPaid && meId && (!paidByMatch || paidByMatch[1].trim().toLowerCase() === 'me')) {
    payerId = meId;
    payerName = members.find((m) => m.id === meId)?.name ?? null;
  } else if (paidByMatch || beforePaid) {
    const captured = (paidByMatch?.[1] ?? beforePaid?.[1] ?? '').trim().replace(/\s+/g, ' ');
    const lastWord = captured.split(/\s+/).pop() ?? captured;
    const candidate = paidByMatch ? captured : lastWord;
    if (candidate) {
      const res = resolveMemberName(candidate, members);
      if (res.memberId) {
        payerId = res.memberId;
        payerName = res.matchedName;
      } else if (res.ambiguous) {
        addUnique(ambiguousNames, candidate);
      } else {
        addUnique(unmatchedNames, candidate);
      }
    }
  } else if (iPaid && meId) {
    payerId = meId;
    payerName = members.find((m) => m.id === meId)?.name ?? null;
  }

  // --- Participants ----------------------------------------------------------
  const everyone =
    /\b(everyone|all of us|all members|the whole group)\b/.test(lower) ||
    /\ball\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(lower) ||
    /\b(split|shared|among)\b[^.]{0,20}\ball\b/.test(lower);

  const mentions: { id: string; index: number }[] = [];
  const firstNameGroups = new Map<string, QuickParseMember[]>();
  for (const m of members) {
    const fn = firstNameOf(m.name).toLowerCase();
    if (!fn) continue;
    firstNameGroups.set(fn, [...(firstNameGroups.get(fn) ?? []), m]);
  }

  for (const m of members) {
    const full = wordPattern(m.name.toLowerCase()).exec(lower);
    if (full) {
      mentions.push({ id: m.id, index: full.index });
      continue;
    }
    const fn = firstNameOf(m.name).toLowerCase();
    if (fn && fn !== m.name.toLowerCase() && firstNameGroups.get(fn)?.length === 1) {
      const hit = wordPattern(fn).exec(lower);
      if (hit) mentions.push({ id: m.id, index: hit.index });
    }
  }
  // Ambiguous first names ("Ravi" when two members share it) are reported,
  // never silently attributed to one member.
  for (const [fn, group] of firstNameGroups) {
    if (group.length > 1 && wordPattern(fn).test(lower)) {
      const alreadyMentioned = group.some((g) => mentions.some((x) => x.id === g.id));
      if (!alreadyMentioned) addUnique(ambiguousNames, fn);
    }
  }

  mentions.sort((a, b) => a.index - b.index);
  const participantIds = [...new Set(mentions.map((x) => x.id))];

  // --- Category + title --------------------------------------------------------
  let category: Category = 'other';
  let title = '';
  let bestIndex = Infinity;
  for (const cat of Object.keys(WORDS) as Category[]) {
    for (const w of WORDS[cat]) {
      const hit = wordPattern(w).exec(lower);
      if (hit && hit.index < bestIndex) {
        bestIndex = hit.index;
        category = cat;
        title = w.charAt(0).toUpperCase() + w.slice(1);
      }
    }
  }

  const confidence: QuickParseResult['confidence'] =
    !ambiguousNames.length &&
    !unmatchedNames.length &&
    amountText !== null &&
    payerId !== null &&
    (everyone || participantIds.length > 0 || category !== 'other')
      ? 'high'
      : 'low';

  return {
    amountText,
    payerId,
    payerName,
    title,
    category,
    everyone,
    participantIds,
    unmatchedNames,
    ambiguousNames,
    confidence,
  };
}
