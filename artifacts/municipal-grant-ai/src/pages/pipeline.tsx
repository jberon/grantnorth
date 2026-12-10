import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useListPipeline, useListProjects, getListPipelineQueryKey, getListProjectsQueryKey, Stage, type ListPipelineParams } from '@workspace/api-client-react';
import { Search, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader, ErrorState, EmptyState, StatusPill, SourcePill, TableSkeleton, usePageTitle } from '@/components/common';
import { dateLabel, daysUntil, fundingRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import '@/components/responsive-table.css';

export default function PipelinePage() {
  usePageTitle('Pipeline');
  const [, navigate] = useLocation();
  const [stage, setStage] = useState('all');
  const [projectId, setProjectId] = useState('all');
  const params: ListPipelineParams = { ...(stage !== 'all' ? { stage: stage as Stage } : {}), ...(projectId !== 'all' ? { projectId } : {}) };
  const pipeline = useListPipeline(params, { query: { queryKey: getListPipelineQueryKey(params) } });
  const projects = useListProjects(undefined, { query: { queryKey: getListProjectsQueryKey() } });
  const filtered = stage !== 'all' || projectId !== 'all';
  const rows = pipeline.data ?? [];

  return (
    <div>
      <PageHeader eyebrow="Pipeline" title="Saved grants" description="Every opportunity your team is tracking, from first look to decision."
        actions={<Button asChild><Link href="/discover" data-testid="link-pipeline-discover"><Search className="mr-1.5 h-4 w-4" />Find opportunities</Link></Button>} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <Select value={stage} onValueChange={setStage}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by stage" data-testid="select-filter-stage"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All stages</SelectItem>{Object.values(Stage).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={projectId} onValueChange={setProjectId}>
          <SelectTrigger className="sm:w-72" aria-label="Filter by project" data-testid="select-filter-project"><SelectValue /></SelectTrigger>
          <SelectContent className="max-h-72"><SelectItem value="all">All projects</SelectItem>{(projects.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {pipeline.isLoading ? <TableSkeleton />
        : pipeline.isError ? <ErrorState error={pipeline.error} onRetry={() => pipeline.refetch()} />
        : rows.length === 0 ? (filtered
          ? <EmptyState title="Nothing in this view" action={<Button size="sm" variant="outline" onClick={() => { setStage('all'); setProjectId('all'); }}>Clear filters</Button>} />
          : <EmptyState icon={<Layers className="h-5 w-5" />} title="No saved grants yet" description="Save an opportunity from Discover or a project's matches to start tracking it here." action={<Button size="sm" asChild><Link href="/discover">Search opportunities</Link></Button>} />)
        : (
          <div className="overflow-hidden rounded-md border border-card-border bg-card">
            <div className="overflow-x-auto">
              <table role="table" aria-label="Saved grants" className="rtable w-full text-sm md:min-w-[820px]">
                <thead className="bg-muted/60"><tr className="text-left">
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Opportunity</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Stage</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Project</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Owner</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Due</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Award range</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const due = r.dueDate ?? r.opportunity.deadline;
                    const d = daysUntil(due);
                    return (
                      <tr key={r.id} onClick={() => navigate(`/pipeline/${r.id}`)} className="cursor-pointer border-t hover:bg-accent/40" data-testid={`row-pipeline-${r.id}`}>
                        <td data-primary className="max-w-[420px] px-4 py-3">
                          <Link href={`/pipeline/${r.id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-semibold hover:underline" data-testid={`link-pipeline-${r.id}`}>{r.opportunity.title}</Link>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><SourcePill source={r.opportunity.source} method={r.opportunity.provenance?.method} />{r.opportunity.agency}</div>
                        </td>
                        <td data-label="Stage" className="px-4 py-3"><StatusPill status={r.stage} /></td>
                        <td data-label="Project" className="px-4 py-3 text-muted-foreground">{r.projectTitle ?? '—'}</td>
                        <td data-label="Owner" className="px-4 py-3">{r.owner || <span className="text-muted-foreground">Unassigned</span>}</td>
                        <td data-label="Due" className="whitespace-nowrap px-4 py-3">
                          <div>{dateLabel(due)}</div>
                          {d !== null && d >= 0 && !['Submitted', 'Awarded', 'Declined', 'Closed'].includes(r.stage) && <div className={cn('text-xs', d <= 14 ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{d} days</div>}
                        </td>
                        <td data-label="Award range" className="whitespace-nowrap px-4 py-3 text-right font-mono tabular">{fundingRange(r.opportunity.fundingMin, r.opportunity.fundingMax)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
    </div>
  );
}
