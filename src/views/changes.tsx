// Changes: say in three taps what was used. Type or tap a place, pick the thing, Finished or Almost finished, Process.
// Something not in the system goes on the shopping list. The family's link opens here (Stefan 02/01/2027).
import { useState } from 'preact/hooks';
import { PLACES, amount, amountOf, ask, factor, find, finish, held, isShort, move, needsFill, needsOut, opened, pack, reserve, tidy, used, type Found } from '../engine/groceries';
import type { GroceryItem, GroceryPlace, State } from '../engine/types';
import { newId } from '../store';
import { Icon } from '../ui';
import { AddSheet, DoneLine, saveAll, type Done } from './shopping';

type Kind = 'finished' | 'almost' | 'fridge';
const the = (v: GroceryPlace) => PLACES.find((p) => p.v === v)!.the;

export function Changes({ state }: { state: State }) {
  const [text, setText] = useState('');
  const [place, setPlace] = useState<GroceryPlace | undefined>();
  const [picked, setPicked] = useState<{ id: string; place: GroceryPlace } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const all = text.trim() || place ? find(state, text, place) : [];
  const list = place ? all : all.slice(0, 8);
  const item = picked ? find(state, '', picked.place).find((f) => f.item.id === picked.id)?.item : undefined;

  /** Save, say so, and remember how it was for Undo. */
  const process = (recs: GroceryItem[], said: string) => {
    setDone(saveAll(recs, said));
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
              <button key={p.v} type="button" aria-label={p.label} aria-pressed={place === p.v} class={`${place === p.v ? 'on' : ''} ${p.v === 'ac' ? 'ac' : ''}`} onClick={() => setPlace(place === p.v ? undefined : p.v)}>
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
                      <small>{[f.item.size, f.item.per || f.item.count ? amountOf(f.item, held(f.item, f.place)) : '', PLACES.find((p) => p.v === f.place)!.label].filter(Boolean).join(' · ')}</small>
                    </span>
                    <b class={held(f.item, f.place) <= 0 ? 'out' : ''}>{amount(f.item, held(f.item, f.place))}</b>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!list.length && (text.trim() || place) && <p class="muted ch-none">{text.trim() ? 'Not in the system.' : 'Nothing listed there.'}</p>}
          <button type="button" class="btn block ch-add" onClick={() => setAdding(list.length ? '' : text.trim())}>
            <Icon name="basketPlus" /> {text.trim() && !list.length ? `Add “${text.trim()}” to the shopping list` : 'Add to shopping list'}
          </button>
          <DoneLine done={done} onClose={() => setDone(null)} />
        </>
      )}
      {adding !== null && (
        <AddSheet
          name={adding}
          onClose={() => setAdding(null)}
          onAdd={(name, qty) => {
            process([ask(state, name, qty, newId('gr'))], `${name} is on the shopping list.`);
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
  const f = factor(item); // one tap on + is one unit, or one pack
  const max = Math.ceil(here / f);
  const n = kind === 'almost' ? (left === null ? null : opened(here, left, item.per)) : kind ? tidy(finish(tidy(here / f), many) * f) : null;
  const go = () => {
    if (n === null || !kind) return;
    if (kind === 'fridge') return onProcess(move(state, item, 'freezer', 'fridge', Math.min(many * f, here), newId('gr')), `${item.name}: ${amountOf(item, Math.min(many * f, here))} put in the fridge.`);
    const what = kind === 'finished' ? `${many > 1 ? `${many} ` : ''}finished` : left === 0.5 ? 'half full' : 'a quarter left';
    const now = used(item, place, n);
    const after = { ...state, groceries: { ...state.groceries, [now.id]: now } };
    const next = now.del ? '' : `${needsOut(now, reserve(after, now)) ? ' Take one out of the freezer.' : needsFill(after, now) ? ' Fill it up from the refill pack.' : ''}${isShort(after, now) ? ' It is on the shopping list.' : ''}`;
    onProcess([now], `${item.name}: ${what}. ${n ? amountOf(item, n) : 'None'} left in ${the(place)}.${next}`);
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
          <small>{[item.size, `${amountOf(item, here)} in ${the(place)}`].filter(Boolean).join(' · ')}</small>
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
          {f === 1 && per > 1 && per < max && (
            <button type="button" class="btn small" onClick={() => setMany(per)}>
              Pack of {per}
            </button>
          )}
          <button type="button" class="btn small" onClick={() => setMany(max)}>
            All {amount(item, here)}
          </button>
        </div>
      )}
      {n !== null && (
        <p class="ch-after">
          Leaves <b>{n ? amountOf(item, n) : 'none'}</b> in {the(place)}.
        </p>
      )}
      <button type="button" class="btn good block" disabled={n === null} onClick={go}>
        Process
      </button>
    </section>
  );
}
