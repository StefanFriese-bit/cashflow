// Groceries — what is in the fridge, the freezer, the pantry, the household things and the Apocalypse Cupboard. Plain lists; only the
// Apocalypse Cupboard has best-before dates, and says two months ahead what to use. Anything moves to any other
// place (it asks how many), and the fridge says when to take one out. Kept apart from the cash flow.
import { useEffect, useState } from 'preact/hooks';
import { short } from '../engine/dates';
import { catOf, categories } from '../engine/categories';
import { ALARM_MONTHS, PLACES, amount, amountOf, counted, factor, type Count, belowMin, find, held, isShort, asked, leftText, move, needsOut, pack, packText, show, stage, stock, tidy, withHeld, type Stage } from '../engine/groceries';
import type { GroceryItem, GroceryPlace, State } from '../engine/types';
import { deleteGrocery, newId, saveGrocery } from '../store';
import { Field, Icon, Seg, Sheet } from '../ui';
import { CatPick, CategoriesSheet, byCategory } from './categories';
import { Changes } from './changes';
import { CountSheet, CountSwitch } from './count';
import { Shopping } from './shopping';

const val = (e: Event) => (e.target as HTMLInputElement).value;
const BANDS: { v: Stage; label: string }[] = [
  { v: 'past', label: 'Past its date' },
  { v: 'soon', label: `Use within ${ALARM_MONTHS} months` },
  { v: 'later', label: 'Later' },
  { v: 'nodate', label: 'No date, so no alarm' },
];

/** Five tabs fit a phone only with the long name shortened; a wide screen has room for it. */
const TABS = PLACES.map((p) => ({
  v: p.v,
  name: p.short && p.label,
  label: p.short ? (
    <>
      <span class="long">{p.label}</span>
      <span class="brief">{p.short}</span>
    </>
  ) : (
    p.label
  ),
}));

const blank = (place: GroceryPlace): GroceryItem => ({ id: newId('gr'), place, name: '', qty: 1, u: 0 });

type Tab = GroceryPlace | 'changes'; // 'buy' = the shopping list
const CHANGES: { v: Tab; label: string } = { v: 'changes', label: 'Changes' };
/** The family's page opens on Changes, so there it comes first. */
export const firstTab = (family?: boolean): Tab => (family ? 'changes' : 'fridge');

export function Groceries({ state, today, section, onTab, family }: { state: State; today: string; section?: string; onTab: (tab: Tab) => void; family?: boolean }) {
  const tab = (section || firstTab(family)) as Tab;
  const n = asked(state).length + belowMin(state).length;
  const [text, setText] = useState(''); // the search in a list; another tab starts without it, unless the search led there
  const list = {
    v: 'buy' as Tab,
    name: 'Shopping list',
    label: (
      <>
        <Icon name="groceries" /> Shopping list{n > 0 && <b class="n">{n}</b>}
      </>
    ),
  };
  return (
    <div>
      <h1 class="title">Groceries</h1>
      <div class="travel-seg gr-seg gr-tabs">
        <Seg<Tab> full value={tab === 'changes' || tab === 'buy' ? tab : PLACES.find((p) => p.v === tab)?.v || 'fridge'} options={family ? [CHANGES, ...TABS, list] : [...TABS, CHANGES, list]} onChange={(t) => { setText(''); onTab(t); }} />
      </div>
      {tab === 'changes' ? <Changes state={state} /> : tab === 'buy' ? <Shopping state={state} /> : <Stock key={tab} state={state} today={today} section={tab} text={text} onText={setText} onPlace={onTab} />}
    </div>
  );
}

/** A typed number is saved when its box is left. A tap on an empty part of the page, or going to another app, does not
 *  leave a box by itself on a phone: here it does. */
function useLeaveBox() {
  useEffect(() => {
    const leave = (e: Event) => {
      const box = document.activeElement;
      if (!(box instanceof HTMLInputElement) || !box.matches('.step input, td.min input')) return;
      if (e.type === 'pointerdown' ? e.target !== box : e.type === 'pagehide' || document.visibilityState === 'hidden') box.blur();
    };
    const on = ['pointerdown', 'visibilitychange', 'pagehide'];
    on.forEach((t) => window.addEventListener(t, leave, true)); // first, so that what follows (sending it off) has it
    return () => on.forEach((t) => window.removeEventListener(t, leave, true));
  }, []);
}

