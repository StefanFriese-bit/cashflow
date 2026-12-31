// Travel days: how many days each person has been away, against each limit. Every rule counts in its own way,
// so there is no shared total — each rule is worked out from the trips themselves, day by day.
import { addDays, addMonths, diffDays, iso, ymd } from './dates';
import type { CostLine, DayLimit, DayRule, ISODate, State, TravelStep, Traveller, Trip } from './types';
import { live } from './types';

export const AMBER = 0.75;
export const RED = 0.9;

export interface Period {
  from: ISODate;
  to: ISODate;
  label: string;
}

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;
export const travellers = (s: State): Traveller[] => live(s.travellers).sort(byOrder);
export const dayRules = (s: State): DayRule[] => live(s.dayRules).sort(byOrder);
export const trips = (s: State): Trip[] => live(s.trips).sort((a, b) => (a.left < b.left ? -1 : a.left > b.left ? 1 : 0));
export const travelSteps = (s: State): TravelStep[] => live(s.travelSteps).sort(byOrder);

function range(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Days away from home. Whole days leave out the day of leaving and the day of return; cautious counts both. */
export function awayDays(t: Trip, cautious = false): ISODate[] {
  return cautious ? range(t.left, t.back) : range(addDays(t.left, 1), addDays(t.back, -1));
}

/** Days at the destination, any part of a day counting. `sure` is false when the dates there are not known. */
export function placeDays(t: Trip): { days: ISODate[]; sure: boolean } {
  if (t.arrived && t.leftPlace) return { days: range(t.arrived, t.leftPlace), sure: true };
  if (t.placeDays !== undefined) {
    if (t.placeDays <= 0) return { days: [], sure: false };
    // that many days in a row, from the day after leaving home (or the day itself if they would not fit)
    const from = addDays(t.left, 1);
    const start = addDays(from, t.placeDays - 1) <= t.back ? from : t.left;
    const end = addDays(start, t.placeDays - 1);
    return { days: range(start, end < t.back ? end : t.back), sure: false };
  }
  return { days: range(t.arrived || t.left, t.leftPlace || t.back), sure: false };
}

export function placeMatches(rule: DayRule, t: Trip): boolean {
  if (!rule.places?.length) return true;
  const p = t.place.toLowerCase();
  return rule.places.some((x) => p.includes(x.toLowerCase()));
}

/** The days of one trip that count for a rule. */
export function countedDays(rule: DayRule, t: Trip, cautious = false): ISODate[] {
  if (!placeMatches(rule, t)) return [];
  return rule.count === 'part' ? placeDays(t).days : awayDays(t, cautious);
}

/** The months ending on (and including) the target date: applied on 24 Jun 2022, three years start on 25 Jun 2019. */
export function periodBefore(target: ISODate, months: number): Period {
  return { from: addDays(addMonths(target, -months), 1), to: target, label: months % 12 === 0 ? `${months / 12} year${months === 12 ? '' : 's'}` : `${months} months` };
}

export function yearPeriod(rule: DayRule, d: ISODate): Period {
  const { month, day } = rule.yearStart || { month: 1, day: 1 };
  const [y] = ymd(d);
  const start = iso(y, month, day) <= d ? y : y - 1;
  return {
    from: iso(start, month, day),
    to: addDays(iso(start + 1, month, day), -1),
    label: month === 1 && day === 1 ? String(start) : `${start}/${String(start + 1).slice(2)}`,
  };
}

/** The periods worth showing: the target period(s), or every year with counted days plus this year. */
export function periods(rule: DayRule, all: Trip[], today: ISODate): { period: Period; limit: DayLimit }[] {
  if (rule.kind === 'before') return rule.target ? rule.limits.map((limit) => ({ period: periodBefore(rule.target!, limit.months), limit })) : [];
  const seen = new Map<string, Period>();
  const now = yearPeriod(rule, today);
  seen.set(now.from, now);
  for (const t of all)
    for (const d of countedDays(rule, t)) {
      const p = yearPeriod(rule, d);
      seen.set(p.from, p);
    }
  return [...seen.values()].sort((a, b) => (a.from < b.from ? -1 : 1)).map((period) => ({ period, limit: rule.limits[0] }));
}

export type FirstDay =
  | { is: 'none' } // the rule does not ask
  | { is: 'home' }
  | { is: 'future' } // still to come
  | { is: 'travel'; trip: Trip } // travelled that day: home for part of it
  | { is: 'unknown' } // the date moved here is blank
  | { is: 'away'; trip: Trip; earliest: ISODate }
  | { is: 'notyet'; earliest: ISODate }; // had not moved here yet

export function firstDay(rule: DayRule, months: number, p: Period, who: Traveller, all: Trip[], today: ISODate): FirstDay {
  if (!rule.firstDay) return { is: 'none' };
  const d = p.from;
  const mine = all.filter((t) => t.who[who.id]);
  const away = mine.find((t) => t.left < d && d < t.back);
  if (away) return { is: 'away', trip: away, earliest: addDays(addMonths(away.back, months), -1) };
  if (who.arrival && who.arrival > d) return { is: 'notyet', earliest: addDays(addMonths(who.arrival, months), -1) };
  const travel = mine.find((t) => t.left === d || t.back === d);
  if (travel) return { is: 'travel', trip: travel };
  if (d > today) return { is: 'future' };
  return who.arrival ? { is: 'home' } : { is: 'unknown' };
}

export type Level = 'good' | 'warn' | 'bad';

export interface Tally {
  rule: DayRule;
  period: Period;
  limit: number;
  person: Traveller;
  used: number; // trips that happened
  planned: number; // trips still planned, on top of that
  total: number;
  left: number; // below 0 = over the limit
  cautious: number | null; // both travel days counted too (rules that count whole days)
  cautiousLeft: number | null;
  level: Level;
  known: boolean; // false = nothing is known about this person's trips yet
  first: FirstDay;
  monthsLeft: number; // still to run in the period
  perMonth: number | null; // average days a month still open; null when the period is over
}

function daySet(rule: DayRule, list: Trip[], p: Period, cautious: boolean): Set<ISODate> {
  const s = new Set<ISODate>(); // a set, so two trips never count the same day twice
  for (const t of list) for (const d of countedDays(rule, t, cautious)) if (d >= p.from && d <= p.to) s.add(d);
  return s;
}

export function level(total: number, limit: number): Level {
  return total >= limit * RED ? 'bad' : total >= limit * AMBER ? 'warn' : 'good';
}

export function tally(rule: DayRule, period: Period, lim: DayLimit, person: Traveller, all: Trip[], today: ISODate): Tally {
  const mine = all.filter((t) => t.who[person.id]);
  const done = daySet(rule, mine.filter((t) => t.status !== 'planned'), period, false);
  const every = daySet(rule, mine, period, false);
  const total = every.size;
  const cautious = rule.count === 'whole' ? daySet(rule, mine, period, true).size : null;
  const start = period.from > today ? period.from : today;
  const daysLeft = Math.max(0, diffDays(period.to, start));
  const monthsLeft = daysLeft / (365.25 / 12);
  const left = lim.limit - total;
  return {
    rule,
    period,
    limit: lim.limit,
    person,
    used: done.size,
    planned: total - done.size,
    total,
    left,
    cautious,
    cautiousLeft: cautious === null ? null : lim.limit - cautious,
    level: level(total, lim.limit),
    known: !!person.tripsConfirmed || mine.length > 0,
    first: firstDay(rule, lim.months, period, person, all, today),
    monthsLeft,
    // under a month to go: the days left are the answer, an average would overstate them
    perMonth: period.to <= today ? null : Math.max(0, left) / Math.max(1, monthsLeft),
  };
}

/** Every rule, period and person. */
export function tallies(state: State, today: ISODate, extra: Trip[] = [], without?: string): Tally[] {
  const all = [...trips(state).filter((t) => t.id !== without), ...extra];
  const people = new Map(travellers(state).map((p) => [p.id, p]));
  const out: Tally[] = [];
  for (const rule of dayRules(state))
    for (const { period, limit } of periods(rule, all, today))
      for (const id of rule.people) {
        const p = people.get(id);
        if (p) out.push(tally(rule, period, limit, p, all, today));
      }
  return out;
}

export const tallyKey = (t: Tally) => `${t.rule.id}|${t.period.from}|${t.limit}|${t.person.id}`;

/** What a possible trip does to each rule, for the people going: before and after. */
export function whatIf(state: State, today: ISODate, trip: Trip): { before: Tally | null; after: Tally; adds: number }[] {
  const before = new Map(tallies(state, today, [], trip.id).map((t) => [tallyKey(t), t]));
  return tallies(state, today, [trip], trip.id)
    .filter((t) => trip.who[t.person.id])
    .map((after) => {
      const b = before.get(tallyKey(after)) || null;
      return { before: b, after, adds: after.total - (b?.total || 0) };
    })
    .filter((r) => r.adds > 0 || r.after.first.is === 'away' || (r.after.period.from <= trip.back && r.after.period.to >= trip.left));
}

/** What is wrong with a trip's dates; null when they make sense. */
export function tripProblem(t: Partial<Trip>): string | null {
  if (!t.place?.trim()) return 'Enter the destination.';
  if (!t.left || !t.back) return 'Enter the day you leave and the day you are back.';
  if (t.back < t.left) return 'The return is before the day of leaving.';
  if (t.arrived && (t.arrived < t.left || t.arrived > t.back)) return 'The arrival there falls outside the trip.';
  if (t.leftPlace && (t.leftPlace < (t.arrived || t.left) || t.leftPlace > t.back)) return 'The day of leaving there falls outside the trip.';
  if (diffDays(t.back, t.left) > 1500) return 'That trip is longer than four years — check the years.';
  if (t.placeDays !== undefined && t.placeDays > diffDays(t.back, t.left) + 1) return 'More days there than the trip is long.';
  if (!Object.values(t.who || {}).some(Boolean)) return 'Choose who travels.';
  return null;
}

/** Other trips by the same people on the same days (coming home and leaving again on one day is fine). */
export function overlaps(state: State, t: Trip): Trip[] {
  return trips(state).filter((o) => o.id !== t.id && o.left < t.back && t.left < o.back && Object.keys(t.who).some((p) => t.who[p] && o.who[p]));
}

/** Steps during which nobody may travel that this trip runs into. */
export function noTravelClash(state: State, t: Trip): TravelStep[] {
  return travelSteps(state).filter((s) => !s.done && s.noTravelFrom && s.noTravelTo && t.left <= s.noTravelTo && t.back >= s.noTravelFrom);
}

// ---------------- costs and deadlines ----------------

export function lineCost(l: CostLine): number {
  return Math.round((l.fee + (l.yearly || 0) * (l.years || 0)) * 100) / 100;
}
export function stepCost(s: TravelStep): number {
  return Math.round((s.lines || []).reduce((n, l) => n + lineCost(l), 0) * 100) / 100;
}
/** Saving months, the first and the last both counted. */
export function saveMonths(s: TravelStep): number {
  if (!s.saveFrom || !s.when) return 0;
  const [y1, m1] = ymd(s.saveFrom);
  const [y2, m2] = ymd(s.when);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1) + 1);
}
export function nextStep(state: State, today: ISODate): TravelStep | null {
  return travelSteps(state).filter((s) => !s.done && s.when && s.when >= today).sort((a, b) => (a.when! < b.when! ? -1 : 1))[0] || null;
}
export function earliestExpiry(state: State): { date: ISODate; person: Traveller } | null {
  const l = travellers(state).filter((p) => !p.noVisa && p.visaExpiry).sort((a, b) => (a.visaExpiry! < b.visaExpiry! ? -1 : 1));
  return l[0] ? { date: l[0].visaExpiry!, person: l[0] } : null;
}

