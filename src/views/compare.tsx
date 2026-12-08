import { useState } from 'preact/hooks';
import { addDays, addMonths, monthEnd, monthName, monthStart, nice, ymd } from '../engine/dates';
import { money } from '../engine/money';
import { monthSummary, nextOccurrence, occurrences, scheduleText, scheduleEndText, type MonthSummary } from '../engine/plan';
import type { Item, Person, State } from '../engine/types';
import { live } from '../engine/types';
import { Icon, Seg } from '../ui';
import { OccRow } from './rows';
import { groupRank } from './weeks';
import type { Nav } from '../app';

function typical(state: State, today: string): Record<string, MonthSummary> {
  const acc: Record<string, MonthSummary> = {};
  const first = monthStart(addMonths(today, 1));
  for (let i = 0; i < 12; i++) {
    const m = monthSummary(state, addMonths(first, i));
    for (const [pid, r] of Object.entries(m)) {
      const a = (acc[pid] ||= { month: first, person: pid, income: 0, out: 0, saved: 0, byGroup: {}, left: 0 });
      a.income += r.income / 12;
      a.out += r.out / 12;
      a.saved += r.saved / 12;
      a.left += r.left / 12;
      for (const [g, v] of Object.entries(r.byGroup)) a.byGroup[g] = (a.byGroup[g] || 0) + v / 12;
    }
  }
  return acc;
}