function Stock({ state, today, section, text, onText, onPlace }: { state: State; today: string; section?: string; text: string; onText: (t: string) => void; onPlace: (p: GroceryPlace) => void }) {
  useLeaveBox();
  const at = PLACES.find((p) => p.v === section) || PLACES[0];
  const [open, setOpen] = useState<GroceryItem | null>(null);
  const [moving, setMoving] = useState<{ id: string; to: GroceryPlace } | null>(null);
  const [count, setCount] = useState<{ id: string; to: Count } | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const all = stock(state, at.v);
  const found = text.trim() ? find(state, text) : null;
  const list = found ? all.filter((x) => found.some((f) => f.place === at.v && f.item.id === x.id)) : all;
  const elsewhere = found ? PLACES.filter((p) => p.v !== at.v).map((p) => ({ ...p, n: found.filter((f) => f.place === p.v).length })).filter((p) => p.n) : [];
  const cats = categories(state);
  const ac = at.v === 'ac';
  const fridge = at.v === 'fridge';
  const coldPlace = fridge || at.v === 'freezer';
  const out = fridge ? list.filter(needsOut) : [];

  /** From now on there are this many here. False: it was not wanted after all. */
  const put = (x: GroceryItem, qty: number): boolean => {
    if (!ac || qty > 0) saveGrocery(withHeld(x, at.v, qty));
    // the last one of the reserve is used: the line goes, and its alarm with it
    else if (confirm(`Last one used? This takes ${x.name} off the list.`)) deleteGrocery(x.id);
    else return false;
    return true;
  };
  const shift = (x: GroceryItem, to: GroceryPlace, n: number, bb?: string, from = at.v) => move(state, x, from, to, n, newId('gr'), bb).forEach(saveGrocery);
  /** Only one there: it goes. More, or to the Apocalypse Cupboard (which wants a date): ask. */
  const pick = (x: GroceryItem, to: GroceryPlace) => (held(x, at.v) > 1 || to === 'ac' ? setMoving({ id: x.id, to }) : shift(x, to, held(x, at.v)));
  const going = moving ? all.find((x) => x.id === moving.id) : undefined;
  const mover = (x: GroceryItem) =>
    fridge && needsOut(x) ? (
      <button class="btn small primary" aria-label={`Take one ${x.name} out of the freezer`} onClick={() => shift(x, 'fridge', pack(x), undefined, 'freezer')}>
        Take out
      </button>
    ) : (
      <MoveTo item={x} at={at.v} disabled={held(x, at.v) <= 0} onPick={(to) => pick(x, to)} />
    );
  /** The same thing in the other cold place, said under its name. */
  const other = (x: GroceryItem) => (x.place !== 'fridge' ? '' : fridge ? (x.frozen ? `${amountOf(x, x.frozen)} in the freezer` : '') : `${amountOf(x, x.qty)} in the fridge`);
  const row = (x: GroceryItem) => (
    <tr key={x.id} data-grocery={x.id}>
      <th scope="row">
        <button class="who" onClick={() => setOpen(x)}>
          <span>
            {x.name}
            {x.size && <small>{x.size}</small>}
            {pack(x) > 1 && <small>{counted(x) === 'packs' ? `${pack(x)} in a pack` : packText(held(x, at.v), x.per)}</small>}
            {coldPlace && other(x) && <small>{other(x)}</small>}
          </span>
        </button>
        {!ac && (
          <span class="cat-under">
            <CatPick item={x} cats={cats} />
          </span>
        )}
      </th>
      {!ac && (
        <td class="cat">
          <CatPick item={x} cats={cats} />
        </td>
      )}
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
      <td class="move">{mover(x)}</td>
      <td class="qty">
        <span class="step">
          <button aria-label={`One less ${x.name}`} disabled={held(x, at.v) <= 0} onClick={() => put(x, Math.max(0, tidy(held(x, at.v) - factor(x))))}>
            −
          </button>
          <StockInput item={x} here={held(x, at.v)} onPut={(n) => put(x, n)} />
          <button aria-label={`One more ${x.name}`} onClick={() => saveGrocery(withHeld(x, at.v, held(x, at.v) + factor(x)))}>
            +
          </button>
        </span>
        <CountSwitch item={x} onAsk={(to) => setCount({ id: x.id, to })} />
        {ac && <span class="move-under">{mover(x)}</span>}
      </td>
      {!ac && (
        <td class="min">
          <MinInput item={x} />
        </td>
      )}
    </tr>
  );

  return (
    <div>
      <div class="gr-tools">
        <button
          class="btn primary small"
          onClick={() => {
            onText(''); // or the new one could be hidden by the search
            setOpen(blank(at.v));
          }}
        >
          <Icon name="plus" /> Add an item
        </button>
        <button class="btn small" onClick={() => setCatsOpen(true)}>
          <Icon name="list" /> Categories
        </button>
        <label class="ch-search">
          <Icon name="search" />
          <input class="input" type="search" aria-label={`Search ${at.the}`} placeholder={`Search ${at.the}`} autoComplete="off" autoCorrect="off" value={text} onInput={(e) => onText(e.currentTarget.value)} />
        </label>
      </div>
      {elsewhere.length > 0 && (
        <div class="gr-else">
          Also in:
          {elsewhere.map((p) => (
            <button key={p.v} class="btn small" onClick={() => onPlace(p.v)}>
              {p.label} {p.n}
            </button>
          ))}
        </div>
      )}
      <div class="card tight days-card gr-card">
        {list.length ? (
          <table class={`days groceries ${ac ? 'dated' : ''}`}>
            <thead>
              <tr>
                <th scope="col">Item</th>
                {ac && <th scope="col">Best before</th>}
                {!ac && <th scope="col" class="cat">Category</th>}
                <th scope="col" class="move">Move</th>
                <th scope="col" class="qty">In stock</th>
                {!ac && <th scope="col" class="min">Min</th>}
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
                      <th class="move" aria-hidden="true" />
                    </tr>
                    {b.rows.map(row)}
                  </tbody>
                ))
            ) : (
              <>
                {out.length > 0 && (
                  <tbody data-band="out">
                    <tr class="band soon">
                      <th colSpan={4} scope="rowgroup">
                        <b>Take one out of the freezer</b> {out.length}
                      </th>
                      <th class="cat" aria-hidden="true" />
                    </tr>
                    {out.map(row)}
                  </tbody>
                )}
                {byCategory(list.filter((x) => !out.includes(x)), cats).map(({ cat, rows }) => (
                  <tbody key={cat.id} data-cat={cat.id}>
                    <tr class="band">
                      <th colSpan={4} scope="rowgroup">
                        <b>{cat.name}</b> {rows.length}
                      </th>
                      <th class="cat" aria-hidden="true" />
                    </tr>
                    {rows.map(row)}
                  </tbody>
                ))}
              </>
            )}
          </table>
        ) : (
          <div class="empty">{found ? `Not in ${at.the}.` : 'Nothing listed yet.'}</div>
        )}
      </div>

      {moving && going && (
        <MoveSheet
          item={going}
          here={held(going, at.v)}
          from={at.v}
          to={moving.to}
          onMove={(n, bb) => {
            shift(going, moving.to, n, bb);
            setMoving(null);
          }}
          onClose={() => setMoving(null)}
        />
      )}
      {count && state.groceries[count.id] && <CountSheet item={state.groceries[count.id]} to={count.to} onClose={() => setCount(null)} />}
      {catsOpen && <CategoriesSheet state={state} onClose={() => setCatsOpen(false)} />}
      {open && <GroceryEditor key={open.id} state={state} item={open} onClose={() => setOpen(null)} onNext={(place) => setOpen(blank(place))} />}
    </div>
  );
}

