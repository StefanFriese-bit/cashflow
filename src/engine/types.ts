// The whole household plan is one document of small records. Every record carries `u` (the time it
// was last changed, in ms) so two devices that changed different things can be merged record by record.

export type ISODate = string; // 'YYYY-MM-DD'
export type Currency = 'GBP' | 'ZAR';

export interface Rec {
  id: string;
  u: number;
  del?: boolean; // deleted records stay as markers so a deletion syncs too
}

export interface Person extends Rec {
  name: string;
  tone: 'a' | 'b'; // which of the two person colours
}

export interface Account extends Rec {
  name: string; // e.g. the bank
  owner: string; // person id
  /** An account with no balance of its own here: its payments count in this other account's figures
   *  (Nedbank → Revolut, as the SA payments always were). Stefan 14/12/2026. */
  countsIn?: string;
}

export type Schedule =
  // On these days of each month (31 = last day of a shorter month), optionally leaving some months out.
  | { kind: 'monthly'; days: number[]; start: ISODate; end?: ISODate; count?: number; skipMonths?: number[] }
  // Every N weeks, on the weekday of `start`.
  | { kind: 'weekly'; every: number; start: ISODate; end?: ISODate; count?: number }
  // Fixed dates.
  | { kind: 'once'; dates: ISODate[] }
  // Known cost, no date yet (e.g. road tax, MOT).
  | { kind: 'none' };

export interface Step {
  from: ISODate; // from this date on, the amount is…
  amount: number;
}

export type ItemKind =
  | 'income' // money in
  | 'bill' // a payment that goes out on a date (debit order, rent, a transfer you make)
  | 'saving' // money put aside
  | 'budget'; // spending allowance (food, petrol): counted, never "ticked off"

export interface Item extends Rec {
  name: string;
  person: string; // who pays / receives
  account: string; // which account it hits
  currency: Currency;
  kind: ItemKind;
  group: string; // section, as in the sheet
  amount: number; // always positive
  steps?: Step[];
  schedule: Schedule;
  dayConfirmed: boolean; // false = the sheet did not say which day; shown as "day not confirmed"
  remind: boolean;
  loan?: string; // repays this loan
  goal?: string; // saves towards this goal
  /** A credit-card payment in rand: on pay day it gets whatever is left after the transfer to the UK.
   *  Unset = guessed from the name ("card"). */
  card?: boolean;
  /** Part of a normal month? Unset = yes for a monthly/weekly payment, no for a one-off. false = left out of the
   *  "normal month" picture on the Stef & Susan screen (a once-off VAT bill, a bonus) — it still counts in the balances.
   *  Stefan 14/12/2026. */
  regular?: boolean;
  note?: string;
}

/** A change to ONE payment of a series, keyed by the item and the date the schedule gave it. */
export interface Override extends Rec {
  // id = `${item}|${date}`
  item: string;
  date: ISODate;
  moveTo?: ISODate;
  amount?: number;
  skip?: boolean;
  paid?: { on: ISODate; amount: number; by: string };
}

export interface Loan extends Rec {
  name: string;
  currency: Currency;
  principal: number;
  note?: string;
}

export interface Repayment extends Rec {
  loan: string;
  date: ISODate | ''; // '' = date not recorded
  amount: number;
  note?: string;
}

export interface Goal extends Rec {
  name: string;
  currency: Currency;
  target: number;
  by?: ISODate;
  start?: number; // already put aside before the app
  note?: string;
}

/** "On this date, before that day's payments, the account held …" */
export interface Balance extends Rec {
  account: string;
  date: ISODate;
  amount: number;
}

/** One line in a savings account (Stef Savings): money put in, taken out, or the figure corrected to what the bank shows.
 *  The account's total is the sum of its lines. Stefan 22/12/2026. */
export interface SavingsMove extends Rec {
  pot: string; // which savings account, e.g. 'stef-savings'
  date: ISODate;
  kind: 'in' | 'out' | 'adjust';
  amount: number; // positive for in/out; signed for adjust (the difference to the figure typed)
  note?: string; // what it was for / the reason
}

export interface Note extends Rec {
  title: string;
  body: string;
}

// ---------------- Travel & Visas ----------------
// The app only knows how to count days. Who travels, which limits apply, the visa facts, costs and papers are all
// records in the private plan — none of it belongs in this public code.

export interface Traveller extends Rec {
  name: string;
  order: number;
  position?: string; // where this person stands, in a line
  tripsConfirmed?: boolean; // every trip of this person is in the log; false = never show "0 days used" as a fact
  arrival?: ISODate; // moved here on
  arrivalHint?: string; // shown while the date is blank
  noVisa?: boolean; // a citizen: no visa dates to fill in
  visaType?: string;
  visaStart?: ISODate;
  visaExpiry?: ISODate;
  visaHint?: string; // shown while a visa date is blank
  next?: string; // next action
}

export interface Trip extends Rec {
  place: string; // destination country
  left: ISODate; // left home
  arrived?: ISODate; // arrived at the destination
  leftPlace?: ISODate; // left the destination
  back: ISODate; // back home
  placeDays?: number; // days at the destination, when the two dates in the middle are not known
  who: Record<string, boolean>; // true = went, false = did not go, missing = not confirmed
  workdays?: number;
  status: 'planned' | 'done' | 'confirm'; // confirm = it happened, dates still to be checked
  note?: string;
}

export interface DayLimit {
  months: number; // over how many months
  limit: number; // most days allowed
}

