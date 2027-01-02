// The shopping list: what somebody asked for, and by itself whatever drops below its minimum (Stefan 02/01/2027).
import { useState } from 'preact/hooks';
import { PLACES, alsoFrom, amount, amountOf, counted, pack, ask, asked, belowMin, bought, move, packText, shopOf, shops, show, toBuy, totalOf, why } from '../engine/groceries';
import type { GroceryItem, GroceryPlace, State } from '../engine/types';
import { deleteGrocery, getState, newId, saveGrocery } from '../store';
import { Field, Icon, Sheet } from '../ui';

export interface Done {
  text: string;
  undo: GroceryItem[];
}
/** Save, and remember how it was for Undo. */
export function saveAll(recs: GroceryItem[], text: string): Done {
  const was = getState().groceries;
  const undo = recs.map((r) => was[r.id] || { ...r, del: true });
  recs.forEach(saveGrocery);
  return { text, undo };
}
export function DoneLine({ done, onClose }: { done: Done | null; onClose: () => void }) {
  if (!done) return null;
  return (
    <div class="ch-done" role="status">
      <Icon name="check" />
      <span>{done.text}</span>
      <button type="button" class="btn small" onClick={() => { done.undo.forEach(saveGrocery); onClose(); }}>
        Undo
      </button>
    </div>
  );
}

export function Shopping({ state }: { state: State }) {
  const [adding, setAdding] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const wanted = asked(state);
  const low = belowMin(state);
  const the = (v: GroceryPlace) => PLACES.find((p) => p.v === v)!.the;
  const wantedLine = (x: GroceryItem) => (
    <li key={x.id} data-wanted={x.id}>
      <div>
        <b class="many">{show(x.qty)}</b>
        <span class="n">{x.name}</span>
        <Bought item={x} onPick={(to) => setDone(saveAll(move(state, x, 'buy', to, x.qty, newId('gr')), `${x.name}: ${show(x.qty)} put in ${the(to)}.`))} />
        <button type="button" class="iconbtn" aria-label={`Take ${x.name} off the shopping list`} onClick={() => deleteGrocery(x.id)}>
          <Icon name="close" />
        </button>
      </div>
    </li>
  );
  const lowLine = (x: GroceryItem) => {
    const n = toBuy(state, x);
    const to = bought(state, x, n);
    const put = [to.qty > x.qty && `${amountOf(x, to.qty - x.qty)} put in ${the(x.place)}`, (to.frozen || 0) > (x.frozen || 0) && `${amountOf(x, (to.frozen || 0) - (x.frozen || 0))} put in the freezer`].filter(Boolean).join(', ');
    return (
      <li key={x.id} data-low={x.id}>
        <div>
          <b class="many">{amount(x, n)}</b>
          <span class="n">
            {x.name}
            <small>{[x.size, pack(x) === 1 ? '' : counted(x) === 'packs' ? `pack${n > pack(x) ? 's' : ''} of ${pack(x)}` : packText(n, x.per)].filter(Boolean).join(' · ')}</small>
            <small class="why">{why(state, x)}</small>
          </span>
          <button type="button" class="btn small" aria-label={`Bought ${x.name}`} onClick={() => setDone(saveAll([to], `${x.name}: ${put}.`))}>
            Bought
          </button>
        </div>
      </li>
    );
  };
  const other = shops(state);
  const at = (shop: string) => ({ shop, wanted: wanted.filter((x) => shopOf(state, x) === shop), low: low.filter((x) => shopOf(state, x) === shop) });
  const usual = at('');
  return (
    <div class="changes">
      <button type="button" class="btn block ch-add" onClick={() => setAdding(true)}>
        <Icon name="basketPlus" /> Add to shopping list
      </button>
      <DoneLine done={done} onClose={() => setDone(null)} />
      <p class="muted cat-tip">Organic whenever they have it, otherwise the normal one.</p>
      {other.length > 0 && <h2 class="shop-head">Usual shop</h2>}
      {usual.wanted.length + usual.low.length > 0 ? (
        <ul class="card tight ch-list shop" aria-label="Shopping list">
          {usual.wanted.map(wantedLine)}
          {usual.low.map(lowLine)}
        </ul>
      ) : (
        <p class="muted ch-none">Nothing to buy.</p>
      )}
      {other.map(at).map((g) => {
        const more = alsoFrom(state, g.shop, [...g.wanted, ...g.low]);
        return (
          <section key={g.shop} data-shop={g.shop}>
            <h2 class="shop-head">{g.shop}</h2>
            {g.wanted.length + g.low.length > 0 ? (
              <>
                <ul class="card tight ch-list shop" aria-label={g.shop}>
                  {g.wanted.map(wantedLine)}
                  {g.low.map(lowLine)}
                </ul>
                <p class="muted cat-tip">Not there, or not going? Buy it at the usual shop.</p>
              </>
            ) : (
              <p class="muted ch-none">Nothing needed.</p>
            )}
            {more.length > 0 && <p class="muted cat-tip">Still in stock: {more.map((x) => `${x.name} (${amountOf(x, totalOf(state, x))})`).join(', ')}.</p>}
          </section>
        );
      })}
      {adding && (
        <AddSheet
          name=""
          onClose={() => setAdding(false)}
          onAdd={(name, qty) => {
            setDone(saveAll([ask(state, name, qty, newId('gr'))], `${name} is on the shopping list.`));
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}

/** Bought: into stock, where it belongs. The Apocalypse Cupboard wants a date, so that goes through its own tab. */
function Bought({ item, onPick }: { item: GroceryItem; onPick: (to: GroceryPlace) => void }) {
  return (
    <span class="btn small pick">
      Bought <Icon name="chevron" />
      <select
        aria-label={`Bought ${item.name}, put in`}
        value=""
        onChange={(e) => {
          const to = e.currentTarget.value as GroceryPlace;
          e.currentTarget.value = '';
          if (to) onPick(to);
        }}
      >
        <option value="" disabled hidden>
          Put in
        </option>
        {PLACES.filter((p) => p.v !== 'ac').map((p) => (
          <option key={p.v} value={p.v}>
            {p.label}
          </option>
        ))}
      </select>
    </span>
  );
}

export function AddSheet({ name, onAdd, onClose }: { name: string; onAdd: (name: string, qty: number) => void; onClose: () => void }) {
  const [what, setWhat] = useState(name);
  const [qty, setQty] = useState(1);
  return (
    <Sheet title="Add to shopping list" onClose={onClose}>
      <Field label="Item">
        <input class="input" value={what} autoComplete="off" onInput={(e) => setWhat(e.currentTarget.value)} />
      </Field>
      <Field group label="How many">
        <span class="step">
          <button type="button" aria-label="One less" disabled={qty <= 1} onClick={() => setQty(qty - 1)}>
            −
          </button>
          <b>{qty}</b>
          <button type="button" aria-label="One more" onClick={() => setQty(qty + 1)}>
            +
          </button>
        </span>
      </Field>
      <button class="btn primary block" disabled={!what.trim()} onClick={() => onAdd(what.trim(), qty)}>
        Add
      </button>
    </Sheet>
  );
}
