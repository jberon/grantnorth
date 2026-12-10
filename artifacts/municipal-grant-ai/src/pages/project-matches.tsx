import { useState } from 'react';
import { Link, useParams } from 'wouter';
import { useGetProject, useGetProjectMatches, getGetProjectQueryKey, getGetProjectMatchesQueryKey } from '@workspace/api-client-react';
import { Sparkles, ExternalLink, Check, X, HelpCircle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, ErrorState, EmptyState, SourcePill, StatusPill, Notice, BackLink, usePageTitle } from '@/components/common';
import { SaveGrantButton } from '@/components/save-grant';
import { dateLabel, dateTimeLabel, fundingRange, money } from '@/lib/format';
import { cn } from '@/lib/utils';

function scoreTone(s: number) {
  return s >= 70 ? 'bg-[hsl(174_62%_32%)]' : s >= 40 ? 'bg-[hsl(38_85%_48%)]' : 'bg-[hsl(0_0%_60%)]';
}

export default function ProjectMatchesPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [run, setRun] = useState(false);
  const project = useGetProject(id, { query: { enabled: !!id, queryKey: getGetProjectQueryKey(id) } });
  const matches = useGetProjectMatches(id, { query: { enabled: !!id && run, queryKey: getGetProjectMatchesQueryKey(id), staleTime: 5 * 60_000 } });
  usePageTitle(project.data ? `Matches · ${project.data.title}` : 'Matches');
  const p = project.data;

  return (
    <div>
      <BackLink href={`/projects/${id}`} label={p?.title ?? 'Project'} />
      <PageHeader eyebrow="Opportunity fit" title={p ? `Funding fit for ${p.title}` : 'Funding fit'}
        description="Scores compare this project with current opportunities using listing text. They are advisory signals to prioritize your review, not eligibility determinations."
        actions={run
          ? <Button variant="outline" onClick={() => matches.refetch()} disabled={matches.isFetching} data-testid="button-rerun-matches"><RotateCw className={cn('mr-1.5 h-4 w-4', matches.isFetching && 'animate-spin')} />Re-run</Button>
          : <Button onClick={() => setRun(true)} disabled={!p} data-testid="button-run-matches"><Sparkles className="mr-1.5 h-4 w-4" />Find matching opportunities</Button>} />

      {p && (
        <div className="mb-5 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
          <span>{p.sector}</span><span>Funding needed <b className="font-mono text-foreground">{money(p.fundingRequired)}</b></span><span>Match available <b className="font-mono text-foreground">{money(p.matchAvailable)}</b></span>
        </div>
      )}

      {!run ? (
        <EmptyState icon={<Sparkles className="h-5 w-5" />} title="Run a fit check when you're ready" description="Matching searches live federal listings and your state records, which can take a few seconds. Nothing is queried until you ask." />
      ) : matches.isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : matches.isError || !matches.data ? (
        <ErrorState error={matches.error} onRetry={() => matches.refetch()} />
      ) : (
        <>
          <div className="mb-4 space-y-2">
            {matches.data.warning && <Notice>{matches.data.warning}</Notice>}
            <p className="text-xs text-muted-foreground">Evaluated {dateTimeLabel(matches.data.lastUpdated)} · {matches.data.items.length} opportunities</p>
          </div>
          {matches.data.items.length === 0 ? <EmptyState title="No opportunities to compare" description="Try again later, or add state programs manually from Discover." action={<Button size="sm" asChild><Link href="/discover">Go to Discover</Link></Button>} /> : (
            <ol className="space-y-4">
              {matches.data.items.map(({ opportunity: o, match: m }) => (
                <li key={o.id} className="rounded-md border border-card-border bg-card" data-testid={`card-match-${o.id}`}>
                  <div className="flex flex-col gap-4 p-4 md:flex-row md:items-start">
                    <div className="w-full shrink-0 md:w-28">
                      <div className="eyebrow">Fit score</div>
                      <div className="font-mono text-3xl font-semibold tabular" data-testid={`text-score-${o.id}`}>{m.score}<span className="text-sm text-muted-foreground">/100</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full origin-left', scoreTone(m.score))} style={{ transform: `scaleX(${m.score / 100})` }} /></div>
                      <div className="mt-1 text-[0.65rem] uppercase tracking-wide text-muted-foreground">Advisory</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2"><SourcePill source={o.source} method={o.provenance?.method} /><StatusPill status={o.status} /></div>
                      <Link href={`/grants/${encodeURIComponent(o.id)}`} className="font-semibold hover:underline">{o.title}</Link>
                      <div className="text-xs text-muted-foreground">{o.agency} · Deadline {dateLabel(o.deadline)} · <span className="font-mono">{fundingRange(o.fundingMin, o.fundingMax)}</span></div>
                      <div className="mt-3 grid gap-3 md:grid-cols-3">
                        <div><div className="eyebrow mb-1">Why it may fit</div>{m.reasons.length ? <ul className="space-y-1 text-sm">{m.reasons.map((x, i) => <li key={i} className="flex gap-1.5"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(174_62%_32%)]" />{x}</li>)}</ul> : <p className="text-xs text-muted-foreground">None identified.</p>}</div>
                        <div><div className="eyebrow mb-1">Possible disqualifiers</div>{m.disqualifiers.length ? <ul className="space-y-1 text-sm">{m.disqualifiers.map((x, i) => <li key={i} className="flex gap-1.5 text-destructive"><X className="mt-0.5 h-3.5 w-3.5 shrink-0" />{x}</li>)}</ul> : <p className="text-xs text-muted-foreground">None identified.</p>}</div>
                        <div><div className="eyebrow mb-1">Unknown — verify</div>{m.unknowns.length ? <ul className="space-y-1 text-sm">{m.unknowns.map((x, i) => <li key={i} className="flex gap-1.5 text-muted-foreground"><HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{x}</li>)}</ul> : <p className="text-xs text-muted-foreground">None listed.</p>}</div>
                      </div>
                      <p className="mt-3 border-t pt-2 text-xs text-muted-foreground">{m.disclaimer}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Evidence: {o.source === 'federal' ? 'Grants.gov listing' : o.source === 'state_feed' ? o.provenance?.publisher ?? 'official state feed' : o.provenance?.method === 'csv' ? 'CSV-imported state record' : 'manually entered state record'}, checked {dateTimeLabel(o.lastCheckedAt)}; {o.updatedAt ? `record updated ${dateLabel(o.updatedAt)}` : 'source update date not provided'}.
                        {o.sourceUrl && <> <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline">Official listing<ExternalLink className="h-3 w-3" /></a></>}
                      </p>
                    </div>
                    <div className="shrink-0"><SaveGrantButton opportunity={o} defaultProjectId={id} size="sm" /></div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
