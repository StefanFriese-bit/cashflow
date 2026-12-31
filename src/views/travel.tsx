// Travel & Visas — days away against each limit, the trip log, a what-if check, visa facts, costs and papers.
// Kept apart from the cash flow: nothing here changes a balance, a payment or a goal.
import type { ComponentChildren } from 'preact';
import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import type { Nav } from '../app';
import { addDays, diffDays, short } from '../engine/dates';
import { money } from '../engine/money';
import {
  awayDays, countedDays, dayRules, earliestExpiry, gaps, lineCost, nextStep, noTravelClash, overlaps, placeDays, placeMatches, saveMonths, stepCost,
  tallies, tally, travelSteps, travellers, tripProblem, trips, whatIf, yearPeriod, type Level, type Tally,
} from '../engine/travel';
import type { CostLine, DayRule, State, TravelNote, TravelStep, Traveller, Trip } from '../engine/types';
import { live } from '../engine/types';
import { deleteTravel, newId, saveTravel } from '../store';
import { Banner, Field, Icon, MoneyInput, Seg, Sheet, Switch } from '../ui';

type Section = 'days' | 'trips' | 'whatif' | 'visas' | 'papers';
const SECTIONS: { v: Section; label: string }[] = [
  { v: 'days', label: 'Days' },
  { v: 'trips', label: 'Trips' },
  { v: 'whatif', label: 'What if' },
  { v: 'visas', label: 'Visas' },
  { v: 'papers', label: 'Papers' },
];
type Open = { trip?: Trip; person?: Traveller; rule?: DayRule; step?: TravelStep; note?: TravelNote };

const val = (e: Event) => (e.target as HTMLInputElement).value;
const dayCount = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const tone: Record<Level, string> = { good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)' };

function blankTrip(state: State): Trip {
  const first = travellers(state)[0];
  return { id: newId('trip'), place: '', left: '', back: '', who: first ? { [first.id]: true } : {}, status: 'planned', u: 0 };
}

export function Travel({ state, today, nav, section }: { state: State; today: string; nav: Nav; section?: string }) {
  const at = (SECTIONS.some((s) => s.v === section) ? section : 'days') as Section;
  const [open, setOpen] = useState<Open>({});
  const close = () => setOpen({});
  const next = nextStep(state, today);
  const missing = gaps(state);
  const openFacts = missing.length + live(state.travelNotes).filter((n) => n.kind === 'check' && !n.done).length;

  return (
    <div>
      <h1 class="title">Travel &amp; Visas</h1>
      <p class="subtitle">
        {next ? (
          <>
            Next: <b>{next.title}</b>, {next.whenText || short(next.when!)} · {next.whenText ? 'about ' : ''}
            {diffDays(next.when!, today)} days away
          </>
        ) : (
          'Days away, trips, visas and papers.'
        )}
      </p>
      <div class="travel-seg">
        <Seg<Section> full value={at} options={SECTIONS} onChange={(s) => nav.go('travel', s === 'days' ? undefined : { s })} />
      </div>

      {at === 'days' && <Days state={state} today={today} setOpen={setOpen} />}
      {at === 'trips' && <Trips state={state} today={today} setOpen={setOpen} />}
      {at === 'whatif' && <WhatIf state={state} today={today} done={() => nav.go('travel', { s: 'trips' })} />}
      {at === 'visas' && <Visas state={state} today={today} setOpen={setOpen} />}
      {at === 'papers' && <Papers state={state} missing={missing} setOpen={setOpen} />}

      {at === 'days' && openFacts > 0 && (
        <button class="days-missing" onClick={() => nav.go('travel', { s: 'papers' })}>
          {openFacts} {openFacts === 1 ? 'fact' : 'facts'} still to confirm ›
        </button>
      )}

      {open.trip && <TripEditor key={open.trip.id} state={state} trip={open.trip} onClose={close} />}
      {open.person && <PersonEditor person={open.person} onClose={close} />}
      {open.rule && <RuleEditor state={state} rule={open.rule} onClose={close} />}
      {open.step && <StepEditor step={open.step} onClose={close} />}
      {open.note && <NoteEditor note={open.note} onClose={close} />}
    </div>
  );
}

// ---------------- days ----------------

/** Only what breaks a limit or a period; the rest of the detail sits under "How it is counted". */
function flag(t: Tally): string | null {
  const f = t.first;
  const d = short(t.period.from);
  if (t.known && t.left < 0) return `${t.person.name} is ${dayCount(-t.left)} over the limit for the period to ${short(t.period.to)}.`;
  if (f.is === 'away') return `${t.person.name} was outside the UK on ${d}, the first day of the period. The target date would have to be ${short(f.earliest)} or later.`;
  if (f.is === 'notyet') return `${t.person.name} had not arrived by ${d}, the first day of the period. The target date would have to be ${short(f.earliest)} or later.`;
  return null;
}

type Band = { key: string; title: string; from: string; to: string; approx?: boolean; why?: string; rows: Tally[] };

const span = (a: string, b: string) => `${short(a, a.slice(0, 4) !== b.slice(0, 4))} – ${short(b)}`;

