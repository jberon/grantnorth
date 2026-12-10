import { useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@workspace/replit-auth-web';
import { useGetAccountSecurity, getGetAccountSecurityQueryKey, useSetAccountPassword, useRotateAccountRecoveryCode, type AccountSecurity } from '@workspace/api-client-react';
import { ArrowLeft, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, usePageTitle } from '@/components/common';
import { authErrorMessage, FormAlert, normalizeEmail, PasswordField, passwordProblem, RecoveryCodePanel, TextField, PASSWORD_MIN } from '@/components/auth-ui';
import { BrandLockup } from '@/components/brand';

type Secret = { email: string; code: string; kind: 'password' | 'enroll' | 'rotate' };

export default function AccountSecurityPage() {
  usePageTitle('Account security');
  const auth = useAuth();
  const qc = useQueryClient();
  const sec = useGetAccountSecurity();
  const setPw = useSetAccountPassword();
  const rotate = useRotateAccountRecoveryCode();
  const [secret, setSecret] = useState<Secret | null>(null);

  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [enrollEmail, setEnrollEmail] = useState('');
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [rotCur, setRotCur] = useState('');
  const [rotErr, setRotErr] = useState<string | null>(null);

  const passwordEnabled = sec.data?.passwordEnabled ?? auth.user?.hasPassword ?? false;
  const needsEmail = !!sec.data && !sec.data.email;
  const pending = setPw.isPending || rotate.isPending;
  const accountEmail = sec.data?.email ?? auth.user?.email ?? '';

  const afterSecret = (r: { email: string; recoveryCode: string }, kind: Secret['kind']) => {
    setSecret({ email: r.email, code: r.recoveryCode, kind });
    qc.setQueryData<AccountSecurity>(getGetAccountSecurityQueryKey(), { email: r.email, passwordEnabled: true });
    void auth.refresh();
  };

  const submitPw = (e: FormEvent) => {
    e.preventDefault(); setPwErr(null);
    if (pending) return;
    if (passwordEnabled && !cur) { setPwErr('Enter your current password.'); return; }
    let email: string | undefined;
    if (!passwordEnabled && needsEmail) {
      email = normalizeEmail(enrollEmail);
      if (!email.includes('@')) { setPwErr('Enter an email address to sign in with.'); return; }
    }
    const p = passwordProblem(next, confirm); if (p) { setPwErr(p); return; }
    setPw.mutate({ data: { newPassword: next, ...(passwordEnabled ? { currentPassword: cur } : {}), ...(email ? { email } : {}) } }, {
      onSuccess: (r) => { setCur(''); setNext(''); setConfirm(''); afterSecret(r, passwordEnabled ? 'password' : 'enroll'); },
      onError: (err) => setPwErr(authErrorMessage(err, 'account')),
    });
  };

  const submitRotate = (e: FormEvent) => {
    e.preventDefault(); setRotErr(null);
    if (pending) return;
    if (!rotCur) { setRotErr('Enter your current password.'); return; }
    rotate.mutate({ data: { currentPassword: rotCur } }, {
      onSuccess: (r) => { setRotCur(''); afterSecret(r, 'rotate'); },
      onError: (err) => setRotErr(authErrorMessage(err, 'account')),
    });
  };

  const canLeave = passwordEnabled && !secret;

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="flex items-center justify-between gap-3 border-b border-border bg-card px-5 py-3 md:px-10">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandLockup size="sm" />
        </div>
        <button onClick={auth.logout} className="flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" data-testid="button-sign-out-account"><LogOut className="h-4 w-4" />Sign out</button>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-8 md:px-10 md:py-12">
        {canLeave && <Link href="/" className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" data-testid="link-back-to-workspace"><ArrowLeft className="h-4 w-4" />Back to workspace</Link>}
        <div className="eyebrow mb-2">Account security</div>
        <h1 className="text-3xl font-bold tracking-tight">{passwordEnabled || secret ? 'Your sign-in' : 'Set a password for this account'}</h1>
        <p className="mt-2 text-sm text-muted-foreground" data-testid="text-account-email">
          {sec.data?.email ? <>Signed in as <span className="font-medium text-foreground">{sec.data.email}</span>.</> : 'Signed in.'}
          {!passwordEnabled && !secret && ' GrantNorth now uses its own email and password sign-in. Set one now to keep access to your existing workspace and history.'}
        </p>
        <div className="ledger-rule my-6" />

        {secret ? (
          <div className="max-w-md">
            <RecoveryCodePanel key={secret.code} email={secret.email} code={secret.code}
              title={secret.kind === 'rotate' ? 'Your replacement recovery code' : secret.kind === 'enroll' ? 'Password set. Save your recovery code.' : 'Password changed. Save your new code.'}
              intro={secret.kind === 'rotate' ? 'Your previous recovery code no longer works.' : 'You stay signed in here. Other sessions may need to sign in again with the new password.'}
              continueLabel="Done, I saved it" onContinue={() => setSecret(null)} />
          </div>
        ) : sec.isLoading ? (
          <div className="space-y-3" aria-busy="true"><Skeleton className="h-6 w-48" /><Skeleton className="h-44 w-full" /></div>
        ) : sec.isError ? (
          <ErrorState title="Could not load account security" error={sec.error} onRetry={() => void sec.refetch()} />
        ) : (
          <div className="space-y-6">
            <section aria-labelledby="pw-h" className="rounded-md border border-card-border bg-card p-5 shadow-sm md:p-6">
              <h2 id="pw-h" className="text-lg font-semibold">{passwordEnabled ? 'Change password' : 'Create your password'}</h2>
              <p className="mb-4 mt-1 text-sm text-muted-foreground">{passwordEnabled ? 'A new recovery code is issued with every password change.' : 'Your name, memberships, and workspace history stay the same.'}</p>
              <form onSubmit={submitPw} noValidate className="space-y-4" data-testid="form-account-password">
                {passwordEnabled && <input type="text" name="username" autoComplete="username" value={accountEmail} readOnly hidden />}
                {passwordEnabled && <PasswordField id="acct-current" label="Current password" value={cur} onChange={setCur} autoComplete="current-password" testId="input-current-password" />}
                {!passwordEnabled && needsEmail && <TextField id="acct-email" label="Email to sign in with" type="email" testId="input-account-email" value={enrollEmail} onChange={(e) => setEnrollEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={254} />}
                <PasswordField id="acct-new" label="New password" value={next} onChange={setNext} autoComplete="new-password" testId="input-new-password" hint={`${PASSWORD_MIN} to 128 characters.`} />
                <PasswordField id="acct-confirm" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" testId="input-new-password-confirm" />
                {pwErr && <FormAlert testId="text-account-password-error">{pwErr}</FormAlert>}
                <Button type="submit" className="h-11 w-full sm:w-auto" disabled={pending} data-testid="button-save-password">{setPw.isPending ? 'Saving...' : passwordEnabled ? 'Change password' : 'Set password'}</Button>
              </form>
            </section>

            {passwordEnabled && (
              <section aria-labelledby="rc-h" className="rounded-md border border-dashed border-border bg-card/60 p-5 md:p-6">
                <h2 id="rc-h" className="text-lg font-semibold">Replace recovery code</h2>
                <p className="mb-4 mt-1 text-sm text-muted-foreground">Lost or exposed your code? Generate a new one. The old code stops working immediately. Email reset is not available.</p>
                <form onSubmit={submitRotate} noValidate className="space-y-4" data-testid="form-rotate-recovery">
                  <input type="text" name="username" autoComplete="username" value={accountEmail} readOnly hidden />
                  <PasswordField id="rc-current" label="Current password" value={rotCur} onChange={setRotCur} autoComplete="current-password" testId="input-rotate-current-password" />
                  {rotErr && <FormAlert testId="text-rotate-error">{rotErr}</FormAlert>}
                  <Button type="submit" variant="outline" className="h-11 w-full sm:w-auto" disabled={pending} data-testid="button-rotate-recovery-code">{rotate.isPending ? 'Generating...' : 'Generate new code'}</Button>
                </form>
              </section>
            )}
          </div>
        )}
        {passwordEnabled && !secret && !sec.isLoading && (
          <Link href="/" className="mt-8 inline-flex min-h-11 items-center text-sm font-semibold hover:underline" data-testid="link-continue-workspace">Continue to workspace</Link>
        )}
      </main>
    </div>
  );
}
