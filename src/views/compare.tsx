import { useState } from 'preact/hooks';
import { addDays, addMonths, monthEnd, monthName, monthStart, nice, ymd } from '../engine/dates';
import { money } from '../engine/money';
import { isRegular, monthSummary, nextOccurrence, occurrences, scheduleText, type MonthSummary } from '../engine/plan';
import { saveItem } from '../store';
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
    const m = monthSummary(state, addMonths(first, i), { regularOnly: true });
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
  const sum = mode === 'month' ? monthSummary(state, month, { regularOnly: true }) : typical(state, today);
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
      <p class="subtitle">Who pays what in a normal month, side by side. One-offs (a big tax bill, a bonus) are left out here — they still count in your balances.</p>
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
  const [open, setOpen] = useState<Record<string, boolean>>({ __income: true });
  const toggle = (g: string) => setOpen((o) => ({ ...o, [g]: !o[g] }));
  const ids = people.map((p) => p.id);
  const all = live(state.items).filter((i) => ids.includes(i.person));
  // nothing left to come (a one-off already gone out, a payment that has ended) → the folded "Done" group at the bottom
  const isDone = (i: Item) => i.schedule.kind !== 'none' && !nextOccurrence(state, i, today);
  // a normal month = the regular payments only; one-offs and anything he left out sit in their own folded group (Stefan 14/12/2026)
  const current = all.filter((i) => !isDone(i));
  const done = all.filter(isDone);
  const regular = current.filter(isRegular);
  const leftOut = current.filter((i) => !isRegular(i));
  const income = regular.filter((i) => i.kind === 'income');
  const spend = regular.filter((i) => i.kind !== 'income');
  const groups = [...new Set(spend.map((i) => i.group))].sort((a, b) => groupRank(a) - groupRank(b) || a.localeCompare(b));
  const tot = (list: Item[], pid: string) => list.filter((i) => i.person === pid && isRegular(i)).reduce((t, i) => t + (pm[i.id] || 0), 0);
  const byAmount = (a: Item, b: Item) => Math.abs(pm[b.id] || 0) - Math.abs(pm[a.id] || 0) || a.name.localeCompare(b.name);
  const inc = ids.map((pid) => tot(income, pid));
  const out = ids.map((pid) => tot(spend, pid));
  const outAll = out.reduce((t, v) => t + v, 0);

  const head = (key: string, label: string, list: Item[], cls = '') => (
    <tr class={`cat ${cls} ${open[key] ? 'open' : ''}`} onClick={() => toggle(key)}>
      <td>
        <span class="caret">{open[key] ? '▾' : '▸'}</span> {label} <small class="muted">{list.length}</small>
      </td>
      {ids.map((pid) => {
        const v = tot(list, pid);
        return <td class={`num ${v > 0 ? 'pos' : ''}`}>{Math.abs(v) < 0.005 ? '' : money(v)}</td>;
      })}
    </tr>
  );
  const rows = (key: string, list: Item[]) =>
    open[key] &&
    [...list].sort(byAmount).map((i) => {
      const next = nextOccurrence(state, i, today);
      const once = i.schedule.kind === 'once';
      const v = once ? next?.gbp ?? 0 : pm[i.id] || 0;
      return (
        <tr class="item tap" data-item={i.id} onClick={() => nav.openItem(i.id)}>
          <td>
            <div class="name">{i.name}</div>
            <div class="meta">
              {i.amount ? money(i.amount, i.currency) : '—'} · {scheduleText(i.schedule)}
              {next && ` · next ${nice(next.date)}${next.moved ? ` (moved from ${nice(next.orig)})` : ''}`}
            </div>
            {key !== '__done' && (
              <button
                class="btn small ghost regbtn"
                data-regbtn={i.id}
                onClick={(e) => {
                  e.stopPropagation();
                  saveItem({ ...i, regular: !isRegular(i) });
                }}
              >
                {isRegular(i) ? 'Leave out' : 'Put back'}
              </button>
            )}
          </td>
          {ids.map((pid) => (
            <td class={`num ${v > 0 ? 'pos' : ''}`}>
              {pid === i.person && (Math.abs(v) < 0.005 ? '—' : money(v))}
              {pid === i.person && once && next && <small>once</small>}
            </td>
          ))}
        </tr>
      );
    });

  return (
    <>
      <h2 class="section">Every payment, per person</h2>
      <p class="muted small" style={{ marginTop: '-6px' }}>
        Like your spreadsheet: a normal month, on average over the next 12 months. Tap a section to open it, a payment to change or delete it. “Leave out” moves a payment that isn’t part of a normal month (a once-off tax bill, a bonus) out of the totals; “Put back” brings it back. Your balances and weeks don’t change.
      </p>
      <div class="card tight mtable-wrap">
        <table class="mtable">
          <thead>
            <tr>
              <th />
              {people.map((p) => (
                <th>
                  <span class={`who ${p.tone}`}>
                    <span class={`pdot ${p.tone}`} />
                    {p.name}
                  </span>
                  <button class="btn small ghost" onClick={() => nav.newItem(p.id)} aria-label={`Add a payment for ${p.name}`}>
                    <Icon name="plus" /> Add
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {head('__income', 'Money in', income, 'income')}
            {rows('__income', income)}
            {groups.map((g) => {
              const list = spend.filter((i) => i.group === g);
              return (
                <>
                  {head(g, g, list)}
                  {rows(g, list)}
                </>
              );
            })}
            {leftOut.length > 0 && head('__out', 'Left out — not a normal month', leftOut, 'done')}
            {leftOut.length > 0 && rows('__out', leftOut)}
            {done.length > 0 && head('__done', 'Done — nothing left to pay', done, 'done')}
            {done.length > 0 && rows('__done', done)}
          </tbody>
          <tfoot>
            <tr>
              <td>Money in</td>
              {inc.map((v) => <td class="num pos">{money(v)}</td>)}
            </tr>
            <tr>
              <td>Going out</td>
              {out.map((v) => <td class="num">{money(v)}</td>)}
            </tr>
            <tr class="left">
              <td>Left over</td>
              {ids.map((_, k) => {
                const v = inc[k] + out[k];
                return <td class={`num ${v < 0 ? 'neg' : ''}`}>{money(v)}</td>;
              })}
            </tr>
            <tr class="share">
              <td>Share of the costs</td>
              {out.map((v) => <td class="num">{outAll ? `${Math.round((v / outAll) * 100)}%` : '—'}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