/** The trips behind one row: where, when, and how many days of each count in that period. */
function RowTrips({ state, t, setOpen }: { state: State; t: Tally; setOpen: (o: Open) => void }) {
  const mine = trips(state).filter((x) => x.who[t.person.id] && placeMatches(t.rule, x) && x.left <= t.period.to && x.back >= t.period.from);
  return (
    <div class="row-trips">
      {mine.map((x) => {
        const there = placeDays(x);
        const n = countedDays(t.rule, x).filter((d) => d >= t.period.from && d <= t.period.to).length;
        return (
          <button class="row-trip" key={x.id} data-row-trip={x.id} onClick={() => setOpen({ trip: x })}>
            <span class="grow">
              <b>{x.place}</b> {x.status === 'planned' && <span class="tag">Planned</span>}
              {x.status === 'confirm' && <span class="tag warn">Dates to confirm</span>}
              <span class="line">
                Away {span(x.left, x.back)}
              </span>
              {there.sure ? (
                <span class="line">
                  There {span(x.arrived!, x.leftPlace!)}, {dayCount(there.days.length)}
                </span>
              ) : (
                x.placeDays !== undefined && <span class="line">There {dayCount(x.placeDays)}, exact dates not entered</span>
              )}
              {x.workdays !== undefined && <span class="line">{dayCount(x.workdays)} worked</span>}
            </span>
            <span class="n">
              {n}
              <small>{n === 1 ? 'day' : 'days'}</small>
            </span>
          </button>
        );
      })}
      {!mine.length && <p class="muted small">{t.known ? 'No trips in this period.' : 'No trips entered yet.'}</p>}
      <button class="btn small" onClick={() => setOpen({ trip: { ...blankTrip(state), who: { [t.person.id]: true } } })}>
        <Icon name="plus" /> Add a trip
      </button>
    </div>
  );
}

