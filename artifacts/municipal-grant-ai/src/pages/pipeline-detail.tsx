import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetPipelineRecord, useUpdatePipelineRecord, useDeletePipelineRecord, useCreateApplication, useCreateAward, useListProjects,
  getGetPipelineRecordQueryKey, getListProjectsQueryKey, Stage, type PipelineRecord, type PipelineUpdate, type AwardInput,
} from '@workspace/api-client-react';
import { ExternalLink, FileText, Award as AwardIcon, Trash2, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Panel, ErrorState, EmptyState, StatusPill, SourcePill, DefRow, ConfirmDialog, Field, Notice, BackLink, usePageTitle } from '@/components/common';
import { TaskList } from '@/components/task-list';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateLabel, dateTimeLabel, fundingRange, errorStatus, relativeTime, toNumOrNull, todayISO } from '@/lib/format';
import { invalidateApi, WORK_PREFIXES } from '@/lib/workspace-cache';
import { cn } from '@/lib/utils';

function DetailsForm({ rec, pending, serverError, onSubmit }: { rec: PipelineRecord; pending: boolean; serverError: string | null; onSubmit: (d: PipelineUpdate) => void }) {
  const projects = useListProjects(undefined, { query: { queryKey: getListProjectsQueryKey() } });
  const [f, setF] = useState({
    projectId: rec.projectId ?? 'none', owner: rec.owner, notes: rec.notes,
    dueDate: rec.dueDate ?? '', submissionDate: rec.submissionDate ?? '', decisionDate: rec.decisionDate ?? '',
  });
  const [err, setErr] = useState<string | null>(null);
  const dirty = f.projectId !== (rec.projectId ?? 'none') || f.owner !== rec.owner || f.notes !== rec.notes || f.dueDate !== (rec.dueDate ?? '') || f.submissionDate !== (rec.submissionDate ?? '') || f.decisionDate !== (rec.decisionDate ?? '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (f.submissionDate && f.decisionDate && f.decisionDate < f.submissionDate) return setErr('Decision date cannot be before the submission date.');
    setErr(null);
    onSubmit({ projectId: f.projectId === 'none' ? null : f.projectId, owner: f.owner.trim(), notes: f.notes, dueDate: f.dueDate || null, submissionDate: f.submissionDate || null, decisionDate: f.decisionDate || null });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {(err ?? serverError) && <p role="alert" className="text-sm text-destructive">{err ?? serverError}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Linked project" htmlFor="pl-project">
          <Select value={f.projectId} onValueChange={(v) => setF({ ...f, projectId: v })}>
            <SelectTrigger id="pl-project" data-testid="select-pipeline-project"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72"><SelectItem value="none">No project</SelectItem>{(projects.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Owner" htmlFor="pl-owner"><Input id="pl-owner" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} maxLength={200} data-testid="input-pipeline-owner" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Internal due date" htmlFor="pl-due" hint="Your target, ahead of the funder deadline."><Input id="pl-due" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} data-testid="input-pipeline-due" /></Field>
        <Field label="Submission date" htmlFor="pl-sub" hint="Date submitted outside this app."><Input id="pl-sub" type="date" value={f.submissionDate} onChange={(e) => setF({ ...f, submissionDate: e.target.value })} data-testid="input-pipeline-submission" /></Field>
        <Field label="Decision date" htmlFor="pl-dec"><Input id="pl-dec" type="date" value={f.decisionDate} onChange={(e) => setF({ ...f, decisionDate: e.target.value })} data-testid="input-pipeline-decision" /></Field>
      </div>
      <Field label="Notes" htmlFor="pl-notes"><Textarea id="pl-notes" rows={4} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={20000} data-testid="input-pipeline-notes" /></Field>
      <div className="flex items-center justify-end gap-3">
        {dirty && <span className="text-xs font-semibold text-[hsl(30_75%_30%)]" role="status">Unsaved changes</span>}
        <Button type="submit" disabled={pending || !dirty} data-testid="button-save-pipeline">{pending ? 'Saving…' : 'Save details'}</Button>
      </div>
    </form>
  );
}

