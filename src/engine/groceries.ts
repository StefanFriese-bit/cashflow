// Groceries: what is in the fridge, the freezer, the pantry, the household things and the Apocalypse Cupboard (the
// long-life reserve).
// Only the Apocalypse Cupboard carries best-before dates and raises the alarm, two months ahead. Stefan 01/01/2027.
// Milk, butter, cheese: one line with two counts, the fridge and its reserve in the freezer. When the fridge
// runs out or low and the freezer still has some, the app says to take one out. Stefan 02/01/2027.
import { catOf, categories } from './categories';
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

/** The same thing, on a line of its own somewhere else: the same name, and no other size. */
export function alike(a: GroceryItem, b: GroceryItem): boolean {
  const t = (s?: string) => (s || '').trim().toLowerCase();
  return t(a.name) === t(b.name) && (t(a.size) === t(b.size) || !t(a.size) || !t(b.size));
}

/** What is left of the line once that many have gone from this place. All gone: the line goes, unless the freezer still has some. */
function without(x: GroceryItem, from: GroceryPlace, n: number, to: GroceryPlace): GroceryItem {
  const rest = tidy(held(x, from) - n);
  // the last one goes from the freezer to the fridge: the reserve is used up, and wants a new one
  if (x.place !== from) return { ...x, frozen: rest > 0 ? rest : to === 'fridge' ? 0 : undefined };
  if (rest > 0) return { ...x, qty: rest };
  return x.frozen ? { ...x, place: 'freezer', qty: x.frozen, frozen: undefined } : { ...x, del: true };
}

/** Move that many to another place; gives back the lines that change. The same thing already there gets them added (in
 *  the Apocalypse Cupboard only with the same date); otherwise it becomes a line of its own. Fridge and freezer stay one
 *  line with two counts. All of it in the freezer: nothing asks for it back. */