function DaysTable({ state, title, name, bands, today, setOpen }: { state: State; title: string; name: string; bands: Band[]; today: string; setOpen: (o: Open) => void }) {
  const [shown, setShown] = useState('');
  return (
    <section data-table={name}>
      <h2 class="section">{title}</h2>
      <div class="card tight days-card">
        <table class="days">
          <thead>
            <tr>
              <th scope="col">Days</th>
              <th scope="col">Allowed</th>
              <th scope="col">Used</th>
              <th scope="col">Planned</th>
              <th scope="col">Left</th>
            </tr>
          </thead>
          {bands.map((b) => (
            <tbody key={b.key} data-band={b.key}>
              <tr class="band">
                <th colSpan={5} scope="rowgroup">
                  <b>{b.title}</b> {short(b.from)} – {b.approx ? 'about ' : ''}
                  {short(b.to)}
                  {b.why && <small>{b.why}</small>}
                </th>
              </tr>
              {b.rows.map((t) => {
                const last = t.period.from !== b.from;
                const key = `${b.key}|${t.person.id}|${t.limit}`;
                const on = shown === key;
                return (
                  <Fragment key={key}>
                  <tr data-person={last ? undefined : t.person.id}>
                    <th scope="row">
                      <button class="who" aria-expanded={on} onClick={() => setShown(on ? '' : key)}>
                        <Icon name="chevron" />
                        <span>
                          {t.person.name}
                          {last && <small>last {t.period.label === '1 year' ? '12 months' : t.period.label}</small>}
                        </span>
                      </button>
                    </th>
                    <td>{t.limit}</td>
                    {t.known || t.period.from > today ? (
                      <>
                        <td>{t.used}</td>
                        <td>{t.planned}</td>
                        <td class="left" style={{ color: tone[t.level] }}>
                          {t.left}
                        </td>
                      </>
                    ) : (
                      <td colSpan={3} class="ask">
                        <button onClick={() => setOpen({ person: t.person })} aria-label={`Confirm trips for ${t.person.name}`}>
                          Trips to confirm
                        </button>
                      </td>
                    )}
                  </tr>
                  {on && (
                    <tr class="open">
                      <td colSpan={5}>
                        <RowTrips state={state} t={t} setOpen={setOpen} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

function Days({ state, today, setOpen }: { state: State; today: string; setOpen: (o: Open) => void }) {
  const all = tallies(state, today);
  const rules = dayRules(state);
  if (!rules.length) return <div class="card empty">No day limits here yet.</div>;
  const shown = (t: Tally) => !t.person.noVisa; // someone without a visa has no allowance of their own

  // one table for the limits that end on a target date: this period, then the next
  const away: Band[] = rules
    .filter((r) => r.kind === 'before' && r.target && r.target >= today)
    .map((r) => {
      const rows = all.filter((t) => t.rule.id === r.id && shown(t));
      const from = rows.reduce((m, t) => (t.period.from < m ? t.period.from : m), r.target!);
      return { key: r.id, title: from <= today ? 'This period' : 'Next period', from, to: r.target!, approx: r.approx, why: r.name, rows: rows.sort((a, b) => (a.period.from < b.period.from ? -1 : a.period.from > b.period.from ? 1 : 0)) };
    })
    .filter((b) => b.rows.length)
    .sort((a, b) => (a.from < b.from ? -1 : 1));
  // and one for each yearly limit: this year, then the next
  const yearly = rules
    .filter((r) => r.kind === 'yearly')
    .map((r) => {
      const now = yearPeriod(r, today);
      const bands: Band[] = [now, yearPeriod(r, addDays(now.to, 1))].map((p, i) => ({
        key: p.from,
        title: i ? 'Next year' : 'This year',
        from: p.from,
        to: p.to,
        rows: travellers(state).filter((x) => r.people.includes(x.id) && !x.noVisa).map((x) => tally(r, p, r.limits[0], x, trips(state), today)),
      }));
      return { rule: r, bands: bands.filter((b) => b.rows.length) };
    })
    .filter((y) => y.bands.length);
  const flags = [...new Set(all.filter((t) => t.period.to >= today).map(flag).filter((x): x is string => !!x))];

  return (
    <div>
      {away.length > 0 && <DaysTable state={state} title="Days outside the UK" name="away" bands={away} today={today} setOpen={setOpen} />}
      {yearly.map((y) => (
        <DaysTable key={y.rule.id} state={state} title={y.rule.name} name={y.rule.id} bands={y.bands} today={today} setOpen={setOpen} />
      ))}
      {flags.map((f) => (
        <div class="t-flag bad">{f}</div>
      ))}
      <details class="days-how">
        <summary>How it is counted</summary>
        {rules.map((r) => (
          <div class="how-rule">
            <div class="t-top">
              <b>{r.name}</b>
              <button class="btn small ghost" onClick={() => setOpen({ rule: r })} aria-label={`Change ${r.name}`}>
                <Icon name="edit" /> Change
              </button>
            </div>
            {r.note && <p class="muted small">{r.note}</p>}
            {all
              .filter((t) => t.rule.id === r.id && shown(t) && t.known && t.cautious !== null && t.cautious !== t.total && t.period.to >= today)
              .map((t) => (
                <p class="muted small">
                  {t.person.name}, {t.period.label}, with both travel days counted too: {t.cautious} used and planned, {t.cautiousLeft! < 0 ? `${-t.cautiousLeft!} over` : `${t.cautiousLeft} left`}.
                </p>
              ))}
          </div>
        ))}
      </details>
    </div>
  );
}

function FirstDayLine({ t }: { t: Tally }) {
  const f = t.first;
  const d = short(t.period.from);
  if (f.is === 'away')
    return <div class="t-flag bad">Outside the UK on {d}, the first day of this period. The target date would have to be {short(f.earliest)} or later.</div>;
  if (f.is === 'notyet') return <div class="t-flag bad">Had not arrived by {d}, the first day of this period. The target date would have to be {short(f.earliest)} or later.</div>;
  if (f.is === 'travel') return <div class="t-flag warn">Travelled on {d}, the first day of this period: keep the ticket as proof of being in the UK that day.</div>;
  if (f.is === 'unknown') return <div class="t-flag warn">Must have been in the UK on {d}: arrival date still to confirm.</div>;
  if (f.is === 'future') return <div class="t-flag">Must be in the UK on {d}, the first day of this period.</div>;
  return null;
}

// ---------------- trips ----------------

function TripRow({ state, t, today, onOpen }: { state: State; t: Trip; today: string; onOpen: () => void }) {
  const went = travellers(state).filter((p) => t.who[p.id]);
  const open = travellers(state).filter((p) => t.who[p.id] === undefined);
  const local = dayRules(state).filter((r) => r.count === 'part' && placeMatches(r, t)).length > 0;
  const there = placeDays(t);
  return (
    <button class="li tap" data-trip={t.id} onClick={onOpen}>
      <span class="grow">
        <div class="name">{t.place}</div>
        <div class="meta">
          {short(t.left)} – {short(t.back)}
        </div>
        <div class="meta">
          {went.map((p) => p.name).join(', ')}
        </div>
        {open.length > 0 && <div class="meta muted">Not confirmed: {open.map((p) => p.name).join(', ')}</div>}
        {t.note && <div class="meta muted">{t.note}</div>}
        {t.status === 'planned' && t.back < today && <span class="tag warn">Dates have passed: did it happen?</span>}
        {t.status === 'confirm' && <span class="tag warn">Dates to confirm</span>}
      </span>
      <span class="amt num">
        {awayDays(t).length}
        <small>whole days</small>
        {local && <small>{there.days.length} there{there.sure ? '' : ' (dates open)'}</small>}
        {t.workdays !== undefined && <small>{t.workdays} worked</small>}
      </span>
    </button>
  );
}

function Trips({ state, today, setOpen }: { state: State; today: string; setOpen: (o: Open) => void }) {
  const all = trips(state);
  const planned = all.filter((t) => t.status === 'planned');
  const done = all.filter((t) => t.status !== 'planned').reverse();
  const row = (t: Trip) => <TripRow key={t.id} state={state} t={t} today={today} onOpen={() => setOpen({ trip: t })} />;
  return (
    <div>
      <button class="btn primary block" style={{ marginTop: '14px' }} onClick={() => setOpen({ trip: blankTrip(state) })}>
        <Icon name="plus" /> Add a trip
      </button>
      <h2 class="section">
        Planned <small>not used yet</small>
      </h2>
      <div class="card tight planned-trips">{planned.length ? planned.map(row) : <div class="empty">No trips planned.</div>}</div>
      <h2 class="section">
        Done <small>newest first</small>
      </h2>
      <div class="card tight">{done.length ? done.map(row) : <div class="empty">No past trips entered.</div>}</div>
    </div>
  );
}

function DateField({ label, value, onValue, hint }: { label: string; value?: string; onValue: (v: string | undefined) => void; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <input class="input" type="date" value={value || ''} onInput={(e) => onValue(val(e) || undefined)} />
    </Field>
  );
}

function TripFields({ state, t, set }: { state: State; t: Trip; set: (p: Partial<Trip>) => void }) {
  const known = [...new Set([...dayRules(state).flatMap((r) => r.places?.slice(0, 1) || []), ...trips(state).map((x) => x.place)])];
  const pick = (d: string | undefined, key: 'arrived' | 'leftPlace') => set({ [key]: d, ...(d ? { placeDays: undefined } : {}) });
  const local = t.place ? dayRules(state).filter((r) => r.places?.length && placeMatches(r, t)) : [];
  return (
    <>
      <Field label="Destination (country)" hint={local.length ? `Counts for: ${local.map((r) => r.name).join(', ')}` : undefined}>
        <input class="input" list="travel-places" value={t.place} onInput={(e) => set({ place: val(e) })} />
        <datalist id="travel-places">
          {known.map((k) => (
            <option value={k} />
          ))}
        </datalist>
      </Field>
      <div class="grid2">
        <DateField label="Left the UK" value={t.left} onValue={(v) => set({ left: v || '' })} />
        <DateField label="Back in the UK" value={t.back} onValue={(v) => set({ back: v || '' })} />
        <DateField label="Arrived there" value={t.arrived} onValue={(v) => pick(v, 'arrived')} />
        <DateField label="Left there" value={t.leftPlace} onValue={(v) => pick(v, 'leftPlace')} />
      </div>
      {local.length > 0 && !(t.arrived && t.leftPlace) && (
        <Banner kind="warn" icon="alert">
          The dates there are blank, so {t.placeDays !== undefined ? `the ${dayCount(t.placeDays)} typed earlier are used` : 'every day of the trip is counted'}. An overnight flight usually means arriving a day later.
        </Banner>
      )}
    </>
  );
}

function WhoField({ state, t, set }: { state: State; t: Trip; set: (p: Partial<Trip>) => void }) {
  return (
    <Field group label="Who travelled">
      {travellers(state).map((p) => (
        <div class="t-who">
          <span>{p.name}</span>
          <Seg<'y' | 'n' | '?'>
            value={t.who[p.id] === undefined ? '?' : t.who[p.id] ? 'y' : 'n'}
            options={[
              { v: 'y', label: 'Yes' },
              { v: 'n', label: 'No' },
              { v: '?', label: 'Not sure' },
            ]}
            onChange={(v) => {
              const who = { ...t.who };
              if (v === '?') delete who[p.id];
              else who[p.id] = v === 'y';
              set({ who });
            }}
          />
        </div>
      ))}
    </Field>
  );
}

function Clashes({ state, t }: { state: State; t: Trip }) {
  if (!t.left || !t.back) return null;
  const same = overlaps(state, t);
  const stop = noTravelClash(state, t);
  return (
    <>
      {same.length > 0 && (
        <Banner kind="warn" icon="alert">
          Same days as {same.map((o) => `${o.place} (${short(o.left)} – ${short(o.back)})`).join(', ')}. Days are counted once.
        </Banner>
      )}
      {stop.map((s) => (
        <Banner kind="bad" icon="alert">
          <b>May fall while “{s.title}” is pending</b> ({short(s.noTravelFrom!)} – {short(s.noTravelTo!)}). Check before booking.
        </Banner>
      ))}
    </>
  );
}

function TripEditor({ state, trip, onClose }: { state: State; trip: Trip; onClose: () => void }) {
  const [t, setT] = useState<Trip>(trip);
  const set = (p: Partial<Trip>) => setT((cur) => ({ ...cur, ...p }));
  const problem = tripProblem(t);
  const exists = !!state.trips[trip.id];
  return (
    <Sheet title={exists ? 'Trip' : 'New trip'} onClose={onClose}>
      <Field group label="Status">
        <Seg<Trip['status']>
          full
          value={t.status}
          options={[
            { v: 'planned', label: 'Planned' },
            { v: 'done', label: 'Done' },
            { v: 'confirm', label: 'To confirm' },
          ]}
          onChange={(status) => set({ status })}
        />
      </Field>
      <TripFields state={state} t={t} set={set} />
      <WhoField state={state} t={t} set={set} />
      <Field label="Workdays">
        <input class="input" inputMode="numeric" value={t.workdays ?? ''} onInput={(e) => set({ workdays: /^\d+$/.test(val(e)) ? Number(val(e)) : undefined })} />
      </Field>
      <Field label="Notes">
        <textarea class="input" rows={2} value={t.note || ''} onInput={(e) => set({ note: val(e) || undefined })} />
      </Field>
      <Clashes state={state} t={t} />
      {problem && (t.left || t.back || t.place) && <p class="small neg">{problem}</p>}
      <button
        class="btn primary block"
        disabled={!!problem}
        onClick={() => {
          saveTravel('trips', { ...t, place: t.place.trim() });
          onClose();
        }}
      >
        Save
      </button>
      {exists && (
        <button
          class="btn ghost block"
          style={{ marginTop: '8px', color: 'var(--bad)' }}
          onClick={() => {
            if (confirm('Delete this trip? The day counts change with it.')) {
              deleteTravel('trips', t.id);
              onClose();
            }
          }}
        >
          Delete this trip
        </button>
      )}
    </Sheet>
  );
}

// ---------------- what if ----------------

function WhatIf({ state, today, done }: { state: State; today: string; done: () => void }) {
  const [t, setT] = useState<Trip>(() => blankTrip(state));
  const set = (p: Partial<Trip>) => setT((cur) => ({ ...cur, ...p }));
  const problem = tripProblem(t);
  const rows = problem ? [] : whatIf(state, today, t);
  const over = rows.filter((r) => r.after.left < 0 || r.after.first.is === 'away');
  const nearly = rows.filter((r) => r.after.left >= 0 && (r.after.level !== 'good' || (r.after.cautiousLeft ?? 0) < 0));
  return (
    <div class="cols">
      <div>
        <h2 class="section">
          A possible trip <small>nothing is saved</small>
        </h2>
        <div class="card">
          <TripFields state={state} t={t} set={set} />
          <Field group label="Who would travel">
            <div class="chips" style={{ flexWrap: 'wrap' }}>
              {travellers(state).map((p) => (
                <button type="button" class={`chip ${t.who[p.id] ? 'on' : ''}`} aria-pressed={!!t.who[p.id]} onClick={() => set({ who: { ...t.who, [p.id]: !t.who[p.id] } })}>
                  {p.name}
                </button>
              ))}
            </div>
          </Field>
        </div>
      </div>
      <div>
        <h2 class="section">What it does</h2>
        {problem ? (
          <div class="card empty">{t.left && t.back ? problem : 'Enter the destination and dates to see the effect on every limit.'}</div>
        ) : (
          <>
            <Clashes state={state} t={t} />
            {over.length ? (
              <Banner kind="bad" icon="alert">
                <b>This trip breaks a limit.</b> See the lines in red.
              </Banner>
            ) : nearly.length ? (
              <Banner kind="warn" icon="alert">
                <b>Within the limits, but close.</b>
              </Banner>
            ) : (
              <Banner kind="info" icon="check">
                <b>Within every limit</b>, on the trips entered so far.
              </Banner>
            )}
            <div class="card tight">
              {rows.map(({ before, after, adds }) => (
                <div class="li" data-whatif={`${after.rule.id}|${after.period.from}|${after.person.id}`}>
                  <span class="grow">
                    <div class="name">{after.rule.name}</div>
                    <div class="meta">
                      {after.person.name} · {after.rule.kind === 'before' ? `${after.period.label} to ${short(after.period.to)}` : after.period.label} · adds {dayCount(adds)}
                    </div>
                    {after.cautiousLeft !== null && <div class="meta muted">Cautious count: {after.cautiousLeft < 0 ? `${-after.cautiousLeft} over` : `${after.cautiousLeft} left`}</div>}
                    {!after.person.tripsConfirmed && <div class="meta" style={{ color: 'var(--warn)' }}>{after.person.name}’s other trips are not confirmed</div>}
                    <FirstDayLine t={after} />
                  </span>
                  <span class="amt num" style={{ color: tone[after.level] }}>
                    {after.left < 0 ? `${-after.left} over` : `${after.left} left`}
                    <small>{!before?.known && before ? 'first trip entered' : `was ${before ? before.left : after.limit}`}</small>
                  </span>
                </div>
              ))}
              {!rows.length && <div class="empty">These dates fall in none of the periods checked.</div>}
            </div>
            <button
              class="btn primary block"
              onClick={() => {
                saveTravel('trips', { ...t, place: t.place.trim(), who: Object.fromEntries(Object.entries(t.who).filter(([, v]) => v)), status: 'planned' });
                done();
              }}
            >
              Save as a planned trip
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------- visas, timeline, costs ----------------

const blank = (hint?: string) => (
  <span class="t-blank">
    To confirm
    {hint && <small>{hint}</small>}
  </span>
);

function KV({ k, children }: { k: string; children: ComponentChildren }) {
  return (
    <div class="kv">
      <span>{k}</span>
      <b style={{ textAlign: 'right' }}>{children}</b>
    </div>
  );
}

function Visas({ state, today, setOpen }: { state: State; today: string; setOpen: (o: Open) => void }) {
  const steps = travelSteps(state);
  const exp = earliestExpiry(state);
  const open = travellers(state).filter((p) => !p.noVisa && !p.visaExpiry).length;
  return (
    <div>
      {exp && (
        <Banner kind={diffDays(exp.date, today) < 90 ? 'bad' : 'warn'} icon="alert">
          <b>
            Earliest visa expiry entered: {short(exp.date)} ({exp.person.name}), {diffDays(exp.date, today)} days.
          </b>
          {open > 0 && ` ${open} still blank.`}
        </Banner>
      )}
      <h2 class="section">Each person</h2>
      <div class="t-people">
        {travellers(state).map((p) => (
          <div class="card" data-visa={p.id}>
            <div class="t-top">
              <b style={{ fontSize: '17px' }}>{p.name}</b>
              <button class="btn small ghost" onClick={() => setOpen({ person: p })} aria-label={`Change ${p.name}`}>
                <Icon name="edit" /> Change
              </button>
            </div>
            {p.position && <div class="small muted">{p.position}</div>}
            {!p.noVisa && (
              <>
                <KV k="Visa">{p.visaType || blank()}</KV>
                <KV k="Starts">{p.visaStart ? short(p.visaStart) : blank()}</KV>
                <KV k="Runs out">{p.visaExpiry ? short(p.visaExpiry) : blank()}</KV>
                {(!p.visaStart || !p.visaExpiry) && p.visaHint && <div class="small muted">{p.visaHint}</div>}
              </>
            )}
            <KV k="Arrived">{p.arrival ? short(p.arrival) : blank(p.arrivalHint)}</KV>
            {p.next && (
              <div class="t-next">
                <span class="eyebrow">Next</span> {p.next}
              </div>
            )}
          </div>
        ))}
      </div>

      <h2 class="section">
        Timeline and costs
        <button
          class="btn small ghost"
          style={{ marginLeft: 'auto' }}
          onClick={() => setOpen({ step: { id: newId('step'), title: '', order: Math.max(0, ...steps.map((s) => s.order)) + 1, u: 0 } })}
        >
          <Icon name="plus" /> Step
        </button>
      </h2>
      {steps.map((s) => {
        const months = saveMonths(s);
        return (
          <div class={`card ${s.done ? 't-done' : ''}`} data-step={s.id}>
            <div class="t-top">
              <span>
                <div class="eyebrow">{s.whenText || (s.when ? short(s.when) : 'No date')}</div>
                <b style={{ fontSize: '17px' }}>{s.title}</b>
              </span>
              <button class="btn small ghost" onClick={() => setOpen({ step: s })} aria-label={`Change ${s.title}`}>
                <Icon name="edit" /> Change
              </button>
            </div>
            {s.done ? (
              <span class="tag good">Done</span>
            ) : (
              s.when && s.when >= today && <span class="tag">{s.whenText ? 'About ' : ''}{diffDays(s.when, today)} days to go</span>
            )}
            {!!s.lines?.length && (
              <div style={{ marginTop: '8px' }}>
                {s.lines.map((l) => (
                  <div class="kv">
                    <span>
                      {l.label}
                      {!!l.yearly && (
                        <small class="muted" style={{ display: 'block' }}>
                          {money(l.fee, 'GBP')} + health surcharge {money(l.yearly * (l.years || 0), 'GBP', { exact: true })} ({money(l.yearly)} × {l.years} years)
                        </small>
                      )}
                    </span>
                    <b class="num">{money(lineCost(l), 'GBP', { exact: true })}</b>
                  </div>
                ))}
                {s.lines.length > 1 && (
                  <div class="kv t-total">
                    <span>Total</span>
                    <b class="num">{money(stepCost(s), 'GBP', { exact: true })}</b>
                  </div>
                )}
              </div>
            )}
            {!!s.budget && (
              <div class="small" style={{ marginTop: '6px' }}>
                Budget, allowing for fee rises (an estimate): <b>{money(s.budget)}</b>
                {months > 0 && ` · about ${money(s.budget / months)} a month over ${months} months from ${short(s.saveFrom!)}`}
              </div>
            )}
            {s.noTravelFrom && s.noTravelTo && !s.done && (
              <div class="t-flag warn">
                Trips between {short(s.noTravelFrom)} and {short(s.noTravelTo)} are flagged, as this may be pending then.
              </div>
            )}
            {s.points && (
              <ul class="t-points">
                {s.points.split('\n').filter(Boolean).map((p) => (
                  <li>{p}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------- papers ----------------

function Papers({ state, missing, setOpen }: { state: State; missing: ReturnType<typeof gaps>; setOpen: (o: Open) => void }) {
  const notes = (k: TravelNote['kind']) => live(state.travelNotes).filter((n) => n.kind === k).sort((a, b) => a.order - b.order);
  const docs = notes('doc');
  const checks = notes('check');
  const sources = notes('source');
  const tick = (n: TravelNote) => saveTravel('travelNotes', { ...n, done: !n.done || undefined });
  const checked = sources.map((s) => s.date || '').sort()[0];
  const openChecks = missing.length + checks.filter((c) => !c.done).length;
  const line = (n: TravelNote) => (
    <div class={`li ${n.done ? 'done' : ''}`} data-note={n.id}>
      <button class={`tick ${n.done ? 'on' : ''}`} role="checkbox" aria-checked={!!n.done} aria-label={n.text} onClick={() => tick(n)}>
        {n.done && <Icon name="check" />}
      </button>
      <button class="grow t-plain" onClick={() => setOpen({ note: n })}>
        <div class="name" style={{ whiteSpace: 'normal' }}>{n.text}</div>
        <div class="meta">{n.where || (n.kind === 'doc' ? 'Where is it kept? Tap to add' : '')}</div>
      </button>
    </div>
  );
  return (
    <div>
      <h2 class="section">
        Still to confirm <small>{openChecks} open</small>
      </h2>
      <div class="card tight">
        {missing.map((g) => (
          <button class="li tap" data-gap={g.id} onClick={() => setOpen(g.open.trip ? { trip: state.trips[g.open.trip] } : { person: state.travellers[g.open.person!] })}>
            <span class="grow">
              <div class="name" style={{ whiteSpace: 'normal' }}>{g.text}</div>
              {g.hint && <div class="meta">{g.hint}</div>}
            </span>
            <Icon name="chevron" class="muted" />
          </button>
        ))}
        {checks.map(line)}
        {!missing.length && !checks.length && <div class="empty">Nothing left to confirm.</div>}
      </div>

      <h2 class="section">
        Documents <small>{docs.filter((d) => d.done).length} of {docs.length} found</small>
        <button class="btn small ghost" style={{ marginLeft: 'auto' }} onClick={() => setOpen({ note: { id: newId('doc'), kind: 'doc', text: '', order: docs.length + 1, u: 0 } })}>
          <Icon name="plus" /> Document
        </button>
      </h2>
      <div class="card tight">{docs.length ? docs.map(line) : <div class="empty">No documents listed.</div>}</div>

      {sources.length > 0 && (
        <>
          <h2 class="section">
            Rules and fees <small>{checked ? `last checked ${short(checked)}` : 'not checked yet'}</small>
          </h2>
          <div class="card tight">
            {sources.map((s) => (
              <div class="li">
                <span class="grow">
                  <a class="name" href={s.url} target="_blank" rel="noreferrer">{s.text}</a>
                  <div class="meta">{s.date ? `Checked ${short(s.date)}` : 'Not checked yet'}</div>
                </span>
                <button class="btn small" onClick={() => setOpen({ note: s })}>
                  Change
                </button>
              </div>
            ))}
          </div>
          <p class="muted small">Check these again before any application. This is information, not legal or tax advice.</p>
        </>
      )}
    </div>
  );
}

// ---------------- editors ----------------

function PersonEditor({ person, onClose }: { person: Traveller; onClose: () => void }) {
  const [p, setP] = useState<Traveller>(person);
  const set = (x: Partial<Traveller>) => setP((cur) => ({ ...cur, ...x }));
  const wrong = !!p.visaStart && !!p.visaExpiry && p.visaExpiry < p.visaStart;
  return (
    <Sheet title={person.name} onClose={onClose}>
      <Field label="Name">
        <input class="input" value={p.name} onInput={(e) => set({ name: val(e) })} />
      </Field>
      <DateField label="Date of arrival" value={p.arrival} onValue={(arrival) => set({ arrival })} hint={p.arrival ? undefined : p.arrivalHint} />
      <Switch label="Every trip is in the log" sub="Switch on once you have checked. Until then the page says so beside the figures." checked={!!p.tripsConfirmed} onChange={(v) => set({ tripsConfirmed: v || undefined })} />
      {!p.noVisa && (
        <>
          <Field label="Visa">
            <input class="input" value={p.visaType || ''} onInput={(e) => set({ visaType: val(e) || undefined })} />
          </Field>
          <div class="grid2">
            <DateField label="Starts" value={p.visaStart} onValue={(visaStart) => set({ visaStart })} />
            <DateField label="Runs out" value={p.visaExpiry} onValue={(visaExpiry) => set({ visaExpiry })} />
          </div>
          {p.visaHint && <p class="muted small">{p.visaHint}</p>}
          {wrong && <p class="small neg">The visa runs out before it starts.</p>}
        </>
      )}
      <Field label="Where they stand">
        <textarea class="input" rows={2} value={p.position || ''} onInput={(e) => set({ position: val(e) || undefined })} />
      </Field>
      <Field label="Next action">
        <textarea class="input" rows={2} value={p.next || ''} onInput={(e) => set({ next: val(e) || undefined })} />
      </Field>
      <button
        class="btn primary block"
        disabled={!p.name.trim() || wrong}
        onClick={() => {
          saveTravel('travellers', p);
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

function RuleEditor({ state, rule, onClose }: { state: State; rule: DayRule; onClose: () => void }) {
  const [r, setR] = useState<DayRule>(rule);
  const set = (x: Partial<DayRule>) => setR((cur) => ({ ...cur, ...x }));
  const ok = r.limits.every((l) => l.limit > 0) && (r.kind === 'yearly' || !!r.target) && r.people.length > 0;
  return (
    <Sheet title={rule.name} onClose={onClose}>
      {r.kind === 'before' && (
        <>
          <DateField label="Target date" value={r.target} onValue={(target) => set({ target })} hint="The period is worked out back from this day." />
          <Switch label="This date is a guess" checked={!!r.approx} onChange={(v) => set({ approx: v || undefined })} />
        </>
      )}
      {r.limits.map((l, i) => (
        <Field label={`Most days in ${r.kind === 'yearly' ? 'a year' : `${l.months} months`}`}>
          <input
            class="input"
            inputMode="numeric"
            value={l.limit || ''}
            onInput={(e) => set({ limits: r.limits.map((x, j) => (j === i ? { ...x, limit: /^\d+$/.test(val(e)) ? Number(val(e)) : 0 } : x)) })}
          />
        </Field>
      ))}
      <Field group label="Applies to">
        <div class="chips" style={{ flexWrap: 'wrap' }}>
          {travellers(state).map((p) => {
            const on = r.people.includes(p.id);
            return (
              <button type="button" class={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set({ people: on ? r.people.filter((x) => x !== p.id) : [...r.people, p.id] })}>
                {p.name}
              </button>
            );
          })}
        </div>
      </Field>
      <Field label="Notes">
        <textarea class="input" rows={4} value={r.note || ''} onInput={(e) => set({ note: val(e) || undefined })} />
      </Field>
      <button
        class="btn primary block"
        disabled={!ok}
        onClick={() => {
          saveTravel('dayRules', r);
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

function StepEditor({ step, onClose }: { step: TravelStep; onClose: () => void }) {
  const [s, setS] = useState<TravelStep>(step);
  const set = (x: Partial<TravelStep>) => setS((cur) => ({ ...cur, ...x }));
  const lines = s.lines || [];
  const line = (i: number, x: Partial<CostLine>) => set({ lines: lines.map((l, j) => (j === i ? { ...l, ...x } : l)) });
  const range = !s.noTravelFrom === !s.noTravelTo && (!s.noTravelFrom || s.noTravelFrom <= s.noTravelTo!);
  return (
    <Sheet title={step.title || 'New step'} onClose={onClose}>
      <Field label="What">
        <input class="input" value={s.title} onInput={(e) => set({ title: val(e) })} />
      </Field>
      <Switch label="Done" checked={!!s.done} onChange={(v) => set({ done: v || undefined })} />
      <DateField label="Date, for the countdown" value={s.when} onValue={(when) => set({ when })} />
      <Field label="Date in words" hint="Shown instead of the exact date. Leave blank once the date is certain.">
        <input class="input" value={s.whenText || ''} onInput={(e) => set({ whenText: val(e) || undefined })} />
      </Field>
      {lines.map((l, i) => (
        <div class="card flat" style={{ padding: '12px' }}>
          <Field label="Cost for">
            <input class="input" value={l.label} onInput={(e) => line(i, { label: val(e) })} />
          </Field>
          <Field group label="Fee">
            <MoneyInput value={l.fee} currency="GBP" onValue={(v) => line(i, { fee: v || 0 })} label={`Fee, ${l.label}`} />
          </Field>
          <div class="grid2">
            <Field group label="Health surcharge a year">
              <MoneyInput value={l.yearly || null} currency="GBP" onValue={(v) => line(i, { yearly: v || undefined })} label={`Surcharge a year, ${l.label}`} />
            </Field>
            <Field group label="Years">
              <MoneyInputPlain value={l.years} onValue={(years) => line(i, { years })} label={`Years, ${l.label}`} />
            </Field>
          </div>
          <div class="kv">
            <span>Comes to</span>
            <b class="num">{money(lineCost(l), 'GBP', { exact: true })}</b>
          </div>
          <button class="btn small ghost" onClick={() => set({ lines: lines.filter((_, j) => j !== i) })}>
            Remove this cost
          </button>
        </div>
      ))}
      <button class="btn small" style={{ marginBottom: '14px' }} onClick={() => set({ lines: [...lines, { label: '', fee: 0 }] })}>
        <Icon name="plus" /> Cost
      </button>
      <Field group label="Budget to put aside">
        <MoneyInput value={s.budget || null} currency="GBP" onValue={(v) => set({ budget: v || undefined })} label="Budget" />
      </Field>
      <DateField label="Save from" value={s.saveFrom} onValue={(saveFrom) => set({ saveFrom })} />
      <div class="grid2">
        <DateField label="No travel from" value={s.noTravelFrom} onValue={(noTravelFrom) => set({ noTravelFrom })} />
        <DateField label="No travel to" value={s.noTravelTo} onValue={(noTravelTo) => set({ noTravelTo })} />
      </div>
      {!range && <p class="small neg">Fill in both no-travel dates, the first before the second.</p>}
      <Field label="Points, one a line">
        <textarea class="input" rows={5} value={s.points || ''} onInput={(e) => set({ points: val(e) || undefined })} />
      </Field>
      <button
        class="btn primary block"
        disabled={!s.title.trim() || !range}
        onClick={() => {
          saveTravel('travelSteps', s);
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

function MoneyInputPlain({ value, onValue, label }: { value?: number; onValue: (v: number | undefined) => void; label: string }) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <input
      class="input"
      inputMode="decimal"
      aria-label={label}
      value={text}
      onInput={(e) => {
        const t = val(e).replace(',', '.');
        setText(t);
        onValue(/^\d*\.?\d+$/.test(t) ? Number(t) : undefined);
      }}
    />
  );
}

function NoteEditor({ note, onClose }: { note: TravelNote; onClose: () => void }) {
  const [n, setN] = useState<TravelNote>(note);
  const set = (x: Partial<TravelNote>) => setN((cur) => ({ ...cur, ...x }));
  return (
    <Sheet title={note.kind === 'doc' ? 'Document' : note.kind === 'source' ? 'Rule or fee page' : 'To confirm'} onClose={onClose}>
      <Field label="What">
        <input class="input" value={n.text} onInput={(e) => set({ text: val(e) })} />
      </Field>
      {n.kind === 'source' ? (
        <DateField label="Last checked" value={n.date} onValue={(date) => set({ date })} />
      ) : (
        <>
          <Field label={n.kind === 'doc' ? 'Where it is kept' : 'Notes'}>
            <textarea class="input" rows={3} value={n.where || ''} onInput={(e) => set({ where: val(e) || undefined })} />
          </Field>
          <Switch label={n.kind === 'doc' ? 'Found' : 'Confirmed'} checked={!!n.done} onChange={(v) => set({ done: v || undefined })} />
        </>
      )}
      <button
        class="btn primary block"
        disabled={!n.text.trim()}
        onClick={() => {
          saveTravel('travelNotes', n);
          onClose();
        }}
      >
        Save
      </button>
      {n.kind === 'doc' && note.text && (
        <button
          class="btn ghost block"
          style={{ marginTop: '8px', color: 'var(--bad)' }}
          onClick={() => {
            if (confirm('Remove this document from the list?')) {
              deleteTravel('travelNotes', n.id);
              onClose();
            }
          }}
        >
          Remove from the list
        </button>
      )}
    </Sheet>
  );
}
