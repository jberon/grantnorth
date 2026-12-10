import { useState, type ReactNode } from 'react';
import { Eye, EyeOff, Copy, Download, Check, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/lib/format';
import { cn } from '@/lib/utils';

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export function normalizeEmail(v: string) {
  return v.trim().toLowerCase();
}

export function passwordProblem(pw: string, confirm?: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (pw.length > PASSWORD_MAX) return `Use no more than ${PASSWORD_MAX} characters.`;
  if (confirm !== undefined && pw !== confirm) return 'The two passwords do not match.';
  return null;
}

export function authErrorMessage(err: unknown, context: 'sign-in' | 'register' | 'recover' | 'account'): string {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') return 'Could not reach the server. Check your connection and try again.';
  if (status === 429) return 'Too many attempts. Wait a few minutes before trying again.';
  if (status >= 500) return 'The account service is temporarily unavailable. Please try again shortly.';
  if (context === 'sign-in' && (status === 401 || status === 400)) return 'That email and password do not match an account.';
  if (context === 'recover' && (status === 401 || status === 400)) return apiErrorMessage(err, 'That email and recovery code do not match. Check the code and try again.');
  if (context === 'register' && status === 409) return 'An account with that email already exists. Sign in, or use your recovery code if you forgot the password.';
  if (context === 'account' && status === 401) return apiErrorMessage(err, 'Your current password was not accepted.');
  return apiErrorMessage(err);
}

const inputCls = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base shadow-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring md:text-sm';

export function TextField({ id, label, hint, testId, className, ...rest }: { id: string; label: string; hint?: string; testId: string; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <input id={id} data-testid={testId} className={inputCls} aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function PasswordField({ id, label, value, onChange, autoComplete, testId, hint }: {
  id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; testId: string; hint?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <div className="relative">
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete}
          maxLength={PASSWORD_MAX} spellCheck={false} autoCapitalize="none" data-testid={testId} className={cn(inputCls, 'pr-12')}
          aria-describedby={hint ? `${id}-hint` : undefined} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={show}
          data-testid={`${testId}-toggle`} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function FormAlert({ children, testId }: { children: ReactNode; testId: string }) {
  return <div role="alert" data-testid={testId} className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">{children}</div>;
}

/** Shows a one-time recovery code held only in component memory. */
export function RecoveryCodePanel({ email, code, title, intro, continueLabel, pending, error, onContinue }: {
  email: string; code: string; title: string; intro: ReactNode; continueLabel: string; pending?: boolean; error?: string | null; onContinue: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied('ok'); } catch { setCopied('fail'); }
  };
  const download = () => {
    const text = `GrantNorth recovery code\n\nAccount: ${email}\nRecovery code: ${code}\n\nUse this code with your email to set a new password if you forget it.\nIt works once; a replacement is shown after each use.\nKeep it somewhere private, such as a password manager.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'grantnorth-recovery-code.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section aria-labelledby="recovery-h" data-testid="panel-recovery-code" className="space-y-4">
      <div className="flex items-center gap-2 text-[hsl(var(--chart-2))]"><KeyRound className="h-4 w-4" /><span className="eyebrow">Save this now</span></div>
      <h2 id="recovery-h" className="text-2xl font-bold tracking-tight">{title}</h2>
      <div className="text-sm text-muted-foreground">{intro}</div>
      <div className="rounded-md border border-card-border bg-card p-4 shadow-sm">
        <div className="font-mono text-[0.62rem] uppercase tracking-widest text-muted-foreground">Recovery code for <span data-testid="text-recovery-email">{email}</span></div>
        <div className="mt-2 select-all break-all font-mono text-lg font-semibold tracking-wider" data-testid="text-recovery-code">{code}</div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={() => void copy()} data-testid="button-copy-recovery-code">
            {copied === 'ok' ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}{copied === 'ok' ? 'Copied' : 'Copy'}
          </Button>
          <Button type="button" variant="outline" className="h-11" onClick={download} data-testid="button-download-recovery-code"><Download className="mr-2 h-4 w-4" />Download</Button>
        </div>
        {copied === 'fail' && <p className="mt-2 text-xs text-destructive" role="status">Copy was blocked by the browser. Select the code and copy it manually.</p>}
      </div>
      <ul className="space-y-1.5 text-xs text-muted-foreground">
        <li>Password reset by email is not available. This code is the only self-service way to reset your password.</li>
        <li>It is shown once and is not stored where it can be shown again. Any earlier code no longer works.</li>
        <li>If you lose both your password and this code, contact your workspace's verified owner or Admin. Recovery is not automatic.</li>
      </ul>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border bg-accent/50 p-3 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" data-testid="checkbox-recovery-saved" />
        <span>I saved this recovery code somewhere private.</span>
      </label>
      {error && <FormAlert testId="text-recovery-continue-error">{error}</FormAlert>}
      <Button type="button" size="lg" className="h-11 w-full" disabled={!saved || pending} onClick={onContinue} data-testid="button-recovery-continue">
        {pending ? 'Please wait...' : continueLabel}
      </Button>
    </section>
  );
}

const APP_PATH = /^\/(?!\/|\\)[A-Za-z0-9\-._~/%]*(\?[^#\s]*)?$/;

/** Returns a safe in-app path (relative to the router base) or '/'. */
export function safeReturnPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  try {
    const base = import.meta.env.BASE_URL.replace(/\/+$/, '');
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return '/';
    if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
    let path = url.pathname;
    if (base && (path === base || path.startsWith(`${base}/`))) path = path.slice(base.length) || '/';
    const full = `${path}${url.search}`;
    if (!APP_PATH.test(full)) return '/';
    if (/^\/(api|sign-in)(\/|$|\?)/.test(full)) return '/';
    return full;
  } catch {
    return '/';
  }
}
