import { describe, expect, test } from 'vitest';
import { amount, amountOf, counted, inUnits, ask, asked, find, finish, belowMin, bought, fillUp, groceryNotice, isShort, move, needsFill, needsOut, opened, refillOf, reserve, show, takeOne, takeOut, toBuy, used, weigh, why } from '../src/engine/groceries';
import { emptyState, type GroceryItem, type State } from '../src/engine/types';
import { familyUrl, keyFrom } from '../src/link';

const plan = (...xs: Partial<GroceryItem>[]): State => ({ ...emptyState(0), groceries: Object.fromEntries(xs.map((x, i) => [x.id || `x${i}`, { id: `x${i}`, place: 'fridge', name: '', qty: 1, u: 1, ...x } as GroceryItem])) });

describe('what was used', () => {
  test('finished: one goes, and an open one goes first', () => {
    expect([finish(3, 1), finish(1, 1), finish(0, 1), finish(6, 4)]).toEqual([2, 0, 0, 2]);
    expect([finish(2.5, 1), finish(0.25, 1), finish(2.5, 2), finish(2.5, 3)]).toEqual([2, 0, 1, 0]);
  });
  test('almost finished: one is open, the others stay whole', () => {
    expect([opened(1, 0.5), opened(3, 0.5), opened(2.5, 0.25), opened(0.5, 0.25), opened(0, 0.5)]).toEqual([0.5, 2.5, 2.25, 0.25, 0.5]);
  });
  test('in packs: half a pack, in whole single things', () => {
    expect([opened(12, 0.5, 12), opened(12, 0.25, 12), opened(24, 0.5, 8), opened(21, 0.5, 8), opened(6, 0.25, 3)]).toEqual([6, 3, 20, 20, 4]);
  });
  test('shown as people write it', () => {
    expect([0, 0.25, 0.5, 2.5, 1.75, 110, 1.3].map(show)).toEqual(['0', '¼', '½', '2½', '1¾', '110', '1.3']);
  });
  test('the last of the reserve leaves the list; elsewhere the line stays at none', () => {
    const x = { id: 'a', place: 'ac', name: 'Rice', qty: 1, u: 1 } as GroceryItem;
    expect(used(x, 'ac', 0).del).toBe(true);
    const line = used({ ...x, place: 'pantry' }, 'pantry', 0);
    expect([line.qty, line.del]).toEqual([0, undefined]);
    expect(used({ ...x, place: 'fridge', frozen: 2 }, 'freezer', 1)).toMatchObject({ qty: 1, frozen: 1 });
  });
  test('a quarter left in the fridge says take one out of the freezer; half does not', () => {
    const x = { id: 'a', place: 'fridge', name: 'Milk', qty: 0.25, frozen: 1, u: 1 } as GroceryItem;
    expect([needsOut(x), needsOut({ ...x, qty: 0.5 }), needsOut({ ...x, frozen: 0 })]).toEqual([true, false, false]);
  });
});

describe('search', () => {
  const s = plan({ id: 'm', name: 'Milk, semi-skimmed' }, { id: 'v', name: 'Vitamin tablets', place: 'household' }, { id: 'c', name: 'Dark milk chocolate', place: 'pantry' }, { id: 'b', name: 'Butter', frozen: 2 }, { id: 'g', name: 'Old', del: true }, { id: 'w', name: 'Mint', place: 'buy' });
  test('mi finds milk first; words in any order; a thing in two places twice; the shopping list is not stock', () => {
    expect(find(s, 'MI').map((f) => f.item.id)).toEqual(['m', 'c', 'v']);
    expect(find(s, 'choc milk').map((f) => f.item.id)).toEqual(['c']);
    expect(find(s, 'butter').map((f) => f.place)).toEqual(['fridge', 'freezer']);
    expect(find(s, 'mi', 'pantry').map((f) => f.item.id)).toEqual(['c']);
    expect(find(s, 'zzz')).toEqual([]);
  });
});

