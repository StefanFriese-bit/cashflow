// Groceries: what is in the fridge, the freezer, the pantry, the household things and the Apocalypse Cupboard (the
// long-life reserve).
// Only the Apocalypse Cupboard carries best-before dates and raises the alarm, two months ahead. Stefan 01/01/2027.
// Milk, butter, cheese: one line with two counts, the fridge and its reserve in the freezer. When the fridge
// runs out or low and the freezer still has some, the app says to take one out. Stefan 02/01/2027.
import { addMonths, diffDays, short, weekday } from './dates';
import type { GroceryItem, GroceryPlace, ISODate, State } from './types';
import { live } from './types';

export const PLACES: { v: GroceryPlace; label: string; the: string; short?: string }[] = [
  { v: 'fridge', label: 'Fridge', the: 'the fridge' },
  { v: 'freezer', label: 'Freezer', the: 'the freezer' },
  { v: 'pantry', label: 'Pantry', the: 'the pantry' },
  { v: 'household', label: 'Household', the: 'Household' },
  { v: 'ac', label: 'Apocalypse Cupboard', the: 'the Apocalypse Cupboard', short: 'AC' },
];
/** How long before the best-before date the alarm starts. */
export const ALARM_MONTHS = 2;

export type Stage = 'past' | 'soon' | 'later' | 'nodate';

export const alarmFrom = (bb: ISODate): ISODate => addMonths(bb, -ALARM_MONTHS);

/** The best-before day itself is still fine; the day after is past. */
export function stage(x: Pick<GroceryItem, 'bb'>, today: ISODate): Stage {
  if (!x.bb) return 'nodate';
  if (x.bb < today) return 'past';
  return alarmFrom(x.bb) <= today ? 'soon' : 'later';
}

const byName = (a: GroceryItem, b: GroceryItem) => a.name.localeCompare(b.name, 'en-GB', { sensitivity: 'base' }) || (a.size || '').localeCompare(b.size || '');

/** One place's list: the reserve by best-before date (first to go on top), the others by name. */
export function stock(state: State, place: GroceryPlace): GroceryItem[] {
  const list = live(state.groceries).filter((x) => x.place === place || (place === 'freezer' && x.place === 'fridge' && x.frozen !== undefined));
  if (place !== 'ac') return list.sort(byName);
  return list.sort((a, b) => (a.bb || '9999').localeCompare(b.bb || '9999') || byName(a, b));
}

/** Half a pack or a typing slip never leaves a long tail of decimals. */
export const tidy = (n: number) => Math.round(n * 100) / 100;

/** One pack of it, in single things. */
export const pack = (x: Pick<GroceryItem, 'per'>): number => (x.per && x.per > 1 ? x.per : 1);

export type Count = 'units' | 'packs';
/** What a line's numbers count. Not chosen: single things where the pack size is known, else one is one pack (a bag, a jar). */
export const counted = (x: Pick<GroceryItem, 'per' | 'count'>): Count => x.count || (pack(x) > 1 ? 'units' : 'packs');
/** How many kept ones make one shown one. */
export const factor = (x: Pick<GroceryItem, 'per' | 'count'>): number => (counted(x) === 'packs' ? pack(x) : 1);
/** A number of it as its line shows it: 18 of 12 in a pack, counted in packs, is 1½. */
export const amount = (x: Pick<GroceryItem, 'per' | 'count'>, n: number): string => show(n / factor(x));
/** The same with the word, where there is a choice: "1½ packs", "18 units", and just "2" for what nobody said. */
export function amountOf(x: Pick<GroceryItem, 'per' | 'count'>, n: number): string {
  if (!x.count && pack(x) === 1) return show(n);
  const a = amount(x, n);
  return `${a} ${n / factor(x) > 0 && n / factor(x) <= 1 ? counted(x).slice(0, -1) : counted(x)}`;
}
/** So far one meant one pack; now that the pack size is known, everything on the line turns into single things. */
export function inUnits(x: GroceryItem, per: number): GroceryItem {
  const up = (n?: number) => (n === undefined ? undefined : tidy(n * per));
  return { ...x, per, count: 'units', qty: tidy(x.qty * per), frozen: up(x.frozen), min: up(x.min), low: up(x.low) };
}

/** 110 bags of 22 = "5 packs of 22"; 91 = "4 packs of 22 + 3". Less than a pack, or not sold in packs: nothing, or "packs of 22". */
export function packText(n: number, per?: number): string {
  if (!per || per <= 1) return '';
  const full = Math.floor(n / per);
  const loose = tidy(n - full * per);
  if (!full) return `packs of ${per}`;
  return `${full} pack${full === 1 ? '' : 's'} of ${per}${loose ? ` + ${loose}` : ''}`;
}

