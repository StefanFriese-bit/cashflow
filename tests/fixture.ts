// A made-up household for the tests (the real figures never go into this public code).
import { emptyState, type Item, type State } from '../src/engine/types';

export function fixture(u = 1): State {
  const s = emptyState(u);
  s.settings = { rate: 20, trackFrom: '2026-11-10', remindDays: 2, u };
  s.people.a = { id: 'a', name: 'Alex', tone: 'a', u };
  s.people.b = { id: 'b', name: 'Sam', tone: 'b', u };
  s.accounts.acc1 = { id: 'acc1', name: 'Bank One', owner: 'a', u };
  s.accounts.acc2 = { id: 'acc2', name: 'Bank Two', owner: 'b', u };
  const add = (i: Partial<Item> & Pick<Item, 'id' | 'name' | 'person' | 'amount' | 'schedule'>) => {
    s.items[i.id] = { u, account: i.person === 'a' ? 'acc1' : 'acc2', currency: 'GBP', kind: 'bill', group: 'House', dayConfirmed: true, remind: true, ...i } as Item;
  };
  add({ id: 'pay', name: 'Alex pay', person: 'a', kind: 'income', group: 'Income', amount: 3000, schedule: { kind: 'monthly', days: [25], start: '2026-11-01' }, remind: false });
  add({ id: 'pay2', name: 'Sam pay', person: 'b', kind: 'income', group: 'Income', amount: 2000, schedule: { kind: 'monthly', days: [25], start: '2026-11-01' }, remind: false });
  add({ id: 'rent', name: 'Rent', person: 'a', amount: 1200, schedule: { kind: 'monthly', days: [1], start: '2026-12-01' }, dayConfirmed: false });
  add({ id: 'ctax', name: 'Council tax', person: 'b', amount: 200, schedule: { kind: 'monthly', days: [1], start: '2026-12-01', skipMonths: [2, 3] } });
  add({ id: 'phone', name: 'Phone', person: 'b', amount: 10, schedule: { kind: 'monthly', days: [12, 31], start: '2026-11-01' }, group: 'Subscriptions', remind: false });
  add({ id: 'food', name: 'Food', person: 'a', kind: 'budget', group: 'Living', amount: 100, steps: [{ from: '2026-12-01', amount: 120 }], schedule: { kind: 'weekly', every: 1, start: '2026-11-09' }, remind: false });
  add({ id: 'gym', name: 'Gym', person: 'b', kind: 'budget', group: 'Living', amount: 30, schedule: { kind: 'weekly', every: 2, start: '2026-11-11' }, remind: false });
  add({ id: 'sa', name: 'Card in rand', person: 'a', currency: 'ZAR', group: 'SA payments', amount: 2000, schedule: { kind: 'once', dates: ['2026-11-11', '2026-12-11'] }, loan: 'l1' });
  add({ id: 'save', name: 'Holiday saving', person: 'a', kind: 'saving', group: 'Savings', amount: 100, schedule: { kind: 'monthly', days: [26], start: '2026-11-01', count: 3 }, goal: 'g1' });
  add({ id: 'mot', name: 'MOT', person: 'b', amount: 0, schedule: { kind: 'none' } });
  s.balances.b1 = { id: 'b1', account: 'acc1', date: '2026-11-01', amount: 500, u };
  s.balances.b2 = { id: 'b2', account: 'acc2', date: '2026-11-01', amount: 300, u };
  s.loans.l1 = { id: 'l1', name: 'Family', currency: 'ZAR', principal: 10000, u };
  s.repayments.r1 = { id: 'r1', loan: 'l1', date: '2026-01-01', amount: 6000, u };
  s.goals.g1 = { id: 'g1', name: 'Holiday', currency: 'GBP', target: 350, by: '2027-06-01', u };
  s.notes.n1 = { id: 'n1', title: 'Notes', body: 'Hello', u };
  return s;
}

/** The same household with made-up travel records. */
export function withTravel(u = 1): State {
  const s = fixture(u);
  s.travellers.a = { id: 'a', name: 'Alex', order: 1, visaType: 'Work visa', visaStart: '2025-06-01', visaExpiry: '2028-03-01', arrival: '2025-06-01', next: 'Renew', u };
  s.travellers.b = { id: 'b', name: 'Sam', order: 2, noVisa: true, position: 'Citizen', u };
  s.travellers.c = { id: 'c', name: 'Pat', order: 3, visaType: 'Work visa', visaStart: '2025-06-01', visaExpiry: '2028-03-01', arrival: '2025-06-01', u };
  s.dayRules.away = { id: 'away', name: 'Days away', order: 1, kind: 'before', limits: [{ months: 36, limit: 270 }], target: '2028-06-10', count: 'whole', people: ['a', 'b', 'c'], firstDay: true, note: 'All countries.', u };
  s.dayRules.year = { id: 'year', name: 'Norland days', order: 2, kind: 'yearly', limits: [{ months: 12, limit: 91 }], yearStart: { month: 3, day: 1 }, count: 'part', places: ['Norland'], people: ['a'], u };
  s.trips.t1 = { id: 't1', place: 'Norland', left: '2026-04-01', arrived: '2026-04-02', leftPlace: '2026-04-11', back: '2026-04-12', who: { a: true }, status: 'confirm', note: 'From memory', u };
  s.trips.t2 = { id: 't2', place: 'Elsewhere', left: '2027-05-01', back: '2027-05-08', who: { a: true }, status: 'planned', u };
  s.travelSteps.renew = { id: 'renew', title: 'Renew the visa', order: 1, when: '2028-02-01', whenText: 'February 2028 (to confirm)', lines: [{ label: 'Alex', fee: 100, yearly: 200, years: 2.5 }], budget: 700, saveFrom: '2027-01-01', noTravelFrom: '2028-02-01', noTravelTo: '2028-03-31', points: 'Before the visa runs out.', u };
  s.travelNotes.d1 = { id: 'd1', kind: 'doc', text: 'Birth certificate', order: 1, u };
  s.travelNotes.s1 = { id: 's1', kind: 'source', text: 'Fees', url: 'https://example.com/', date: '2026-12-31', order: 1, u };
  return s;
}

/** The same household with made-up groceries. Today in the tests: Fri 1 Jan 2027. */
export function withGroceries(u = 1): State {
  const s = fixture(u);
  s.groceries.g1 = { id: 'g1', place: 'ac', name: 'Chopped tomatoes', size: '400 g tin', qty: 6, bb: '2027-02-20', u };
  s.groceries.g2 = { id: 'g2', place: 'ac', name: 'Rice', size: '1 kg', qty: 2, bb: '2028-05-31', u };
  s.groceries.g3 = { id: 'g3', place: 'ac', name: 'Baked beans', size: '415 g tin', qty: 1, bb: '2026-12-31', u };
  s.groceries.g4 = { id: 'g4', place: 'ac', name: 'Salt', qty: 1, u };
  s.groceries.g5 = { id: 'g5', place: 'fridge', name: 'Milk', size: '2 litres', qty: 1, u };
  return s;
}
