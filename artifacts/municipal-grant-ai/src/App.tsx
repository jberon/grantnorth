import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { AuthProvider, useAuth } from '@workspace/replit-auth-web';
import { useGetWorkspace, getWorkspaceId, subscribeWorkspaceScope } from '@workspace/api-client-react';
import { applyWorkspace, refreshWorkspace, workspaceQueryKey, WorkspaceQueryClientContext } from '@/lib/workspace-cache';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common';
import { AppShell } from '@/components/app-shell';
import { WorkspaceProvider } from '@/components/workspace-context';
import NotFound from '@/pages/not-found';
import DashboardPage from '@/pages/dashboard';
import DiscoverPage from '@/pages/discover';
import GrantDetailPage from '@/pages/grant-detail';
import ProjectsPage from '@/pages/projects';
import ProjectDetailPage from '@/pages/project-detail';
import MunicipalityPage from '@/pages/municipality';
import SettingsPage from '@/pages/settings';
import OnboardingPage from '@/pages/onboarding';
import SignInPage from '@/pages/sign-in';
import LandingPage from '@/pages/landing';
import AccountSecurityPage from '@/pages/account-security';
import { safeReturnPath } from '@/components/auth-ui';
import { Button } from '@/components/ui/button';
import ProjectMatchesPage from '@/pages/project-matches';
import PipelinePage from '@/pages/pipeline';
import PipelineDetailPage from '@/pages/pipeline-detail';
import ApplicationsPage from '@/pages/applications';
import ApplicationDetailPage from '@/pages/application-detail';
import AwardsPage from '@/pages/awards';
import AwardDetailPage from '@/pages/award-detail';
import TasksPage from '@/pages/tasks';

const createQueryClient = () => new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => {
        const s = (err as { status?: number })?.status;
        if (s && s >= 400 && s < 500) return false;
        return count < 2;
      },
    },
  },
});