/** How many of it are in this place: a fridge item's freezer count is its reserve. */
export const held = (x: GroceryItem, place: GroceryPlace): number => (place === 'freezer' && x.place === 'fridge' ? x.frozen || 0 : x.qty);
export const withHeld = (x: GroceryItem, place: GroceryPlace, n: number): GroceryItem =>
  place === 'freezer' && x.place === 'fridge' ? { ...x, frozen: tidy(n) } : { ...x, qty: tidy(n) };

/** What is left of the line once that many have gone from this place. All gone: the line goes, unless the freezer still has some. */
function without(x: GroceryItem, from: GroceryPlace, n: number): GroceryItem {
  const rest = tidy(held(x, from) - n);
  if (x.place !== from) return { ...x, frozen: rest > 0 ? rest : undefined };
  if (rest > 0) return { ...x, qty: rest };
  return x.frozen ? { ...x, place: 'freezer', qty: x.frozen, frozen: undefined } : { ...x, del: true };
}

/** Move that many to another place; gives back the lines that change. The same thing already there gets them added (in
 *  the Apocalypse Cupboard only with the same date); otherwise it becomes a line of its own. Fridge and freezer stay one
 *  line with two counts. All of it in the freezer: nothing asks for it back. */
export function move(state: State, x: GroceryItem, from: GroceryPlace, to: GroceryPlace, many: number, freshId: string, bb?: ISODate): GroceryItem[] {
  const n = Math.min(many, held(x, from));
  if (!(n > 0) || from === to) return [];
  const src = without(x, from, n);
  const key = (y: GroceryItem) => `${y.name.trim()}|${(y.size || '').trim()}`.toLowerCase();
  const same = [src, ...live(state.groceries).filter((y) => y.id !== x.id)].filter((y) => !y.del && key(y) === key(x));
  const at = (place: GroceryPlace) => same.find((y) => y.place === place && (place !== 'ac' || y.bb === bb));
  const cold = at('fridge');
  const frozen = at('freezer');
  const there = at(to);
  let hit: GroceryItem;
  // the minimum stays with the place it was set for; it goes along only when nothing stays behind
  const min = to === 'ac' || !src.del ? undefined : x.min;
  if (to === 'freezer' && cold) hit = { ...cold, frozen: tidy((cold.frozen || 0) + n) };
  else if (there) hit = { ...there, qty: tidy(there.qty + n), min: there.min ?? min };
  else if (to === 'fridge' && frozen) hit = { ...frozen, place: 'fridge', qty: n, frozen: frozen.qty };
  else {
    const low = to === 'fridge' || to === 'freezer' ? x.low : undefined;
    hit = { ...x, id: src.del ? x.id : freshId, place: to, qty: n, frozen: undefined, low, min, bb: to === 'ac' ? bb : x.bb };
  }
  return hit.id === src.id ? [hit] : [src, hit];
}

// ---------------- used up (the Changes page, Stefan 02/01/2027) ----------------

/** 2.5 = "2½": two, one of them half full. */
export function show(n: number): string {
  const whole = Math.floor(n);
  const part = ({ 0.25: '¼', 0.5: '½', 0.75: '¾' } as Record<number, string>)[tidy(n - whole)];
  return part ? `${whole || ''}${part}` : String(tidy(n));
}

/** That many finished. An open one counts as the first of them: 2½ milks, one finished = 2. */
export function finish(n: number, many: number): number {
  const open = n - Math.floor(n) > 0.001;
  return Math.max(0, tidy(open ? Math.floor(n) - (many - 1) : n - many));
}

/** One is open, with this much left in it (½ or ¼). Things sold in packs: that much of a pack, in single things. */
export function opened(n: number, left: number, per?: number): number {
  const unit = pack({ per });
  const full = Math.floor(n / unit);
  const others = n - full * unit > 0.001 ? full : Math.max(0, full - 1);
  return tidy(others * unit + (unit > 1 ? Math.max(1, Math.round(unit * left)) : left));
}

/** The line with its new number. The last one of the reserve used: the line goes, and its alarm with it. */
export function used(x: GroceryItem, place: GroceryPlace, n: number): GroceryItem {
  return place === 'ac' && n <= 0 ? { ...x, del: true } : withHeld(x, place, n);
}

