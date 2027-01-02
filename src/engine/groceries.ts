// Groceries: what is in the fridge, the freezer, the pantry, the household things and the Apocalypse Cupboard (the
// long-life reserve).
// Only the Apocalypse Cupboard carries best-before dates and raises the alarm, two months ahead. Stefan 01/01/2027.
// Milk, butter, cheese: one line with two counts, the fridge and its reserve in the freezer. When the fridge
// runs out or low and the freezer still has some, the app says to take one out. Stefan 02/01/2027.
import { addMonths, diffDays, short, weekday } from './dates';
import type { GroceryItem, GroceryPlace, ISODate, State } from './types';
import { live } from './types';

export const PLACES: { v: GroceryPlace; label: string; short?: string }[] = [
  { v: 'fridge', label: 'Fridge' },
  { v: 'freezer', label: 'Freezer' },
  { v: 'pantry', label: 'Pantry' },
  { v: 'household', label: 'Household' },
  { v: 'ac', label: 'Apocalypse Cupboard', short: 'AC' },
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

/** From the fridge to the freezer, one or as many as said. All of them moved: it lives in the freezer now, and nothing asks for it back. */
export function toFreezer(x: GroceryItem, many = 1): GroceryItem {
  const n = Math.min(many, x.qty);
  const frozen = tidy((x.frozen || 0) + n);
  const qty = tidy(x.qty - n);
  return qty > 0 ? { ...x, qty, frozen } : { ...x, place: 'freezer', qty: frozen, frozen: undefined };
}

/** From the freezer to the fridge. */
export function toFridge(x: GroceryItem, many = 1): GroceryItem {
  const inFreezer = held(x, 'freezer');
  const n = Math.min(many, inFreezer);
  const rest = tidy(inFreezer - n);
  return { ...x, place: 'fridge', qty: tidy((x.place === 'fridge' ? x.qty : 0) + n), frozen: rest > 0 ? rest : undefined };
}

/** Out or low in the fridge, with some in the freezer. */
export const needsOut = (x: GroceryItem): boolean => x.place === 'fridge' && (x.frozen || 0) > 0 && x.qty <= (x.low || 0);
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
