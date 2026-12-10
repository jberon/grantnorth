import { Link } from 'wouter';
import { useGetDashboard, useListActivity, type Dashboard, type Municipality } from '@workspace/api-client-react';
import { ArrowRight, Search, FolderPlus, Check } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { PageHeader, Panel, ErrorState, StatusPill, usePageTitle } from '@/components/common';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { money, moneyCompact, dateLabel, daysUntil, relativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import '@/components/responsive-table.css';

function Stat({ label, value, note, testId, href }: { label: string; value: string; note: string; testId: string; href: string }) {
  return (
    <Link href={href} className="group flex flex-col gap-2 bg-card px-4 py-4 transition-colors hover:bg-muted/50" data-testid={`link-${testId}`}>
      <div className="eyebrow">{label}</div>
      <div className="font-mono text-2xl font-semibold tabular" data-testid={testId}>{value}</div>
      <div className="text-xs text-muted-foreground">{note}</div>
    </Link>
  );
}

function SetupGuide({ d, m, isAdmin }: { d: Dashboard; m: Municipality; isAdmin: boolean }) {
  const profileDone = !!(m.contactName && m.contactEmail && m.priorities.length > 0);
  const steps = [
    { done: profileDone, title: 'Complete the municipal profile', body: 'Contacts, UEI, and priorities are reused in every application draft.', href: '/municipality', cta: isAdmin ? 'Open profile' : 'View profile', id: 'profile' },
    { done: d.projectCount > 0, title: 'Describe a project that needs funding', body: 'Budget, funding gap, and match available drive relevance checks.', href: '/projects', cta: 'Add project', id: 'project' },
    { done: d.savedGrants > 0, title: 'Save an opportunity to the pipeline', body: 'Search public listings and save the ones worth evaluating.', href: '/discover', cta: 'Find funding', id: 'save' },
    { done: d.applicationCount > 0, title: 'Start an application', body: 'Turn a saved opportunity into a checklist and drafted sections for review.', href: '/pipeline', cta: 'Open pipeline', id: 'apply' },
  ];
  const next = steps.findIndex((s) => !s.done);
  if (next === -1) return null;
  return (
    <section className="rise mb-6 rounded-md border border-card-border bg-card shadow-sm" data-testid="panel-setup-guide" aria-labelledby="setup-h">
      <div className="flex items-baseline justify-between border-b border-border px-5 py-3">
        <h2 id="setup-h" className="text-sm font-semibold">Getting set up</h2>
        <span className="font-mono text-xs text-muted-foreground tabular" data-testid="text-setup-progress">{steps.filter((s) => s.done).length} of {steps.length} done</span>
      </div>
      <ol className="divide-y divide-border">
        {steps.map((s, i) => (
          <li key={s.id} className={cn('flex items-center gap-4 px-5 py-3.5', i === next && 'bg-accent/50')} data-testid={`step-setup-${s.id}`}>
            <span className="step-num" data-done={s.done}>{s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className={cn('text-sm font-medium', s.done && 'text-muted-foreground line-through decoration-border')}>{s.title}</div>
              {i === next && <div className="text-xs text-muted-foreground">{s.body}</div>}
            </div>
            {!s.done && (
              <Button size="sm" variant={i === next ? 'default' : 'ghost'} asChild data-testid={`button-setup-${s.id}`}>
                <Link href={s.href}>{s.cta}</Link>
              </Button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Quiet({ children, href, cta, testId }: { children: string; href?: string; cta?: string; testId?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground">
      <span>{children}</span>
      {href && cta && <Link href={href} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline" data-testid={testId}>{cta}<ArrowRight className="h-3 w-3" /></Link>}
    </div>
  );
}

const more = (href: string, label: string, testId?: string) => (
  <Link href={href} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline" data-testid={testId}>{label}<ArrowRight className="h-3 w-3" /></Link>
);

export default function DashboardPage() {
  usePageTitle('Dashboard');
  const { municipality, isAdmin } = useWorkspaceCtx();
  const dash = useGetDashboard();
  const activity = useListActivity();

  return (
    <div>
      <PageHeader
        eyebrow={[municipality.name, municipality.state].filter(Boolean).join(' · ')}
        title="Funding overview"
        description="What your team is pursuing, what is due next, and which projects still need money."
        actions={<>
          <Button variant="outline" asChild data-testid="button-dashboard-projects"><Link href="/projects"><FolderPlus className="mr-1.5 h-4 w-4" />Projects</Link></Button>
          <Button asChild data-testid="button-dashboard-discover"><Link href="/discover"><Search className="mr-1.5 h-4 w-4" />Find funding</Link></Button>
        </>}
      />

      {dash.isLoading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border md:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-none" />)}</div>
          <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
        </div>
      ) : dash.isError || !dash.data ? (
        <ErrorState error={dash.error} onRetry={() => dash.refetch()} />
      ) : (
        <>
          <SetupGuide d={dash.data} m={municipality} isAdmin={isAdmin} />

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-card-border bg-card-border md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Open saved" value={String(dash.data.openOpportunities)} note="Saved and still open" testId="stat-open-opportunities" href="/pipeline" />
            <Stat label="Saved grants" value={String(dash.data.savedGrants)} note="All tracked opportunities" testId="stat-saved-grants" href="/pipeline" />
            <Stat label="Applications" value={String(dash.data.activeApplications)} note="In preparation" testId="stat-active-applications" href="/applications" />
            <Stat label="Awarded" value={moneyCompact(dash.data.awardedFunding)} note="Recorded awards" testId="stat-awarded" href="/awards" />
            <Stat label="Pending tasks" value={String(dash.data.pendingTasks)} note="Not yet complete" testId="stat-pending-tasks" href="/tasks" />
            <Stat label="Projects" value={String(dash.data.projectCount)} note="On file" testId="stat-projects" href="/projects" />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <Panel title="Upcoming deadlines" action={more('/pipeline', 'Pipeline')} bodyClass="p-0">
              {dash.data.upcomingDeadlines.length === 0 ? (
                <Quiet href="/discover" cta="Search opportunities" testId="link-empty-deadlines">No deadlines yet. They appear when saved opportunities have due dates.</Quiet>
              ) : (
                <ul className="divide-y divide-border">
                  {dash.data.upcomingDeadlines.map((r) => {
                    const due = r.dueDate ?? r.opportunity.deadline;
                    const d = daysUntil(due);
                    return (
                      <li key={r.id} className="flex items-center gap-4 px-4 py-3" data-testid={`row-deadline-${r.id}`}>
                        <div className={cn('w-14 shrink-0 rounded-sm border py-1 text-center font-mono', d !== null && d <= 14 ? 'border-destructive/40 text-destructive' : 'border-border text-foreground')}>
                          <div className="text-base font-semibold tabular leading-none">{d === null ? '—' : d < 0 ? 'Past' : d}</div>
                          <div className="text-[0.6rem] uppercase">{d === null ? 'no date' : d >= 0 ? 'days' : ''}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <Link href={`/pipeline/${r.id}`} className="block truncate text-sm font-semibold hover:underline" data-testid={`link-deadline-${r.id}`}>{r.opportunity.title}</Link>
                          <div className="truncate text-xs text-muted-foreground">{r.opportunity.agency}{r.projectTitle ? ` · ${r.projectTitle}` : ''}</div>
                        </div>
                        <div className="hidden text-right sm:block">
                          <div className="text-xs font-medium">{dateLabel(due)}</div>
                          <div className="text-[0.7rem] text-muted-foreground">{r.stage}</div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            <Panel title="Saved grants by stage" action={more('/pipeline', 'Pipeline')}>
              {dash.data.stages.every((s) => s.count === 0) ? (
                <p className="text-sm text-muted-foreground">Nothing tracked yet. Stage counts appear once you save an opportunity.</p>
              ) : (
                <ul className="space-y-2.5">
                  {(() => {
                    const max = Math.max(1, ...dash.data.stages.map((s) => s.count));
                    return dash.data.stages.map((s) => (
                      <li key={s.stage} className="grid grid-cols-[96px_1fr_32px] items-center gap-3 text-sm">
                        <span className="text-muted-foreground">{s.stage}</span>
                        <span className="h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full origin-left rounded-full bg-[hsl(var(--chart-2))]" style={{ transform: `scaleX(${s.count / max})` }} /></span>
                        <span className="text-right font-mono tabular" data-testid={`stat-stage-${s.stage}`}>{s.count}</span>
                      </li>
                    ));
                  })()}
                </ul>
              )}
            </Panel>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
            <Panel title="Projects needing funding" action={more('/projects', 'All projects')} bodyClass="p-0">
              {dash.data.projects.length === 0 ? (
                <Quiet href="/projects" cta="Add project" testId="link-empty-projects">No projects on file.</Quiet>
              ) : (
                <div className="overflow-x-auto">
                  <table role="table" aria-label="Projects needing funding" className="rtable w-full text-sm">
                    <thead><tr className="border-b text-left"><th scope="col" role="columnheader" className="eyebrow px-4 py-2 font-normal">Project</th><th scope="col" role="columnheader" className="eyebrow px-4 py-2 font-normal">Status</th><th scope="col" role="columnheader" className="eyebrow px-4 py-2 text-right font-normal">Gap</th></tr></thead>
                    <tbody>
                      {dash.data.projects.map((p) => (
                        <tr key={p.id} className="border-b last:border-0 hover:bg-muted/50">
                          <td data-primary className="px-4 py-2.5"><Link href={`/projects/${p.id}`} className="font-medium hover:underline" data-testid={`link-dash-project-${p.id}`}>{p.title}</Link><div className="text-xs text-muted-foreground">{p.sector}</div></td>
                          <td data-label="Status" className="px-4 py-2.5"><StatusPill status={p.status} /></td>
                          <td data-label="Gap" className="px-4 py-2.5 text-right font-mono tabular">{money(p.fundingRequired)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <div className="flex flex-col gap-6">
              <Panel title="Open tasks" action={more('/tasks', 'All tasks', 'link-dash-tasks')}>
                {dash.data.tasks.length === 0 ? <p className="text-sm text-muted-foreground">No pending tasks.</p> : (
                  <ul className="space-y-2.5">
                    {dash.data.tasks.slice(0, 6).map((t) => (
                      <li key={t.id} className="flex items-start justify-between gap-3 text-sm" data-testid={`row-task-${t.id}`}>
                        <div className="min-w-0"><div className="font-medium">{t.title}</div><div className="truncate text-xs text-muted-foreground">{[t.owner, t.grantTitle].filter(Boolean).join(' · ')}</div></div>
                        <span className="shrink-0 text-xs text-muted-foreground">{dateLabel(t.dueDate)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title="Recent activity">
                {activity.isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-8" />)}</div>
                  : activity.isError ? <ErrorState error={activity.error} onRetry={() => activity.refetch()} />
                  : (activity.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
                  : (
                    <ol className="space-y-3 border-l border-border pl-4">
                      {(activity.data ?? []).slice(0, 8).map((a) => (
                        <li key={a.id} className="relative text-sm" data-testid={`row-activity-${a.id}`}>
                          <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-[hsl(var(--chart-2))]" />
                          <div><span className="font-medium">{a.actor}</span> <span className="text-foreground/80">{a.action}</span></div>
                          <div className="text-xs text-muted-foreground">{a.entityType} · {relativeTime(a.createdAt)}</div>
                        </li>
                      ))}
                    </ol>
                  )}
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