export function Compare({ state, today, nav }: { state: State; today: string; nav: Nav }) {
  const [offset, setOffset] = useState(0);
  const [mode, setMode] = useState<'month' | 'typical'>('month');
  const people = live(state.people).sort((a, b) => (a.tone < b.tone ? -1 : 1));
  const month = monthStart(addMonths(today, offset));
  const [y, m] = ymd(month);
  const sum = mode === 'month' ? monthSummary(state, month) : typical(state, today);
  const [listFor, setListFor] = useState<string>(people[0]?.id || '');
  const [L, R] = people;
  if (!L || !R) return null;
  const groups = [...new Set(people.flatMap((p) => Object.keys(sum[p.id]?.byGroup || {})))].sort((a, b) => groupRank(a) - groupRank(b));
  const max = Math.max(1, ...groups.flatMap((g) => people.map((p) => sum[p.id]?.byGroup[g] || 0)));
  const row = (label: string, a: number, b: number, signed = false) => (
    <div class="kv" style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '16px' }}>
      <span>{label}</span>
      <b class={`num ${signed && a < 0 ? 'neg' : ''}`} style={{ minWidth: '76px', textAlign: 'right' }}>{money(a)}</b>
      <b class={`num ${signed && b < 0 ? 'neg' : ''}`} style={{ minWidth: '76px', textAlign: 'right' }}>{money(b)}</b>
    </div>
  );
  const a = sum[L.id];
  const b = sum[R.id];
  const occs = mode === 'month' ? occurrences(state, month, monthEnd(month)).filter((o) => o.item.person === listFor) : [];
  const house = (p: string) => sum[p]?.byGroup['House'] || 0;
  const houseTotal = house(L.id) + house(R.id);

  return (
    <div>
      <h1 class="title">
        {L.name} &amp; {R.name}
      </h1>
      <p class="subtitle">Who pays what, side by side.</p>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px' }}>
        <Seg value={mode} onChange={setMode} options={[{ v: 'month', label: 'One month' }, { v: 'typical', label: 'Typical month' }]} />
        {mode === 'month' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button class="iconbtn" aria-label="Previous month" onClick={() => setOffset((o) => o - 1)}>
              <Icon name="back" />
            </button>
            <b style={{ minWidth: '120px', textAlign: 'center' }}>
              {monthName(m, true)} {y}
            </b>
            <button class="iconbtn" aria-label="Next month" onClick={() => setOffset((o) => o + 1)}>
              <Icon name="chevron" />
            </button>
          </div>
        )}
      </div>
      {mode === 'typical' && <p class="muted small" style={{ marginTop: '-6px' }}>The average of the next 12 months — like the “story” totals at the bottom of your sheet, worked out from the real dates.</p>}

      <div class="cols">
        <div>
          <div class="card">
            <div class="kv" style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '16px' }}>
              <span />
              <span class="who a" style={{ minWidth: '76px', justifyContent: 'flex-end' }}>
                <span class="pdot a" />
                {L.name}
              </span>
              <span class="who b" style={{ minWidth: '76px', justifyContent: 'flex-end' }}>
                <span class="pdot b" />
                {R.name}
              </span>
            </div>
            {row('Money in', a.income, b.income)}
            {row('Payments & spending', -a.out, -b.out)}
            {row('Put aside', -a.saved, -b.saved)}
            <hr class="sep" style={{ margin: '6px 0' }} />
            {row('Left over', a.left, b.left, true)}
          </div>

          {houseTotal > 0 && (
            <div class="card">
              <div class="eyebrow" style={{ marginBottom: '8px' }}>House costs — who carries them</div>
              <div class="bar" style={{ height: '14px' }}>
                <i style={{ width: `${(house(L.id) / houseTotal) * 100}%`, background: 'var(--a)' }} />
                <i style={{ width: `${(house(R.id) / houseTotal) * 100}%`, background: 'var(--b)' }} />
              </div>
              <div class="legend" style={{ marginTop: '8px', justifyContent: 'space-between' }}>
                <span>
                  <i style={{ background: 'var(--a)' }} /> {L.name} {Math.round((house(L.id) / houseTotal) * 100)}% · {money(house(L.id))}
                </span>
                <span>
                  <i style={{ background: 'var(--b)' }} /> {R.name} {Math.round((house(R.id) / houseTotal) * 100)}% · {money(house(R.id))}
                </span>
              </div>
            </div>
          )}
        </div>

        <div class="card">
          <div class="eyebrow" style={{ marginBottom: '6px' }}>Where it goes</div>
          {groups.map((g) => {
            const va = a.byGroup[g] || 0;
            const vb = b.byGroup[g] || 0;
            return (
              <div class="vs">
                <div class="l">
                  <span class="v">{va ? money(va) : '—'}</span>
                  <span class="track">
                    <i style={{ width: `${(va / max) * 100}%`, background: 'var(--a)' }} />
                  </span>
                </div>
                <div class="mid">{g}</div>
                <div class="r">
                  <span class="track">
                    <i style={{ width: `${(vb / max) * 100}%`, background: 'var(--b)' }} />
                  </span>
                  <span class="v">{vb ? money(vb) : '—'}</span>
                </div>
              </div>
            );
          })}
          <div class="legend" style={{ marginTop: '8px', justifyContent: 'center' }}>
            <span>
              <i style={{ background: 'var(--a)' }} /> {L.name}
            </span>
            <span>
              <i style={{ background: 'var(--b)' }} /> {R.name}
            </span>
          </div>
        </div>
      </div>

      <Master state={state} today={today} nav={nav} people={[L, R]} />

      {mode === 'month' && (
        <>
          <h2 class="section" style={{ justifyContent: 'space-between' }}>
            <span>In {monthName(m, true)}</span>
            <Seg value={listFor} onChange={setListFor} options={people.map((p) => ({ v: p.id, label: <><span class={`pdot ${p.tone}`} />{p.name}</> }))} />
          </h2>
          <div class="card tight">
            {occs.map((o) => (
              <OccRow state={state} o={o} today={today} onOpen={nav.openOcc} />
            ))}
            {!occs.length && <div class="empty">Nothing this month.</div>}
          </div>
        </>
      )}
    </div>
  );
}

// ======================= every payment, per person (the master list) — Stefan 08/12/2026 =======================

/** Each payment's planned pounds per month, averaged over the next 12 months (skipped ones still count: this is the plan). */
function perMonthByItem(state: State, today: string): Record<string, number> {
  const first = monthStart(addMonths(today, 1));
  const out: Record<string, number> = {};
  for (const o of occurrences(state, first, addDays(addMonths(first, 12), -1), { includeSkipped: true })) out[o.item.id] = (out[o.item.id] || 0) + o.gbp / 12;
  return out;
}

