import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { getWorkspace, getGetWorkspaceQueryKey, getWorkspaceIdentity, setWorkspaceId, type Workspace } from '@workspace/api-client-react';

// Workspace selection lives outside the per-municipality data cache. Old
// in-flight responses can only populate their original municipality's cache.
export const WorkspaceQueryClientContext = createContext<QueryClient | null>(null);
export function useWorkspaceQueryClient() {
  const parent = useContext(WorkspaceQueryClientContext);
  const current = useQueryClient();
  return parent ?? current;
}

const WS_KEY = getGetWorkspaceQueryKey()[0];
export const workspaceQueryKey = (id: string | null) => [...getGetWorkspaceQueryKey(), getWorkspaceIdentity(), id ?? 'default'] as const;

/** Drop every tenant-scoped cache entry, keeping only the workspace query. */
export function clearTenantCaches(qc: QueryClient) {
  qc.cancelQueries({ predicate: (q) => q.queryKey[0] !== WS_KEY });
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== WS_KEY });
}

/** Apply a newly resolved workspace (after switch) and wipe tenant data. */
export function applyWorkspace(qc: QueryClient, ws: Workspace) {
  clearTenantCaches(qc);
  qc.setQueryData(workspaceQueryKey(ws.municipality?.id ?? null), ws);
  setWorkspaceId(ws.municipality?.id ?? null);
}

/** After create/join, refetch the workspace from the server. */
export async function refreshWorkspace(qc: QueryClient, municipalityId: string | null = null) {
  clearTenantCaches(qc);
  qc.removeQueries({ queryKey: getGetWorkspaceQueryKey() });
  setWorkspaceId(municipalityId);
  const workspace = await qc.fetchQuery({ queryKey: workspaceQueryKey(municipalityId), queryFn: () => getWorkspace(), staleTime: 0 });
  applyWorkspace(qc, workspace);
}

/** Invalidate every query whose first key segment starts with one of the given API prefixes. */
export function invalidateApi(qc: QueryClient, prefixes: string[]) {
  return qc.invalidateQueries({
    predicate: (q) => typeof q.queryKey[0] === 'string' && prefixes.some((p) => (q.queryKey[0] as string).startsWith(p)),
  });
}

export const WORK_PREFIXES = ['/api/pipeline', '/api/applications', '/api/awards', '/api/tasks', '/api/dashboard', '/api/activity', '/api/grants', '/api/projects', '/api/reminders'];
