import { createContext, useContext, type ReactNode } from 'react';
import type { Workspace, Municipality } from '@workspace/api-client-react';

interface Ctx {
  workspace: Workspace;
  municipality: Municipality;
  isAdmin: boolean;
  isDemo: boolean;
  isAuthenticated: boolean;
}

const WorkspaceContext = createContext<Ctx | null>(null);

export function WorkspaceProvider({ value, children }: { value: Ctx; children: ReactNode }) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspaceCtx(): Ctx {
  const c = useContext(WorkspaceContext);
  if (!c) throw new Error('useWorkspaceCtx must be used inside WorkspaceProvider');
  return c;
}
