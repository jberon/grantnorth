// Non-secret selection only. sessionStorage deliberately keeps different tabs
// independent; authorization always comes from the server's membership check.
const STORAGE_KEY = "municipal-grant-workspace";
type Selection = { userId: string | null; workspaceId: string | null };
let selection: Selection = { userId: null, workspaceId: null };
const listeners = new Set<() => void>();
/** Email links carry a selector, not credentials. An invalid explicit selector
 * must reach authorization as an error, never fall back to a different tenant.
 */
export function workspaceSelectionFromLink(search: string): string | null {
  const params = new URLSearchParams(search);
  if (!params.has("workspaceId")) return null;
  const values = params.getAll("workspaceId");
  const id = values[0] ?? "";
  return values.length === 1 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : "invalid-workspace-link";
}
let linkedWorkspace = typeof window !== "undefined" ? workspaceSelectionFromLink(window.location.search) : null;
if (typeof window !== "undefined") {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && typeof saved.userId === "string") {
      selection = { userId: saved.userId, workspaceId: typeof saved.workspaceId === "string" ? saved.workspaceId : null };
    }
  } catch { /* Storage may be disabled; selection still works for this tab. */ }
}

function publish(next: Selection) {
  if (next.userId === selection.userId && next.workspaceId === selection.workspaceId) return;
  selection = next;
  try {
    if (selection.userId) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* No credentials or municipal content are stored here. */ }
  listeners.forEach((listener) => listener());
}

export const getWorkspaceId = () => selection.workspaceId;
export const getWorkspaceIdentity = () => selection.userId;
export function subscribeWorkspaceScope(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setWorkspaceIdentity(userId: string | null) {
  if (userId && linkedWorkspace !== null) {
    const workspaceId = linkedWorkspace;
    linkedWorkspace = null;
    publish({ userId, workspaceId });
    return;
  }
  if (selection.userId !== userId) publish({ userId, workspaceId: null });
}
export function setWorkspaceId(workspaceId: string | null) {
  publish({ ...selection, workspaceId });
}
/** Explicit selector for normal browser download/print links. Not an auth token. */
export function scopedWorkspaceUrl(path: string): string {
  if (!path.startsWith("/api/")) throw new Error("Workspace links must use the local API.");
  const [pathname, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  if (selection.workspaceId) params.set("workspaceId", selection.workspaceId);
  return `${pathname}${params.size ? `?${params}` : ""}`;
}
