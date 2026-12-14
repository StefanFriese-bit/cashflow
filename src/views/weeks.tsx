import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { addDays, diffDays, monthName, nice, weekLabel, weekStart } from '../engine/dates';
import { money } from '../engine/money';
import { weeks, type WeekRow } from '../engine/plan';
import type { Item, Occ, State } from '../engine/types';
import { balAcct, balanceAccounts, live } from '../engine/types';
import { Icon, Seg } from '../ui';
import { OccRow } from './rows';
import { BalanceSheet } from './today';
import { changeOne, me } from '../store';
import type { Nav } from '../app';

export const GROUP_ORDER = ['Income', 'Monthly debits', 'SA payments', 'Cars', 'House', 'Tax', 'Savings', 'Living', 'Subscriptions'];
export function groupRank(g: string): number {
  const i = GROUP_ORDER.indexOf(g);
  return i < 0 ? 99 : i;
}

type Who = 'all' | string;

/** A week belongs to the month its Monday is in — the same as the sheet's columns. */
export const monthOf = (w: WeekRow) => w.start.slice(0, 7);
/** The day a payment added in this week starts on: today in the current week, otherwise its Monday. */
const dayFor = (w: WeekRow, today: string) => (today >= w.start && today <= w.end ? today : w.start);
const mClass = (w: WeekRow) => `m${w.start.slice(5, 7)}`;
const monthTitle = (ym: string) => `${monthName(+ym.slice(5, 7), true)} ${ym.slice(0, 4)}`;

export function Weeks({ state, today, nav, wide }: { state: State; today: string; nav: Nav; wide: boolean }) {
  const [view, setView] = useState<'list' | 'sheet'>(() => (wide ? 'sheet' : 'list'));
  // starts on YOUR payments (Stefan 08/12/2026: "primarily for my cash flow"); Both / the other person one tap away
  const [who, setWho] = useState<Who>(() => { const m = me(); return m && state.people[m] && !state.people[m].del ? (m as Who) : 'all'; });
  const [back, setBack] = useState(0);
  const [ahead, setAhead] = useState(16);
  const people = live(state.people);
  const start = addDays(weekStart(today), -7 * back);
  const rows = useMemo(() => weeks(state, start, back + ahead), [state, start, back, ahead]);
  const filt = (o: Occ) => who === 'all' || o.item.person === who;

  return (
    <div>
      <div class="head">
        <div>
          <h1 class="title">Weeks</h1>
          <p class="subtitle">Every payment, week by week — like the sheet, but it moves on by itself.</p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'center' }}>
        <Seg value={view} onChange={setView} options={[{ v: 'list', label: 'List' }, { v: 'sheet', label: 'Sheet' }]} />
        <Seg<Who>
          value={who}
          onChange={setWho}
          options={[{ v: 'all', label: 'Both' }, ...people.map((p) => ({ v: p.id, label: <><span class={`pdot ${p.tone}`} />{p.name}</> }))]}
        />
        <button class="btn small primary" onClick={() => nav.newItem(who === 'all' ? undefined : who, today)}>
          <Icon name="plus" /> Add payment
        </button>
        {back === 0 && (
          <button class="btn small ghost" onClick={() => setBack(4)}>
            Show earlier weeks
          </button>
        )}
      </div>

      {view === 'sheet' ? (
        <SheetGrid state={state} rows={rows} today={today} who={who} nav={nav} />
      ) : (
        <div class="reveal">
          {rows.map((w, i) => (
            <>
              {(i === 0 || monthOf(rows[i - 1]) !== monthOf(w)) && <div class={`mhead ${mClass(w)}`}>{monthTitle(monthOf(w))}</div>}
              <WeekCard state={state} w={w} today={today} filt={filt} nav={nav} who={who} />
            </>
          ))}
        </div>
      )}
      <div style={{ textAlign: 'center', margin: '16px 0' }}>
        <button class="btn" onClick={() => setAhead((a) => a + 16)}>
          Show 16 more weeks
        </button>
      </div>
    </div>
  );
}

