import { syncNow, useSyncStatus } from '../store';

const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Under the groceries: when the list was last fetched, and a button to do it now (Stefan 02/01/2027: his phone stayed on an old list). */
export function Latest() {
  const st = useSyncStatus();
  if (st.kind === 'off') return null;
  return (
    <div class="ch-sync">
      <SyncLine />
      <button type="button" class="btn small" disabled={st.kind === 'syncing'} onClick={() => void syncNow()}>
        Get the latest
      </button>
      {(st.kind === 'ok' || st.kind === 'offline') && st.at && <small class="muted">List fetched at {clock(st.at)}</small>}
    </div>
  );
}

export function SyncLine() {
  const st = useSyncStatus();
  const text =
    st.kind === 'off'
      ? 'Not connected — only on this device'
      : st.kind === 'syncing'
        ? 'Saving…'
        : st.kind === 'ok'
          ? 'Saved — in step with every device'
          : st.kind === 'offline'
            ? 'Offline — saves when back online'
            : st.message;
  return (
    <button class={`syncdot ${st.kind}`} onClick={() => void syncNow()} title="Tap to sync now">
      <i /> {text}
    </button>
  );
}
