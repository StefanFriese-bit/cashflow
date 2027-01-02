// Units or packs: what the numbers on a line count, in stock and minimum alike (Stefan 02/01/2027).
import { useState } from 'preact/hooks';
import { counted, inUnits, type Count } from '../engine/groceries';
import type { GroceryItem } from '../engine/types';
import { saveGrocery } from '../store';
import { Field, Sheet } from '../ui';

export function CountSwitch({ item, onAsk }: { item: GroceryItem; onAsk: (to: Count) => void }) {
  const at = counted(item);
  return (
    <span class="count" role="group" aria-label={`${item.name} counted in`}>
      {(['units', 'packs'] as Count[]).map((v) => (
        <button key={v} type="button" aria-pressed={at === v} class={at === v ? 'on' : ''} onClick={() => at !== v && (item.per ? saveGrocery({ ...item, count: v }) : onAsk(v))}>
          {v === 'units' ? 'Units' : 'Packs'}
        </button>
      ))}
    </span>
  );
}

/** Asked once, the first time a line changes over: how many come in one pack. */
export function CountSheet({ item, to, onClose }: { item: GroceryItem; to: Count; onClose: () => void }) {
  const [text, setText] = useState('');
  const per = Number(text);
  const ok = Number.isInteger(per) && per > 1;
  const save = (x: GroceryItem) => {
    saveGrocery(x);
    onClose();
  };
  return (
    <Sheet title={`Count in ${to}`} onClose={onClose}>
      <p class="move-ask">
        <b>{item.name}</b>
      </p>
      <Field label="How many are in one pack?">
        <input class="input" inputMode="numeric" value={text} onInput={(e) => setText(e.currentTarget.value.trim())} />
      </Field>
      <button class="btn primary block" disabled={!ok} onClick={() => save(to === 'units' ? inUnits(item, per) : { ...item, per, count: 'packs' })}>
        Count in {to}
      </button>
      <button class="btn block" style={{ marginTop: '8px' }} onClick={() => save({ ...item, count: to })}>
        {to === 'units' ? 'Not in packs: the numbers are units already' : 'The numbers are packs already'}
      </button>
    </Sheet>
  );
}