function WeekCard({ state, w, today, filt, nav, who }: { state: State; w: WeekRow; today: string; filt: (o: Occ) => boolean; nav: Nav; who: Who }) {
  const isNow = today >= w.start && today <= w.end;
  const occs = w.occs.filter(filt);
  const accounts = balanceAccounts(state).filter((a) => who === 'all' || a.owner === who);
  const out = occs.filter((o) => o.gbp < 0).reduce((s, o) => s - o.gbp, 0);
  const inn = occs.filter((o) => o.gbp > 0).reduce((s, o) => s + o.gbp, 0);
  const byDay: [string, Occ[]][] = [];
  for (const o of occs) {
    const last = byDay[byDay.length - 1];
    if (last && last[0] === o.date) last[1].push(o);
    else byDay.push([o.date, [o]]);
  }
  return (
    <section class={`card tight week ${mClass(w)} ${isNow ? 'now' : ''}`} aria-label={`Week ${weekLabel(w.start)}`}>
      <div class="w-head">
        <div>
          <div class="w-title">{weekLabel(w.start)}</div>
          <div class="muted small">
            {isNow ? 'This week · ' : w.end < today ? 'Past · ' : ''}
            {occs.length} payments
          </div>
        </div>
        <div style={{ textAlign: 'right' }} class="small">
          {inn > 0 && <div class="pos">+{money(inn)} in</div>}
          <div>−{money(out)} out</div>
        </div>
      </div>
      {byDay.map(([d, list]) => (
        <>
          <div class={`daylabel`} style={d === today ? { color: 'var(--ink)' } : undefined}>
            {nice(d)}
            {d === today ? ' · today' : ''}
          </div>
          {list.map((o) => (
            <OccRow state={state} o={o} today={today} onOpen={nav.openOcc} showDate={false} />
          ))}
        </>
      ))}
      {!occs.length && <div class="empty" style={{ padding: '18px' }}>Nothing this week.</div>}
      <button class="btn small ghost addpay" onClick={() => nav.newItem(who === 'all' ? undefined : who, dayFor(w, today))} aria-label={`Add a payment in the week ${weekLabel(w.start)}`}>
        <Icon name="plus" /> Add a payment this week
      </button>
      <div class="w-bal">
        {accounts.map((a) => (
          <span>
            <span class={`pdot ${state.people[a.owner]?.tone || ''}`} /> {a.name} at the end:{' '}
            <b class={w.close[a.id] < 0 ? 'neg' : ''}>{money(w.close[a.id])}</b>
          </span>
        ))}
      </div>
    </section>
  );
}