function AwardForm({ pipelineId, pending, serverError, onSubmit, onCancel }: { pipelineId: string; pending: boolean; serverError: string | null; onSubmit: (d: AwardInput) => void; onCancel: () => void }) {
  const [f, setF] = useState({ amount: '', awardDate: todayISO(), periodStart: '', periodEnd: '', notes: '' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      const amount = toNumOrNull(f.amount);
      if (amount === null || amount <= 0) return setErr('Enter the actual awarded amount from the award letter (greater than zero).');
      if (!f.awardDate || !f.periodStart || !f.periodEnd) return setErr('Award date and performance period are required.');
      if (f.periodEnd < f.periodStart) return setErr('Performance period end must be on or after the start.');
      setErr(null);
      onSubmit({ pipelineId, amount, awardDate: f.awardDate, periodStart: f.periodStart, periodEnd: f.periodEnd, notes: f.notes });
    }}>
      <Notice tone="info">Enter figures from the official award notice. The funder's advertised maximum is not used.</Notice>
      {(err ?? serverError) && <p role="alert" className="text-sm text-destructive">{err ?? serverError}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Actual award amount (USD)" htmlFor="aw-amt"><Input id="aw-amt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} data-testid="input-award-amount" /></Field>
        <Field label="Award date" htmlFor="aw-date"><Input id="aw-date" type="date" value={f.awardDate} onChange={(e) => setF({ ...f, awardDate: e.target.value })} data-testid="input-award-date" /></Field>
        <Field label="Performance period start" htmlFor="aw-ps"><Input id="aw-ps" type="date" value={f.periodStart} onChange={(e) => setF({ ...f, periodStart: e.target.value })} data-testid="input-award-start" /></Field>
        <Field label="Performance period end" htmlFor="aw-pe"><Input id="aw-pe" type="date" value={f.periodEnd} onChange={(e) => setF({ ...f, periodEnd: e.target.value })} data-testid="input-award-end" /></Field>
      </div>
      <Field label="Notes" htmlFor="aw-notes" hint="Award number, special conditions, reporting contact."><Textarea id="aw-notes" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={20000} data-testid="input-award-notes" /></Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={pending} data-testid="button-submit-award">{pending ? 'Recording…' : 'Record award'}</Button>
      </div>
    </form>
  );
}

const TERMINAL: string[] = ['Awarded', 'Declined', 'Closed'];

