import { useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetProject, useUpdateProject, useDeleteProject, getGetProjectQueryKey, getListProjectsQueryKey, getGetDashboardQueryKey,
} from '@workspace/api-client-react';
import { ArrowLeft, Pencil, Trash2, Search, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Panel, ErrorState, EmptyState, StatusPill, DefRow, ConfirmDialog, usePageTitle } from '@/components/common';
import { ProjectForm } from '@/components/forms';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, money, dateLabel, dateTimeLabel, errorStatus } from '@/lib/format';

export default function ProjectDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { isAdmin } = useWorkspaceCtx();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const project = useGetProject(id, { query: { enabled: !!id, queryKey: getGetProjectQueryKey(id) } });
  const update = useUpdateProject();
  const del = useDeleteProject();
  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  usePageTitle(project.data?.title ?? 'Project');

  const back = <Link href="/projects" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline" data-testid="link-back-projects"><ArrowLeft className="h-4 w-4" />All projects</Link>;
  if (project.isLoading) return <div>{back}<Skeleton className="h-10 w-1/2" /><Skeleton className="mt-4 h-72" /></div>;
  if (project.isError || !project.data) {
    return <div>{back}{errorStatus(project.error) === 404 ? <EmptyState title="Project not found" description="It may have been deleted." /> : <ErrorState error={project.error} onRetry={() => project.refetch()} />}</div>;
  }
  const p = project.data;
  const gap = Math.max(0, p.fundingRequired - p.matchAvailable);
  const coverage = p.budget > 0 ? Math.min(1, p.matchAvailable / p.budget) : 0;

  return (
    <div>
      {back}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2"><StatusPill status={p.status} testId="status-project" /><span className="eyebrow">{p.sector}</span></div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-project-title">{p.title}</h1>
          {p.location && <p className="mt-1 text-sm text-muted-foreground">{p.location}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link href={`/projects/${p.id}/matches`} data-testid="link-project-matches"><Sparkles className="mr-1.5 h-4 w-4" />Check funding fit</Link></Button>
          <Button variant="outline" asChild><Link href="/discover" data-testid="link-find-funding"><Search className="mr-1.5 h-4 w-4" />Find funding</Link></Button>
          <Button variant="outline" onClick={() => { setFormError(null); setEditOpen(true); }} data-testid="button-edit-project"><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>
          {isAdmin && <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setConfirmOpen(true)} data-testid="button-delete-project"><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-card-border bg-card-border md:grid-cols-4">
        {[
          ['Total budget', money(p.budget), 'stat-budget'],
          ['Funding required', money(p.fundingRequired), 'stat-funding-required'],
          ['Local match', money(p.matchAvailable), 'stat-match'],
          ['Unfunded after match', money(gap), 'stat-gap'],
        ].map(([l, v, t]) => (
          <div key={t} className="bg-card px-4 py-4"><div className="eyebrow">{l}</div><div className="mt-2 font-mono text-xl font-semibold tabular" data-testid={t}>{v}</div></div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-1.5 w-40 overflow-hidden rounded-full bg-muted"><span className="block h-full origin-left bg-[hsl(var(--chart-2))]" style={{ transform: `scaleX(${coverage})` }} /></span>
        Match covers {(coverage * 100).toFixed(1)}% of budget
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <Panel title="Project description">
          {p.description ? <p className="whitespace-pre-line text-sm leading-relaxed">{p.description}</p> : <p className="text-sm text-muted-foreground">No description yet. A clear scope and community benefit statement helps judge funding fit.</p>}
          {p.timeline && <><div className="eyebrow mb-1 mt-5">Timeline</div><p className="text-sm">{p.timeline}</p></>}
        </Panel>
        <Panel title="Record" bodyClass="py-1">
          <dl>
            <DefRow label="Start date">{dateLabel(p.startDate)}</DefRow>
            <DefRow label="End date">{dateLabel(p.endDate)}</DefRow>
            <DefRow label="Saved grants"><span data-testid="text-saved-grants">{p.savedGrants}</span></DefRow>
            <DefRow label="Created">{dateTimeLabel(p.createdAt)}</DefRow>
            <DefRow label="Last updated">{dateTimeLabel(p.updatedAt)}</DefRow>
          </dl>
        </Panel>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Edit project</DialogTitle><DialogDescription>Changes are visible to everyone in this municipality.</DialogDescription></DialogHeader>
          <ProjectForm initial={p} pending={update.isPending} serverError={formError} submitLabel="Save changes" onCancel={() => setEditOpen(false)}
            onSubmit={(input) => update.mutate({ id: p.id, data: input }, {
              onSuccess: (u) => {
                qc.setQueryData(getGetProjectQueryKey(id), u);
                qc.invalidateQueries({ queryKey: getListProjectsQueryKey() });
                qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
                setEditOpen(false); toast({ title: 'Project saved' });
              },
              onError: (e) => setFormError(apiErrorMessage(e)),
            })} />
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} title="Delete this project?"
        description={<>"{p.title}" will be permanently deleted. Saved grants linked to it will be unlinked. This cannot be undone.</>}
        pending={del.isPending}
        onConfirm={() => del.mutate({ id: p.id }, {
          onSuccess: () => {
            qc.removeQueries({ queryKey: getGetProjectQueryKey(id) });
            qc.invalidateQueries({ queryKey: getListProjectsQueryKey() });
            qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
            toast({ title: 'Project deleted' }); navigate('/projects');
          },
          onError: (e) => { setConfirmOpen(false); toast({ title: 'Delete failed', description: apiErrorMessage(e), variant: 'destructive' }); },
        })} />
    </div>
  );
}
