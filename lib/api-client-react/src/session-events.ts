const CHANNEL = "municipal-grant-session";
const STORAGE_KEY = "mg_session_notice";
type SessionNotice = { source: string; id: string };
let source: string | undefined;

const uniqueId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const windowSource = () => source ??= uniqueId();

/** Notify other windows, never transmit account IDs, credentials, or records. */
export function notifyAccountSessionChange(): void {
  if (typeof window === "undefined") return;
  const notice: SessionNotice = { source: windowSource(), id: uniqueId() };
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(notice);
    channel.close();
  } catch { /* Storage events support browsers without BroadcastChannel. */ }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notice));
    window.localStorage.removeItem(STORAGE_KEY);
  } catch { /* Private/embedded browsers may forbid storage; focus checks remain. */ }
}

/** A notice is only an instruction to recheck the server, not authentication. */
export function subscribeToAccountSessionChanges(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const ownSource = windowSource();
  const seen = new Set<string>();
  const receive = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    const notice = value as Partial<SessionNotice>;
    if (typeof notice.source !== "string" || typeof notice.id !== "string" ||
        notice.source.length > 100 || !notice.id || notice.id.length > 100 ||
        notice.source === ownSource || seen.has(notice.id)) return;
    seen.add(notice.id);
    if (seen.size > 32) seen.delete(seen.values().next().value!);
    onChange();
  };
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<unknown>) => receive(event.data);
  } catch { /* The storage-event listener remains available. */ }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue || event.newValue.length > 300) return;
    try { receive(JSON.parse(event.newValue)); } catch { /* Ignore malformed notices. */ }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    channel?.close();
    window.removeEventListener("storage", onStorage);
  };
}
