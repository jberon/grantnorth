import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { useAuth } from '@workspace/replit-auth-web';
import { useRegisterAccount, useRecoverAccount, useSignInAccount } from '@workspace/api-client-react';
import { ExternalLink, RotateCw, ShieldCheck, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/components/common';
import { authErrorMessage, FormAlert, normalizeEmail, PasswordField, passwordProblem, RecoveryCodePanel, TextField, PASSWORD_MIN } from '@/components/auth-ui';
import { BrandLockup } from '@/components/brand';

type Mode = 'sign-in' | 'register' | 'recover';

export default function SignInPage({ notice, error, onRetry, preserveWork = false }: { notice?: string; error?: string; onRetry?: () => void; preserveWork?: boolean }) {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>(() => {
    if (preserveWork) return 'sign-in';
    const entry = new URLSearchParams(window.location.search).get('mode');
    return entry === 'register' || entry === 'recover' ? entry : 'sign-in';
  });
  usePageTitle(mode === 'register' ? 'Create account' : mode === 'recover' ? 'Reset password' : 'Sign in');
  const signIn = useSignInAccount();
  const register = useRegisterAccount();
  const recover = useRecoverAccount();

  const [name, setName] = useState('');
  const [email, setEmail] = useState(preserveWork ? auth.user?.email ?? '' : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ email: string; code: string; kind: 'register' | 'recover' } | null>(null);
  const pendingPassword = useRef('');
  const [continueErr, setContinueErr] = useState<string | null>(null);

  const switchMode = (m: Mode) => {
    setMode(m); setFormErr(null); setPassword(''); setConfirm(''); setCode('');
    // Keep reloads consistent with the selected form without changing a held draft's URL.
    const url = new URL(window.location.href);
    if (!preserveWork && url.pathname === `${import.meta.env.BASE_URL.replace(/\/$/, '')}/sign-in`) {
      if (m === 'sign-in') url.searchParams.delete('mode');
      else url.searchParams.set('mode', m);
      window.history.replaceState(window.history.state, '', url);
    }
  };
  const finishSignIn = () => { if (onRetry) onRetry(); else void auth.refresh(); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const em = normalizeEmail(email);
    if (!em || !em.includes('@')) { setFormErr('Enter the email address for your account.'); return; }
    if (preserveWork && auth.user?.email && em !== normalizeEmail(auth.user.email)) {
      setFormErr('Sign in with the same account to keep your unsaved work.');
      return;
    }
    if (mode === 'sign-in') {
      if (!password) { setFormErr('Enter your password.'); return; }
      signIn.mutate({ data: { email: em, password } }, {
        onSuccess: () => { setPassword(''); finishSignIn(); },
        onError: (err) => setFormErr(authErrorMessage(err, 'sign-in')),
      });
    } else if (mode === 'register') {
      if (!name.trim()) { setFormErr('Enter your full name.'); return; }
      const p = passwordProblem(password, confirm); if (p) { setFormErr(p); return; }
      register.mutate({ data: { name: name.trim(), email: em, password } }, {
        onSuccess: (r) => { pendingPassword.current = password; setPassword(''); setConfirm(''); setSecret({ email: r.email, code: r.recoveryCode, kind: 'register' }); },
        onError: (err) => setFormErr(authErrorMessage(err, 'register')),
      });
    } else {
      if (!code.trim()) { setFormErr('Enter your saved recovery code.'); return; }
      const p = passwordProblem(password, confirm); if (p) { setFormErr(p); return; }
      recover.mutate({ data: { email: em, recoveryCode: code.trim(), newPassword: password } }, {
        onSuccess: (r) => { pendingPassword.current = password; setPassword(''); setConfirm(''); setCode(''); setSecret({ email: r.email, code: r.recoveryCode, kind: 'recover' }); },
        onError: (err) => setFormErr(authErrorMessage(err, 'recover')),
      });
    }
  };

  const continueAfterSecret = () => {
    if (!secret) return;
    setContinueErr(null);
    signIn.mutate({ data: { email: normalizeEmail(secret.email), password: pendingPassword.current } }, {
      onSuccess: () => { pendingPassword.current = ''; finishSignIn(); },
      onError: (err) => setContinueErr(`${authErrorMessage(err, 'sign-in')} Your recovery code above is still valid; keep it.`),
    });
  };

  const pending = signIn.isPending || register.isPending || recover.isPending;
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '');
  const here = `${window.location.pathname}${window.location.search}`;
  const newTabUrl = `${base}/sign-in?returnTo=${encodeURIComponent(here.startsWith(`${base}/sign-in`) ? '/' : here)}`;

  return (
    <div className="grid min-h-[100dvh] bg-background lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-2.5">
          <BrandLockup onDark />
        </div>
        <div className="max-w-md">
          <div className="ledger-rule mb-6 w-40" />
          <p className="text-2xl font-semibold leading-snug text-white">One record of what your municipality is pursuing, what is due, and who owns the next step.</p>
          <p className="mt-4 text-sm text-sidebar-foreground/70">Opportunity listings come from public sources. Eligibility is always yours to confirm with the funding agency.</p>
        </div>
        <div className="font-mono text-[0.62rem] uppercase tracking-widest text-sidebar-foreground/50">Grant-seeker workspace</div>
      </aside>

      <main className="flex items-start justify-center px-5 py-10 sm:items-center sm:py-12">
        <div className="rise w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandLockup />
          </div>

          {secret ? (
            <RecoveryCodePanel key={secret.code} email={secret.email} code={secret.code}
              title={secret.kind === 'register' ? 'Your account is ready.' : 'Password reset. Here is your new code.'}
              intro={secret.kind === 'register'
                ? 'Save this recovery code before you continue. It is the only way to reset your password yourself.'
                : 'Your previous recovery code has been used and all other sessions were signed out. Save this replacement before you continue.'}
              continueLabel="Continue and sign in" pending={signIn.isPending} error={continueErr} onContinue={continueAfterSecret} />
          ) : (
            <>
              {mode !== 'sign-in' ? (
                <button type="button" onClick={() => switchMode('sign-in')} className="mb-4 flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" data-testid="button-back-to-sign-in"><ArrowLeft className="h-4 w-4" />Back to sign in</button>
              ) : !preserveWork && (
                <Link href="/" className="mb-4 flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" data-testid="link-back-to-platform"><ArrowLeft className="h-4 w-4" />Explore the platform</Link>
              )}
              <div className="eyebrow mb-2">{mode === 'register' ? 'Create account' : mode === 'recover' ? 'Forgot password' : 'Sign in'}</div>
              <h1 className="text-3xl font-bold tracking-tight">{mode === 'register' ? 'Set up your account.' : mode === 'recover' ? 'Reset with your code.' : 'Welcome back.'}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {mode === 'register' ? 'After creating an account you can start a municipality workspace or join one with an invitation code.'
                  : mode === 'recover' ? 'Email reset is not available. Use the recovery code you saved when you created your account or last changed your password.'
                  : "Sign in to open your municipality's workspace."}
              </p>

              {notice && <div role="status" data-testid="text-sign-in-notice" className="mt-6 rounded-md border border-border bg-accent px-3 py-2.5 text-sm text-accent-foreground">{notice}</div>}
              {error && (
                <div role="alert" data-testid="text-sign-in-error" className="mt-6 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                  {error}
                  {onRetry && <button onClick={onRetry} data-testid="button-sign-in-retry" className="mt-2 flex min-h-11 items-center gap-1.5 font-semibold hover:underline"><RotateCw className="h-3.5 w-3.5" />Try again</button>}
                </div>
              )}

              <form onSubmit={submit} noValidate className="mt-6 space-y-4" data-testid={`form-${mode}`}>
                {mode === 'register' && <TextField id="auth-name" label="Full name" testId="input-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={120} required />}
                <TextField id="auth-email" label="Email" type="email" testId="input-email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete={mode === 'register' ? 'email' : 'username'} inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={254} readOnly={preserveWork && !!auth.user?.email} required />
                {mode === 'recover' && <TextField id="auth-code" label="Recovery code" testId="input-recovery-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={128} className="font-mono" required />}
                <PasswordField id="auth-password" label={mode === 'sign-in' ? 'Password' : 'New password'} value={password} onChange={setPassword}
                  autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} testId="input-password"
                  hint={mode === 'sign-in' ? undefined : `${PASSWORD_MIN} to 128 characters. A passphrase or password manager works well.`} />
                {mode !== 'sign-in' && <PasswordField id="auth-confirm" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" testId="input-password-confirm" />}
                {formErr && <FormAlert testId="text-auth-form-error">{formErr}</FormAlert>}
                <Button type="submit" size="lg" className="h-11 w-full" disabled={pending} data-testid="button-sign-in">
                  {pending ? 'Please wait...' : mode === 'register' ? 'Create account' : mode === 'recover' ? 'Reset password' : 'Sign in'}
                </Button>
              </form>

              <div className="mt-4 flex flex-col items-start gap-1 text-sm">
                {mode === 'sign-in' && <>
                  <button type="button" onClick={() => switchMode('recover')} className="min-h-11 text-muted-foreground hover:text-foreground hover:underline" data-testid="button-forgot-password">Forgot password?</button>
                  {!preserveWork && <button type="button" onClick={() => switchMode('register')} className="min-h-11 font-semibold hover:underline" data-testid="button-create-account">New here? Create an account</button>}
                </>}
                {mode === 'register' && <button type="button" onClick={() => switchMode('sign-in')} className="min-h-11 hover:underline" data-testid="button-have-account">Already have an account? Sign in</button>}
                {mode === 'recover' && <p className="text-xs text-muted-foreground" data-testid="text-recover-help">Lost both your password and recovery code? Contact your workspace's verified owner or Admin. Recovery is not automatic.</p>}
                {onRetry && !error && (
                  <button type="button" onClick={onRetry} className="min-h-11 text-xs text-muted-foreground hover:text-foreground hover:underline" data-testid="button-check-session">Already signed in? Check again</button>
                )}
              </div>

              {(auth.isEmbedded || preserveWork) && (
                <div className="mt-4 space-y-2 rounded-md border border-dashed border-border p-3">
                  <p className="text-xs text-muted-foreground" data-testid="text-embedded-hint">{preserveWork
                    ? 'Your unsaved work stays in this tab. Signing in here keeps it. If sign-in does not stick, use a new tab, then return and check again.'
                    : 'Embedded previews can block secure cookies. If sign-in does not stick here, open it in a new tab.'}</p>
                  <Button asChild variant="outline" className="h-11 w-full" data-testid="link-sign-in-new-tab">
                    <a href={newTabUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Open sign-in in a new tab</a>
                  </Button>
                </div>
              )}
            </>
          )}

          <div className="mt-10 flex gap-2.5 border-t border-border pt-5 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[hsl(var(--chart-2))]" />
            <span>Your workspace is private to members of your municipality. Nothing is shown until you sign in.</span>
          </div>
        </div>
      </main>
    </div>
  );
}
