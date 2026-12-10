import { useRef, useState } from 'react';
import { Link } from 'wouter';
import {
  ArrowRight, FolderKanban, Search, Scale, Layers, FileText, Award, Users, ShieldCheck, Menu, X, ChevronDown, Upload, KeyRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/components/common';
import { BrandLockup } from '@/components/brand';

const NAV = [
  { href: '#workflow', label: 'Workflow' },
  { href: '#capabilities', label: 'Capabilities' },
  { href: '#team', label: 'Team access' },
  { href: '#questions', label: 'Questions' },
];

const STAGES = [
  { n: '01', icon: FolderKanban, title: 'Describe the project', body: 'Project profiles hold scope, total budget, funding need and the local match your municipality can commit.' },
  { n: '02', icon: Search, title: 'Discover funding', body: 'Search live federal listings from Grants.gov. Add state opportunities by hand or import them from CSV.' },
  { n: '03', icon: Scale, title: 'Review the match', body: 'Each project-to-opportunity match shows its reasons, so staff can judge fit. It is not an eligibility ruling.' },
  { n: '04', icon: Layers, title: 'Run the pipeline', body: 'Save grants to a pipeline with owners, stages, tasks and deadlines that the whole team can see.' },
  { n: '05', icon: FileText, title: 'Draft and review', body: 'AI-assisted drafts, editable checklists, private supporting documents, human review, then export.' },
  { n: '06', icon: Award, title: 'Manage the award', body: 'Record the actual award amount, enter expenses manually and track reporting milestones.' },
];

const QUESTIONS = [
  { id: 'discovery', question: 'Where do the funding opportunities come from?', answer: 'Federal opportunities come from Grants.gov, with source links and freshness information. Your team can add state programs individually or import a CSV. State feeds are not automatically connected, and eligibility always needs to be checked with the funding agency.' },
  { id: 'applications', question: 'Does the platform submit applications for us?', answer: 'You prepare, review and export your application here, then submit through the funding agency’s own system. AI helps draft the text; your team checks the facts and requirements. The platform does not guarantee eligibility, funding or government certification.' },
  { id: 'reporting', question: 'Can we track deadlines and grant spending?', answer: 'Yes. Keep tasks and reporting milestones alongside the grant, record the actual award and enter expenses as they occur. These are your team’s records—not a connection to your accounting system. Automated reminder emails are not connected.' },
  { id: 'accounts', question: 'What do we need to get started?', answer: 'Create an account with your own email and password, then set up a municipal workspace or join with a single-use invitation code. Save your private recovery code when you register: it is how you reset a forgotten password without email.' },
  { id: 'data', question: 'Will our workspace contain example records?', answer: 'No. Your workspace starts empty. Add your municipality, projects and grant records, then work with actual opportunities from official sources. The workflow diagram on this page explains the process; it is not a sample municipality or live customer data.' },
];

function Brand() {
  return (
    <BrandLockup />
  );
}

function PrimaryCtas({ signedIn, dark }: { signedIn?: boolean; dark?: boolean }) {
  if (signedIn) {
    return (
      <Button asChild size="lg" className="h-11 w-full sm:w-auto">
        <Link href="/" data-testid="link-open-workspace">Open your workspace<ArrowRight /></Link>
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Button asChild size="lg" className={`h-11 w-full sm:w-auto ${dark ? 'bg-sidebar-primary text-sidebar-primary-foreground border-transparent' : ''}`}>
        <Link href="/sign-in?mode=register" data-testid="link-create-account">Create account<ArrowRight /></Link>
      </Button>
      <Button asChild size="lg" variant="outline" className={`h-11 w-full sm:w-auto ${dark ? 'text-white [border-color:hsl(var(--sidebar-border))]' : 'bg-card'}`}>
        <Link href="/sign-in" data-testid="link-sign-in-hero">Sign in</Link>
      </Button>
    </div>
  );
}

function WorkflowDiagram() {
  return (
    <figure aria-label="Diagram of the grant workflow stages" className="rounded-lg border border-card-border bg-card p-5 shadow-sm">
      <figcaption className="eyebrow mb-4 flex items-center justify-between"><span>Workflow diagram</span><span>Illustrative</span></figcaption>
      <ol className="relative space-y-1">
        {STAGES.map((s, i) => (
          <li key={s.n} className="lp-fade relative flex items-center gap-3 rounded-md px-0 py-2" style={{ animationDelay: `${0.15 + i * 0.06}s` }}>
            <span className="step-num bg-card" data-variant="overview">{s.n.slice(1)}</span>
            <s.icon className="h-4 w-4 text-[hsl(var(--chart-2))]" aria-hidden />
            <span className="text-sm font-medium">{s.title}</span>
          </li>
        ))}
      </ol>
      <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">Final submission happens with the funding agency, outside the platform.</div>
    </figure>
  );
}

export default function LandingPage({ signedIn }: { signedIn?: boolean }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  usePageTitle('Municipal grant management');
  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <style>{`
        .lp-fade{animation:rise .55s cubic-bezier(.2,.7,.2,1) both}
        .lp-grid{background-image:linear-gradient(hsl(var(--border)/.6) 1px,transparent 1px),linear-gradient(90deg,hsl(var(--border)/.6) 1px,transparent 1px);background-size:32px 32px;mask-image:linear-gradient(180deg,#000 10%,transparent 85%)}
        html{scroll-behavior:smooth}
        @media (prefers-reduced-motion: reduce){.lp-fade{animation:none}html{scroll-behavior:auto}}
      `}</style>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2" data-testid="link-skip">Skip to content</a>

      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur" onKeyDown={(event) => {
        if (event.key === 'Escape' && open) { setOpen(false); menuButton.current?.focus(); }
      }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 md:px-8">
          <a href="#top" className="flex min-h-11 items-center" data-testid="link-brand"><Brand /></a>
          <nav aria-label="Page sections" className="hidden items-center gap-6 lg:flex">
            {NAV.map((n) => <a key={n.href} href={n.href} className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground" data-testid={`link-nav-${n.href.slice(1)}`}>{n.label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            {signedIn ? (
              <Button asChild size="sm" className="hidden h-11 sm:inline-flex"><Link href="/" data-testid="link-header-workspace">Workspace</Link></Button>
            ) : (<>
              <Link href="/sign-in" className="hidden min-h-11 items-center px-2 text-sm font-medium hover:underline sm:flex" data-testid="link-header-sign-in">Sign in</Link>
              <Button asChild size="sm" className="hidden h-11 sm:inline-flex"><Link href="/sign-in?mode=register" data-testid="link-header-create-account">Create account</Link></Button>
            </>)}
            <Button ref={menuButton} variant="ghost" size="icon" className="h-11 w-11 lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="lp-mobile-nav" onClick={() => setOpen(!open)} data-testid="button-mobile-menu">
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>
        {open && (
          <nav id="lp-mobile-nav" aria-label="Page sections" className="border-t border-border px-4 py-2 lg:hidden">
            {NAV.map((n) => <a key={n.href} href={n.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center text-sm font-medium" data-testid={`link-mobile-${n.href.slice(1)}`}>{n.label}</a>)}
            {!signedIn && <Link href="/sign-in" className="flex min-h-11 items-center text-sm font-medium sm:hidden" data-testid="link-mobile-sign-in">Sign in</Link>}
            <Link href={signedIn ? '/' : '/sign-in?mode=register'} className="flex min-h-11 items-center text-sm font-semibold sm:hidden" data-testid="link-mobile-start">{signedIn ? 'Open your workspace' : 'Create account'}</Link>
          </nav>
        )}
      </header>

      <main id="main">
        <section id="top" className="relative overflow-hidden">
          <div aria-hidden className="lp-grid pointer-events-none absolute inset-0" />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-12 md:px-8 md:pt-20 lg:grid-cols-[1.25fr_1fr] lg:items-center">
            <div className="lp-fade">
              <div className="eyebrow mb-4">Grant-seeker workspace for U.S. municipalities</div>
              <h1 className="text-[2.1rem] font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.4rem]">
                From municipal project to grant award, in one shared record.
              </h1>
              <div className="ledger-rule my-6 w-48" />
              <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
                GrantNorth helps city, town and county staff find federal and state funding for real projects, decide what to pursue, draft applications with AI assistance, and keep track of awards once they arrive.
              </p>
              <div className="mt-8"><PrimaryCtas signedIn={signedIn} /></div>
            </div>
            <div className="lp-fade" style={{ animationDelay: '.1s' }}><WorkflowDiagram /></div>
          </div>
        </section>

        <section id="workflow" aria-labelledby="h-workflow" className="scroll-mt-20 border-y border-border bg-card">
          <div className="mx-auto max-w-6xl px-4 py-16 md:px-8 md:py-20">
            <div className="max-w-2xl">
              <div className="eyebrow mb-2">How it works</div>
              <h2 id="h-workflow" className="text-3xl font-bold tracking-tight">Six steps your team already does, kept in one place.</h2>
            </div>
            <ol className="mt-10 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
              {STAGES.map((s) => (
                <li key={s.n} className="bg-card p-6" data-testid={`card-stage-${s.n}`}>
                  <div className="flex items-center justify-between">
                    <s.icon className="h-5 w-5 text-[hsl(var(--chart-2))]" aria-hidden />
                    <span className="font-mono text-xs text-muted-foreground">{s.n}</span>
                  </div>
                  <h3 className="mt-4 font-semibold">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="capabilities" aria-labelledby="h-cap" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-16 md:px-8 md:py-20">
            <div className="eyebrow mb-2">Capabilities in detail</div>
            <h2 id="h-cap" className="max-w-2xl text-3xl font-bold tracking-tight">Built around how public funding actually gets won and managed.</h2>
            <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_1fr]">
              <article className="rounded-lg border border-card-border bg-card p-6 lg:row-span-2">
                <Search className="h-5 w-5 text-[hsl(var(--chart-2))]" aria-hidden />
                <h3 className="mt-4 text-xl font-semibold">Discovery that tells you where listings come from</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Search actual Grants.gov opportunities with source links and freshness information. State programs are added by your staff, one at a time or by CSV import, so each listing has a clear source.</p>
                <dl className="mt-6 divide-y divide-border rounded-md border border-border text-sm">
                  <div className="flex items-center justify-between gap-3 p-3"><dt className="flex items-center gap-2"><Search className="h-4 w-4" aria-hidden />Federal</dt><dd className="font-mono text-xs text-muted-foreground">Grants.gov, live</dd></div>
                  <div className="flex items-center justify-between gap-3 p-3"><dt className="flex items-center gap-2"><FileText className="h-4 w-4" aria-hidden />State</dt><dd className="font-mono text-xs text-muted-foreground">Manual entry</dd></div>
                  <div className="flex items-center justify-between gap-3 p-3"><dt className="flex items-center gap-2"><Upload className="h-4 w-4" aria-hidden />State, bulk</dt><dd className="font-mono text-xs text-muted-foreground">CSV import</dd></div>
                </dl>
                <h3 className="mt-8 text-xl font-semibold">Matching you can read</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Matches compare an opportunity against a project profile and explain why it may fit. Eligibility is always yours to confirm with the funding agency.</p>
              </article>
              <article className="rounded-lg border border-card-border bg-card p-6">
                <FileText className="h-5 w-5 text-[hsl(var(--chart-2))]" aria-hidden />
                <h3 className="mt-4 text-xl font-semibold">Drafts staff stay in charge of</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Use AI to help draft narrative sections, work through editable checklists, attach private documents, and review the text before exporting for submission through the agency's own channel.</p>
              </article>
              <article className="rounded-lg border border-card-border bg-card p-6">
                <Award className="h-5 w-5 text-[hsl(var(--chart-2))]" aria-hidden />
                <h3 className="mt-4 text-xl font-semibold">Post-award, not an afterthought</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Record the actual award amount, enter expenses as they occur and track reporting milestones against the grant.</p>
              </article>
            </div>
          </div>
        </section>

        <section id="team" aria-labelledby="h-team" className="scroll-mt-20 bg-sidebar text-sidebar-foreground">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:px-8 md:py-20 lg:grid-cols-2">
            <div>
              <div className="mb-2 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-sidebar-foreground/60">Team access</div>
              <h2 id="h-team" className="text-3xl font-bold tracking-tight text-white">A private workspace for each municipality.</h2>
              <p className="mt-4 text-sidebar-foreground/75">Your municipality's projects, documents and financial records are only available to its signed-in members.</p>
            </div>
            <ul className="space-y-4">
              {[
                { icon: ShieldCheck, t: 'Admin and Member roles', b: 'Admins manage the workspace and team. Members work on projects, pipeline and applications.' },
                { icon: KeyRound, t: 'Single-use invite codes', b: 'Admins issue a code for each colleague. Each code can be used once to join.' },
                { icon: Users, t: 'Independent accounts', b: 'Everyone signs in with their own email and password.' },
              ].map((x) => (
                <li key={x.t} className="flex gap-4 rounded-md border border-sidebar-border p-4">
                  <x.icon className="mt-0.5 h-5 w-5 shrink-0 text-sidebar-primary" aria-hidden />
                  <div><h3 className="font-semibold text-white">{x.t}</h3><p className="mt-1 text-sm text-sidebar-foreground/70">{x.b}</p></div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="questions" aria-labelledby="h-questions" className="scroll-mt-20">
          <div className="mx-auto max-w-4xl px-4 py-16 md:px-8 md:py-20">
            <div className="eyebrow mb-2">Plain answers</div>
            <h2 id="h-questions" className="text-3xl font-bold tracking-tight">A few things worth knowing.</h2>
            <div className="mt-8 divide-y divide-border rounded-lg border border-card-border bg-card">
              {QUESTIONS.map((item) => (
                <details key={item.id} className="group" data-testid={`faq-${item.id}`}>
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 p-4 font-medium [&::-webkit-details-marker]:hidden">
                    {item.question}<ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
                  </summary>
                  <p className="px-4 pb-5 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="h-start" className="border-t border-border bg-card">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-14 md:flex-row md:items-center md:justify-between md:px-8">
            <div>
              <h2 id="h-start" className="text-2xl font-bold tracking-tight">Start your municipality's workspace.</h2>
              <p className="mt-2 text-sm text-muted-foreground">Create an account, then start a workspace or join one with an invite code.</p>
            </div>
            <PrimaryCtas signedIn={signedIn} />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between md:px-8">
          <Brand />
          <p>Opportunity listings come from public sources. Applications are submitted to the funding agency outside this platform.</p>
        </div>
      </footer>
    </div>
  );
}