export function move(state: State, x: GroceryItem, from: GroceryPlace, to: GroceryPlace, many: number, freshId: string, bb?: ISODate): GroceryItem[] {
  const n = Math.min(many, held(x, from));
  if (!(n > 0) || from === to) return [];
  const src = without(x, from, n, to);
  const same = [src, ...live(state.groceries).filter((y) => y.id !== x.id)].filter((y) => !y.del && alike(y, x));
  const at = (place: GroceryPlace) => same.find((y) => y.place === place && (place !== 'ac' || y.bb === bb));
  const cold = at('fridge');
  const frozen = at('freezer');
  const there = at(to);
  let hit: GroceryItem;
  // the minimum stays with the place it was set for; it goes along only when nothing stays behind
  const min = to === 'ac' || !src.del ? undefined : x.min;
  if (to === 'freezer' && cold) hit = { ...cold, frozen: tidy((cold.frozen || 0) + n) };
  else if (there) hit = { ...there, qty: tidy(there.qty + n), min: there.min ?? min, ...(to === 'fridge' && from === 'freezer' && src.del ? { frozen: there.frozen ?? 0 } : {}) };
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
/** Everything of it in the fridge, the freezer, the pantry and the household things. */
const family = (state: State, x: GroceryItem): GroceryItem[] => live(state.groceries).filter((y) => y.place !== 'ac' && y.place !== 'buy' && alike(x, y));
const sum = (list: GroceryItem[], f: (x: GroceryItem) => number) => tidy(list.reduce((n, x) => n + f(x), 0));
export const totalOf = (state: State, x: GroceryItem): number => sum(family(state, x), total);
export const minOf = (state: State, x: GroceryItem): number | undefined => family(state, x).reduce<number | undefined>((m, y) => (y.min === undefined ? m : Math.max(m ?? 0, y.min)), undefined);

/** At the minimum is fine, below it is not. No minimum set: when it is finished. All places together; the Apocalypse
 *  Cupboard is only a store. */
export function below(state: State, x: GroceryItem): boolean {
  if (x.place === 'ac' || x.place === 'buy') return false;
  const min = minOf(state, x);
  return min === undefined ? totalOf(state, x) <= 0 : totalOf(state, x) < min;
}

// The fridge's reserve in the freezer: on the same line, or on a line of its own.
const frozenLines = (state: State, x: GroceryItem) => (x.place === 'fridge' ? family(state, x).filter((y) => y.place === 'freezer') : []);
export const reserve = (state: State, x: GroceryItem): number => tidy((x.place === 'fridge' ? x.frozen || 0 : 0) + sum(frozenLines(state, x), (y) => y.qty));
/** Less than half of one left in the fridge (or down to its own "low"), with some in the freezer. */
export const needsOut = (x: GroceryItem, frozen = x.frozen || 0): boolean => x.place === 'fridge' && frozen > 0 && (x.qty < pack(x) / 2 || x.qty <= (x.low || 0));
export const takeOut = (state: State): GroceryItem[] => stock(state, 'fridge').filter((x) => needsOut(x, reserve(state, x)));
export function takeOne(state: State, x: GroceryItem, freshId: string): GroceryItem[] {
  return move(state, x.frozen ? x : frozenLines(state, x).find((y) => y.qty > 0) || x, 'freezer', 'fridge', pack(x), freshId);
}
/** The last one of the reserve is needed now, or went already: time for a new one (Stefan 02/01/2027). Not while there
 *  is plenty in the fridge, and never for a minimum of 0. */
export function reserveOut(state: State, x: GroceryItem): boolean {
  if (x.place !== 'fridge' || minOf(state, x) === 0 || (x.frozen === undefined && !frozenLines(state, x).length)) return false;
  const n = reserve(state, x);
  return n > 0 ? needsOut(x, n) && n <= pack(x) : x.qty < 2 * pack(x);
}

// ---------------- refill packs: a jar that is filled up from a big bag ----------------

/** "1 kg", "85g", "1,9lt": in grams or millilitres. Anything else cannot be compared. */
export function weigh(size?: string): { n: number; u: 'g' | 'ml' } | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(kgs?|kilos?|grams?|gms?|gr?|ml|cl|litres?|liters?|lt|ltr|l)\b/i.exec(size || '');
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  const u = m[2].toLowerCase();
  if (u.startsWith('k')) return { n: n * 1000, u: 'g' };
  if (u.startsWith('g')) return { n, u: 'g' };
  return { n: u === 'ml' ? n : u === 'cl' ? n * 10 : n * 1000, u: 'ml' };
}
const PLAIN = new Set(['spices', 'spice', 'refill', 'refills', 'pack', 'packs', 'bag', 'organic', 'ground', 'dried', 'whole', 'of', 'and']);
/** "Ground tumeric, spices refill" and "Turmeric, organic spices" are both turmeric. */
const core = (name: string) => (name.toLowerCase().replace(/tumeric/g, 'turmeric').match(/\p{L}+/gu) || []).filter((w) => !PLAIN.has(w)).sort().join(' ');
export const refills = (state: State): GroceryItem[] => {
  // a quick look first: this is asked for every line, several times over
  const maybe = live(state.groceries).filter((y) => y.place !== 'ac' && y.place !== 'buy' && (y.cat ? y.cat === 'refills' : /refill/i.test(y.name)));
  if (!maybe.length) return maybe;
  const cats = categories(state);
  return maybe.filter((y) => catOf(y, cats) === 'refills').sort(byName);
};
const left = (y: GroceryItem): number => y.qty * (weigh(y.size)?.n || 0);
/** The refill pack of this jar: the one chosen in its form, else the one with the same name. */
export function refillOf(state: State, x: GroceryItem): GroceryItem | undefined {
  if (x.refill === '' || x.place === 'ac' || x.place === 'buy') return undefined;
  const all = refills(state);
  if (all.some((y) => y.id === x.id)) return undefined;
  const chosen = all.find((y) => y.id === x.refill);
  if (chosen || !core(x.name) || catOf(x, categories(state)) === 'veg') return chosen;
  return all.filter((y) => core(y.name) === core(x.name)).sort((a, b) => left(b) - left(a))[0];
}
/** Does this many of the refill pack fill the whole jar? Only when both sizes say so. */
function fills(y: GroceryItem | undefined, qty: number, x: GroceryItem): boolean {
  const jar = weigh(x.size);
  const bag = weigh(y?.size);
  return !!jar && !!bag && jar.u === bag.u && qty * bag.n >= jar.n;
}
/** "800 g", "1.2 kg": what is left in a refill pack. */
export function leftIn(y: GroceryItem): string {
  const w = weigh(y.size);
  if (!w) return show(y.qty);
  const n = y.qty * w.n;
  return n >= 1000 ? `${tidy(n / 1000)} ${w.u === 'g' ? 'kg' : 'litres'}` : `${Math.round(n)} ${w.u}`;
}
/** Low, but there is a jar's worth in the refill pack: fill it up, buy nothing. */
export function needsFill(state: State, x: GroceryItem): boolean {
  const y = refillOf(state, x);
  return !!y && below(state, x) && fills(y, y.qty, x);
}
export const toFill = (state: State): GroceryItem[] => live(state.groceries).filter((x) => needsFill(state, x)).sort(byName);
/** The jar full again, and that much less in the refill pack. */
export function fillUp(state: State, x: GroceryItem): GroceryItem[] {
  const y = refillOf(state, x);
  if (!y || !fills(y, y.qty, x)) return [];
  const full = Math.floor(x.qty + 0.001) + 1;
  return [{ ...x, qty: full }, { ...y, qty: Math.max(0, tidy(y.qty - ((full - x.qty) * weigh(x.size)!.n) / weigh(y.size)!.n)) }];
}

/** To buy. A jar whose refill pack can still fill it is not; when it cannot any more, a new refill pack is bought, or
 *  the jar itself where such a pack is smaller than the jar. */
