// The family's own page: the groceries and nothing else. Its key opens only the groceries store, so nothing of the rest of LifeLine is here or within reach.
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { registerSW } from 'virtual:pwa-register';
import { todayUK } from './engine/dates';
import { familyUrl, keyFrom } from './link';
import { getConn, setConn, startSyncLoop, useStore, useSyncStatus } from './store';
import { GROCERY_REPO, OWNER } from './sync/github';
import { Banner, Field } from './ui';
import { Groceries } from './views/groceries';
import { SyncLine } from './views/syncline';
import './styles.css';

function connect(key: string) {
  if (getConn()?.token !== key) setConn({ owner: OWNER, repo: GROCERY_REPO, token: key });
}
/** Keep the key in the address: it is what "Add to Home Screen" saves. */
function keepAddress() {
  const c = getConn();
  if (c && keyFrom(location.hash) !== c.token) history.replaceState(null, '', familyUrl(c.token));
}

function Family() {
  const state = useStore();
  const st = useSyncStatus();
  const [tab, setTab] = useState<string>('changes');
  const [today, setToday] = useState(todayUK());
  const [link, setLink] = useState('');
  useEffect(() => {
    const t = setInterval(() => setToday(todayUK()), 30000);
    return () => clearInterval(t);
  }, []);
  const key = keyFrom(link);
  const refused = st.kind === 'error' && [401, 403, 404].includes(st.status || 0);
  return (
    <div class="app solo">
      <main class="main">
        {!getConn() || refused ? (
          <>
            <h1 class="title">Groceries</h1>
            {refused && (
              <Banner kind="bad" icon="alert">
                This link no longer works. Ask for a new one.
              </Banner>
            )}
            <Field label="Paste the groceries link you were sent">
              <input class="input" value={link} autoComplete="off" autoCapitalize="off" spellcheck={false} onInput={(e) => setLink(e.currentTarget.value)} />
            </Field>
            <button
              class="btn primary block"
              disabled={!key}
              onClick={() => {
                connect(key!);
                keepAddress();
                setLink('');
              }}
            >
              Open
            </button>
          </>
        ) : (
          <>
            <Groceries family state={state} today={today} section={tab} onTab={setTab} />
            <p class="ch-sync">
              <SyncLine />
            </p>
          </>
        )}
      </main>
    </div>
  );
}

const fromLink = keyFrom(location.hash);
if (fromLink) connect(fromLink);
keepAddress();
render(<Family />, document.getElementById('app')!);
startSyncLoop();
if ('serviceWorker' in navigator && !import.meta.env.DEV) registerSW({ immediate: true });