/** The number itself: tap it and type how many there are now (24, or 1.5 for one and a half), in what the line counts. */
function StockInput({ item, here, onPut }: { item: GroceryItem; here: number; onPut: (n: number) => boolean }) {
  const shown = amount(item, here);
  const plain = String(tidy(here / factor(item)));
  return (
    <input
      key={`${shown} ${factor(item)}`}
      class={here <= 0 || isShort(item) ? 'out' : ''}
      inputMode="decimal"
      autoComplete="off"
      aria-label={`In stock ${item.name}`}
      defaultValue={shown}
      onFocus={(e) => {
        // emptied, with the old number in grey: an iPhone undoes a selection made here, and 1.5 typed over 2 became 1.52
        e.currentTarget.value = '';
        e.currentTarget.placeholder = plain;
      }}
      onBlur={(e) => {
        const text = e.currentTarget.value.trim();
        const n = Number(text.replace(',', '.'));
        if (!text || text === plain || !(n >= 0) || !Number.isFinite(n) || !onPut(tidy(n * factor(item)))) e.currentTarget.value = shown;
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

/** How many there should always be. Empty: none set, so it goes on the shopping list when it is finished. */
function MinInput({ item }: { item: GroceryItem }) {
  const now = item.min === undefined ? '' : String(tidy(item.min / factor(item)));
  const keep = (box: HTMLInputElement) => {
    const text = box.value.trim();
    const n = Number(text.replace(',', '.'));
    // nothing typed: as it was (taking a minimum away is done in the item's form)
    if (!text || text === now || !(n >= 0) || !Number.isFinite(n)) box.value = now;
    else saveGrocery({ ...item, min: tidy(n * factor(item)) });
  };
  return (
    <input
      key={now}
      class="input"
      inputMode="decimal"
      aria-label={`Minimum ${item.name}`}
      placeholder="–"
      defaultValue={now}
      onFocus={(e) => {
        e.currentTarget.value = ''; // emptied, as the number in stock is
        e.currentTarget.placeholder = now || '–';
      }}
      onBlur={(e) => keep(e.currentTarget)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

/** The list of the other places, opened by the phone or the Mac itself. */
function MoveTo({ item, at, disabled, onPick }: { item: GroceryItem; at: GroceryPlace; disabled: boolean; onPick: (to: GroceryPlace) => void }) {
  return (
    <span class={`btn small pick ${disabled ? 'off' : ''}`}>
      <span class="txt">Move to</span> <Icon name="chevron" class="txt" />
      <Icon name="swap" class="brief" />
      <select
        aria-label={`Move ${item.name} to`}
        disabled={disabled}
        value=""
        onChange={(e) => {
          const to = e.currentTarget.value as GroceryPlace;
          e.currentTarget.value = '';
          if (to) onPick(to);
        }}
      >
        <option value="" disabled hidden>
          Move to
        </option>
        {PLACES.filter((p) => p.v !== at).map((p) => (
          <option key={p.v} value={p.v}>
            {p.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/** One tap on a number moves that many, in whole packs where it comes in packs; the last button moves the lot.
 *  On its way to the Apocalypse Cupboard it asks for the date first. */
function MoveSheet({ item, here, from, to, onMove, onClose }: { item: GroceryItem; here: number; from: GroceryPlace; to: GroceryPlace; onMove: (n: number, bb?: string) => void; onClose: () => void }) {
  const [other, setOther] = useState('');
  const [bb, setBb] = useState(item.bb || '');
  const the = (v: GroceryPlace) => PLACES.find((p) => p.v === v)!.the;
  const per = here > pack(item) ? pack(item) : 1;
  const some = Array.from({ length: Math.max(0, Math.min(per > 1 ? 7 : 11, Math.ceil(here / per) - 1)) }, (_, i) => i + 1);
  const f = factor(item);
  const n = tidy(Number(other.replace(',', '.')) * f);
  const go = (many: number) => onMove(many, bb || undefined);
  return (
    <Sheet title={`Move to ${the(to)}`} onClose={onClose}>
      <p class="move-ask">
        <b>{item.name}</b>: {amountOf(item, here)} in {the(from)}.{here > 1 && ' How many move?'}
      </p>
      {to === 'ac' && (
        <Field label="Best before" hint={bb ? undefined : 'No date filled in yet. Without one there is no alarm.'}>
          <input class="input" type="date" value={bb} onInput={(e) => setBb(val(e))} />
        </Field>
      )}
      {some.length > 0 && (
        <div class="move-some">
          {some.map((k) => (
            <button key={k} class="btn" aria-label={`Move ${k * per}`} onClick={() => go(k * per)}>
              {per > 1 ? `${k} pack${k === 1 ? '' : 's'}` : k}
            </button>
          ))}
        </div>
      )}
      <button class="btn primary block" onClick={() => go(here)}>
        {here > 1 ? `All ${f > 1 ? amountOf(item, here) : show(here)}` : 'Move it'}
      </button>
      {(per > 1 || here > 12) && (
        <div class="move-other">
          <Field label="Or another number" hint={f > 1 ? 'In packs, as on the line.' : undefined}>
            <input class="input" inputMode="decimal" value={other} onInput={(e) => setOther(val(e))} />
          </Field>
          <button class="btn" disabled={!(n > 0 && n <= here)} onClick={() => go(n)}>
            Move
          </button>
        </div>
      )}
    </Sheet>
  );
}

function GroceryEditor({ state, item, onClose, onNext }: { state: State; item: GroceryItem; onClose: () => void; onNext: (place: GroceryPlace) => void }) {
  const [d, setD] = useState(item);
  const [qty, setQty] = useState(String(item.qty));
  const isNew = !state.groceries[item.id];
  const cats = categories(state);
  const [frozen, setFrozen] = useState(item.frozen === undefined ? '' : String(item.frozen));
  const [min, setMin] = useState(item.min === undefined ? '' : String(item.min));
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')));
  const n = num(qty);
  const cold = d.place === 'fridge';
  const f = cold && frozen.trim() !== '' ? num(frozen) : undefined;
  const m = d.place !== 'ac' && min.trim() !== '' ? num(min) : undefined;
  const ok = (m === undefined || m >= 0) && !!d.name.trim() && Number.isFinite(n) && (d.place === 'ac' ? n > 0 : n >= 0) && (f === undefined || f >= 0);
  const save = () =>
    saveGrocery({
      ...d,
      name: d.name.trim(),
      size: d.size?.trim() || undefined,
      qty: tidy(n),
      min: m === undefined ? undefined : m === item.min && counted(item) === 'packs' ? tidy((m / pack(item)) * pack(d)) : tidy(m),
      frozen: f === undefined ? undefined : tidy(f),
      low: cold ? d.low || undefined : undefined,
      bb: d.bb || undefined,
      per: pack(d) > 1 ? d.per : undefined,
    });
  /** Out of the fridge altogether: the freezer's packs go along, so none drop off the list. Back again: as it was. */
  const keepIn = (place: GroceryPlace) => {
    if (place === 'fridge' && item.place === 'fridge') {
      setQty(String(item.qty));
      setFrozen(item.frozen === undefined ? '' : String(item.frozen));
    } else if (cold && place !== 'fridge' && f) {
      if (Number.isFinite(n)) setQty(String(tidy(n + f)));
      setFrozen('');
    }
    setD({ ...d, place });
  };

  return (
    <Sheet title={isNew ? 'Add an item' : item.name} onClose={onClose}>
      <Field group label="Kept in">
        <div class="gr-seg">
          <Seg<GroceryPlace> full value={d.place} options={TABS} onChange={keepIn} />
        </div>
      </Field>
      <Field label="Item">
        <input class="input" value={d.name} autoComplete="off" onInput={(e) => setD({ ...d, name: val(e) })} />
      </Field>
      <Field label="Category">
        <select class="input" value={catOf(d, cats)} onChange={(e) => setD({ ...d, cat: e.currentTarget.value })}>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Size (optional)">
        <input class="input" value={d.size || ''} placeholder="e.g. 400 g tin" autoComplete="off" onInput={(e) => setD({ ...d, size: val(e) })} />
      </Field>
      <Field label="Units in one pack (optional)" hint="Bags, batteries, eggs: then the numbers below are single ones.">
        <input class="input" inputMode="numeric" value={d.per ? String(d.per) : ''} onInput={(e) => setD({ ...d, per: Math.floor(Number(val(e))) || undefined })} />
      </Field>
      <Field label={`${cold ? 'In the fridge' : 'How many'}${pack(d) > 1 ? ', in units' : ''}`} hint={Number.isFinite(n) ? packText(n, d.per) : undefined}>
        <input class="input" inputMode="decimal" value={qty} onInput={(e) => setQty(val(e))} />
      </Field>
      {cold && (
        <Field label="Reserve in the freezer (optional)">
          <input class="input" inputMode="decimal" value={frozen} onInput={(e) => setFrozen(val(e))} />
        </Field>
      )}
      {d.place !== 'ac' && (
        <Field label={`Minimum${pack(d) > 1 ? ', in units' : ''} (optional)`} hint="Below it, it goes on the shopping list. Empty: when it is finished.">
          <input class="input" inputMode="decimal" value={min} onInput={(e) => setMin(val(e))} />
        </Field>
      )}
      {cold && (
        <Field group label="Say take one out when the fridge has" hint="Only while there are some in the freezer.">
          <Seg<string>
            full
            value={String(d.low || 0)}
            options={[
              { v: '0', label: 'None left' },
              { v: '1', label: '1 left' },
              { v: '2', label: '2 left' },
              ...(d.low && d.low > 2 ? [{ v: String(d.low), label: `${d.low} left` }] : []),
            ]}
            onChange={(v) => setD({ ...d, low: Number(v) || undefined })}
          />
        </Field>
      )}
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
            if (confirm(`Take ${item.name} off the list${item.frozen ? `, with the ${item.frozen} in the freezer` : ''}?`)) {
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
