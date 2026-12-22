// Stef Savings — the savings account, apart from the cash flow. Put money in, take it out (with a reason),
// or correct the figure to what the bank shows; every line has a date and a note. Stefan 22/12/2026.
import { useState } from 'preact/hooks';
import { nice, short } from '../engine/dates';
import { money as money0, round2 } from '../engine/money';
import { STEF_SAVINGS, adjustTo, savingsHistory, savingsSums, savingsTotal, signed } from '../engine/savings';
import type { Currency, SavingsMove, State } from '../engine/types';
import { deleteSavingsMove, newId, saveSavingsMove, saveSettings } from '../store';
import { Field, Icon, MoneyInput, Seg, Sheet } from '../ui';

export const SAVINGS_NAME = 'Stef Savings';

// Savings figures always to the penny (the rest of the app rounds big amounts to whole pounds).
const money = (v: number, cur: Currency, o: { plus?: boolean; exact?: boolean } = {}) => money0(v, cur, { ...o, exact: true });

export function savingsCurrency(state: State): Currency {
  return state.settings.savingsCurrency || 'GBP';
}

/** The small tile on Today, beside Revolut and Monzo. */
export function SavingsTile({ state, onOpen }: { state: State; today: string; onOpen: () => void }) {
  const cur = savingsCurrency(state);
  const total = savingsTotal(state, STEF_SAVINGS);
  const last = savingsHistory(state)[0]?.m;
  return (
    <button class="acct sav" style={{ textAlign: 'left' }} onClick={onOpen} aria-label={`${SAVINGS_NAME}: ${money(total, cur)}. Tap to see or add deposits and withdrawals.`}>
      <div class="label">
        Savings <span class="muted">· Stef</span>
      </div>
      <div class={`big num ${total < 0 ? 'neg' : ''}`}>{money0(total, cur)}</div>
      <div class="row">
        <span>{last ? (last.kind === 'in' ? 'Last put in' : last.kind === 'out' ? 'Last taken out' : 'Last updated') : 'Tap to start'}</span>
        {last && <b>{money0(signed(last), cur, { plus: true })}</b>}
      </div>
      {last && (
        <div class="row">
          <span />
          <span class="muted">{short(last.date, false)}</span>
        </div>
      )}
    </button>
  );
}

type Draft = { id?: string; kind: SavingsMove['kind']; date: string; amount: number | null; note: string; u?: number };

export function SavingsSheet({ state, today, onClose }: { state: State; today: string; onClose: () => void }) {
  const cur = savingsCurrency(state);
  const total = savingsTotal(state);
  const sums = savingsSums(state);
  const hist = savingsHistory(state);
  const [draft, setDraft] = useState<Draft | null>(null);

  if (draft) return <MoveEditor state={state} today={today} draft={draft} cur={cur} onDone={() => setDraft(null)} />;

  return (
    <Sheet title={SAVINGS_NAME} onClose={onClose}>
      <div class="card" style={{ marginTop: '0px' }}>
        <div class="eyebrow">In the account now</div>
        <div class={`num ${total < 0 ? 'neg' : ''}`} style={{ fontSize: '34px', fontWeight: 560, margin: '2px 0 6px' }}>
          {money(total, cur)}
        </div>
        <div class="kv">
          <span>Put in</span>
          <b class="num" style={{ color: 'var(--good)' }}>{money(sums.putIn, cur)}</b>
        </div>
        <div class="kv">
          <span>Taken out</span>
          <b class="num">{money(-sums.takenOut, cur)}</b>
        </div>
        {sums.adjusted !== 0 && (
          <div class="kv">
            <span>Figure updates</span>
            <b class="num">{money(sums.adjusted, cur, { plus: true })}</b>
          </div>
        )}
      </div>

      <div class="row-btns" style={{ margin: '4px 0 6px' }}>
        <button class="btn primary small" onClick={() => setDraft({ kind: 'in', date: today, amount: null, note: '' })}>
          <Icon name="plus" /> Put money in
        </button>
        <button class="btn small" onClick={() => setDraft({ kind: 'out', date: today, amount: null, note: '' })}>
          Take money out
        </button>
        <button class="btn small ghost" onClick={() => setDraft({ kind: 'adjust', date: today, amount: null, note: '' })}>
          Update the figure
        </button>
      </div>

      <h2 class="section">
        Deposits &amp; withdrawals <small>{hist.length ? `${hist.length} lines · tap one to change it` : ''}</small>
      </h2>
      <div class="card tight">
        {hist.length ? (
          hist.map(({ m, after }) => (
            <button
              class="li"
              onClick={() => setDraft({ id: m.id, kind: m.kind, date: m.date, amount: m.kind === 'adjust' ? null : m.amount, note: m.note || '', u: m.u })}
              aria-label={`${m.kind === 'in' ? 'Deposit' : m.kind === 'out' ? 'Withdrawal' : 'Correction'} ${nice(m.date, true)} ${money(signed(m), cur)}`}
            >
              <span class="grow" style={{ textAlign: 'left' }}>
                <div class="name">{m.note || (m.kind === 'in' ? 'Deposit' : m.kind === 'out' ? 'Withdrawal' : 'Figure corrected')}</div>
                <div class="meta">
                  {nice(m.date, true)} · {m.kind === 'in' ? 'put in' : m.kind === 'out' ? 'taken out' : 'correction'} · total after {money(after, cur)}
                </div>
              </span>
              <span class="amt num" style={signed(m) > 0 ? { color: 'var(--good)' } : undefined}>
                {money(signed(m), cur, { plus: true })}
              </span>
            </button>
          ))
        ) : (
          <div class="empty">Nothing here yet. Start with “Update the figure” to enter what is in the account today, then add each deposit or withdrawal.</div>
        )}
      </div>

      <Field group label="Kept in">
        <Seg<Currency>
          value={cur}
          options={[
            { v: 'GBP', label: '£ Pounds' },
            { v: 'ZAR', label: 'R Rand' },
          ]}
          onChange={(v) => saveSettings({ savingsCurrency: v })}
        />
      </Field>
      <p class="muted small">This account is kept apart: it does not change the Revolut or Monzo figures, the chart or the pay-day transfer.</p>
    </Sheet>
  );
}