export interface DayRule extends Rec {
  name: string;
  order: number;
  kind: 'before' | 'yearly'; // before = the months ending on a target date; yearly = every year from a fixed day
  limits: DayLimit[];
  target?: ISODate; // before: the date applied on
  approx?: boolean; // the target is a guess
  yearStart?: { month: number; day: number }; // yearly
  count: 'whole' | 'part'; // whole = whole days away from home; part = any part of a day at the place
  places?: string[]; // only days at these places (unset = anywhere away from home)
  people: string[];
  firstDay?: boolean; // must have been home on the first day of the period
  note?: string;
}

export interface CostLine {
  label: string;
  fee: number;
  yearly?: number; // plus this much a year…
  years?: number; // …for this many years
}

export interface TravelStep extends Rec {
  title: string;
  order: number;
  when?: ISODate;
  whenText?: string; // "February 2028 (to confirm)"
  lines?: CostLine[];
  budget?: number; // what to put aside, allowing for fee rises
  saveFrom?: ISODate;
  noTravelFrom?: ISODate; // no trips abroad in this time
  noTravelTo?: ISODate;
  points?: string; // one a line
  done?: boolean;
}

export interface TravelNote extends Rec {
  kind: 'doc' | 'check' | 'source';
  text: string;
  order: number;
  where?: string; // doc: where it is kept
  url?: string;
  done?: boolean;
  date?: ISODate; // source: last checked on
}

export type GroceryPlace = 'fridge' | 'freezer' | 'pantry' | 'household' | 'ac' | 'buy'; // ac = Apocalypse Cupboard, the long-life reserve; buy = the grocery list, not in the house yet

/** One line of stock. In the reserve, the same thing with two best-before dates is two lines. */
export interface GroceryItem extends Rec {
  place: GroceryPlace;
  name: string;
  size?: string; // as on the pack, e.g. "400 g tin"
  qty: number; // how many in its place: single things (bags, batteries, eggs), never packs of them; 1.5 = one and a half-full one
  per?: number; // how many come in one pack, when it is sold in packs: 22 bags
  count?: 'units' | 'packs'; // how its numbers are shown and typed; with `per` known they are always kept in single things
  frozen?: number; // fridge items only: the reserve of the same thing in the freezer; 0 = it is used up, unset = none is kept
  low?: number; // fridge items only: say "take one out" when the fridge is down to this many (unset = less than half of one)
  refill?: string; // the refill pack it is filled up from, when chosen by hand ('' = none; unset = found by its name)
  cat?: string; // its category, when chosen by hand (unset = guessed from the name)
  shop?: string; // where it is bought, when that is not the usual shop
  min?: number; // how many there should always be; below it, it goes on the shopping list (unset = when finished)
  bb?: ISODate; // best before
  receipt?: string; // the shop's own name for it, to recognise it on the next receipt
}

export interface GroceryCat extends Rec {
  name: string;
}

export interface Settings {
  rate: number; // rand per pound used for planning
  trackFrom: ISODate; // payments before this date are history: never "not ticked yet"
  remindDays: number; // how many days ahead a payment counts as "due soon"
  sendCushion?: number; // pounds added on top of the pay-day transfer to the UK, as a safety margin
  savingsCurrency?: Currency; // Stef Savings is kept in this currency (unset = pounds)
  u: number;
}

export interface State {
  v: 1;
  people: Record<string, Person>;
  accounts: Record<string, Account>;
  items: Record<string, Item>;
  overrides: Record<string, Override>;
  loans: Record<string, Loan>;
  repayments: Record<string, Repayment>;
  goals: Record<string, Goal>;
  balances: Record<string, Balance>;
  notes: Record<string, Note>;
  savings: Record<string, SavingsMove>;
  travellers: Record<string, Traveller>;
  trips: Record<string, Trip>;
  dayRules: Record<string, DayRule>;
  travelSteps: Record<string, TravelStep>;
  travelNotes: Record<string, TravelNote>;
  groceries: Record<string, GroceryItem>;
  groceryCats: Record<string, GroceryCat>; // only the added and changed ones; the standard ones are in categories.ts
  settings: Settings;
}

export const COLLECTIONS = [
  'people',
  'accounts',
  'items',
  'overrides',
  'loans',
  'repayments',
  'goals',
  'balances',
  'notes',
  'savings',
  'travellers',
  'trips',
  'dayRules',
  'travelSteps',
  'travelNotes',
  'groceries',
  'groceryCats',
] as const;
export type CollectionName = (typeof COLLECTIONS)[number];

/** One dated payment produced from an item's schedule (after any change to that one payment). */
export interface Occ {
  key: string; // `${item}|${origDate}`
  item: Item;
  orig: ISODate; // date the schedule gave it
  date: ISODate; // date it actually counts (moved, or the day it was paid)
  amount: number; // in the item's currency, positive
  gbp: number; // signed: + money in, − money out
  paid?: Override['paid'];
  moved: boolean;
  changed: boolean; // amount differs from the plan for this one payment
}

export function emptyState(now = Date.now()): State {
  return {
    v: 1,
    people: {},
    accounts: {},
    items: {},
    overrides: {},
    loans: {},
    repayments: {},
    goals: {},
    balances: {},
    notes: {},
    savings: {},
    travellers: {},
    trips: {},
    dayRules: {},
    travelSteps: {},
    travelNotes: {},
    groceries: {},
    groceryCats: {},
    settings: { rate: 22, trackFrom: '2026-11-10', remindDays: 2, u: now },
  };
}

export function live<T extends Rec>(m: Record<string, T>): T[] {
  return Object.values(m).filter((r) => !r.del);
}

/** The account whose balance a payment counts in. */
export function balAcct(state: { accounts: Record<string, Account> }, id: string): string {
  return state.accounts[id]?.countsIn || id;
}

/** The accounts that carry a balance (shown on Today, Weeks and the chart). */
export function balanceAccounts(state: { accounts: Record<string, Account> }): Account[] {
  return live(state.accounts).filter((a) => !a.countsIn);
}
