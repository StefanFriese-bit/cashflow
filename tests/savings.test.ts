import { describe, expect, it } from 'vitest';
import { adjustTo, savingsHistory, savingsSums, savingsTotal } from '../src/engine/savings';
import { merge, upgrade } from '../src/engine/merge';
import { emptyState, type SavingsMove, type State } from '../src/engine/types';

function withMoves(moves: Omit<SavingsMove, 'u' | 'pot'>[]): State {
  const s = emptyState(1);
  moves.forEach((m, i) => (s.savings[m.id] = { ...m, pot: 'stef-savings', u: i + 1 }));
  return s;
}

describe('Stef Savings', () => {
  const s = withMoves([
    { id: 'a', date: '2026-12-01', kind: 'adjust', amount: 1000, note: 'Opening figure' },
    { id: 'b', date: '2026-12-05', kind: 'in', amount: 250.5 },
    { id: 'c', date: '2026-12-10', kind: 'out', amount: 120.25, note: 'Car service' },
    { id: 'd', date: '2026-12-12', kind: 'in', amount: 99.99, del: true },
  ]);

  it('total = in − out + corrections, removed lines left out', () => {
    expect(savingsTotal(s)).toBe(1130.25);
    expect(savingsTotal(s, 'stef-savings', '2026-12-07')).toBe(1250.5);
    expect(savingsSums(s)).toEqual({ putIn: 250.5, takenOut: 120.25, adjusted: 1000 });
  });

  it('history is newest first with the total after each line', () => {
    expect(savingsHistory(s).map((h) => [h.m.id, h.after])).toEqual([
      ['c', 1130.25],
      ['b', 1250.5],
      ['a', 1000],
    ]);
  });

  it('updating the figure adds just the difference', () => {
    expect(adjustTo(s, 1200, '2026-12-22')).toBe(69.75);
    expect(adjustTo(s, 1130.25, '2026-12-22')).toBeNull();
  });

  it('survives sync: merge and an old file without savings', () => {
    const old = upgrade({ v: 1, people: {} });
    expect(old.savings).toEqual({});
    expect(savingsTotal(merge(old, s))).toBe(1130.25);
    expect(savingsTotal(merge(s, old))).toBe(1130.25);
  });
});
