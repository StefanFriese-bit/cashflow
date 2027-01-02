// Changes: say in three taps what was used. Type or tap a place, pick the thing, Finished or Almost finished, Process.
// Something not in the system goes on the grocery list. The family's link opens here (Stefan 02/01/2027).
import { useState } from 'preact/hooks';
import { PLACES, ask, asked, find, finish, held, move, opened, pack, ranOut, show, used, type Found } from '../engine/groceries';
import type { GroceryItem, GroceryPlace, State } from '../engine/types';
import { deleteGrocery, getState, newId, saveGrocery } from '../store';
import { Field, Icon, Sheet } from '../ui';

type Kind = 'finished' | 'almost' | 'fridge';
const the = (v: GroceryPlace) => PLACES.find((p) => p.v === v)!.the;

export function Changes({ state, onTab }: { state: State; onTab: (tab: GroceryPlace) => void }) {
  const [text, setText] = useState('');
  const [place, setPlace] = useState<GroceryPlace | undefined>();
  const [picked, setPicked] = useState<{ id: string; place: GroceryPlace } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; undo: GroceryItem[] } | null>(null);

  const all = text.trim() || place ? find(state, text, place) : [];
  const list = place ? all : all.slice(0, 8);
  const item = picked ? find(state, '', picked.place).find((f) => f.item.id === picked.id)?.item : undefined;
  const wanted = asked(state);
  const out = ranOut(state);

  /** Save, say so, and remember how it was for Undo. */
  const process = (recs: GroceryItem[], said: string) => {
    const was = getState().groceries;
    setDone({ text: said, undo: recs.map((r) => was[r.id] || { ...r, del: true }) });
    recs.forEach(saveGrocery);
    setPicked(null);
    setText('');
    setPlace(undefined);
  };

  return (
    <div class="changes">
      {picked && item ? (
        <Used key={`${picked.id}${picked.place}`} state={state} item={item} place={picked.place} onBack={() => setPicked(null)} onProcess={process} />
      ) : (
        <>
          <label class="ch-search">
            <Icon name="search" />
            <input
              class="input"
              type="search"
              aria-label="Search the groceries"
              placeholder="What was used?"
              autoComplete="off"
              autoCorrect="off"
              value={text}
              onInput={(e) => {
                setText(e.currentTarget.value);
                setDone(null);
              }}
            />
          </label>
          <div class="ch-places" role="group" aria-label="Taken out of">
            {PLACES.map((p) => (
              <button key={p.v} type="button" aria-label={p.label} aria-pressed={place === p.v} class={place === p.v ? 'on' : ''} onClick={() => setPlace(place === p.v ? undefined : p.v)}>
                <Icon name={p.v} />
                <span>{p.short || p.label}</span>
              </button>
            ))}
          </div>
          {list.length > 0 && (
            <ul class="card tight ch-list" aria-label="Found">
              {list.map((f: Found) => (
                <li key={f.item.id + f.place}>
                  <button type="button" onClick={() => { setDone(null); setPicked({ id: f.item.id, place: f.place }); }}>
                    <Icon name={f.place} />
                    <span class="n">
                      {f.item.name}
                      <small>{[f.item.size, PLACES.find((p) => p.v === f.place)!.label].filter(Boolean).join(' · ')}</small>
                    </span>
                    <b class={held(f.item, f.place) <= 0 ? 'out' : ''}>{show(held(f.item, f.place))}</b>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!list.length && (text.trim() || place) && <p class="muted ch-none">{text.trim() ? 'Not in the system.' : 'Nothing listed there.'}</p>}
          <button type="button" class="btn block ch-add" onClick={() => setAdding(list.length ? '' : text.trim())}>
            <Icon name="basketPlus" /> {text.trim() && !list.length ? `Add “${text.trim()}” to the grocery list` : 'Add to grocery list'}
          </button>
          {done && (
            <div class="ch-done" role="status">
              <Icon name="check" />
              <span>{done.text}</span>
              <button type="button" class="btn small" onClick={() => { done.undo.forEach(saveGrocery); setDone(null); }}>
                Undo
              </button>
            </div>
          )}
          {(wanted.length > 0 || out.length > 0) && (
            <section aria-label="Grocery list">
              <h2 class="section">Grocery list</h2>
              <ul class="card tight ch-list">
                {wanted.map((x) => (
                  <li key={x.id} data-wanted={x.id}>
                    <div>
                      <span class="n">{x.name}</span>
                      <b>{show(x.qty)}</b>
                      <Bought item={x} onPick={(to) => process(move(state, x, 'buy', to, x.qty, newId('gr')), `${x.name}: ${show(x.qty)} put in ${the(to)}.`)} />
                      <button type="button" class="iconbtn" aria-label={`Take ${x.name} off the grocery list`} onClick={() => deleteGrocery(x.id)}>
                        <Icon name="close" />
                      </button>
                    </div>
                  </li>
                ))}
                {out.map((x) => (
                  <li key={x.id} data-ranout={x.id}>
                    <button type="button" onClick={() => onTab(x.place)}>
                      <Icon name={x.place} />
                      <span class="n">
                        {x.name}
                        {x.size && <small>{x.size}</small>}
                      </span>
                      <em>Finished</em>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {adding !== null && (
        <AddSheet
          name={adding}
          onClose={() => setAdding(null)}
          onAdd={(name, qty) => {
            process([ask(state, name, qty, newId('gr'))], `${name} is on the grocery list.`);
            setAdding(null);
          }}
        />
      )}
    </div>
  );
}

function Used({ state, item, place, onBack, onProcess }: { state: State; item: GroceryItem; place: GroceryPlace; onBack: () => void; onProcess: (recs: GroceryItem[], said: string) => void }) {
  const here = held(item, place);
  const per = pack(item);
  const [kind, setKind] = useState<Kind | null>(null);
  const [many, setMany] = useState(1);
  const [left, setLeft] = useState<number | null>(null);
  const max = Math.ceil(here);
  const n = kind === 'almost' ? (left === null ? null : opened(here, left, item.per)) : kind ? finish(here, many) : null;
  const go = () => {
    if (n === null || !kind) return;
    if (kind === 'fridge') return onProcess(move(state, item, 'freezer', 'fridge', Math.min(many, here), newId('gr')), `${item.name}: ${show(Math.min(many, here))} put in the fridge.`);
    const what = kind === 'finished' ? `${many > 1 ? `${many} ` : ''}finished` : left === 0.5 ? 'half full' : 'a quarter left';
    onProcess([used(item, place, n)], `${item.name}: ${what}. ${n ? show(n) : 'None'} left in ${the(place)}.`);
  };
  const choice = (k: Kind, label: string, off = false) => (
    <button type="button" class={`btn ${kind === k ? 'primary' : ''}`} aria-pressed={kind === k} disabled={off} onClick={() => { setKind(k); setMany(1); }}>
      {label}
    </button>
  );
  return (
    <section class="card ch-used" aria-label={item.name}>
      <div class="ch-head">
        <Icon name={place} />
        <span class="n">
          <b>{item.name}</b>
          <small>{[item.size, `${show(here)} in ${the(place)}`].filter(Boolean).join(' · ')}</small>
        </span>
        <button type="button" class="iconbtn" aria-label="Back to the search" onClick={onBack}>
          <Icon name="close" />
        </button>
      </div>
      <div class="ch-two">
        {choice('finished', 'Finished', here <= 0)}
        {choice('almost', 'Almost finished')}
      </div>
      {place === 'freezer' && here > 0 && <div class="ch-one">{choice('fridge', 'Put in the fridge')}</div>}
      {kind === 'almost' && (
        <div class="ch-two" role="group" aria-label="How much is left">
          {[{ v: 0.5, t: 'Half full' }, { v: 0.25, t: 'A quarter left' }].map((o) => (
            <button key={o.v} type="button" class={`btn ${left === o.v ? 'primary' : ''}`} aria-pressed={left === o.v} onClick={() => setLeft(o.v)}>
              {o.t}
            </button>
          ))}
        </div>
      )}
      {(kind === 'finished' || kind === 'fridge') && max > 1 && (
        <div class="ch-many" role="group" aria-label="How many">
          <span class="step">
            <button type="button" aria-label="One less" disabled={many <= 1} onClick={() => setMany(many - 1)}>
              −
            </button>
            <b>{many}</b>
            <button type="button" aria-label="One more" disabled={many >= max} onClick={() => setMany(many + 1)}>
              +
            </button>
          </span>
          {per > 1 && per < max && (
            <button type="button" class="btn small" onClick={() => setMany(per)}>
              Pack of {per}
            </button>
          )}
          <button type="button" class="btn small" onClick={() => setMany(max)}>
            All {show(here)}
          </button>
        </div>
      )}
      {n !== null && (
        <p class="ch-after">
          Leaves <b>{n ? show(n) : 'none'}</b> in {the(place)}.
        </p>
      )}
      <button type="button" class="btn good block" disabled={n === null} onClick={go}>
        Process
      </button>
    </section>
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

function AddSheet({ name, onAdd, onClose }: { name: string; onAdd: (name: string, qty: number) => void; onClose: () => void }) {
  const [what, setWhat] = useState(name);
  const [qty, setQty] = useState(1);
  return (
    <Sheet title="Add to grocery list" onClose={onClose}>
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