function IsolatedCache({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function Routes() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={DashboardPage} />
        <Route path="/discover" component={DiscoverPage} />
        <Route path="/grants/:id" component={GrantDetailPage} />
        <Route path="/projects" component={ProjectsPage} />
        <Route path="/projects/:id/matches" component={ProjectMatchesPage} />
        <Route path="/projects/:id" component={ProjectDetailPage} />
        <Route path="/pipeline" component={PipelinePage} />
        <Route path="/pipeline/:id" component={PipelineDetailPage} />
        <Route path="/applications" component={ApplicationsPage} />
        <Route path="/applications/:id" component={ApplicationDetailPage} />
        <Route path="/awards" component={AwardsPage} />
        <Route path="/awards/:id" component={AwardDetailPage} />
        <Route path="/tasks" component={TasksPage} />
        <Route path="/municipality" component={MunicipalityPage} />
        <Route path="/settings" component={SettingsPage} />
        <Route path="/account">{null}</Route>
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function BootScreen() {
  return (
    <div className="flex min-h-[100dvh]" aria-busy="true" aria-label="Loading workspace">
      <div className="hidden w-64 bg-sidebar lg:block" />
      <div className="flex-1 space-y-4 p-8">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  );
}

function AuthenticatedWorkspace() {
  const auth = useAuth();
  const qc = useQueryClient();
  const workspaceId = useSyncExternalStore(subscribeWorkspaceScope, getWorkspaceId);
  const ws = useGetWorkspace({ query: { enabled: auth.isAuthenticated, refetchOnWindowFocus: true, queryKey: workspaceQueryKey(workspaceId) } });
  useEffect(() => {
    if (!workspaceId && ws.data?.municipality) applyWorkspace(qc, ws.data);
  }, [workspaceId, ws.data, qc]);
  if (ws.isLoading || (!workspaceId && ws.data?.municipality)) return <BootScreen />;
  const status = (ws.error as { status?: number } | null)?.status;
  const accessLost = status === 403 || status === 404 || status === 409;
  if ((ws.isError && accessLost && !auth.sessionExpired) || !ws.data) {
    return <div className="mx-auto max-w-lg space-y-4 p-8"><ErrorState title="Could not open your workspace" error={ws.error} onRetry={() => ws.refetch()} />
      <div className="flex gap-3"><Button variant="outline" onClick={() => { void refreshWorkspace(qc).catch(() => { /* The workspace query shows the error. */ }); }}>Choose an available workspace</Button><Button variant="ghost" onClick={auth.logout}>Sign out</Button></div>
    </div>;
  }
  const w = ws.data;
  if (w.needsOnboarding || !w.municipality) return <OnboardingPage userName={w.userName} />;

  return (
    <WorkspaceQueryClientContext.Provider value={qc}>
    <WorkspaceProvider key={w.municipality.id} value={{
      workspace: w, municipality: w.municipality, isAdmin: w.role === 'Admin', isDemo: w.isDemo, isAuthenticated: auth.isAuthenticated,
    }}>
      <IsolatedCache key={w.municipality.id}>
        {ws.isError && !auth.error && <div role="alert" className="border-b border-amber-300 bg-amber-50 px-5 py-3 text-sm">Could not refresh workspace access. Your open work has been kept. <button className="ml-2 underline" onClick={() => void ws.refetch()}>Retry</button></div>}
        <AppShell key={w.municipality.id}><Routes /></AppShell>
      </IsolatedCache>
    </WorkspaceProvider>
    </WorkspaceQueryClientContext.Provider>
  );
}

const AUTH_ERRORS: Record<string, string> = {
  expired: 'The sign-in attempt expired or its browser cookies were blocked. Open sign-in in a new tab and try again.',
  cancelled: 'Sign-in was cancelled. No workspace was created.',
  failed: 'Sign-in could not be verified. Please start a new sign-in attempt.',
  unavailable: 'The sign-in service is temporarily unavailable. Please try again shortly.',
};

function SignOutConfirm() {
  const auth = useAuth();
  const [, navigate] = useLocation();
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-background px-5">
      <div className="rise w-full max-w-sm">
        <div className="eyebrow mb-2">Sign out</div>
        <h1 className="text-2xl font-bold tracking-tight">Sign out of GrantNorth?</h1>
        <p className="mt-2 text-sm text-muted-foreground">Unsaved changes in other tabs may be lost.</p>
        {auth.error && <p role="alert" className="mt-4 text-sm text-destructive">{auth.error.message}</p>}
        <div className="mt-6 grid gap-2">
          <Button size="lg" className="h-11" onClick={auth.logout} data-testid="button-confirm-sign-out">Sign out</Button>
          <Button size="lg" variant="outline" className="h-11" onClick={() => navigate('/', { replace: true })} data-testid="button-cancel-sign-out">Stay signed in</Button>
        </div>
      </div>
    </div>
  );
}

function WorkspaceGate() {
  const auth = useAuth();
  const qc = useQueryClient();
  const [location, navigate] = useLocation();
  const params = new URLSearchParams(window.location.search);
  const onSignIn = location === '/sign-in';
  const onWelcome = location === '/welcome';
  const signOutRequested = onSignIn && params.get('action') === 'sign-out';
  const signedIn = !!auth.user && !auth.sessionExpired;
  const legacy = signedIn && auth.user?.hasPassword === false;
  const navRef = useRef(navigate);
  navRef.current = navigate;

  useEffect(() => {
    if (!signedIn || !onSignIn || signOutRequested) return;
    navRef.current(safeReturnPath(params.get('returnTo')), { replace: true });
  }, [signedIn, onSignIn, signOutRequested]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (legacy && location !== '/account' && !onWelcome && !signOutRequested) navRef.current('/account', { replace: true });
  }, [legacy, location, onWelcome, signOutRequested]);

  if (onWelcome) return <LandingPage signedIn={signedIn} />;
  if (auth.isLoading) return <BootScreen />;
  const callbackError = AUTH_ERRORS[params.get('authError') ?? ''];
  if (!auth.user) {
    if (location === '/' && !callbackError) return <LandingPage />;
    const notice = signOutRequested ? 'You are signed out.' : location === '/account' ? 'Sign in to manage your password and recovery code.' : undefined;
    return <SignInPage notice={notice} error={auth.error?.message ?? callbackError} onRetry={() => void auth.refresh()} />;
  }
  if (signOutRequested && !auth.sessionExpired) return <SignOutConfirm />;
  const onAccount = location === '/account';
  return <>
    {auth.error && !auth.sessionExpired && <div role="alert" className="border-b border-amber-300 bg-amber-50 px-5 py-3 text-sm">{auth.error.message} <button className="ml-2 underline" onClick={() => void auth.refresh()}>Check again</button></div>}
    <div style={auth.sessionExpired || onAccount || onSignIn ? { display: 'none' } : undefined}>
      <AuthenticatedWorkspace key={auth.user.id} />
    </div>
    {onAccount && <div style={auth.sessionExpired ? { display: 'none' } : undefined}><AccountSecurityPage key={auth.user.id} /></div>}
    {auth.sessionExpired && <SignInPage preserveWork notice="Your session expired. Your unsaved work is still held in this tab. Sign in again with the same account to continue." error={auth.error?.message ?? callbackError} onRetry={() => void auth.refresh().then(() => qc.invalidateQueries())} />}
  </>;
}

function IdentityWorkspace() {
  const auth = useAuth();
  return (
    <IsolatedCache key={auth.user?.id ?? 'signed-out'}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <WorkspaceGate />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </IsolatedCache>
  );
}

function App() {
  return <AuthProvider><IdentityWorkspace /></AuthProvider>;
}

export default App;
