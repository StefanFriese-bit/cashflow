// Groceries: what is in the fridge, the pantry and the Apocalypse Cupboard (the long-life reserve).
// Only the reserve carries best-before dates and raises the alarm, two months ahead. Stefan 01/01/2027.
import { addMonths, diffDays, short, weekday } from './dates';
import type { GroceryItem, GroceryPlace, ISODate, State } from './types';
import { live } from './types';

export const PLACES: { v: GroceryPlace; label: string }[] = [
  { v: 'fridge', label: 'Fridge' },
  { v: 'pantry', label: 'Pantry' },
  { v: 'ac', label: 'Apocalypse Cupboard' },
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
  const list = live(state.groceries).filter((x) => x.place === place);
  if (place !== 'ac') return list.sort(byName);
  return list.sort((a, b) => (a.bb || '9999').localeCompare(b.bb || '9999') || byName(a, b));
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

/** For the morning notice: on the day an item's alarm starts, and every Monday while anything still needs using. */
export function groceryNotice(state: State, today: ISODate): { title: string; lines: string[] } | null {
  const all = toUse(state, today);
  const fresh = all.filter((x) => alarmFrom(x.bb!) === today);
  const list = weekday(today) === 1 ? all : fresh;
  if (!list.length) return null;
  const lines = list.slice(0, 4).map((x) => `Use ${x.name} · best before ${short(x.bb!)}`);
  if (list.length > 4) lines.push(`and ${list.length - 4} more to use`);
  return { title: list.length === 1 ? `Use ${list[0].name} by ${short(list[0].bb!)}` : `${list.length} things to use from the Apocalypse Cupboard`, lines };
}
