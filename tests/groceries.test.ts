import { describe, expect, test } from 'vitest';
import { alarmFrom, groceryNotice, held, leftText, needsOut, pack, packText, stage, stock, takeOut, toFreezer, toFridge, toUse, withHeld } from '../src/engine/groceries';
import { merge, upgrade } from '../src/engine/merge';
import { morningMessage } from '../src/engine/remind';
import { emptyState, type GroceryItem } from '../src/engine/types';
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

describe('fridge and freezer', () => {
  const butter = (p: Partial<GroceryItem> = {}): GroceryItem => ({ id: 'b', place: 'fridge', name: 'Butter', qty: 3, u: 1, ...p });
  const has = (x: GroceryItem) => [x.place, x.qty, x.frozen];
  test('one pack at a time, and not one is lost on the way there and back', () => {
    let x = toFreezer(butter());
    expect(has(x)).toEqual(['fridge', 2, 1]);
    x = toFreezer(x);
    expect(has(x)).toEqual(['fridge', 1, 2]);
    x = toFreezer(x); // the last one: it lives in the freezer now
    expect(has(x)).toEqual(['freezer', 3, undefined]);
    x = toFridge(x);
    expect(has(x)).toEqual(['fridge', 1, 2]);
    x = toFridge(toFridge(x));
    expect(has(x)).toEqual(['fridge', 3, undefined]);
    expect(has(toFreezer(butter(), 2))).toEqual(['fridge', 1, 2]);
    expect(has(toFreezer(butter({ frozen: 1 }), 3))).toEqual(['freezer', 4, undefined]); // all of them: off the fridge
    expect(has(toFreezer(butter(), 9))).toEqual(['freezer', 3, undefined]); // never more than there are
    expect(has(toFridge(butter({ place: 'freezer', qty: 4 }), 3))).toEqual(['fridge', 3, 1]);
    expect(has(toFridge(butter({ qty: 1, frozen: 2 }), 2))).toEqual(['fridge', 3, undefined]);
    expect(has(toFreezer(butter({ qty: 1.5 })))).toEqual(['fridge', 0.5, 1]);
    expect(has(toFreezer(butter({ qty: 0.5, frozen: 1 })))).toEqual(['freezer', 1.5, undefined]);
  });
  test('asks for one when the fridge is out, or down to its own number, and only while the freezer has some', () => {
    expect(needsOut(butter({ qty: 1, frozen: 2 }))).toBe(false);
    expect(needsOut(butter({ qty: 0, frozen: 2 }))).toBe(true);
    expect(needsOut(butter({ qty: 1, frozen: 2, low: 1 }))).toBe(true);
    expect(needsOut(butter({ qty: 2, frozen: 2, low: 1 }))).toBe(false);
    expect(needsOut(butter({ qty: 0, frozen: 0 }))).toBe(false);
    expect(needsOut(butter({ qty: 0 }))).toBe(false);
    expect(needsOut(butter({ place: 'freezer', qty: 2 }))).toBe(false); // peas: nobody wants them in the fridge
  });
  test('the freezer lists the reserves and its own things, each with its own count', () => {
    const s = emptyState(1);
    s.groceries.b = butter({ qty: 1, frozen: 2 });
    s.groceries.p = { id: 'p', place: 'freezer', name: 'Peas', qty: 4, u: 1 };
    s.groceries.m = { id: 'm', place: 'fridge', name: 'Milk', qty: 1, u: 1 };
    expect(stock(s, 'freezer').map((x) => [x.name, held(x, 'freezer')])).toEqual([['Butter', 2], ['Peas', 4]]);
    expect(stock(s, 'fridge').map((x) => [x.name, held(x, 'fridge')])).toEqual([['Butter', 1], ['Milk', 1]]);
    expect(has(withHeld(s.groceries.b, 'freezer', 1))).toEqual(['fridge', 1, 1]);
    expect(has(withHeld(s.groceries.b, 'fridge', 0))).toEqual(['fridge', 0, 2]);
    expect(has(withHeld(s.groceries.p, 'freezer', 3))).toEqual(['freezer', 3, undefined]);
  });
  test('the morning notice says so every day until it is done, above what the reserve needs', () => {
    const s = { ...emptyState(1), groceries: withGroceries().groceries };
    s.groceries.b = butter({ qty: 0, frozen: 2 });
    for (const d of ['2026-12-22', '2026-12-23']) {
      const m = morningMessage(s, d, { person: 'a', scope: 'mine' });
      expect([m?.title, m?.body, m?.url]).toEqual(['Take Butter out of the freezer', 'Take out of the freezer: Butter', './#/groceries']);
    }
    expect(groceryNotice(s, '2026-12-28')?.lines.length).toBeGreaterThan(1); // a Monday: the tins too
    s.groceries.b = toFridge(s.groceries.b);
    expect(takeOut(s)).toEqual([]);
    expect(groceryNotice(s, '2026-12-22')).toBeNull();
  });
});

test('single things, and how many packs that is', () => {
  expect([packText(110, 22), packText(91, 22), packText(22, 22), packText(3, 22), packText(0, 22), packText(5), packText(5, 1)]).toEqual([
    '5 packs of 22',
    '4 packs of 22 + 3',
    '1 pack of 22',
    'packs of 22',
    'packs of 22',
    '',
    '',
  ]);
  expect([pack({ per: 8 }), pack({}), pack({ per: 1 })]).toEqual([8, 1, 1]);
  // the alert takes a whole pack out, or what is left of one
  const s = (frozen: number): GroceryItem => ({ id: 's', place: 'fridge', name: 'Sausages', qty: 0, frozen, per: 8, u: 1 });
  const out = (x: GroceryItem) => toFridge(x, pack(x));
  expect([out(s(16)).qty, out(s(16)).frozen, out(s(5)).qty, out(s(5)).frozen]).toEqual([8, 8, 5, undefined]);
});
