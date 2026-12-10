import { Link, useLocation } from 'wouter';
import { useListApplications } from '@workspace/api-client-react';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader, ErrorState, EmptyState, StatusPill, TableSkeleton, usePageTitle } from '@/components/common';
import { dateLabel, relativeTime } from '@/lib/format';
import '@/components/responsive-table.css';

export default function ApplicationsPage() {
  usePageTitle('Applications');
  const [, navigate] = useLocation();
  const apps = useListApplications();
  const rows = apps.data ?? [];
  return (
    <div>
      <PageHeader eyebrow="Applications" title="Application workspaces"
        description="Drafts, checklists, and documents prepared here. Final submission happens in the funder's own system." />
      {apps.isLoading ? <TableSkeleton />
        : apps.isError ? <ErrorState error={apps.error} onRetry={() => apps.refetch()} />
        : rows.length === 0 ? <EmptyState icon={<FileText className="h-5 w-5" />} title="No applications started" description="Open a saved grant in the pipeline and choose Start application." action={<Button size="sm" asChild><Link href="/pipeline">Go to pipeline</Link></Button>} />
        : (
          <div className="overflow-hidden rounded-md border border-card-border bg-card">
            <div className="overflow-x-auto">
              <table role="table" aria-label="Application workspaces" className="rtable w-full text-sm md:min-w-[760px]">
                <thead className="bg-muted/60"><tr className="text-left">
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Opportunity</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Stage</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Sections reviewed</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Checklist</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Due</th>
                  <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Updated</th>
                </tr></thead>
                <tbody>
                  {rows.map((a) => {
                    const reviewed = a.sections.filter((s) => s.reviewed).length;
                    const done = a.checklist.filter((c) => c.done).length;
                    return (
                      <tr key={a.id} onClick={() => navigate(`/applications/${a.id}`)} className="cursor-pointer border-t hover:bg-accent/40" data-testid={`row-application-${a.id}`}>
                        <td data-primary className="max-w-[420px] px-4 py-3">
                          <Link href={`/applications/${a.id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-semibold hover:underline">{a.pipeline.opportunity.title}</Link>
                          <div className="text-xs text-muted-foreground">{a.pipeline.projectTitle ?? 'No project'}{a.missingInfo.length ? ` · ${a.missingInfo.length} missing items` : ''}</div>
                        </td>
                        <td data-label="Stage" className="px-4 py-3"><StatusPill status={a.pipeline.stage} /></td>
                        <td data-label="Sections reviewed" className="px-4 py-3">
                          <div className="font-mono tabular">{reviewed}/{a.sections.length}</div>
                          <div role="progressbar" aria-label="Sections reviewed" aria-valuemin={0} aria-valuemax={a.sections.length} aria-valuenow={reviewed} className="mt-1 ml-auto h-1 w-24 overflow-hidden md:ml-0 rounded-full bg-muted"><div className="h-full origin-left bg-[hsl(var(--chart-2))]" style={{ transform: `scaleX(${a.sections.length ? reviewed / a.sections.length : 0})` }} /></div>
                        </td>
                        <td data-label="Checklist" className="px-4 py-3 font-mono tabular">{done}/{a.checklist.length}</td>
                        <td data-label="Due" className="whitespace-nowrap px-4 py-3">{dateLabel(a.pipeline.dueDate ?? a.pipeline.opportunity.deadline)}</td>
                        <td data-label="Updated" className="whitespace-nowrap px-4 py-3 text-muted-foreground">{relativeTime(a.updatedAt)}</td>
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
