// Groceries — what is in the fridge, the freezer, the pantry, the household things and the Apocalypse Cupboard. Plain lists; only the
// Apocalypse Cupboard has best-before dates, and says two months ahead what to use. Anything moves to any other
// place (it asks how many), and the fridge says when to take one out. Kept apart from the cash flow.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { short } from '../engine/dates';
import { catOf, categories } from '../engine/categories';
import { ALARM_MONTHS, PLACES, amount, amountOf, counted, factor, type Count, below, belowMin, fillUp, find, held, asked, leftIn, leftText, move, needsFill, needsOut, pack, packText, refillOf, refills, reserve, show, stage, stock, takeOne, tidy, withHeld, type Stage, shops } from '../engine/groceries';
import type { GroceryItem, GroceryPlace, State } from '../engine/types';
import { deleteGrocery, newId, saveGrocery } from '../store';
import { Field, Icon, Seg, Sheet } from '../ui';
import { CatPick, CategoriesSheet, byCategory } from './categories';
import { Changes } from './changes';
import { CountSheet, CountSwitch } from './count';
import { DoneLine, Shopping, saveAll, type Done } from './shopping';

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
  cls: p.v === 'ac' ? 't-ac' : undefined, // the spare cupboard for when something goes wrong: red
  name: p.short && p.label,
  label: p.short ? (
    <>
      <Icon name="ac" />
      <span class="long">{p.label}</span>
      <span class="brief">{p.short}</span>
    </>
  ) : (
    p.label
  ),
}));

const blank = (place: GroceryPlace): GroceryItem => ({ id: newId('gr'), place, name: '', qty: 1, u: 0 });

/** Which headers were opened or closed by hand, per place; kept while the page is. */
type Opened = Record<string, boolean>;

type Tab = GroceryPlace | 'changes'; // 'buy' = the shopping list
const CHANGES = { v: 'changes' as Tab, name: 'Changes', cls: 't-changes', label: (<><Icon name="edit" /> Changes</>) };
/** The family's page opens on Changes, so there it comes first. */
export const firstTab = (family?: boolean): Tab => (family ? 'changes' : 'fridge');

