import { describe, expect, test } from 'vitest';
import { firstDay, gaps, level, noTravelClash, overlaps, periodBefore, placeDays, stepCost, saveMonths, tallies, tripProblem, whatIf, yearPeriod } from '../src/engine/travel';
import { merge, upgrade } from '../src/engine/merge';
import { emptyState, type Trip } from '../src/engine/types';
import { withTravel } from './fixture';

const today = '2027-01-10';
const trip = (t: Partial<Trip>): Trip => ({ id: 'x', u: 1, place: 'Norland', left: '2027-03-01', back: '2027-03-10', who: { a: true }, status: 'planned', ...t });
const bare = () => ({ ...withTravel(), trips: {} as Record<string, Trip> });
const of = (s: ReturnType<typeof withTravel>, rule: string, person = 'a', from?: string) =>
  tallies(s, today).find((t) => t.rule.id === rule && t.person.id === person && (!from || t.period.from === from))!;

describe('counting days', () => {
  test('whole days leave out both travel days; cautious counts both', () => {
    const s = bare();
    s.trips.x = trip({ status: 'done' });
    const t = of(s, 'away');
    expect([t.total, t.cautious]).toEqual([8, 10]);
  });
  test('out and back on one day', () => {
    const s = bare();
    s.trips.x = trip({ left: '2027-01-05', back: '2027-01-05', arrived: '2027-01-05', leftPlace: '2027-01-05', status: 'done' });
    const t = of(s, 'away');
    expect([t.total, t.cautious]).toEqual([0, 1]);
    expect(of(s, 'year', 'a', '2026-03-01').total).toBe(1);
  });
  test('out one day, back the next: no whole day away', () => {
    const s = bare();
    s.trips.x = trip({ left: '2027-01-05', back: '2027-01-06' });
    expect(of(s, 'away').total).toBe(0);
  });
  test('a trip across the end of the year is split between the two years, 29 February included', () => {
    const s = bare();
    s.trips.x = trip({ left: '2028-02-25', arrived: '2028-02-26', leftPlace: '2028-03-04', back: '2028-03-05' });
    expect(of(s, 'year', 'a', '2027-03-01').total).toBe(4); // 26, 27, 28, 29 Feb
    expect(of(s, 'year', 'a', '2028-03-01').total).toBe(4); // 1–4 Mar
    s.trips.x = trip({ left: '2027-02-25', arrived: '2027-02-26', leftPlace: '2027-03-04', back: '2027-03-05' });
    expect(of(s, 'year', 'a', '2026-03-01').total).toBe(3); // 26, 27, 28 Feb
    expect(of(s, 'year', 'a', '2027-03-01').total).toBe(4);
  });
  test('only days at the named place count for a place rule', () => {
    const s = bare();
    s.trips.x = trip({ place: 'Elsewhere', status: 'done' });
    expect(of(s, 'year', 'a', '2026-03-01').total).toBe(0);
    expect(of(s, 'away').total).toBe(8);
  });
  test('two trips on the same days count once', () => {
    const s = bare();
    s.trips.x = trip({ status: 'done' });
    s.trips.y = trip({ id: 'y', left: '2027-03-05', back: '2027-03-12' });
    const t = of(s, 'away');
    expect([t.used, t.planned, t.total]).toEqual([8, 2, 10]);
    expect(overlaps(s, s.trips.x).map((o) => o.id)).toEqual(['y']);
  });
  test('middle dates unknown: the typed number of days, else the whole trip', () => {
    expect(placeDays(trip({ placeDays: 7 })).days).toHaveLength(7);
    expect(placeDays(trip({})).days).toHaveLength(10);
    expect(placeDays(trip({ placeDays: 7 })).sure).toBe(false);
  });
});

