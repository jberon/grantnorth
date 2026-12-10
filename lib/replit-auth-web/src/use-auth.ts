import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { setWorkspaceIdentity, signOutAccount, subscribeToAccountSessionChanges, type AuthUser } from '@workspace/api-client-react';

export type { AuthUser };

interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  sessionExpired: boolean;
  error: Error | null;
  isEmbedded: boolean;
  loginUrl: string;
  refresh: () => Promise<void>;
  login: () => void;
  logout: () => void;
}

function getBasePath() {
  return import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';
}

function signInPath() {
  const base = getBasePath();
  return `${base === '/' ? '' : base}/sign-in`;
}

const AuthContext = createContext<AuthState | null>(null);

function returnPath() {
  const url = new URL(window.location.href);
  if (url.pathname === signInPath()) return getBasePath();
  url.searchParams.delete('authError');
  return `${url.pathname}${url.search}${url.hash}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ user: AuthUser | null; isLoading: boolean; sessionExpired: boolean; error: Error | null }>({
    user: null, isLoading: true, sessionExpired: false, error: null,
  });
  const pending = useRef<Promise<void> | null>(null);
  const generation = useRef(0);
  const alive = useRef(true);
  const refresh = useCallback(async (force = true) => {
    // Explicit checks after credential mutations must not reuse a response
    // started before sign-in. Background focus checks may share a request.
    if (pending.current && !force) return pending.current;
    const requestGeneration = ++generation.current;
    const request = (async () => {
      try {
        const res = await fetch('/api/auth/user', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error('Sign-in is temporarily unavailable. Please try again; this is not a sign-out.');
        const data = await res.json() as { user: AuthUser | null };
        if (!data || !('user' in data) || (data.user && typeof data.user.id !== 'string')) throw new Error('The sign-in service returned an invalid response. Please try again.');
        if (!alive.current || requestGeneration !== generation.current) return;
        if (data.user) setWorkspaceIdentity(data.user.id);
        setState((previous) => {
          // Keep the existing component tree hidden behind reauthentication,
          // rather than destroying an unsaved draft when a session expires.
          return { user: data.user ?? previous.user, isLoading: false, sessionExpired: !data.user && !!previous.user, error: null };
        });
      } catch (error) {
        if (alive.current && requestGeneration === generation.current) setState((previous) => ({ ...previous, isLoading: false, error: error instanceof Error ? error : new Error('Could not check your sign-in. Try again.') }));
      }
    })();
    pending.current = request;
    try { await request; } finally { if (pending.current === request) pending.current = null; }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh(false);
    const onFocus = () => { if (document.visibilityState === 'visible') void refresh(false); };
    const onExpired = () => {
      setState((previous) => ({ ...previous, sessionExpired: !!previous.user }));
      void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('municipal-session-expired', onExpired);
    // Hide private views before the request finishes, but leave unsaved editors
    // mounted for same-account recovery. Never trust a notice as proof of login.
    const unsubscribeSessionChanges = subscribeToAccountSessionChanges(onExpired);
    return () => {
      alive.current = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('municipal-session-expired', onExpired);
      unsubscribeSessionChanges();
    };
  }, [refresh]);

  const isEmbedded = window.self !== window.top;
  const loginUrl = `${signInPath()}?returnTo=${encodeURIComponent(returnPath())}`;
  const login = useCallback(() => {
    const url = `${signInPath()}?returnTo=${encodeURIComponent(returnPath())}`;
    if (window.self !== window.top) window.open(url, '_blank', 'noopener,noreferrer');
    else window.location.assign(url);
  }, []);
  const logout = useCallback(() => {
    const url = new URL(window.location.href);
    if (url.pathname !== signInPath() || url.searchParams.get('action') !== 'sign-out') {
      // Navigation invokes existing unsaved-work guards before the POST can
      // invalidate the session. GET of this page never signs anybody out.
      window.location.assign(`${signInPath()}?action=sign-out`);
      return;
    }
    void (async () => {
      try {
        await signOutAccount();
        generation.current++;
        setWorkspaceIdentity(null);
        setState({ user: null, isLoading: false, sessionExpired: false, error: null });
        window.location.assign(getBasePath());
      } catch (error) {
        setState((previous) => ({ ...previous, error: error instanceof Error ? error : new Error('Could not sign out. Please try again.') }));
      }
    })();
  }, []);

  return createElement(AuthContext.Provider, {
    value: { ...state, isAuthenticated: !!state.user && !state.sessionExpired, isEmbedded, loginUrl, login, logout, refresh },
  }, children);
}

export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}