describe('shopping list', () => {
  test('asked twice is one line; what ran out shows, unless the freezer has some or it is the reserve', () => {
    const s = plan({ id: 'b', name: 'Batteries', place: 'buy', qty: 2 }, { id: 'm', name: 'Milk', qty: 0 }, { id: 'f', name: 'Butter', qty: 0, frozen: 1 }, { id: 'r', name: 'Rice', qty: 0, place: 'ac' });
    expect(ask(s, ' batteries ', 1, 'new')).toMatchObject({ id: 'b', qty: 3 });
    expect(ask(s, 'Foil', 1, 'new')).toMatchObject({ id: 'new', place: 'buy', qty: 1 });
    expect(asked(s).map((x) => x.id)).toEqual(['b']);
    expect(belowMin(s).map((x) => x.id)).toEqual(['f', 'm']); // f: the last one in the freezer is needed now
  });
});

test('the link: its key comes back out, and nothing else passes for one', () => {
  expect(keyFrom(familyUrl('github_pat_11AB_cd', 'https://x.y'))).toBe('github_pat_11AB_cd');
  expect(keyFrom(' github_pat_11AB ')).toBe('github_pat_11AB');
  expect([keyFrom('#/groceries'), keyFrom(''), keyFrom('hello')]).toEqual([null, null, null]);
});

describe('the minimum', () => {
  const t = (x: Partial<GroceryItem>) => belowMin(plan({ id: 't', name: 'Cherry tomatoes', ...x })).length;
  test('at the minimum is fine; anything below it goes on the list', () => {
    expect([t({ qty: 1, min: 1 }), t({ qty: 0.5, min: 1 }), t({ qty: 0, min: 1 }), t({ qty: 2, min: 1 })]).toEqual([0, 1, 1, 0]);
  });
  test('none set: only when finished; 0: never; the freezer’s reserve counts; the reserve cupboard never', () => {
    expect([t({ qty: 0.25 }), t({ qty: 0 }), t({ qty: 0, min: 0 }), t({ qty: 0.5, min: 1, frozen: 1 }), t({ qty: 0, min: 2, frozen: 1 }), t({ qty: 1, min: 2, place: 'ac' })]).toEqual([0, 1, 0, 0, 1, 0]);
  });
  test('less than half left in the fridge with some in the freezer: take one out, whatever the minimum is', () => {
    const x = { id: 'm', place: 'fridge', name: 'Milk', qty: 0.4, frozen: 1, min: 1, u: 1 } as GroceryItem;
    expect([needsOut(x), needsOut({ ...x, qty: 0.5 }), needsOut({ ...x, min: 3 }), needsOut({ ...x, qty: 3, per: 8 }), needsOut({ ...x, qty: 4, per: 8 })]).toEqual([true, false, true, true, false]);
  });
  test('how many to buy: whole ones, whole packs', () => {
    const b = (x: Partial<GroceryItem>) => {
      const s = plan({ id: 'a', place: 'fridge', name: 'A', qty: 0, ...x });
      return toBuy(s, s.groceries.a);
    };
    expect([b({}), b({ qty: 0.5, min: 1 }), b({ qty: 0.5, min: 3 }), b({ qty: 4, min: 6, per: 12 }), b({ min: 24, per: 12 })]).toEqual([1, 1, 3, 12, 24]);
  });
  test('moving some leaves the minimum where it was; moving all takes it along, but not into the reserve', () => {
    const s = plan({ id: 'p', place: 'pantry', name: 'Foil', qty: 4, min: 2 });
    const x = s.groceries.p;
    expect(move(s, x, 'pantry', 'household', 1, 'n').map((y) => y.min)).toEqual([2, undefined]);
    expect(move(s, x, 'pantry', 'household', 4, 'n')[0]).toMatchObject({ place: 'household', min: 2 });
    expect(move(s, x, 'pantry', 'ac', 4, 'n')[0].min).toBeUndefined();
  });
});