export interface Found {
  item: GroceryItem;
  place: GroceryPlace;
}
/** What you type, as you type it: names with a word starting with it first, then names holding it anywhere. */
export function find(state: State, text: string, place?: GroceryPlace): Found[] {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rank = (x: GroceryItem) => {
    const t = `${x.name} ${x.size || ''}`.toLowerCase();
    if (!words.every((w) => t.includes(w))) return 9;
    if (!words.length || t.startsWith(words[0])) return 0;
    return words.every((w) => ` ${t}`.includes(` ${w}`)) ? 1 : 2;
  };
  const at = PLACES.map((p) => p.v).filter((p) => !place || p === place);
  return at
    .flatMap((p) => stock(state, p).map((item) => ({ item, place: p, r: rank(item) })))
    .filter((f) => f.r < 9)
    .sort((a, b) => a.r - b.r || byName(a.item, b.item))
    .map(({ item, place: p }) => ({ item, place: p }));
}

// ---------------- the shopping list ----------------

/** What somebody asked for. */
export const asked = (state: State): GroceryItem[] => stock(state, 'buy');
/** All there is of it: the fridge's reserve in the freezer counts, nobody needs to buy that. */
export const total = (x: GroceryItem): number => tidy(x.qty + (x.place === 'fridge' ? x.frozen || 0 : 0));
/** At the minimum is fine, below it is not. No minimum set: when it is finished. The Apocalypse Cupboard is only a store. */
export const isShort = (x: GroceryItem): boolean => x.place !== 'ac' && x.place !== 'buy' && (x.min === undefined ? total(x) <= 0 : total(x) < x.min);
export const belowMin = (state: State): GroceryItem[] => live(state.groceries).filter(isShort).sort(byName);
/** How many to buy to be back at the minimum: whole ones, in whole packs. */
export const toBuy = (x: GroceryItem): number => Math.ceil(Math.max(1, (x.min || 0) - total(x)) / pack(x)) * pack(x);
/** Asked for twice: one line, with both counted. */
export function ask(state: State, name: string, qty: number, freshId: string): GroceryItem {
  const there = asked(state).find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
  return there ? { ...there, qty: tidy(there.qty + qty) } : { id: freshId, place: 'buy', name: name.trim(), qty, u: 0 };
}

/** Out or low in the fridge (a quarter left is low, and so is below its minimum), with some in the freezer. */
export const needsOut = (x: GroceryItem): boolean => x.place === 'fridge' && (x.frozen || 0) > 0 && (x.qty <= Math.max(x.low || 0, 0.25) || x.qty < (x.min || 0));
export const takeOut = (state: State): GroceryItem[] => stock(state, 'fridge').filter(needsOut);

/** What is in the reserve and needs using now: inside the two months, or already past its date. */
export function toUse(state: State, today: ISODate): GroceryItem[] {
  return stock(state, 'ac').filter((x) => x.qty > 0 && ['past', 'soon'].includes(stage(x, today)));
}

export function leftText(bb: ISODate, today: ISODate): string {
  const n = diffDays(bb, today);
  if (n < 0) return `${-n} day${n === -1 ? '' : 's'} past`;
  if (n === 0) return 'Last day';
  return `${n} day${n === 1 ? '' : 's'} left`;
}

/** For the morning notice: what to take out of the freezer, every morning until it is done; and what to use from
 *  the Apocalypse Cupboard, on the day an item's alarm starts and every Monday while anything still needs using. */
export function groceryNotice(state: State, today: ISODate): { title: string; lines: string[]; url: string } | null {
  const use = reserveNotice(state, today);
  const out = takeOut(state);
  if (!out.length) return use && { ...use, url: './#/groceries?s=ac' };
  const names = out.slice(0, 4).map((x) => x.name);
  if (out.length > 4) names.push(`${out.length - 4} more`);
  const line = `Take out of the freezer: ${names.join(', ')}`;
  const title = out.length === 1 ? `Take ${out[0].name} out of the freezer` : `${out.length} things to take out of the freezer`;
  return { title, lines: [line, ...(use?.lines || [])], url: './#/groceries' };
}

function reserveNotice(state: State, today: ISODate): { title: string; lines: string[] } | null {
  const all = toUse(state, today);
  const fresh = all.filter((x) => alarmFrom(x.bb!) === today);
  const list = weekday(today) === 1 ? all : fresh;
  if (!list.length) return null;
  const lines = list.slice(0, 4).map((x) => `Use ${x.name} · best before ${short(x.bb!)}`);
  if (list.length > 4) lines.push(`and ${list.length - 4} more to use`);
  return { title: list.length === 1 ? `Use ${list[0].name} by ${short(list[0].bb!)}` : `${list.length} things to use from the Apocalypse Cupboard`, lines };
}