describe('periods', () => {
  test('three years end on the target date', () => {
    // the government's own example: back on 25 Jun 2019 → can apply from 24 Jun 2022
    expect(periodBefore('2022-06-24', 36)).toMatchObject({ from: '2019-06-25', to: '2022-06-24', label: '3 years' });
  });
  test('a trip across the start of the period counts only from the first day on, and warns', () => {
    const s = bare(); // period 11 Jun 2025 – 10 Jun 2028
    s.trips.x = trip({ left: '2025-06-05', back: '2025-06-15', status: 'done' });
    const t = of(s, 'away');
    expect(t.period.from).toBe('2025-06-11');
    expect(t.total).toBe(4); // 11–14 Jun
    expect(t.first).toMatchObject({ is: 'away', earliest: '2028-06-14' });
    s.dayRules.away = { ...s.dayRules.away, target: '2028-06-14' };
    expect(of(s, 'away').first.is).toBe('travel'); // home again that day
    expect(of(s, 'away').total).toBe(0);
  });
  test('moving the target date moves the period', () => {
    const s = bare();
    s.trips.x = trip({ left: '2025-06-20', back: '2025-06-30', status: 'done' });
    expect(of(s, 'away').total).toBe(9);
    s.dayRules.away = { ...s.dayRules.away, target: '2028-07-31' };
    expect(of(s, 'away').total).toBe(0);
  });
  test('first day: not moved here yet, unknown, still to come', () => {
    const s = bare();
    const p = periodBefore('2028-06-10', 36);
    const go = (arrival?: string, t = today) => firstDay(s.dayRules.away, 36, p, { ...s.travellers.a, arrival }, [], t);
    expect(go('2025-06-20')).toEqual({ is: 'notyet', earliest: '2028-06-19' });
    expect(go('2025-06-11').is).toBe('home');
    expect(go().is).toBe('unknown');
    expect(go('2024-01-01', '2025-01-01').is).toBe('future');
  });
  test('year from 1 March', () => {
    const r = withTravel().dayRules.year;
    expect(yearPeriod(r, '2028-02-29')).toEqual({ from: '2027-03-01', to: '2028-02-29', label: '2027/28' });
    expect(yearPeriod(r, '2028-03-01').from).toBe('2028-03-01');
  });
});

test('never shows zero for someone whose trips are not confirmed', () => {
  const s = withTravel();
  expect(of(s, 'away', 'b').known).toBe(false);
  s.travellers.b = { ...s.travellers.b, tripsConfirmed: true };
  expect(of(s, 'away', 'b').known).toBe(true);
});

test('colours: amber from 75 %, red from 90 %', () => {
  expect([level(74, 100), level(75, 100), level(89, 100), level(90, 100), level(120, 100)]).toEqual(['good', 'warn', 'warn', 'bad', 'bad']);
});

test('what-if: before and after, for the people going, nothing saved', () => {
  const s = withTravel();
  const r = whatIf(s, today, trip({ left: '2027-02-20', arrived: '2027-02-21', leftPlace: '2027-03-05', back: '2027-03-06' }));
  const by = Object.fromEntries(r.map((x) => [`${x.after.rule.id} ${x.after.period.from}`, x.adds]));
  expect(by).toEqual({ 'away 2025-06-11': 13, 'year 2026-03-01': 8, 'year 2027-03-01': 5 });
  expect(Object.keys(s.trips)).toHaveLength(2);
  expect(noTravelClash(s, trip({ left: '2028-02-10', back: '2028-02-12' })).map((x) => x.id)).toEqual(['renew']);
});

test('dates that make no sense are refused', () => {
  expect(tripProblem(trip({ back: '2027-02-01' }))).toMatch(/before/);
  expect(tripProblem(trip({ arrived: '2027-02-01' }))).toMatch(/outside/);
  expect(tripProblem(trip({ who: {} }))).toMatch(/who/);
  expect(tripProblem(trip({}))).toBeNull();
});

test('costs, saving months and the list of gaps', () => {
  const s = withTravel();
  expect(stepCost(s.travelSteps.renew)).toBe(600); // 100 + 200 × 2.5
  expect(saveMonths(s.travelSteps.renew)).toBe(14);
  expect(gaps(s).map((g) => g.id)).toEqual(['trips-a', 'arr-b', 'trips-b', 'trips-c', 'trip-t1']);
});

test('travel records merge and sync like the rest; an older file without them still opens', () => {
  const a = withTravel();
  const b = withTravel();
  b.trips.new = trip({ id: 'new', u: 5 });
  a.trips.t1 = { ...a.trips.t1, note: 'changed', u: 9 };
  const m = merge(a, b);
  expect(m.trips.new).toBeTruthy();
  expect(m.trips.t1.note).toBe('changed');
  expect(upgrade({ v: 1, items: {} }).trips).toEqual({});
  expect(emptyState().dayRules).toEqual({});
});