/** Everything still blank or unconfirmed, straight from the records: filling the gap in is what clears the line. */
export function gaps(state: State): { id: string; text: string; hint?: string; open: { person?: string; trip?: string } }[] {
  const out: ReturnType<typeof gaps> = [];
  for (const p of travellers(state)) {
    if (!p.noVisa && (!p.visaStart || !p.visaExpiry))
      out.push({ id: `visa-${p.id}`, text: `${p.name}: visa ${!p.visaStart && !p.visaExpiry ? 'start and expiry dates' : !p.visaStart ? 'start date' : 'expiry date'}`, hint: p.visaHint, open: { person: p.id } });
    if (!p.arrival) out.push({ id: `arr-${p.id}`, text: `${p.name}: date of arrival`, hint: p.arrivalHint, open: { person: p.id } });
    if (!p.tripsConfirmed) out.push({ id: `trips-${p.id}`, text: `${p.name}: are all trips in the log?`, hint: trips(state).some((t) => t.who[p.id]) ? 'Any others to add?' : 'No trips confirmed yet', open: { person: p.id } });
  }
  for (const t of trips(state)) if (t.status === 'confirm') out.push({ id: `trip-${t.id}`, text: `${t.place}, ${t.left.slice(0, 4)}: exact dates`, hint: t.note, open: { trip: t.id } });
  return out;
}
