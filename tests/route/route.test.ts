import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { planInsertAfter, planMove, sortStops, keyBetween, rebalanceKeys, NeedsRebalance } from '@/lib/route/order';
import { reconcileTimes } from '@/lib/route/times';
import type { StopLite } from '@/lib/route/order';

const mk = (id: string, position: string, modeToNext: StopLite['modeToNext'] = null): StopLite => ({
  id,
  position,
  name: id,
  modeToNext,
  arriveAt: null,
  departAt: null,
  stayMinutes: null,
  notes: null,
  version: 1,
  deletedAt: null,
});

const base = () => [mk('delhi', 'a0', 'train'), mk('jaipur', 'a1', 'car'), mk('pushkar', 'a2', 'bus'), mk('udaipur', 'a3')];

describe('route ordering', () => {
  it('inserts Ajmer between Jaipur and Pushkar and inherits the mode', () => {
    const stops = base();
    const { position, modeToNext } = planInsertAfter(stops, 'jaipur');
    expect(modeToNext).toBe('car');
    const next = sortStops([...stops, mk('ajmer', position, modeToNext)]);
    expect(next.map((s) => s.id)).toEqual(['delhi', 'jaipur', 'ajmer', 'pushkar', 'udaipur']);
  });

  it('moves a stop to the first, middle and last positions', () => {
    const s = base();
    const at = (to: number) =>
      sortStops(s.map((x) => (x.id === 'udaipur' ? { ...x, position: planMove(s, 'udaipur', to) } : x))).map((x) => x.id);
    expect(at(0)).toEqual(['udaipur', 'delhi', 'jaipur', 'pushkar']);
    expect(at(2)).toEqual(['delhi', 'jaipur', 'udaipur', 'pushkar']);
    expect(at(3)).toEqual(['delhi', 'jaipur', 'pushkar', 'udaipur']);
  });

  it('property: any sequence of inserts keeps the expected order', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(1000), { minLength: 1, maxLength: 200 }), (ops) => {
        let stops = [mk('s0', 'a0'), mk('s1', 'a1')];
        const expected = ['s0', 's1'];
        ops.forEach((o, k) => {
          const after = o % stops.length;
          const { position } = planInsertAfter(stops, stops[after].id);
          stops = sortStops([...stops, mk('n' + k, position)]);
          expected.splice(after + 1, 0, 'n' + k);
        });
        expect(stops.map((s) => s.id)).toEqual(expected);
      })
    );
  });

  it('concurrent inserts into one slot tie-break by id, then rebalance repairs', () => {
    const stops = base();
    const p = planInsertAfter(stops, 'jaipur').position;
    const merged = sortStops([...stops, mk('x-ajmer', p), mk('y-sawai', p)]);
    expect(merged.map((s) => s.id).slice(2, 4)).toEqual(['x-ajmer', 'y-sawai']);
    expect(() => keyBetween(p, p)).toThrow(NeedsRebalance);
    const keys = rebalanceKeys(merged);
    const fixed = sortStops(merged.map((s) => ({ ...s, position: keys.find((k) => k.id === s.id)!.pos })));
    expect(fixed.map((s) => s.id)).toEqual(merged.map((s) => s.id));
  });
});

describe('times', () => {
  it('derives departure from arrival plus stay, and stay from departure', () => {
    const a = reconcileTimes({ arriveAt: '2026-12-02T10:00:00Z', departAt: null, stayMinutes: 90 }, 'stay');
    expect(a.departAt).toBe('2026-12-02T11:30:00.000Z');
    const b = reconcileTimes(
      { arriveAt: '2026-12-02T10:00:00Z', departAt: '2026-12-02T12:00:00Z', stayMinutes: null },
      'depart'
    );
    expect(b.stayMinutes).toBe(120);
  });
  it('warns when departure precedes arrival', () => {
    const w = reconcileTimes(
      { arriveAt: '2026-12-02T10:00:00Z', departAt: '2026-12-02T09:00:00Z', stayMinutes: null },
      'depart'
    );
    expect(w.warning).toBe('Departure is before arrival');
  });
});