function Master({ state, today, nav, people }: { state: State; today: string; nav: Nav; people: Person[] }) {
  const pm = perMonthByItem(state, today);
  const items = live(state.items);
  return (
    <>
      <h2 class="section">Every payment, per person</h2>
      <p class="muted small" style={{ marginTop: '-6px' }}>
        The master list. Tap a payment to change or delete it; “Add” makes a new one. For a regular payment the right-hand figure is what it costs a month (averaged over the next 12 months); a one-off shows its full amount and its date. Totals count the regular payments.
      </p>
      <div class="cols even">
        {people.map((p) => {
          const all = items.filter((i) => i.person === p.id);
          // nothing left to come (a one-off already gone out, a payment that has ended) → the folded "Done" list at the bottom
          const isDone = (i: Item) => i.schedule.kind !== 'none' && !nextOccurrence(state, i, today);
          const mine = all.filter((i) => !isDone(i));
          const done = all.filter(isDone);
          const groups = [...new Set(mine.map((i) => i.group))].sort((a, b) => groupRank(a) - groupRank(b) || a.localeCompare(b));
          // a month = the regular payments; one-offs are shown in full on their own line, never spread over 12 months
          const reg = (i: Item) => i.schedule.kind === 'monthly' || i.schedule.kind === 'weekly';
          const out = mine.filter((i) => i.kind !== 'income' && reg(i)).reduce((t, i) => t + (pm[i.id] || 0), 0);
          const inc = mine.filter((i) => i.kind === 'income' && reg(i)).reduce((t, i) => t + (pm[i.id] || 0), 0);
          return (
            <div class="master" data-person={p.id}>
              <div class="master-head">
                <span class={`who ${p.tone}`}>
                  <span class={`pdot ${p.tone}`} />
                  {p.name}
                </span>
                <span class="small muted grow">
                  {mine.length} payments · {money(inc)} in · {money(-out)} out a month
                </span>
                <button class="btn small primary" onClick={() => nav.newItem(p.id)} aria-label={`Add a payment for ${p.name}`}>
                  <Icon name="plus" /> Add
                </button>
              </div>
              {groups.map((g) => {
                const list = mine.filter((i) => i.group === g).sort((a, b) => Math.abs(pm[b.id] || 0) - Math.abs(pm[a.id] || 0) || a.name.localeCompare(b.name));
                const tot = list.filter(reg).reduce((t, i) => t + (pm[i.id] || 0), 0);
                return (
                  <div class="card tight">
                    <div class="master-grp">
                      <span>{g}</span>
                      <span class="num">{money(tot)} a month</span>
                    </div>
                    {list.map((i) => (
                      <MasterRow state={state} i={i} today={today} nav={nav} perMonth={pm[i.id] || 0} />
                    ))}
                  </div>
                );
              })}
              {!mine.length && <div class="empty">No payments yet.</div>}
              {done.length > 0 && (
                <details class="card tight master-done">
                  <summary class="master-grp" style={{ cursor: 'pointer' }}>
                    <span>Done — nothing left to pay ({done.length})</span>
                    <span>show</span>
                  </summary>
                  {done.map((i) => (
                    <MasterRow state={state} i={i} today={today} nav={nav} perMonth={0} />
                  ))}
                </details>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function MasterRow({ state, i, today, nav, perMonth }: { state: State; i: Item; today: string; nav: Nav; perMonth: number }) {
  const next = nextOccurrence(state, i, today);
  const end = scheduleEndText(i.schedule);
  const once = i.schedule.kind === 'once';
  return (
    <button class="li tap master-row" data-item={i.id} onClick={() => nav.openItem(i.id)} aria-label={`${i.name}: change or delete`}>
      <span class="grow" style={{ minWidth: '0px', textAlign: 'left' }}>
        <div class="name">{i.name}</div>
        <div class="meta">
          <span>
            {i.amount ? money(i.amount, i.currency) : '—'} · {scheduleText(i.schedule)}
          </span>
          {end && <span>· {end}</span>}
          {next ? <span>· next {nice(next.date)}{next.moved ? ` (moved from ${nice(next.orig)})` : ''}</span> : i.schedule.kind !== 'none' && <span>· no more planned</span>}
          {i.kind === 'budget' && <span class="tag">budget</span>}
          {i.kind === 'saving' && <span class="tag">saving</span>}
        </div>
      </span>
      {once ? (
        <span class="amt">
          <span class={next && next.gbp > 0 ? 'pos' : ''}>{next ? money(next.gbp, 'GBP', { plus: true }) : '—'}</span>
          <small>{next ? `once · ${nice(next.date)}` : 'once · done'}</small>
        </span>
      ) : (
        <span class="amt">
          <span class={perMonth > 0 ? 'pos' : ''}>{Math.abs(perMonth) < 0.005 ? '—' : money(perMonth, 'GBP', { plus: true })}</span>
          <small>a month</small>
        </span>
      )}
    </button>
  );
}