export function Groceries({ state, today, section, onTab, family }: { state: State; today: string; section?: string; onTab: (tab: Tab) => void; family?: boolean }) {
  const tab = (section || firstTab(family)) as Tab;
  const n = asked(state).length + belowMin(state).length;
  const [opened, setOpened] = useState<Opened>({});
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
      {tab === 'changes' ? <Changes state={state} /> : tab === 'buy' ? <Shopping state={state} /> : <Stock key={tab} state={state} today={today} section={tab} text={text} onText={setText} onPlace={onTab} opened={opened} onOpened={setOpened} />}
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

function Stock({ state, today, section, text, onText, onPlace, opened, onOpened }: { state: State; today: string; section?: string; text: string; onText: (t: string) => void; onPlace: (p: GroceryPlace) => void; opened: Opened; onOpened: (o: Opened) => void }) {
  useLeaveBox();
  const at = PLACES.find((p) => p.v === section) || PLACES[0];
  const [open, setOpen] = useState<GroceryItem | null>(null);
  const [placed, setPlaced] = useState(false); // the next one of a row goes where the last one went
  const [done, setDone] = useState<Done | null>(null);
  const [moving, setMoving] = useState<{ id: string; from: GroceryPlace; to: GroceryPlace } | null>(null);
  const [count, setCount] = useState<{ id: string; to: Count } | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const list = stock(state, at.v);
  const found = text.trim() ? find(state, text) : null;
  // wherever you are, a search looks in all of them (Stefan 02/01/2027); the Apocalypse Cupboard only says that it has some
  const hits = (found ? PLACES : []).map((p) => ({ ...p, rows: found!.filter((f) => f.place === p.v).map((f) => f.item) })).filter((p) => p.rows.length);
  const inAc = hits.find((p) => p.v === 'ac')?.rows || [];
  const cats = categories(state);
  const ac = at.v === 'ac';
  const fridge = at.v === 'fridge';
  const out = fridge ? list.filter((x) => needsOut(x, reserve(state, x))) : [];
  const fill = ac ? [] : list.filter((x) => !out.includes(x) && (x.place === at.v) && needsFill(state, x));

  /** From now on there are this many here. False: it was not wanted after all. */
  const put = (x: GroceryItem, p: GroceryPlace, qty: number): boolean => {
    if (p !== 'ac' || qty > 0) saveGrocery(withHeld(x, p, qty));
    // the last one of the reserve is used: the line goes, and its alarm with it
    else if (confirm(`Last one used? This takes ${x.name} off the list.`)) deleteGrocery(x.id);
    else return false;
    return true;
  };
  const shift = (x: GroceryItem, to: GroceryPlace, n: number, from: GroceryPlace, bb?: string) => move(state, x, from, to, n, newId('gr'), bb).forEach(saveGrocery);
  /** Only one there: it goes. More, or to the Apocalypse Cupboard (which wants a date): ask. */
  const pick = (x: GroceryItem, from: GroceryPlace, to: GroceryPlace) => (held(x, from) > 1 || to === 'ac' ? setMoving({ id: x.id, from, to }) : shift(x, to, held(x, from), from));
  const going = moving ? stock(state, moving.from).find((x) => x.id === moving.id) : undefined;
  const mover = (x: GroceryItem, p: GroceryPlace) =>
    p === x.place && needsFill(state, x) ? (
      <button class="btn small primary" aria-label={`Fill up ${x.name} from the refill pack`} onClick={() => { fillUp(state, x).forEach(saveGrocery); reveal(p, catOf(x, cats)); }}>
        Fill up
      </button>
    ) : p === 'fridge' && needsOut(x, reserve(state, x)) ? (
      <button class="btn small primary" aria-label={`Take one ${x.name} out of the freezer`} onClick={() => { takeOne(state, x, newId('gr')).forEach(saveGrocery); reveal('fridge', catOf(x, cats)); }}>
        Take out
      </button>
    ) : (
      <MoveTo item={x} at={p} disabled={held(x, p) <= 0} onPick={(to) => pick(x, p, to)} />
    );
  /** The same thing in the other cold place, said under its name. */
  const other = (x: GroceryItem, p: GroceryPlace) => (x.place !== 'fridge' ? '' : p === 'fridge' ? (x.frozen ? `${amountOf(x, x.frozen)} in the freezer` : '') : `${amountOf(x, x.qty)} in the fridge`);
  const row = (x: GroceryItem, p: GroceryPlace) => {
    const refill = p === x.place ? refillOf(state, x) : undefined;
    return (
    <tr key={x.id} data-grocery={x.id}>
      <th scope="row">
        <button class="who" onClick={() => setOpen(x)}>
          <span>
            {x.name}
            {x.size && <small>{x.size}</small>}
            {pack(x) > 1 && <small>{counted(x) === 'packs' ? `${pack(x)} in a pack` : packText(held(x, p), x.per)}</small>}
            {other(x, p) && <small>{other(x, p)}</small>}
            {refill && <small>Refill pack: {leftIn(refill)} left</small>}
          </span>
        </button>
        {p !== 'ac' && (
          <span class="cat-under">
            <CatPick item={x} cats={cats} onPicked={(c) => reveal(p, c)} />
          </span>
        )}
      </th>
      {p !== 'ac' && (
        <td class="cat">
          <CatPick item={x} cats={cats} onPicked={(c) => reveal(p, c)} />
        </td>
      )}
      {p === 'ac' && (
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
      <td class="move">{mover(x, p)}</td>
      <td class="qty">
        <span class="step">
          <button aria-label={`One less ${x.name}`} disabled={held(x, p) <= 0} onClick={() => put(x, p, Math.max(0, tidy(held(x, p) - factor(x))))}>
            −
          </button>
          <StockInput item={x} low={below(state, x)} here={held(x, p)} onPut={(n) => put(x, p, n)} />
          <button aria-label={`One more ${x.name}`} onClick={() => saveGrocery(withHeld(x, p, held(x, p) + factor(x)))}>
            +
          </button>
        </span>
        <CountSwitch item={x} onAsk={(to) => setCount({ id: x.id, to })} />
        {p === 'ac' && <span class="move-under">{mover(x, p)}</span>}
      </td>
      {p !== 'ac' && (
        <td class="min">
          <MinInput item={x} />
        </td>
      )}
    </tr>
    );
  };

  const key = (p: GroceryPlace, id: string) => `${p} ${id}`;
  /** What was just put under a closed header would seem to be gone: that one opens. */
  const reveal = (p: GroceryPlace, id: string) => onOpened({ ...opened, [key(p, id)]: true });
  /** One header with its lines. Closed until it is tapped, but for what has to be done now; what a search finds is always open. */
  const group = (g: { id: string; label: string; rows: GroceryItem[]; p?: GroceryPlace; tone?: string; urgent?: boolean }) => {
    const p = g.p || at.v;
    const isOpen = !!found || (opened[key(p, g.id)] ?? !!g.urgent);
    const chev = !found && <Icon name="chevron" class="chev" />;
    return (
      <tbody key={key(p, g.id)} data-place={found ? p : undefined} data-cat={!found && p !== 'ac' && g.id !== 'out' && g.id !== 'fill' ? g.id : undefined} data-band={p === 'ac' || g.id === 'out' || g.id === 'fill' ? g.id : undefined}>
        <tr class={`band ${g.tone || ''} ${found ? '' : 'tap'} ${isOpen ? 'open' : ''}`} onClick={found ? undefined : () => onOpened({ ...opened, [key(p, g.id)]: !isOpen })}>
          <th colSpan={p === 'ac' ? 3 : 4} scope="rowgroup">
            {found ? (
              <span class="band-head">
                <Icon name={p} /> <b>{g.label}</b> {g.rows.length}
              </span>
            ) : (
              <button type="button" class="band-head" aria-expanded={isOpen}>
                <b>{g.label}</b> {g.rows.length} {chev}
              </button>
            )}
          </th>
          <th class={p === 'ac' ? 'move' : 'cat'} aria-hidden="true">
            {chev}
          </th>
        </tr>
        {isOpen && g.rows.map((x) => row(x, p))}
      </tbody>
    );
  };
  const table = (dated: boolean, groups: ComponentChildren) => (
    <table class={`days groceries ${dated ? 'dated' : ''}`}>
      <thead>
        <tr>
          <th scope="col">Item</th>
          {dated && <th scope="col">Best before</th>}
          {!dated && <th scope="col" class="cat">Category</th>}
          <th scope="col" class="move">Move</th>
          <th scope="col" class="qty">In stock</th>
          {!dated && <th scope="col" class="min">Min</th>}
        </tr>
      </thead>
      {groups}
    </table>
  );
  const bands = (rows: GroceryItem[]) =>
    BANDS.map((v) => ({ ...v, rows: rows.filter((x) => stage(x, today) === v.v) }))
      .filter((v) => v.rows.length)
      .map((v) => group({ id: v.v, label: v.label, rows: v.rows, p: 'ac', tone: v.v, urgent: v.v === 'past' || v.v === 'soon' }));
  const four = hits.filter((p) => p.v !== 'ac');

  return (
    <div>
      <div class="gr-tools">
        <button
          class="btn primary small"
          onClick={() => {
            onText(''); // or the new one could be hidden by the search
            setPlaced(false);
            setOpen(blank('household'));
          }}
        >
          <Icon name="plus" /> Add an item
        </button>
        <button class="btn small" onClick={() => setCatsOpen(true)}>
          <Icon name="list" /> Categories
        </button>
        <label class="ch-search">
          <Icon name="search" />
          <input class="input" type="search" aria-label="Search all groceries" placeholder="Search all groceries" autoComplete="off" autoCorrect="off" value={text} onInput={(e) => onText(e.currentTarget.value)} />
        </label>
      </div>
      <DoneLine done={done} onClose={() => setDone(null)} />
      {found && !ac && inAc.length > 0 && (
        <div class="gr-else">
          Also in:
          <button class="btn small red" onClick={() => onPlace('ac')}>
            <Icon name="ac" /> Apocalypse Cupboard {inAc.length}
          </button>
        </div>
      )}
      {found && ac && inAc.length > 0 && (
        <div class="card tight days-card gr-card">{table(true, group({ id: 'found', label: 'Apocalypse Cupboard', rows: inAc, p: 'ac', tone: 'past' }))}</div>
      )}
      {found ? (
        (four.length > 0 || !ac || !inAc.length) && (
          <div class="card tight days-card gr-card">
            {four.length ? table(false, four.map((p) => group({ id: 'found', label: p.label, rows: p.rows, p: p.v }))) : <div class="empty">Not in the fridge, freezer, pantry or household.</div>}
          </div>
        )
      ) : (
        <div class="card tight days-card gr-card">
          {!list.length ? (
            <div class="empty">Nothing listed yet.</div>
          ) : ac ? (
            table(true, bands(list))
          ) : (
            table(
              false,
              <>
                {out.length > 0 && group({ id: 'out', label: 'Take one out of the freezer', rows: out, tone: 'soon', urgent: true })}
                {fill.length > 0 && group({ id: 'fill', label: 'Fill up from the refill pack', rows: fill, tone: 'soon', urgent: true })}
                {byCategory(list.filter((x) => !out.includes(x) && !fill.includes(x)), cats).map(({ cat, rows }) => group({ id: cat.id, label: cat.name, rows }))}
              </>,
            )
          )}
        </div>
      )}

      {moving && going && (
        <MoveSheet
          item={going}
          here={held(going, moving.from)}
          from={moving.from}
          to={moving.to}
          onMove={(n, bb) => {
            shift(going, moving.to, n, moving.from, bb);
            setMoving(null);
          }}
          onClose={() => setMoving(null)}
        />
      )}
      {count && state.groceries[count.id] && <CountSheet item={state.groceries[count.id]} to={count.to} onClose={() => setCount(null)} />}
      {catsOpen && <CategoriesSheet state={state} onClose={() => setCatsOpen(false)} />}
      {open && <GroceryEditor key={open.id} state={state} item={open} placed={placed} onClose={() => setOpen(null)} onNext={(place) => { setPlaced(true); setOpen(blank(place)); }} onDone={setDone} onSaved={(x) => reveal(x.place, x.place === 'ac' ? stage(x, today) : catOf(x, cats))} />}
    </div>
  );
}

/** The number itself: tap it and type how many there are now (24, or 1.5 for one and a half), in what the line counts. */
function StockInput({ item, low, here, onPut }: { item: GroceryItem; low: boolean; here: number; onPut: (n: number) => boolean }) {
  const shown = amount(item, here);
  const plain = String(tidy(here / factor(item)));
  return (
    <input
      key={`${shown} ${factor(item)}`}
      class={here <= 0 || low ? 'out' : ''}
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

/** The usual shop, one that is in use already, or a new name. */
function ShopPick({ value, all, onChange }: { value: string; all: string[]; onChange: (shop: string) => void }) {
  const [typing, setTyping] = useState(false);
  return (
    <>
      <Field label="Bought at">
        <select
          class="input"
          value={typing ? '+' : value}
          onChange={(e) => {
            const v = e.currentTarget.value;
            setTyping(v === '+');
            onChange(v === '+' ? '' : v);
          }}
        >
          <option value="">Usual shop</option>
          {all.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value="+">Another shop</option>
        </select>
      </Field>
      {typing && (
        <Field label="Name of the shop">
          <input class="input" value={value} autoComplete="off" onInput={(e) => onChange(e.currentTarget.value)} />
        </Field>
      )}
    </>
  );
}

/** Where it is kept: the same icons as on Changes. Nothing is lit until somebody chooses. */
function PlacePick({ value, onChange }: { value?: GroceryPlace; onChange: (p: GroceryPlace) => void }) {
  return (
    <div class="ch-places" role="tablist">
      {PLACES.map((p) => (
        <button key={p.v} type="button" role="tab" aria-label={p.label} aria-selected={value === p.v} class={`${value === p.v ? 'on' : ''} ${p.v === 'ac' ? 'ac' : ''}`} onClick={() => onChange(p.v)}>
          <Icon name={p.v} />
          <span>{p.short || p.label}</span>
        </button>
      ))}
    </div>
  );
}

function GroceryEditor({ state, item, placed, onClose, onNext, onSaved, onDone }: { placed: boolean; onDone: (d: Done | null) => void; onSaved: (x: GroceryItem) => void; state: State; item: GroceryItem; onClose: () => void; onNext: (place: GroceryPlace) => void }) {
  const [d, setD] = useState(item);
  const [qty, setQty] = useState(String(item.qty));
  const isNew = !state.groceries[item.id];
  const [chosen, setChosen] = useState(!isNew || placed); // a new one is never put anywhere by itself (Stefan 02/01/2027)
  const the = PLACES.find((p) => p.v === d.place)?.the;
  const cats = categories(state);
  const [frozen, setFrozen] = useState(item.frozen === undefined ? '' : String(item.frozen));
  const packs = refills(state);
  const [min, setMin] = useState(item.min === undefined ? '' : String(item.min));
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')));
  const n = num(qty);
  const cold = d.place === 'fridge';
  const f = cold && frozen.trim() !== '' ? num(frozen) : undefined;
  const m = d.place !== 'ac' && min.trim() !== '' ? num(min) : undefined;
  const ok = chosen && (m === undefined || m >= 0) && !!d.name.trim() && Number.isFinite(n) && (d.place === 'ac' ? n > 0 : n >= 0) && (f === undefined || f >= 0);
  const save = () => {
    const x: GroceryItem = {
      ...d,
      name: d.name.trim(),
      size: d.size?.trim() || undefined,
      qty: tidy(n),
      min: m === undefined ? undefined : m === item.min && counted(item) === 'packs' ? tidy((m / pack(item)) * pack(d)) : tidy(m),
      frozen: f === undefined ? undefined : tidy(f),
      low: cold ? d.low || undefined : undefined,
      bb: d.bb || undefined,
      per: pack(d) > 1 ? d.per : undefined,
      shop: shops(state).find((y) => y.toLowerCase() === d.shop?.trim().toLowerCase()) || d.shop?.trim() || undefined,
    };
    if (isNew) onDone(saveAll([x], `${x.name} is in ${the}.`));
    else saveGrocery(x);
    onSaved(x);
  };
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
    setChosen(true);
  };

  return (
    <Sheet title={isNew ? 'Add an item' : item.name} onClose={onClose}>
      <Field group label={isNew ? 'Where does it go?' : 'Kept in'}>
        <PlacePick value={chosen ? d.place : undefined} onChange={keepIn} />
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
      {d.place !== 'ac' && <ShopPick value={d.shop || ''} all={shops(state)} onChange={(shop) => setD({ ...d, shop })} />}
      {chosen && (d.place === 'pantry' || d.place === 'household') && packs.length > 0 && !packs.some((y) => y.id === d.id) && (
        <Field label="Filled up from" hint="While that has enough to fill it, it is not put on the shopping list. Both need their size filled in.">
          <select class="input" value={refillOf(state, d)?.id || ''} onChange={(e) => setD({ ...d, refill: e.currentTarget.value })}>
            <option value="">No refill pack</option>
            {packs.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}{y.size ? `, ${y.size}` : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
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
        <Field label="Reserve in the freezer (optional)" hint="When the last one is taken out, a new one goes on the shopping list. Empty: none is kept.">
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
              { v: '0', label: 'Under half' },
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
        {!isNew ? 'Save' : chosen ? `Save in ${the}` : 'First choose where it goes'}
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
