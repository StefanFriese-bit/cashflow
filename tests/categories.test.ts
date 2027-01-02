import { expect, test } from 'vitest';
import { catOf, categories, guess, taken } from '../src/engine/categories';
import { emptyState } from '../src/engine/types';

test('the guess: the more telling word wins', () => {
  const want: Record<string, string> = {
    'Cherry tomatoes': 'veg', 'Chopped tomatoes': 'tins', 'Sugar snaps': 'veg', 'Peppers, mixed': 'veg', 'Ground black pepper': 'spices', 'Garlic': 'veg', 'Garlic & herb seasoning': 'spices',
    'Beef stock': 'sauces', 'Fish sauce': 'sauces', 'Avocado oil': 'sauces', 'Apple cider vinegar': 'sauces', 'Onion gravy': 'sauces', 'Peanut butter': 'spreads', 'Butter, slightly salted': 'dairy', 'Eggs': 'dairy',
    'Dishwasher salt': 'cleaning', 'Salt, fine sea salt': 'spices', 'Coffee beans': 'drinks', 'Black beans': 'tins', 'Bread crumbs': 'baking', 'White pittas': 'bread', 'Batteries 9V': 'home', 'Ground turmeric, spices refill': 'refills',
    'Dark chocolate digestives': 'snacks', 'Vegetarian sausages': 'meat', 'Porridge oats': 'pasta', 'Something odd': 'other',
  };
  expect(Object.fromEntries(Object.keys(want).map((n) => [n, guess(n)]))).toEqual(want);
});

test('a choice by hand wins; a removed category gives Other; new and renamed ones show; Other is always last', () => {
  const s = emptyState(0);
  s.groceryCats = { x: { id: 'x', name: 'Baby', u: 1 }, veg: { id: 'veg', name: 'Greens', u: 1 }, dairy: { id: 'dairy', name: 'Dairy & eggs', del: true, u: 1 } };
  const cats = categories(s);
  expect(cats[0].name).toBe('Greens');
  expect(cats.slice(-2).map((c) => c.name)).toEqual(['Baby', 'Other']);
  expect([catOf({ name: 'Milk' }, cats), catOf({ name: 'Carrots' }, cats), catOf({ name: 'Carrots', cat: 'x' }, cats), catOf({ name: 'Carrots', cat: 'gone' }, cats)]).toEqual(['other', 'veg', 'x', 'other']);
  expect([taken(' greens ', cats), taken('', cats), taken('Pets', cats), taken('Greens', cats, 'veg')]).toEqual([true, true, false, false]);
});
