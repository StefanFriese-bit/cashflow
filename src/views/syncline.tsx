import { syncNow, useSyncStatus } from '../store';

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
