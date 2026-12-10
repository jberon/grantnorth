import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@workspace/replit-auth-web';
import { useCreateMunicipality } from '@workspace/api-client-react';
import { Link } from 'wouter';
import { KeyRound, LogOut } from 'lucide-react';
import { MunicipalityForm } from '@/components/forms';
import { usePageTitle } from '@/components/common';
import { JoinWithCode } from '@/pages/settings';
import { apiErrorMessage } from '@/lib/format';
import { refreshWorkspace } from '@/lib/workspace-cache';
import { BrandLockup } from '@/components/brand';

export default function OnboardingPage({ userName }: { userName: string }) {
  usePageTitle('Set up your municipality');
  const { logout } = useAuth();
  const qc = useQueryClient();
  const create = useCreateMunicipality();
  const [err, setErr] = useState<string | null>(null);

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="flex items-center justify-between border-b border-border bg-card px-5 py-3 md:px-10">
        <div className="flex items-center gap-2.5">
          <BrandLockup size="sm" />
        </div>
        <div className="flex items-center gap-4">
          {userName && <span className="hidden text-xs text-muted-foreground sm:inline" data-testid="text-onboarding-user">{userName}</span>}
          <Link href="/account" className="flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" data-testid="link-account-security-onboarding"><KeyRound className="h-4 w-4" /><span className="hidden sm:inline">Account security</span><span className="sm:hidden">Account</span></Link>
          <button onClick={logout} className="flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" data-testid="button-sign-out-onboarding"><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10 md:px-10 md:py-14">
        <div className="rise">
          <div className="eyebrow mb-2">Welcome{userName ? `, ${userName}` : ''}</div>
          <h1 className="max-w-2xl text-3xl font-bold tracking-tight md:text-4xl">Which municipality are you seeking funding for?</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">Create a workspace, or join the one a colleague already set up. Only the name and state are needed now. Everything else can wait for the profile.</p>
        </div>
        <div className="ledger-rule my-8" />
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <section className="rise rise-2 rounded-md border border-card-border bg-card p-5 shadow-sm md:p-6" aria-labelledby="create-h">
            <div className="flex items-baseline gap-3"><span className="step-num" data-done="true">A</span><h2 id="create-h" className="text-lg font-semibold">Create a new workspace</h2></div>
            <p className="mb-5 ml-10 mt-1 text-sm text-muted-foreground">You become its Admin and can invite colleagues afterward.</p>
            <MunicipalityForm compact pending={create.isPending} serverError={err} submitLabel="Create and continue"
              onSubmit={(input) => { setErr(null); create.mutate({ data: input }, {
                onSuccess: (created) => refreshWorkspace(qc, created.id),
                onError: (e) => setErr(apiErrorMessage(e)),
              }); }} />
          </section>
          <section className="rise rise-3 h-fit rounded-md border border-dashed border-border bg-card/60 p-5 md:p-6" aria-labelledby="join-h">
            <div className="flex items-baseline gap-3"><span className="step-num">B</span><h2 id="join-h" className="text-lg font-semibold">Or join an existing one</h2></div>
            <p className="mb-5 ml-10 mt-1 text-sm text-muted-foreground">Ask an Admin for an invitation code from Team & settings. Codes expire.</p>
            <JoinWithCode />
          </section>
        </div>
      </main>
    </div>
  );
}
