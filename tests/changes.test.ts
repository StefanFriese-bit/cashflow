import { describe, expect, test } from 'vitest';
import { ask, asked, find, finish, needsOut, opened, ranOut, show, used } from '../src/engine/groceries';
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
  test('mi finds milk first; words in any order; a thing in two places twice; the grocery list is not stock', () => {
    expect(find(s, 'MI').map((f) => f.item.id)).toEqual(['m', 'c', 'v']);
    expect(find(s, 'choc milk').map((f) => f.item.id)).toEqual(['c']);
    expect(find(s, 'butter').map((f) => f.place)).toEqual(['fridge', 'freezer']);
    expect(find(s, 'mi', 'pantry').map((f) => f.item.id)).toEqual(['c']);
    expect(find(s, 'zzz')).toEqual([]);
  });
});

describe('grocery list', () => {
  test('asked twice is one line; what ran out shows, unless the freezer has some or it is the reserve', () => {
    const s = plan({ id: 'b', name: 'Batteries', place: 'buy', qty: 2 }, { id: 'm', name: 'Milk', qty: 0 }, { id: 'f', name: 'Butter', qty: 0, frozen: 1 }, { id: 'r', name: 'Rice', qty: 0, place: 'ac' });
    expect(ask(s, ' batteries ', 1, 'new')).toMatchObject({ id: 'b', qty: 3 });
    expect(ask(s, 'Foil', 1, 'new')).toMatchObject({ id: 'new', place: 'buy', qty: 1 });
    expect(asked(s).map((x) => x.id)).toEqual(['b']);
    expect(ranOut(s).map((x) => x.id)).toEqual(['m']);
  });
});

test('the link: its key comes back out, and nothing else passes for one', () => {
  expect(keyFrom(familyUrl('github_pat_11AB_cd', 'https://x.y'))).toBe('github_pat_11AB_cd');
  expect(keyFrom(' github_pat_11AB ')).toBe('github_pat_11AB');
  expect([keyFrom('#/groceries'), keyFrom(''), keyFrom('hello')]).toEqual([null, null, null]);
});
