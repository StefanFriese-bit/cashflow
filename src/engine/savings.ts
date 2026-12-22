// Stef Savings: a savings account kept apart from the cash flow. Its total is simply the sum of its lines —
// money put in, money taken out, and corrections to what the bank shows. It never touches the Revolut/Monzo
// balances, the chart or the pay-day transfer. Stefan 22/12/2026.
import { round2 } from './money';
import type { SavingsMove, State } from './types';
import { live } from './types';

export const STEF_SAVINGS = 'stef-savings';

export function signed(m: SavingsMove): number {
  return m.kind === 'in' ? m.amount : m.kind === 'out' ? -m.amount : m.amount;
}

/** Oldest first: by date, then by when it was entered. */
export function savingsLines(state: State, pot = STEF_SAVINGS): SavingsMove[] {
  return live(state.savings || {})
    .filter((m) => m.pot === pot)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.u || 0) - (b.u || 0)));
}

/** Total held, optionally as at the end of a day. */
export function savingsTotal(state: State, pot = STEF_SAVINGS, onOrBefore?: string): number {
  let t = 0;
  for (const m of savingsLines(state, pot)) if (!onOrBefore || m.date <= onOrBefore) t = round2(t + signed(m));
  return t;
}

/** Each line with the total straight after it, newest first (for the list). */
export function savingsHistory(state: State, pot = STEF_SAVINGS): { m: SavingsMove; after: number }[] {
  let t = 0;
  const out = savingsLines(state, pot).map((m) => {
    t = round2(t + signed(m));
    return { m, after: t };
  });
  return out.reverse();
}

export function savingsSums(state: State, pot = STEF_SAVINGS): { putIn: number; takenOut: number; adjusted: number } {
  let putIn = 0, takenOut = 0, adjusted = 0;
  for (const m of savingsLines(state, pot)) {
    if (m.kind === 'in') putIn = round2(putIn + m.amount);
    else if (m.kind === 'out') takenOut = round2(takenOut + m.amount);
    else adjusted = round2(adjusted + m.amount);
  }
  return { putIn, takenOut, adjusted };
}

/** The correction line that brings the total on `date` to `figure` (null when it already matches). */
export function adjustTo(state: State, figure: number, date: string, pot = STEF_SAVINGS): number | null {
  const diff = round2(figure - savingsTotal(state, pot, date));
  return Math.abs(diff) < 0.005 ? null : diff;
}