export default function PipelineDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { isAdmin } = useWorkspaceCtx();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const rec = useGetPipelineRecord(id, { query: { enabled: !!id, queryKey: getGetPipelineRecordQueryKey(id) } });
  const update = useUpdatePipelineRecord();
  const del = useDeletePipelineRecord();
  const createApp = useCreateApplication();
  const createAward = useCreateAward();
  const [detailsErr, setDetailsErr] = useState<string | null>(null);
  const [awardOpen, setAwardOpen] = useState(false);
  const [awardErr, setAwardErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [pendingStage, setPendingStage] = useState<Stage | null>(null);
  usePageTitle(rec.data?.opportunity.title ?? 'Saved grant');

  const back = <BackLink href="/pipeline" label="Pipeline" />;
  if (rec.isLoading) return <div>{back}<Skeleton className="h-10 w-2/3" /><Skeleton className="mt-4 h-80" /></div>;
  if (rec.isError || !rec.data) return <div>{back}{errorStatus(rec.error) === 404 ? <EmptyState title="Saved grant not found" description="It may have been deleted." /> : <ErrorState error={rec.error} onRetry={() => rec.refetch()} />}</div>;

  const r = rec.data;
  const o = r.opportunity;
  const afterChange = (u?: PipelineRecord) => { if (u) qc.setQueryData(getGetPipelineRecordQueryKey(id), u); invalidateApi(qc, WORK_PREFIXES); };

  const changeStage = (s: Stage) => update.mutate({ id: r.id, data: { stage: s } }, {
    onSuccess: (u) => { afterChange(u); setPendingStage(null); toast({ title: `Stage set to ${s}` }); },
    onError: (e) => { setPendingStage(null); toast({ title: 'Stage not changed', description: apiErrorMessage(e), variant: 'destructive' }); },
  });

  return (
    <div>
      {back}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 max-w-3xl">
          <div className="mb-2 flex flex-wrap items-center gap-2"><StatusPill status={r.stage} testId="status-stage" /><SourcePill source={o.source} method={o.provenance?.method} /></div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-pipeline-title">{o.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{o.agency}{o.number && <> · <span className="font-mono">{o.number}</span></>}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link href={`/grants/${encodeURIComponent(o.id)}`} data-testid="link-opportunity">Opportunity details</Link></Button>
          {o.sourceUrl && <Button variant="outline" asChild><a href={o.sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1.5 h-4 w-4" />Official source</a></Button>}
          {r.applicationId
            ? <Button variant="outline" asChild><Link href={`/applications/${r.applicationId}`} data-testid="link-application"><FileText className="mr-1.5 h-4 w-4" />Open application</Link></Button>
            : <Button variant="outline" disabled={createApp.isPending} data-testid="button-create-application"
                onClick={() => createApp.mutate({ data: { pipelineId: r.id } }, {
                  onSuccess: (a) => { invalidateApi(qc, WORK_PREFIXES); toast({ title: 'Application workspace created' }); navigate(`/applications/${a.id}`); },
                  onError: (e) => toast({ title: 'Could not create application', description: apiErrorMessage(e), variant: 'destructive' }),
                })}><FileText className="mr-1.5 h-4 w-4" />{createApp.isPending ? 'Creating…' : 'Start application'}</Button>}
          {r.awardId
            ? <Button asChild><Link href={`/awards/${r.awardId}`} data-testid="link-award"><AwardIcon className="mr-1.5 h-4 w-4" />View award</Link></Button>
            : <Button onClick={() => { setAwardErr(null); setAwardOpen(true); }} data-testid="button-record-award"><AwardIcon className="mr-1.5 h-4 w-4" />Record award</Button>}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <p className="text-xs text-muted-foreground">Notice snapshot checked {dateTimeLabel(o.lastCheckedAt)}. Open Opportunity details or the source listing to check for amendments and current deadlines.</p>
        {o.warning && <Notice>{o.warning}</Notice>}
      </div>

      <Panel className="mt-6" title="Stage" action={<span className="text-xs text-muted-foreground">Updated {relativeTime(r.updatedAt)}</span>}>
        <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7" aria-label="Pipeline stages">
          {Object.values(Stage).map((s) => {
            const current = r.stage === s;
            const awardedBlocked = s === 'Awarded' && !r.awardId;
            return (
              <li key={s}>
                <button type="button" disabled={current || update.isPending || awardedBlocked} aria-current={current ? 'step' : undefined}
                  title={awardedBlocked ? 'Use Record award to enter actual award details' : undefined}
                  onClick={() => (s === 'Submitted' ? setPendingStage(s) : changeStage(s))} data-testid={`button-stage-${s}`}
                  className={cn('w-full rounded-sm border px-2 py-2 text-left text-xs font-semibold transition-colors',
                    current ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:border-primary/50 hover:bg-accent/50',
                    awardedBlocked && 'cursor-not-allowed opacity-50 hover:bg-card')}>
                  {s}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />Awarded is set by recording the actual award. Submitted records that your team submitted through the funder's own system; this app never submits to federal or state portals.</p>
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Panel title="Tracking details">
            <DetailsForm key={r.updatedAt} rec={r} pending={update.isPending} serverError={detailsErr}
              onSubmit={(data) => update.mutate({ id: r.id, data }, {
                onSuccess: (u) => { setDetailsErr(null); afterChange(u); toast({ title: 'Details saved' }); },
                onError: (e) => setDetailsErr(apiErrorMessage(e)),
              })} />
          </Panel>
          <Panel title="Tasks for this grant">
            <TaskList pipelineId={r.id} showGrant={false} emptyHint="Break the work down: gather budget, request letters of support, schedule council approval." />
          </Panel>
        </div>
        <aside className="space-y-6">
          <Panel title="Opportunity" bodyClass="py-1">
            <dl>
              <DefRow label="Funder deadline">{dateLabel(o.deadline)}</DefRow>
              <DefRow label="Award range"><span className="font-mono tabular">{fundingRange(o.fundingMin, o.fundingMax)}</span></DefRow>
              <DefRow label="Local match">{o.requiresMatch === null ? 'Unknown' : o.requiresMatch ? `Required${o.matchPercent !== null ? ` · ${o.matchPercent}%` : ''}` : 'Not required'}</DefRow>
              <DefRow label="Project">{r.projectId ? <Link href={`/projects/${r.projectId}`} className="text-primary hover:underline">{r.projectTitle}</Link> : '—'}</DefRow>
              <DefRow label="Retrieved">{dateTimeLabel(o.lastCheckedAt)}</DefRow>
              <DefRow label="Saved">{dateTimeLabel(r.createdAt)}</DefRow>
            </dl>
          </Panel>
          <Panel title="History" bodyClass="pt-3">
            {r.history.length === 0 ? <p className="text-sm text-muted-foreground">No history recorded.</p> : (
              <ol className="space-y-3 border-l border-border pl-4">
                {r.history.map((a) => (
                  <li key={a.id} className="relative text-sm" data-testid={`row-history-${a.id}`}>
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-[hsl(var(--chart-2))]" />
                    <div><span className="font-medium">{a.actor}</span> <span className="text-foreground/80">{a.action}</span></div>
                    <div className="text-xs text-muted-foreground">{dateTimeLabel(a.createdAt)}</div>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          {isAdmin && (
            <Panel title="Danger zone">
              <p className="mb-3 text-xs text-muted-foreground">{r.awardId ? 'This grant has a recorded award and cannot be deleted. Delete the award first if it was entered in error.' : 'Deleting removes this saved grant, its application draft, documents list, and linked tasks.'}</p>
              <Button variant="outline" className="w-full text-destructive hover:text-destructive" disabled={!!r.awardId} onClick={() => setConfirmDel(true)} data-testid="button-delete-pipeline"><Trash2 className="mr-1.5 h-4 w-4" />Delete saved grant</Button>
            </Panel>
          )}
        </aside>
      </div>

      <ConfirmDialog open={pendingStage === 'Submitted'} onOpenChange={(o2) => !o2 && setPendingStage(null)} confirmLabel="Mark submitted" title="Record external submission?"
        description="This only records that your team submitted through the funder's system (such as Grants.gov Workspace). Nothing is sent from here. If no submission date is saved, today's Eastern date is recorded; edit it to match your official submission receipt."
        pending={update.isPending} onConfirm={() => changeStage('Submitted')} />
      <ConfirmDialog open={confirmDel} onOpenChange={setConfirmDel} title="Delete this saved grant?"
        description={<>This permanently deletes the pipeline record for "{o.title}", including its application draft and all linked tasks. The opportunity listing itself is not affected. This cannot be undone.</>}
        pending={del.isPending}
        onConfirm={() => del.mutate({ id: r.id }, {
          onSuccess: () => { qc.removeQueries({ queryKey: getGetPipelineRecordQueryKey(id) }); invalidateApi(qc, WORK_PREFIXES); toast({ title: 'Saved grant deleted' }); navigate('/pipeline'); },
          onError: (e) => { setConfirmDel(false); toast({ title: 'Delete failed', description: apiErrorMessage(e), variant: 'destructive' }); },
        })} />
      <Dialog open={awardOpen} onOpenChange={setAwardOpen}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle>Record award</DialogTitle><DialogDescription>{o.title}{TERMINAL.includes(r.stage) && r.stage !== 'Awarded' ? ` · currently ${r.stage}` : ''}</DialogDescription></DialogHeader>
          <AwardForm pipelineId={r.id} pending={createAward.isPending} serverError={awardErr} onCancel={() => setAwardOpen(false)}
            onSubmit={(data) => createAward.mutate({ data }, {
              onSuccess: (a) => { setAwardOpen(false); invalidateApi(qc, WORK_PREFIXES); toast({ title: 'Award recorded' }); navigate(`/awards/${a.id}`); },
              onError: (e) => setAwardErr(apiErrorMessage(e)),
            })} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