export function isShort(state: State, x: GroceryItem): boolean {
  if (reserveOut(state, x)) return true;
  if (below(state, x)) {
    const y = refillOf(state, x);
    return !y || (!fills(y, y.qty, x) && !fills(y, 1, x));
  }
  return refills(state).some((y) => y.id === x.id) && live(state.groceries).some((jar) => jar.id !== x.id && below(state, jar) && refillOf(state, jar)?.id === x.id && !fills(x, x.qty, jar) && fills(x, 1, jar));
}
/** One line for each thing, wherever it is kept: the line that has the minimum, else the first. */
export function belowMin(state: State): GroceryItem[] {
  const rank = (x: GroceryItem) => (reserveOut(state, x) ? 0 : x.min !== undefined ? 1 : 2) * 10 + PLACES.findIndex((p) => p.v === x.place);
  const list = live(state.groceries).filter((x) => isShort(state, x));
  return list.filter((x) => !list.some((y) => y.id !== x.id && alike(x, y) && (rank(y) < rank(x) || (rank(y) === rank(x) && y.id < x.id)))).sort(byName);
}
/** How many to buy: back to the minimum, and one for the freezer where a reserve is kept. Whole ones, in whole packs. */
export function toBuy(state: State, x: GroceryItem): number {
  const spare = reserveOut(state, x) ? pack(x) + forFridge(state, x) : 0;
  return Math.ceil(Math.max(1, (minOf(state, x) || 0) - totalOf(state, x), spare) / pack(x)) * pack(x);
}
/** Nothing in the freezer either and the fridge as good as empty: one of the new ones stays in the fridge. */
const forFridge = (state: State, x: GroceryItem): number => (reserve(state, x) <= 0 && x.qty < pack(x) / 2 ? pack(x) : 0);
/** Bought: what was for the reserve goes into the freezer, the rest where the thing is kept. */
export function bought(state: State, x: GroceryItem, n: number): GroceryItem {
  if (!reserveOut(state, x)) return { ...x, qty: tidy(x.qty + n) };
  const here = forFridge(state, x);
  return { ...x, qty: tidy(x.qty + here), frozen: tidy((x.frozen || 0) + n - here) };
}
/** Why it is on the list, in a few words. */
export function why(state: State, x: GroceryItem): string {
  const all = totalOf(state, x);
  const min = minOf(state, x);
  if (all <= 0) return `Finished${min ? `, minimum ${amountOf(x, min)}` : ''}`;
  if (below(state, x)) return `${amountOf(x, all)} left${min ? `, minimum ${amountOf(x, min)}` : ''}`;
  if (reserveOut(state, x)) return reserve(state, x) > 0 ? 'The last one in the freezer is needed now' : 'None left in the freezer';
  return `${leftIn(x)} left, too little to fill up from`;
}
/** Asked for twice: one line, with both counted. */
export function ask(state: State, name: string, qty: number, freshId: string): GroceryItem {
  const there = asked(state).find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
  return there ? { ...there, qty: tidy(there.qty + qty) } : { id: freshId, place: 'buy', name: name.trim(), qty, u: 0 };
}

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
  const fill = toFill(state);
  if (!out.length && !fill.length) return use && { ...use, url: './#/groceries?s=ac' };
  const names = (list: GroceryItem[]) => [...list.slice(0, 4).map((x) => x.name), ...(list.length > 4 ? [`${list.length - 4} more`] : [])].join(', ');
  const last = out.filter((x) => reserveOut(state, x));
  const lines = [
    ...(out.length ? [`Take out of the freezer: ${names(out)}`] : []),
    ...(last.length ? [`The last one, so on the shopping list: ${names(last)}`] : []),
    ...(fill.length ? [`Fill up from the refill pack: ${names(fill)}`] : []),
  ];
  const title = out.length === 1 ? `Take ${out[0].name} out of the freezer` : out.length ? `${out.length} things to take out of the freezer` : fill.length === 1 ? `Fill up ${fill[0].name}` : `${fill.length} jars to fill up`;
  return { title, lines: [...lines, ...(use?.lines || [])], url: out.length ? './#/groceries' : `./#/groceries?s=${fill[0].place}` };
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

const plainName = (x: GroceryItem) => x.name.trim().toLowerCase();
/** Where it is bought: its own shop, or that of the same thing elsewhere in the house. '' = the usual shop. */
export const shopOf = (state: State, x: GroceryItem): string => x.shop || live(state.groceries).find((y) => y.shop && y.place !== 'ac' && plainName(y) === plainName(x))?.shop || '';
/** The other shops in use, by name. */
export const shops = (state: State): string[] => [...new Set(live(state.groceries).map((x) => x.shop || '').filter(Boolean))].sort();
/** What else comes from that shop and is not on the list yet, so it can be looked at while there. */
export function alsoFrom(state: State, shop: string, listed: GroceryItem[]): GroceryItem[] {
  const names = new Set(listed.map(plainName));
  return live(state.groceries)
    .filter((x) => x.place !== 'ac' && x.place !== 'buy' && shopOf(state, x) === shop)
    .sort(byName)
    .filter((x) => !names.has(plainName(x)) && names.add(plainName(x)));
}