describe('units or packs', () => {
  const eggs = { id: 'e', place: 'fridge', name: 'Eggs', qty: 18, per: 12, min: 12, u: 1 } as GroceryItem;
  test('the same eggs, counted either way; what is kept does not change', () => {
    expect([counted(eggs), amount(eggs, 18), amountOf(eggs, 18)]).toEqual(['units', '18', '18 units']);
    const p = { ...eggs, count: 'packs' as const };
    expect([amount(p, p.qty), amount(p, p.min!), amountOf(p, 12), amountOf(p, 18), amountOf(p, 0)]).toEqual(['1½', '1', '1 pack', '1½ packs', '0 packs']);
    expect([belowMin(plan(eggs)).length, belowMin(plan(p)).length, toBuy(plan({ ...p, qty: 6 }), { ...p, qty: 6 })]).toEqual([0, 0, 12]);
  });
  test('a pack size filled in later: two packs of three are six, and the minimum and the freezer go along', () => {
    const x = { id: 'c', place: 'fridge', name: 'Courgettes', qty: 2, frozen: 1, min: 1, u: 1 } as GroceryItem;
    expect([counted(x), amountOf(x, 2)]).toEqual(['packs', '2']);
    expect(inUnits(x, 3)).toMatchObject({ qty: 6, frozen: 3, min: 3, per: 3, count: 'units' });
  });
});

describe('a reserve in the freezer', () => {
  const state = (x: Partial<GroceryItem>, ...more: Partial<GroceryItem>[]) => plan({ id: 'm', place: 'fridge', name: 'Milk', size: '1 pint', min: 1, ...x }, ...more);
  const list = (s: ReturnType<typeof plan>) => belowMin(s).map((x) => [x.name, toBuy(s, x), why(s, x)]);
  const put = (s: ReturnType<typeof plan>, recs: GroceryItem[]) => ({ ...s, groceries: { ...s.groceries, ...Object.fromEntries(recs.map((r) => [r.id, r])) } });

  test('under half with two frozen: take one out, buy nothing. With the last one: take it out AND buy one', () => {
    const two = state({ qty: 0.4, frozen: 2 });
    expect([takeOut(two).length, list(two)]).toEqual([1, []]);
    const one = state({ qty: 0.4, frozen: 1 });
    expect([takeOut(one).length, list(one)]).toEqual([1, [['Milk', 1, 'The last one in the freezer is needed now']]]);
    expect(groceryNotice(one, '2027-01-05')!.lines).toEqual(['Take out of the freezer: Milk', 'The last one, so on the shopping list: Milk']);
    // it stays on the list after it was taken out, until a new one is in the freezer
    const after = put(one, takeOne(one, one.groceries.m, 'n'));
    expect(after.groceries.m).toMatchObject({ qty: 1.4, frozen: 0 });
    expect(list(after)).toEqual([['Milk', 1, 'None left in the freezer']]);
    const home = put(after, [bought(after, after.groceries.m, 1)]);
    expect(home.groceries.m).toMatchObject({ qty: 1.4, frozen: 1 });
    expect([takeOut(home).length, list(home)]).toEqual([0, []]);
    // bought before it was taken out: fine too
    expect(list(put(one, [bought(one, one.groceries.m, 1)]))).toEqual([]);
  });
  test('nothing anywhere: one for the fridge and one for the freezer', () => {
    const s = state({ qty: 0, frozen: 0 });
    expect(list(s)).toEqual([['Milk', 2, 'Finished, minimum 1']]);
    expect(bought(s, s.groceries.m, 2)).toMatchObject({ qty: 1, frozen: 1 });
  });
  test('no reserve kept, plenty in the fridge, or a minimum of 0: nothing extra is bought', () => {
    expect([list(state({ qty: 1 })), list(state({ qty: 3, frozen: 0 })), list(state({ qty: 1, frozen: 0, min: 0 }))]).toEqual([[], [], []]);
  });
  test('the same thing on two lines, in two places, is counted together and listed once', () => {
    const c = { name: 'Cheddar', size: '270 g' };
    const s = plan({ id: 'f', place: 'fridge', qty: 0.25, ...c }, { id: 'z', place: 'freezer', qty: 6, min: 2, ...c });
    expect([takeOut(s).map((x) => x.id), reserve(s, s.groceries.f), list(s)]).toEqual([['f'], 6, []]);
    const after = put(s, takeOne(s, s.groceries.f, 'n'));
    expect([after.groceries.f.qty, after.groceries.z.qty]).toEqual([1.25, 5]);
    const low = plan({ id: 'f', place: 'pantry', name: 'Foil', qty: 0, min: 2 }, { id: 'h', place: 'household', name: 'foil', qty: 1 });
    expect(list(low)).toEqual([['Foil', 1, '1 left, minimum 2']]);
    expect(list(plan({ id: 'f', place: 'pantry', name: 'Foil', qty: 0 }, { id: 'h', place: 'household', name: 'Foil', qty: 1 }))).toEqual([]);
    // another size is another thing
    expect(list(plan({ id: 'a', place: 'pantry', name: 'Honey', size: '340 g', qty: 0 }, { id: 'b', place: 'pantry', name: 'Honey', size: '680 g', qty: 1 }))).toEqual([['Honey', 1, 'Finished']]);
  });
  test('the last one of a line of its own in the freezer: a new one is wanted after it too', () => {
    const s = plan({ id: 'f', place: 'fridge', name: 'Cheddar', qty: 0.25 }, { id: 'z', place: 'freezer', name: 'Cheddar', qty: 1, min: 1 });
    expect(list(s)).toEqual([['Cheddar', 1, 'The last one in the freezer is needed now']]);
    const after = put(s, takeOne(s, s.groceries.f, 'n'));
    expect(after.groceries.z.del).toBe(true);
    expect(after.groceries.f).toMatchObject({ qty: 1.25, frozen: 0, min: 1 });
    expect(list(after)).toHaveLength(1);
  });
});

