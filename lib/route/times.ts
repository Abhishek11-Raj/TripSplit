const MIN = 60000;

export interface TimeFields {
  arriveAt: string | null;
  departAt: string | null;
  stayMinutes: number | null;
}

/** Keep arrival, departure and stay consistent after the person edits one of them. */
export function reconcileTimes(
  s: TimeFields,
  changed: 'arrive' | 'depart' | 'stay'
): TimeFields & { warning: string | null } {
  const { arriveAt } = s;
  let { departAt, stayMinutes } = s;
  if (changed === 'depart' && arriveAt && departAt) {
    const diff = Math.round((Date.parse(departAt) - Date.parse(arriveAt)) / MIN);
    if (diff >= 0) stayMinutes = diff;
  } else if ((changed === 'arrive' || changed === 'stay') && arriveAt && stayMinutes != null) {
    departAt = new Date(Date.parse(arriveAt) + stayMinutes * MIN).toISOString();
  }
  const bad = arriveAt && departAt && Date.parse(departAt) < Date.parse(arriveAt);
  return { arriveAt, departAt, stayMinutes, warning: bad ? 'Departure is before arrival' : null };
}

/** Soft warnings only. They never block saving. */
export function stopWarnings(
  sorted: { id: string; arriveAt: string | null; departAt: string | null }[]
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (id: string, m: string) => out.set(id, [...(out.get(id) ?? []), m]);
  sorted.forEach((s, i) => {
    if (s.arriveAt && s.departAt && Date.parse(s.departAt) < Date.parse(s.arriveAt)) {
      add(s.id, 'Departs before it arrives');
    }
    const prev = sorted[i - 1];
    if (prev?.departAt && s.arriveAt && Date.parse(s.arriveAt) < Date.parse(prev.departAt)) {
      add(s.id, 'Arrives before the previous stop ends');
    }
  });
  return out;
}
