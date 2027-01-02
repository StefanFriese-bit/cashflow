// Settings: the link for the family's groceries page. Takes a key that opens the groceries store and nothing else, and refuses one that opens more.
import { useState } from 'preact/hooks';
import { familyUrl, keyFrom } from '../link';
import { familyStoreState, getConn, retryFamilyStore, useSyncStatus } from '../store';
import { GROCERY_REPO, canSee } from '../sync/github';
import { Banner, Field } from '../ui';

const K_KEY = 'cashflow-family-key'; // on this device only, never in the store

export function FamilyLink() {
  useSyncStatus();
  const conn = getConn()!;
  const [key, setKey] = useState(() => localStorage.getItem(K_KEY) || '');
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const store = familyStoreState();

  const check = async () => {
    const k = keyFrom(typed);
    if (!k) return setMsg('That is not an access key.');
    setBusy(true);
    setMsg(null);
    try {
      if (await canSee({ ...conn, token: k })) setMsg(`This key also opens ${conn.repo}, with all the money in it. Make one for ${GROCERY_REPO} only.`);
      else if (!(await canSee({ ...conn, repo: GROCERY_REPO, token: k }))) setMsg(`This key cannot open ${GROCERY_REPO}.`);
      else {
        localStorage.setItem(K_KEY, k);
        setKey(k);
        setTyped('');
      }
    } catch (e) {
      setMsg((e as Error).message || 'Could not check the key. Are you online?');
    }
    setBusy(false);
  };
  const share = async () => {
    const url = familyUrl(key);
    try {
      if (navigator.share) await navigator.share({ title: 'Groceries', url });
      else {
        await navigator.clipboard.writeText(url);
        setMsg('Link copied.');
      }
    } catch {
      /* closed without sharing */
    }
  };

  return (
    <>
      <h2 class="section">Family groceries link</h2>
      <div class="card">
        <div class="kv">
          <span>Groceries store</span>
          <b>{store === 'yes' ? 'In step' : store === 'no' ? 'Not set up yet' : 'Checking…'}</b>
        </div>
        {store === 'no' && (
          <button class="btn small" onClick={() => void retryFamilyStore()}>
            Try again
          </button>
        )}
        {store === 'yes' &&
          (key ? (
            <div class="row-btns" style={{ marginTop: '8px' }}>
              <button class="btn small primary" onClick={() => void share()}>
                Share the link
              </button>
              <button
                class="btn small"
                onClick={() => {
                  localStorage.removeItem(K_KEY);
                  setKey('');
                  setMsg(null);
                }}
              >
                Use another key
              </button>
            </div>
          ) : (
            <>
              <Field label="The family’s access key" hint={`A key for ${GROCERY_REPO} only.`}>
                <input class="input" type="password" autoComplete="off" autoCapitalize="off" spellcheck={false} placeholder="github_pat_…" value={typed} onInput={(e) => setTyped(e.currentTarget.value.trim())} />
              </Field>
              <button class="btn primary block" disabled={!typed || busy} onClick={() => void check()}>
                Make the link
              </button>
            </>
          ))}
        {msg && <Banner kind="info">{msg}</Banner>}
        <p class="muted small" style={{ marginBottom: '0px' }}>
          Anyone with the link can see and change the groceries, and nothing else.
        </p>
      </div>
    </>
  );
}
