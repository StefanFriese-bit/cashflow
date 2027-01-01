import { describe, expect, test } from 'vitest';
import { alarmFrom, groceryNotice, leftText, stage, stock, toUse } from '../src/engine/groceries';
import { merge, upgrade } from '../src/engine/merge';
import { morningMessage } from '../src/engine/remind';
import { emptyState } from '../src/engine/types';
import { fixture, withGroceries } from './fixture';

describe('the two-month alarm', () => {
  test('starts exactly two months before, also from a longer month', () => {
    expect(alarmFrom('2027-03-15')).toBe('2027-01-15');
    expect(alarmFrom('2027-04-30')).toBe('2027-02-28');
    expect(stage({ bb: '2027-03-15' }, '2027-01-14')).toBe('later');
    expect(stage({ bb: '2027-03-15' }, '2027-01-15')).toBe('soon');
  });
  test('the day itself is still fine, the next day is past; no date, no alarm', () => {
    expect(stage({ bb: '2027-03-15' }, '2027-03-15')).toBe('soon');
    expect(stage({ bb: '2027-03-15' }, '2027-03-16')).toBe('past');
    expect(stage({}, '2027-03-16')).toBe('nodate');
    expect([leftText('2027-03-15', '2027-03-15'), leftText('2027-03-15', '2027-03-14'), leftText('2027-03-15', '2027-03-17')]).toEqual(['Last day', '1 day left', '2 days past']);
  });
  test('only the reserve raises it, first date first; nothing used up or deleted', () => {
    const s = withGroceries();
    expect(stock(s, 'ac').map((x) => x.id)).toEqual(['g3', 'g1', 'g2', 'g4']);
    expect(toUse(s, '2027-01-01').map((x) => x.id)).toEqual(['g3', 'g1']);
    s.groceries.g3 = { ...s.groceries.g3, del: true };
    s.groceries.g5 = { ...s.groceries.g5, bb: '2027-01-02' }; // milk in the fridge
    expect(toUse(s, '2027-01-01').map((x) => x.id)).toEqual(['g1']);
  });
});

describe('the morning notice', () => {
  const only = (d: string) => {
    const s = { ...emptyState(1), groceries: withGroceries().groceries };
    s.groceries.g3 = { ...s.groceries.g3, del: true };
    return morningMessage(s, d, { person: 'a', scope: 'mine' });
  };
  test('speaks the day the alarm starts, then every Monday, and is quiet in between', () => {
    expect(only('2026-12-19')).toBeNull();
    expect(only('2026-12-20')?.title).toBe('Use Chopped tomatoes by 20 Feb 2027');
    expect(only('2026-12-20')?.url).toBe('./#/groceries?s=ac');
    expect(only('2026-12-22')).toBeNull();
    expect(only('2026-12-28')?.title).toBe('Use Chopped tomatoes by 20 Feb 2027'); // a Monday
  });
  test('payments keep the title, groceries are added underneath', () => {
    const s = withGroceries();
    const m = morningMessage(s, '2026-11-30', { person: 'a', scope: 'mine' }); // Monday, rent due tomorrow
    const plain = morningMessage(fixture(), '2026-11-30', { person: 'a', scope: 'mine' });
    expect(m?.title).toBe('Rent due tomorrow');
    expect(m?.body).toBe(`${plain?.body}\nUse Baked beans · best before 31 Dec 2026`);
    expect(m?.count).toBe(plain?.count);
  });
  test('a long list is cut short', () => {
    const s = emptyState(1);
    for (let i = 0; i < 6; i++) s.groceries[`x${i}`] = { id: `x${i}`, place: 'ac', name: `Tin ${i}`, qty: 1, bb: '2027-01-20', u: 1 };
    const n = groceryNotice(s, '2027-01-04');
    expect(n?.title).toBe('6 things to use from the Apocalypse Cupboard');
    expect(n?.lines).toHaveLength(5);
  });
});

test('a plan from before this page opens with empty lists, and two phones’ changes are both kept', () => {
  const old = JSON.parse(JSON.stringify(fixture()));
  delete old.groceries;
  expect(upgrade(old).groceries).toEqual({});
  const a = withGroceries();
  const b = withGroceries();
  a.groceries.g1 = { ...a.groceries.g1, qty: 5, u: 9 };
  b.groceries.g9 = { id: 'g9', place: 'pantry', name: 'Pasta', qty: 3, u: 9 };
  const m = merge(a, b);
  expect([m.groceries.g1.qty, m.groceries.g9.name, merge(upgrade(old), a).groceries.g1.qty]).toEqual([5, 'Pasta', 5]);
});
