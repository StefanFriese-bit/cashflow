// The Categories pop-up (add, rename, remove) and the small drop-down that gives one item its category.
import { useState } from 'preact/hooks';
import { OTHER, catOf, categories, taken } from '../engine/categories';
import { live, type GroceryCat, type GroceryItem, type State } from '../engine/types';
import { newId, saveGrocery, saveGroceryCat } from '../store';
import { Field, Icon, Sheet } from '../ui';

export function CatPick({ item, cats, onPicked }: { item: GroceryItem; cats: GroceryCat[]; onPicked: (cat: string) => void }) {
  const at = catOf(item, cats);
  return (
    <span class="cat-pick">
      {cats.find((c) => c.id === at)!.name} <Icon name="chevron" />
      <select aria-label={`Category of ${item.name}`} value={at} onChange={(e) => {
          const cat = e.currentTarget.value;
          saveGrocery({ ...item, cat });
          onPicked(cat);
        }}>
        {cats.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </span>
  );
}

export function CategoriesSheet({ state, onClose }: { state: State; onClose: () => void }) {
  const [name, setName] = useState('');
  const cats = categories(state);
  const items = live(state.groceries).filter((x) => x.place !== 'buy');
  const count = (id: string) => items.filter((x) => catOf(x, cats) === id).length;
  return (
    <Sheet title="Categories" onClose={onClose}>
      <form
        class="move-other cat-new"
        onSubmit={(e) => {
          e.preventDefault();
          if (taken(name, cats)) return;
          saveGroceryCat({ id: newId('cat'), name: name.trim(), u: 0 });
          setName('');
        }}
      >
        <Field label="New category" hint={name.trim() && taken(name, cats) ? 'There is one with that name.' : undefined}>
          <input class="input" value={name} autoComplete="off" onInput={(e) => setName(e.currentTarget.value)} />
        </Field>
        <button class="btn primary" disabled={taken(name, cats)}>
          Add
        </button>
      </form>
      <p class="muted cat-tip">Tap a name to change it.</p>
      <ul class="cat-list" aria-label="All categories">
        {cats.map((c) => (
          <li key={c.id}>
            {c.id === OTHER.id ? (
              <span class="input fixed">{c.name}</span>
            ) : (
              <label class="cat-name">
                <input
                  key={c.name}
                  class="input"
                  aria-label={`Name of ${c.name}`}
                  defaultValue={c.name}
                  onBlur={(e) => {
                    const v = e.currentTarget.value.trim();
                    if (v === c.name) return;
                    if (taken(v, cats, c.id)) e.currentTarget.value = c.name;
                    else saveGroceryCat({ ...c, name: v });
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
                <Icon name="edit" />
              </label>
            )}
            <b>{count(c.id)}</b>
            <button
              type="button"
              class="iconbtn"
              aria-label={`Remove ${c.name}`}
              disabled={c.id === OTHER.id}
              onClick={() => {
                const n = count(c.id);
                if (!n || confirm(`Remove ${c.name}? Its ${n} item${n === 1 ? '' : 's'} go to Other.`)) saveGroceryCat({ ...c, del: true });
              }}
            >
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** One list, split by category, in the categories' own order. */
export function byCategory(list: GroceryItem[], cats: GroceryCat[]): { cat: GroceryCat; rows: GroceryItem[] }[] {
  return cats.map((cat) => ({ cat, rows: list.filter((x) => catOf(x, cats) === cat.id) })).filter((g) => g.rows.length);
}
