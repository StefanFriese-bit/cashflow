// Groceries — what is in the fridge, the pantry and the Apocalypse Cupboard. Plain lists; only the Apocalypse
// Cupboard has best-before dates, and says two months ahead what to use. Kept apart from the cash flow.
import { useState } from 'preact/hooks';
import type { Nav } from '../app';
import { short } from '../engine/dates';
import { ALARM_MONTHS, PLACES, leftText, stage, stock, type Stage } from '../engine/groceries';
import type { GroceryItem, GroceryPlace, State } from '../engine/types';
import { deleteGrocery, newId, saveGrocery } from '../store';
import { Field, Icon, Seg, Sheet } from '../ui';

const val = (e: Event) => (e.target as HTMLInputElement).value;
const BANDS: { v: Stage; label: string }[] = [
  { v: 'past', label: 'Past its date' },
  { v: 'soon', label: `Use within ${ALARM_MONTHS} months` },
  { v: 'later', label: 'Later' },
  { v: 'nodate', label: 'No date, so no alarm' },
];

const blank = (place: GroceryPlace): GroceryItem => ({ id: newId('gr'), place, name: '', qty: 1, u: 0 });

/** Half a unit or a typing slip never leaves a long tail of decimals. */
const tidy = (n: number) => Math.round(n * 100) / 100;

export function Groceries({ state, today, nav, section }: { state: State; today: string; nav: Nav; section?: string }) {
  const at = PLACES.find((p) => p.v === section) || PLACES[0];
  const [open, setOpen] = useState<GroceryItem | null>(null);
  const list = stock(state, at.v);
  const ac = at.v === 'ac';

  const less = (x: GroceryItem) => {
    const qty = tidy(Math.max(0, x.qty - 1));
    if (ac && qty === 0) {
      // the last one of the reserve is used: the line goes, and its alarm with it
      if (confirm(`Last one used? This takes ${x.name} off the list.`)) deleteGrocery(x.id);
    } else saveGrocery({ ...x, qty });
  };
  const row = (x: GroceryItem) => (
    <tr key={x.id} data-grocery={x.id}>
      <th scope="row">
        <button class="who" onClick={() => setOpen(x)}>
          <span>
            {x.name}
            {x.size && <small>{x.size}</small>}
          </span>
        </button>
      </th>
      {ac && (
        <td class={`bb ${stage(x, today)}`}>
          {x.bb ? (
            <>
              {short(x.bb)}
              {stage(x, today) !== 'later' && <small>{leftText(x.bb, today)}</small>}
            </>
          ) : (
            '–'
          )}
        </td>
      )}
      <td class="qty">
        <span class="step">
          <button aria-label={`One less ${x.name}`} disabled={x.qty <= 0} onClick={() => less(x)}>
            −
          </button>
          <b class={x.qty <= 0 ? 'out' : ''}>{x.qty}</b>
          <button aria-label={`One more ${x.name}`} onClick={() => saveGrocery({ ...x, qty: tidy(x.qty + 1) })}>
            +
          </button>
        </span>
      </td>
    </tr>
  );

  return (
    <div>
      <h1 class="title">Groceries</h1>
      <div class="travel-seg gr-seg">
        <Seg<GroceryPlace> full value={at.v} options={PLACES} onChange={(s) => nav.go('groceries', s === 'fridge' ? undefined : { s })} />
      </div>

      <button class="btn primary small" onClick={() => setOpen(blank(at.v))}>
        <Icon name="plus" /> Add an item
      </button>
      <div class="card tight days-card gr-card">
        {list.length ? (
          <table class="days groceries">
            <thead>
              <tr>
                <th scope="col">Item</th>
                {ac && <th scope="col">Best before</th>}
                <th scope="col">In stock</th>
              </tr>
            </thead>
            {ac ? (
              BANDS.map((b) => ({ ...b, rows: list.filter((x) => stage(x, today) === b.v) }))
                .filter((b) => b.rows.length)
                .map((b) => (
                  <tbody key={b.v} data-band={b.v}>
                    <tr class={`band ${b.v}`}>
                      <th colSpan={3} scope="rowgroup">
                        <b>{b.label}</b> {b.rows.length}
                      </th>
                    </tr>
                    {b.rows.map(row)}
                  </tbody>
                ))
            ) : (
              <tbody>{list.map(row)}</tbody>
            )}
          </table>
        ) : (
          <div class="empty">Nothing listed yet.</div>
        )}
      </div>

      {open && <GroceryEditor key={open.id} state={state} item={open} onClose={() => setOpen(null)} onNext={(place) => setOpen(blank(place))} />}
    </div>
  );
}

function GroceryEditor({ state, item, onClose, onNext }: { state: State; item: GroceryItem; onClose: () => void; onNext: (place: GroceryPlace) => void }) {
  const [d, setD] = useState(item);
  const [qty, setQty] = useState(String(item.qty));
  const isNew = !state.groceries[item.id];
  const n = qty.trim() === '' ? NaN : Number(qty.replace(',', '.'));
  const ok = !!d.name.trim() && Number.isFinite(n) && (d.place === 'ac' ? n > 0 : n >= 0);
  const save = () => saveGrocery({ ...d, name: d.name.trim(), size: d.size?.trim() || undefined, qty: tidy(n), bb: d.bb || undefined });

  return (
    <Sheet title={isNew ? 'Add an item' : item.name} onClose={onClose}>
      <Field group label="Kept in">
        <div class="gr-seg">
          <Seg<GroceryPlace> full value={d.place} options={PLACES} onChange={(place) => setD({ ...d, place })} />
        </div>
      </Field>
      <Field label="Item">
        <input class="input" value={d.name} autoComplete="off" onInput={(e) => setD({ ...d, name: val(e) })} />
      </Field>
      <Field label="Size (optional)">
        <input class="input" value={d.size || ''} placeholder="e.g. 400 g tin" autoComplete="off" onInput={(e) => setD({ ...d, size: val(e) })} />
      </Field>
      <Field label="How many">
        <input class="input" inputMode="decimal" value={qty} onInput={(e) => setQty(val(e))} />
      </Field>
      {d.place === 'ac' && (
        <Field label="Best before" hint={d.bb ? 'Different dates of the same thing: add one line for each date.' : 'Only a month on the pack? Use its last day. Without a date there is no alarm.'}>
          <input class="input" type="date" value={d.bb || ''} onInput={(e) => setD({ ...d, bb: val(e) || undefined })} />
        </Field>
      )}
      <button class="btn primary block" disabled={!ok} onClick={() => { save(); onClose(); }}>
        Save
      </button>
      {isNew ? (
        <button class="btn block" style={{ marginTop: '8px' }} disabled={!ok} onClick={() => { save(); onNext(d.place); }}>
          Save and add another
        </button>
      ) : (
        <button
          class="btn ghost danger block"
          style={{ marginTop: '8px' }}
          onClick={() => {
            if (confirm(`Take ${item.name} off the list?`)) {
              deleteGrocery(item.id);
              onClose();
            }
          }}
        >
          Take off the list
        </button>
      )}
    </Sheet>
  );
}
