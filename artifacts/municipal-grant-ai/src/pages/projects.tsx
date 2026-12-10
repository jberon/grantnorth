import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useListProjects, useCreateProject, getListProjectsQueryKey, getGetDashboardQueryKey,
  ProjectInputSector, ProjectInputStatus, type ListProjectsParams,
} from '@workspace/api-client-react';
import { Plus, Search, FolderKanban } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { PageHeader, ErrorState, EmptyState, StatusPill, usePageTitle } from '@/components/common';
import { ProjectForm } from '@/components/forms';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, money, dateLabel } from '@/lib/format';
import '@/components/responsive-table.css';

export default function ProjectsPage() {
  usePageTitle('Projects');
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [sector, setSector] = useState('all');
  const [status, setStatus] = useState('all');
  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDebouncedQ(q.trim()), 250);
    return () => window.clearTimeout(timer.current);
  }, [q]);

  const params: ListProjectsParams = {
    ...(debouncedQ ? { q: debouncedQ } : {}),
    ...(sector !== 'all' ? { sector } : {}),
    ...(status !== 'all' ? { status } : {}),
  };
  const projects = useListProjects(params, { query: { queryKey: getListProjectsQueryKey(params) } });
  const create = useCreateProject();
  const filtered = !!(debouncedQ || sector !== 'all' || status !== 'all');
  const totals = (projects.data ?? []).reduce((a, p) => ({ budget: a.budget + p.budget, need: a.need + p.fundingRequired }), { budget: 0, need: 0 });

  return (
    <div>
      <PageHeader eyebrow="Projects" title="Community projects"
        description="Capital and program needs your municipality is seeking funding for. Clear budgets and match amounts make opportunity fit easier to judge."
        actions={<Button onClick={() => { setFormError(null); setOpen(true); }} data-testid="button-new-project"><Plus className="mr-1.5 h-4 w-4" />New project</Button>} />

      <div className="mb-4 flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <label htmlFor="proj-q" className="sr-only">Search projects</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="proj-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={200} placeholder="Search by title, description, or location" className="pl-9" data-testid="input-project-search" />
        </div>
        <Select value={sector} onValueChange={setSector}>
          <SelectTrigger className="md:w-52" aria-label="Filter by sector" data-testid="select-filter-sector"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All sectors</SelectItem>{Object.values(ProjectInputSector).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="md:w-48" aria-label="Filter by status" data-testid="select-filter-status"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All statuses</SelectItem>{Object.values(ProjectInputStatus).map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {projects.isLoading ? (
        <div className="space-y-2 rounded-md border bg-card p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : projects.isError ? (
        <ErrorState error={projects.error} onRetry={() => projects.refetch()} />
      ) : (projects.data ?? []).length === 0 ? (
        filtered
          ? <EmptyState title="No projects match these filters" action={<Button size="sm" variant="outline" onClick={() => { setQ(''); setSector('all'); setStatus('all'); }}>Clear filters</Button>} />
          : <EmptyState icon={<FolderKanban className="h-5 w-5" />} title="No projects yet" description="Start with one project your council has prioritized: a water main, a park, a safe-routes corridor." action={<Button size="sm" onClick={() => setOpen(true)}>Create first project</Button>} />
      ) : (
        <div className="overflow-hidden rounded-md border border-card-border bg-card">
          <div className="overflow-x-auto">
            <table role="table" aria-label="Community projects" className="rtable w-full text-sm md:min-w-[760px]">
              <thead className="bg-muted/60"><tr className="text-left">
                <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Project</th>
                <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Status</th>
                <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Budget</th>
                <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Funding needed</th>
                <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Match</th>
                <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Start</th>
                <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Saved</th>
              </tr></thead>
              <tbody>
                {(projects.data ?? []).map((p) => (
                  <tr key={p.id} onClick={() => navigate(`/projects/${p.id}`)} className="cursor-pointer border-t hover:bg-accent/40" data-testid={`row-project-${p.id}`}>
                    <td data-primary className="px-4 py-3">
                      <Link href={`/projects/${p.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline" data-testid={`link-project-${p.id}`}>{p.title}</Link>
                      <div className="text-xs text-muted-foreground">{p.sector}{p.location ? ` · ${p.location}` : ''}</div>
                    </td>
                    <td data-label="Status" className="px-4 py-3"><StatusPill status={p.status} /></td>
                    <td data-label="Budget" className="px-4 py-3 text-right font-mono tabular">{money(p.budget)}</td>
                    <td data-label="Funding needed" className="px-4 py-3 text-right font-mono font-semibold tabular">{money(p.fundingRequired)}</td>
                    <td data-label="Match" className="px-4 py-3 text-right font-mono tabular text-muted-foreground">{money(p.matchAvailable)}</td>
                    <td data-label="Start" className="whitespace-nowrap px-4 py-3 text-muted-foreground">{dateLabel(p.startDate)}</td>
                    <td data-label="Saved grants" className="px-4 py-3 text-right font-mono tabular">{p.savedGrants}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="border-t-2 bg-muted/40 text-sm font-semibold">
                <td data-primary className="px-4 py-2.5" colSpan={2}>{projects.data?.length} project{projects.data?.length === 1 ? '' : 's'}</td>
                <td data-label="Total budget" className="px-4 py-2.5 text-right font-mono tabular">{money(totals.budget)}</td>
                <td data-label="Total funding needed" className="px-4 py-2.5 text-right font-mono tabular">{money(totals.need)}</td>
                <td colSpan={3} />
              </tr></tfoot>
            </table>
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>New project</DialogTitle><DialogDescription>Describe the need and budget. You can refine details later.</DialogDescription></DialogHeader>
          <ProjectForm pending={create.isPending} serverError={formError} submitLabel="Create project" onCancel={() => setOpen(false)}
            onSubmit={(input) => create.mutate({ data: input }, {
              onSuccess: (p) => {
                qc.invalidateQueries({ queryKey: getListProjectsQueryKey() });
                qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
                setOpen(false); toast({ title: 'Project created' }); navigate(`/projects/${p.id}`);
              },
              onError: (e) => setFormError(apiErrorMessage(e)),
            })} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