function SheetGrid({ state, rows, today, who, nav }: { state: State; rows: WeekRow[]; today: string; who: Who; nav: Nav }) {
  const items = live(state.items)
    .filter((i) => i.schedule.kind !== 'none' && (who === 'all' || i.person === who))
    .sort((a, b) => groupRank(a.group) - groupRank(b.group) || a.group.localeCompare(b.group) || (a.person < b.person ? -1 : a.person > b.person ? 1 : 0) || a.name.localeCompare(b.name));
  // only rows that have something in the weeks shown
  const cells = new Map<string, Occ[]>();
  for (const w of rows) for (const o of w.occs) {
    const k = `${o.item.id}|${w.start}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(o);
  }
  const shown = items.filter((i) => rows.some((w) => cells.has(`${i.id}|${w.start}`)));
  const accounts = balanceAccounts(state).filter((a) => who === 'all' || a.owner === who);
  const groups: [string, Item[]][] = [];
  for (const i of shown) {
    const last = groups[groups.length - 1];
    if (last && last[0] === i.group) last[1].push(i);
    else groups.push([i.group, [i]]);
  }
  const isNow = (w: WeekRow) => today >= w.start && today <= w.end;
  // each column wears its month's colour; a dark line where a new month starts
  const col = (w: WeekRow, i: number) => `${mClass(w)}${i > 0 && monthOf(rows[i - 1]) !== monthOf(w) ? ' mstart' : ''}${isNow(w) ? ' now' : ''}`;
  const bands: { ym: string; n: number; w: WeekRow; i: number }[] = [];
  rows.forEach((w, i) => {
    const last = bands[bands.length - 1];
    if (last && last.ym === monthOf(w)) last.n++;
    else bands.push({ ym: monthOf(w), n: 1, w, i });
  });
  const fmt = (v: number) => (Math.abs(v) < 0.005 ? '' : money(v, 'GBP', { exact: Math.abs(v) < 100 }));
  const [balDate, setBalDate] = useState<string | null>(null);
  const drag = useCellDrag();
  return (
    <>
    {drag.ghost}
    {balDate && <BalanceSheet state={state} today={today} date={balDate} onClose={() => setBalDate(null)} />}
    <div class="gridwrap">
      <table class="grid">
        <thead>
          <tr class="mrow">
            <th class="rowhead" />
            {bands.map((b) => (
              <th colSpan={b.n} class={col(b.w, b.i).replace(' now', '')}>
                {monthTitle(b.ym)}
              </th>
            ))}
          </tr>
          <tr class="wrow">
            <th class="rowhead">Payment</th>
            {rows.map((w, i) => (
              <th class={col(w, i)}>{weekLabel(w.start)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr class="total">
              <td class="rowhead">
                <span class={`pdot ${state.people[a.owner]?.tone || ''}`} /> {a.name} — start of week
              </td>
              {rows.map((w, i) => {
                // a real figure you entered this week wins over the Monday estimate
                const c = w.checked[a.id];
                // tap the cell to type the bank balance (this week: today; another week: its Monday) — Stefan 08/12/2026
                const balDay = today >= w.start && today <= addDays(w.start, 6) ? today : w.start;
                const tip = `Tap to enter the ${a.name} balance for ${nice(balDay)}`;
                return c ? (
                  <td class={`cell checked ${col(w, i)} ${c.amount < 0 ? 'neg' : ''}`} title={`You entered ${money(c.amount)} as at the start of ${nice(c.date)}. The app had worked out ${money(w.open[a.id])} for Monday. ${tip}.`}>
                    <button class="balbtn" onClick={() => setBalDate(balDay)} aria-label={tip}>
                      {money(c.amount)}
                      <small class="chk">checked {nice(c.date).slice(0, 6).trim()}</small>
                      <small class="was">Mon {money(w.open[a.id])}</small>
                    </button>
                  </td>
                ) : (
                  <td class={`cell ${col(w, i)}`} title={tip}>
                    <button class="balbtn" onClick={() => setBalDate(balDay)} aria-label={tip}>
                      {money(w.open[a.id])}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
          {groups.map(([g, list]) => (
            <>
              <tr class="grp">
                <td class="rowhead">{g}</td>
                {rows.map((w, i) => (
                  <td class={`gcell ${col(w, i)}`} />
                ))}
              </tr>
              {list.map((i) => (
                <tr>
                  <td class="rowhead" title={i.name}>
                    <button style={{ border: '0px', background: 'none', padding: '0px', font: 'inherit', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px', maxWidth: '100%' }} onClick={() => nav.openItem(i.id)}>
                      <span class={`pdot ${state.people[i.person]?.tone || ''}`} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.name}</span>
                      {i.currency === 'ZAR' && <span class="tag">R</span>}
                    </button>
                  </td>
                  {rows.map((w, ci) => {
                    const list2 = cells.get(`${i.id}|${w.start}`) || [];
                    const sum = list2.reduce((s, o) => s + o.gbp, 0);
                    const paid = list2.length > 0 && list2.every((o) => o.paid || o.item.kind === 'budget');
                    const changed = list2.some((o) => o.changed || o.moved);
                    const movable = list2.filter((o) => !o.paid);
                    return (
                      <td
                        class={`cell ${col(w, ci)} ${paid && list2.some((o) => o.paid) ? 'paid' : ''} ${changed ? 'changed' : ''} ${drag.isFrom(i.id, w.start) ? 'dragging' : ''} ${drag.isOver(i.id, w.start) ? 'dropto' : ''}`}
                        data-drop-item={i.id}
                        data-drop-week={w.start}
                      >
                        {list2.length > 0 && (
                          <button
                            onClick={() => { if (!drag.swallowClick()) nav.openOcc(list2[0].key); }}
                            onMouseDown={(e) => movable.length && drag.start(e, i.id, w.start, movable, fmt(sum))}
                            onTouchStart={(e) => movable.length && drag.start(e, i.id, w.start, movable, fmt(sum))}
                            title={list2.map((o) => `${nice(o.date)} ${money(o.amount, o.item.currency)}${o.paid ? ' · paid' : ''}`).join('\n') + (movable.length ? '\nDrag to another week to move it' : '')}
                          >
                            <span class={sum > 0 ? 'pos' : ''}>{fmt(sum)}</span>
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </>
          ))}
          <tr class="addrow">
            <td class="rowhead">
              <button class="addlink" onClick={() => nav.newItem(who === 'all' ? undefined : who, today)}>
                <Icon name="plus" /> Add a payment
              </button>
            </td>
            {rows.map((w, i) => (
              <td class={`cell ${col(w, i)}`}>
                <button class="addcell" onClick={() => nav.newItem(who === 'all' ? undefined : who, dayFor(w, today))} aria-label={`Add a payment in the week ${weekLabel(w.start)}`} title={`Add a payment in the week ${weekLabel(w.start)}`}>
                  <Icon name="plus" />
                </button>
              </td>
            ))}
          </tr>
          {live(state.people)
            .filter((p) => who === 'all' || p.id === who)
            .map((p) => (
              <tr class="total">
                <td class="rowhead">
                  <span class={`pdot ${p.tone}`} /> {p.name} — out this week
                </td>
                {rows.map((w, i) => (
                  <td class={`cell ${col(w, i)}`}>{fmt(-(w.outGBP[p.id] || 0))}</td>
                ))}
              </tr>
            ))}
          {accounts.map((a) => (
            <tr class="total">
              <td class="rowhead">
                <span class={`pdot ${state.people[a.owner]?.tone || ''}`} /> {a.name} — end of week
              </td>
              {rows.map((w, i) => (
                <td class={`cell ${col(w, i)} ${w.close[a.id] < 0 ? 'neg' : ''}`}>{money(w.close[a.id])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

// ======================= drag a payment to another week (Stefan 08/12/2026) =======================
// Mouse: press and move. Phone: press and hold (~0.35 s), then drag — a quick swipe still scrolls the sheet.
// Dropping in another week of the SAME row moves each unpaid payment in that cell by whole weeks (same weekday);
// dropping it back on its planned week puts it back on the plan.

type DragState = { item: string; from: string; occs: Occ[]; label: string; x: number; y: number; over: string | null };

export function moveByWeeks(occs: Pick<Occ, 'key' | 'item' | 'orig' | 'date'>[], from: string, to: string) {
  const shift = diffDays(to, from);
  if (!shift) return;
  for (const o of occs) {
    const d = addDays(o.date, shift);
    changeOne(o, { moveTo: d === o.orig ? undefined : d });
  }
}

function useCellDrag() {
  const [d, setD] = useState<DragState | null>(null);
  const live_ = useRef<DragState | null>(null);
  const pending = useRef<{ item: string; from: string; occs: Occ[]; label: string; x: number; y: number; touch: boolean; timer?: number } | null>(null);
  const swallow = useRef(false);
  const set = (v: DragState | null) => { live_.current = v; setD(v); };

  useEffect(() => {
    const pt = (e: MouseEvent | TouchEvent) => ('touches' in e ? e.touches[0] || e.changedTouches[0] : e);
    const overAt = (x: number, y: number, item: string) => {
      const el = document.elementFromPoint(x, y)?.closest('[data-drop-week]') as HTMLElement | null;
      return el && el.dataset.dropItem === item ? el.dataset.dropWeek! : null;
    };
    const begin = (x: number, y: number) => {
      const p = pending.current!;
      if (p.timer) clearTimeout(p.timer);
      pending.current = null;
      try { navigator.vibrate?.(15); } catch { /* not on iPhone */ }
      set({ item: p.item, from: p.from, occs: p.occs, label: p.label, x, y, over: p.from });
    };
    const move = (e: MouseEvent | TouchEvent) => {
      const q = pt(e);
      if (!q) return;
      const isTouch = 'touches' in e;
      const p = pending.current;
      if (p && p.touch !== isTouch) return; // a finger press ignores mouse signals (and the other way round)
      if (p) {
        const far = Math.abs(q.clientX - p.x) + Math.abs(q.clientY - p.y) > 8;
        if (far && p.touch) { clearTimeout(p.timer); pending.current = null; return; } // a swipe: let the sheet scroll
        if (far) begin(q.clientX, q.clientY);
        return;
      }
      const cur = live_.current;
      if (!cur) return;
      if (e.cancelable) e.preventDefault(); // no scrolling while carrying a payment
      set({ ...cur, x: q.clientX, y: q.clientY, over: overAt(q.clientX, q.clientY, cur.item) });
    };
    const end = () => {
      const p = pending.current;
      if (p) { clearTimeout(p.timer); pending.current = null; }
      const cur = live_.current;
      if (!cur) return;
      swallow.current = true;
      setTimeout(() => (swallow.current = false), 400);
      if (cur.over && cur.over !== cur.from) moveByWeeks(cur.occs, cur.from, cur.over);
      set(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && live_.current) { swallow.current = true; set(null); } };
    document.addEventListener('mousemove', move);
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('mouseup', end);
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('mouseup', end);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
      document.removeEventListener('keydown', esc);
    };
  }, []);

  return {
    start(e: MouseEvent | TouchEvent, item: string, from: string, occs: Occ[], label: string) {
      const touch = 'touches' in e;
      if (!touch && (e as MouseEvent).button !== 0) return;
      const q = touch ? (e as TouchEvent).touches[0] : (e as MouseEvent);
      pending.current = { item, from, occs, label, x: q.clientX, y: q.clientY, touch };
      if (touch) pending.current.timer = window.setTimeout(() => pending.current && begin2(q.clientX, q.clientY), 350);
      function begin2(x: number, y: number) {
        const p = pending.current!;
        pending.current = null;
        try { navigator.vibrate?.(15); } catch { /* not on iPhone */ }
        set({ item: p.item, from: p.from, occs: p.occs, label: p.label, x, y, over: p.from });
      }
    },
    swallowClick: () => swallow.current,
    isFrom: (item: string, w: string) => !!d && d.item === item && d.from === w,
    isOver: (item: string, w: string) => !!d && d.item === item && d.over === w && w !== d.from,
    ghost: d ? (
      <div class="dragghost" style={{ left: `${d.x + 12}px`, top: `${d.y - 34}px` }}>
        {d.occs[0].item.name} {d.label}
        <small>{d.over && d.over !== d.from ? `→ week of ${weekLabel(d.over)}` : 'drop on another week'}</small>
      </div>
    ) : null,
  };
}
