import assert from "node:assert/strict";
import test from "node:test";
import { notifyAccountSessionChange, subscribeToAccountSessionChanges } from "../../../lib/api-client-react/src/session-events";

test("Account notifications ignore their sender, deduplicate transports, fall back to storage, and clean up", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalChannel = Object.getOwnPropertyDescriptor(globalThis, "BroadcastChannel");
  const channels = new Set<FakeChannel>();
  const listeners = new Set<(event: { key: string; newValue: string }) => void>();
  const writes: { key: string; value: string }[] = [];
  const stored = new Map<string, string>();
  class FakeChannel {
    onmessage?: (event: { data: unknown }) => void;
    constructor(_name: string) { channels.add(this); }
    postMessage(data: unknown) {
      for (const channel of channels) if (channel !== this) channel.onmessage?.({ data });
    }
    close() { channels.delete(this); }
  }
  const fakeWindow = {
    localStorage: {
      setItem(key: string, value: string) { writes.push({ key, value }); stored.set(key, value); },
      removeItem(key: string) { stored.delete(key); },
    },
    addEventListener(_type: string, callback: (event: { key: string; newValue: string }) => void) { listeners.add(callback); },
    removeEventListener(_type: string, callback: (event: { key: string; newValue: string }) => void) { listeners.delete(callback); },
  };
  const emitStorage = (value: unknown) => {
    for (const listener of listeners) listener({ key: "mg_session_notice", newValue: JSON.stringify(value) });
  };
  let unsubscribe: (() => void) | undefined;
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, value: FakeChannel });
    let changes = 0;
    unsubscribe = subscribeToAccountSessionChanges(() => { changes++; });
    notifyAccountSessionChange();
    assert.equal(changes, 0, "The initiating window must retain its password/recovery-code panel");
    assert.equal(channels.size, 1, "The short-lived sender must be closed");
    assert.equal(stored.size, 0, "No account marker is left in browser storage");
    assert.deepEqual(Object.keys(JSON.parse(writes[0].value)).sort(), ["id", "source"], "Notices contain only random deduplication markers");

    const other = new FakeChannel("municipal-grant-session");
    const notice = { source: "another-window", id: "first-change" };
    other.postMessage(notice);
    assert.equal(changes, 1);
    emitStorage(notice);
    assert.equal(changes, 1, "The broadcast and storage copy must not cause duplicate refreshes");
    emitStorage({ source: "another-window", id: "storage-only-change" });
    assert.equal(changes, 2);
    for (const value of [null, "not-an-object", {}, { source: "x", id: "" }, { source: "x", id: "x".repeat(101) }]) other.postMessage(value);
    assert.equal(changes, 2, "Malformed notices are ignored");
    unsubscribe();
    other.postMessage({ source: "another-window", id: "after-cleanup" });
    emitStorage({ source: "another-window", id: "after-cleanup-storage" });
    assert.equal(changes, 2);
    other.close();
    assert.equal(channels.size, 0);
    assert.equal(listeners.size, 0);

    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, value: class { constructor() { throw new Error("Unsupported browser"); } } });
    unsubscribe = subscribeToAccountSessionChanges(() => { changes++; });
    notifyAccountSessionChange();
    assert.equal(changes, 2, "A sender does not receive its own storage event");
    emitStorage({ source: "another-window", id: "fallback-change" });
    assert.equal(changes, 3, "Storage events still work without BroadcastChannel");
  } finally {
    unsubscribe?.();
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (originalChannel) Object.defineProperty(globalThis, "BroadcastChannel", originalChannel);
    else Reflect.deleteProperty(globalThis, "BroadcastChannel");
  }
});