function MoveEditor({ state, today, draft, cur, onDone }: { state: State; today: string; draft: Draft; cur: Currency; onDone: () => void }) {
  const [d, setD] = useState<Draft>(draft);
  const editing = !!d.id;
  const kindLabel = d.kind === 'in' ? 'Put money in' : d.kind === 'out' ? 'Take money out' : 'Update the figure';
  const old = editing ? state.savings[d.id!] : undefined;
  // For a correction: the total on that day without this line, and the line that brings it to the typed figure.
  const without = editing && old ? { ...state, savings: { ...state.savings, [old.id]: { ...old, del: true } } } : state;
  const adj = d.kind === 'adjust' && d.amount !== null ? adjustTo(without, d.amount, d.date) : null;
  const canSave = !!d.date && d.amount !== null && (d.kind === 'adjust' ? adj !== null : d.amount > 0);

  return (
    <Sheet title={editing ? (d.kind === 'adjust' ? 'Correction' : d.kind === 'in' ? 'Deposit' : 'Withdrawal') : kindLabel} onClose={onDone}>
      {d.kind !== 'adjust' && (
        <Field group label="What">
          <Seg<'in' | 'out'>
            full
            value={d.kind as 'in' | 'out'}
            options={[
              { v: 'in', label: 'Money in' },
              { v: 'out', label: 'Money out' },
            ]}
            onChange={(v) => setD({ ...d, kind: v })}
          />
        </Field>
      )}
      <Field label="Date">
        <input class="input" type="date" value={d.date} onInput={(e) => setD({ ...d, date: (e.target as HTMLInputElement).value })} />
      </Field>
      <Field
        group
        label={d.kind === 'adjust' ? 'What the bank shows' : 'Amount'}
        hint={
          d.kind === 'adjust'
            ? d.amount === null
              ? `The app has ${money(savingsTotal(without, STEF_SAVINGS, d.date || today), cur)} on that day.`
              : adj === null
                ? 'Already matches — nothing to correct.'
                : `Adds a correction of ${money(adj, cur, { plus: true })} (the app had ${money(savingsTotal(without, STEF_SAVINGS, d.date), cur)}).`
            : undefined
        }
      >
        <MoneyInput value={d.kind === 'adjust' ? d.amount : d.amount} currency={cur} onValue={(v) => setD({ ...d, amount: v })} autoFocus label={d.kind === 'adjust' ? 'Savings balance' : 'Amount'} />
      </Field>
      <Field label={d.kind === 'out' ? 'Reason' : 'Notes'}>
        <textarea
          class="input"
          rows={2}
          value={d.note}
          placeholder={d.kind === 'out' ? 'What the money was for' : d.kind === 'in' ? 'e.g. monthly transfer, bonus' : 'e.g. interest, checked the bank'}
          onInput={(e) => setD({ ...d, note: (e.target as HTMLTextAreaElement).value })}
        />
      </Field>
      <button
        class="btn primary block"
        disabled={!canSave}
        onClick={() => {
          const amount = d.kind === 'adjust' ? adj! : round2(d.amount!);
          const note = d.note.trim() || (d.kind === 'adjust' ? `Figure set to ${money(d.amount!, cur, { exact: true })}` : undefined);
          saveSavingsMove({ id: d.id || newId('sv'), pot: STEF_SAVINGS, date: d.date, kind: d.kind, amount, note, u: 0 });
          onDone();
        }}
      >
        Save
      </button>
      {editing && (
        <button
          class="btn ghost block"
          style={{ marginTop: '8px', color: 'var(--bad)' }}
          onClick={() => {
            if (confirm('Remove this line? The total changes with it.')) {
              deleteSavingsMove(d.id!);
              onDone();
            }
          }}
        >
          Remove this line
        </button>
      )}
    </Sheet>
  );
}