describe('refill packs', () => {
  const jar = { id: 'j', place: 'pantry', name: 'Turmeric, organic spices', size: '48g', qty: 0.25, min: 0.5 } as const;
  const bag = { id: 'r', place: 'pantry', name: 'Ground tumeric, spices refill', size: '1kg', qty: 0.8 } as const;
  const ids = (s: ReturnType<typeof plan>) => belowMin(s).map((x) => x.id);
  test('sizes as people type them', () => {
    expect(['1 kg', '85g', '1,9lt', '750 g, organic', '200gm', '700gram', '500ml', '1 pint', 'organic', undefined].map((x) => weigh(x)?.n)).toEqual([1000, 85, 1900, 750, 200, 700, 500, undefined, undefined, undefined]);
  });
  test('found by its name; chosen by hand wins, and so does none', () => {
    const s = plan(jar, bag, { id: 'o', place: 'pantry', name: 'Oregano', size: '85g' }, { id: 'g', place: 'pantry', name: 'Ginger, refill', size: '500 g' }, { id: 'v', place: 'pantry', name: 'Ginger' });
    expect([refillOf(s, s.groceries.j)?.id, refillOf(s, s.groceries.o)?.id, refillOf(s, s.groceries.r)?.id, refillOf(s, s.groceries.v)?.id]).toEqual(['r', undefined, undefined, undefined]);
    expect([refillOf(s, { ...s.groceries.o, refill: 'r' })?.id, refillOf(s, { ...s.groceries.j, refill: '' })?.id]).toEqual(['r', undefined]);
  });
  test('low with enough in the pack: fill it up, buy nothing; the pack goes down by what went in', () => {
    const s = plan(jar, bag);
    expect([needsFill(s, s.groceries.j), ids(s)]).toEqual([true, []]);
    expect(fillUp(s, s.groceries.j).map((x) => x.qty)).toEqual([1, 0.76]); // 36 g of 800
    expect(groceryNotice(s, '2027-01-05')!.title).toBe('Fill up Turmeric, organic spices');
  });
  test('too little in the pack: a new pack; a pack smaller than the jar: the jar itself', () => {
    const s = plan(jar, { ...bag, qty: 0.04 });
    expect([needsFill(s, s.groceries.j), ids(s), why(s, s.groceries.r)]).toEqual([false, ['r'], '40 g left, too little to fill up from']);
    const o = plan({ id: 'j', place: 'pantry', name: 'Oregano', size: '85g', qty: 0.25, min: 0.5 }, { id: 'r', place: 'pantry', name: 'Oregano, spices refill', size: '15g', qty: 1 });
    expect([needsFill(o, o.groceries.j), ids(o)]).toEqual([false, ['j']]);
  });
  test('a full jar wants nothing, and without sizes it is simply bought', () => {
    const full = plan({ ...jar, qty: 1 }, { ...bag, qty: 0.02 });
    expect([needsFill(full, full.groceries.j), isShort(full, full.groceries.r), isShort(full, full.groceries.j)]).toEqual([false, false, false]);
    expect(ids(plan({ ...jar, size: undefined }, bag))).toEqual(['j']);
  });
});
