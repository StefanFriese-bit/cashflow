// What kind of thing it is. Every item gets a category by itself, guessed from its name; a choice made by hand wins
// and stays. Categories can be added, renamed and removed (Stefan 02/01/2027).
import type { GroceryCat, GroceryItem, State } from './types';

/** In the order the lists show them. Kept here, so that nothing has to be saved before someone changes one. */
const STANDARD: [string, string][] = [
  ['veg', 'Fresh fruit & veg'],
  ['dairy', 'Dairy & eggs'],
  ['meat', 'Meat, fish & veggie'],
  ['bread', 'Bread & wraps'],
  ['pasta', 'Pasta, rice & cereal'],
  ['tins', 'Tins, beans & pulses'],
  ['sauces', 'Oils, sauces & stock'],
  ['spices', 'Spices & herbs'],
  ['baking', 'Baking'],
  ['spreads', 'Spreads & honey'],
  ['snacks', 'Snacks & treats'],
  ['drinks', 'Coffee, tea & drinks'],
  ['cleaning', 'Cleaning'],
  ['toiletries', 'Toiletries'],
  ['home', 'Home'],
  ['refills', 'Refills'],
];
export const OTHER: GroceryCat = { id: 'other', name: 'Other', u: 0 };

/** First match wins, so "beef stock" is stock and "peanut butter" is not dairy. */
const GUESS: [string, RegExp][] = [
  ['refills', /\brefills?\b/],
  ['cleaning', /dishwasher|detergent|bleach|washing|cleaner|sponge|fabric|polish/],
  ['toiletries', /\bpads?\b|tampon|shampoo|conditioner|toothpaste|toothbrush|soap|deodorant|toilet|razor|plasters/],
  ['home', /batter(y|ies)|\bliners?\b|\bbags?\b|\bfoil\b|cling ?film|candle|bulb|kitchen roll|tissue|napkin|baking paper/],
  ['spices', /\bspices?\b|peppercorn|pepper corn|black pepper|white pepper|seasoning|\bsalt\b|\bherbs?\b|dried|oregano|parsley|thyme|rosemary|curry|cinnamon|cumin|paprika|turmeric|tumeric|nutmeg|chill?i|garam|cayenne|cloves/],
  ['sauces', /[vc]inegar|\boil\b|sauce|mayo|ketchup|mustard|\bstock\b|gravy|pesto|dressing|relish|chutney/],
  ['spreads', /honey|syrup|marmite|peanut butter|\bjam\b|marmalade|tahini|spread/],
  ['snacks', /chocolate|digestive|biscuit|cookie|crisps|popcorn|sweets|\bnuts\b|ice cream|cracker|\bcakes?\b/],
  ['drinks', /coffee|\bteas?\b|juice|water\b|beer|squash\b.*(drink|cordial)|cordial|cola|\bwine\b|\bgin\b/],
  ['baking', /flour|\bsugar\b(?! snap)|baking|yeast|crumbs|cocoa/],
  ['tins', /chopped tomato|tinned|passata|soup|chickpea|lentil|baked beans/],
  ['dairy', /\bmilk\b|\bbutter\b|cheese|cheddar|parmesan|mozzarella|feta|halloumi|yogh?urt|cream|\beggs?\b/],
  ['pasta', /pasta|spaghetti|penne|orzo|\brice\b|noodle|couscous|quinoa|\boats\b|cereal|granola|muesli/],
  ['bread', /\bbread\b|wraps?\b|pitta|bagel|\brolls?\b|tortilla|naan|crumpet|croissant/],
  ['meat', /sausage|burger|chicken|beef|lamb|pork|bacon|\bham\b|mince|turkey|fish|salmon|tuna|cod\b|prawn|tofu|quorn/],
  ['veg', /carrot|cauliflower|tomato|courgette|grape|lemon|lime|pepper|plum|spinach|sugar snap|broccoli|banana|garlic|onion|potato|apple|orange|berr(y|ies)|lettuce|salad|cucumber|avocado|mushroom|green bean|\bpeas?\b|sweetcorn|celery|cabbage|kale|leek|ginger|mango|melon|pear|peach|satsuma|clementine|butternut|aubergine|beetroot|asparagus/],
  ['tins', /\bbeans?\b|pulses/],
];
export const guess = (name: string): string => GUESS.find(([, r]) => r.test(name.toLowerCase()))?.[0] || OTHER.id;

/** All of them, as they stand: the standard ones with their changes, then the added ones by name, Other last. */
export function categories(state: State): GroceryCat[] {
  const own = state.groceryCats || {};
  const standard = STANDARD.map(([id, name]) => own[id] || { id, name, u: 0 });
  const added = Object.values(own)
    .filter((c) => !STANDARD.some(([id]) => id === c.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB', { sensitivity: 'base' }));
  return [...standard, ...added].filter((c) => !c.del).concat(OTHER);
}

/** Chosen by hand, else guessed. Its category was removed: Other. */
export function catOf(x: Pick<GroceryItem, 'name' | 'cat'>, cats: GroceryCat[]): string {
  const id = x.cat || guess(x.name);
  return cats.some((c) => c.id === id) ? id : OTHER.id;
}

/** A name that is already there (however it is typed), or none at all, is not a new category. */
export const taken = (name: string, cats: GroceryCat[], self?: string): boolean => !name.trim() || cats.some((c) => c.id !== self && c.name.trim().toLowerCase() === name.trim().toLowerCase());
