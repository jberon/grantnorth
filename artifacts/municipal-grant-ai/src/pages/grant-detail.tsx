import { useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetGrant, useUpdateStateGrant, useDeleteStateGrant, getGetGrantQueryKey, getGetDashboardQueryKey,
} from '@workspace/api-client-react';
import { ArrowLeft, ExternalLink, Pencil, Trash2, AlertTriangle, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Panel, ErrorState, EmptyState, StatusPill, SourcePill, DefRow, ConfirmDialog, usePageTitle } from '@/components/common';
import { StateGrantForm } from '@/components/forms';
import { SaveGrantButton } from '@/components/save-grant';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateLabel, dateTimeLabel, daysUntil, fundingRange, errorStatus } from '@/lib/format';

export default function GrantDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id ? decodeURIComponent(params.id) : '';
  const { isAdmin, municipality } = useWorkspaceCtx();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const grant = useGetGrant(id, { query: { enabled: !!id, queryKey: getGetGrantQueryKey(id) } });
  const update = useUpdateStateGrant();
  const del = useDeleteStateGrant();
  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  usePageTitle(grant.data?.title ?? 'Opportunity');

  const back = <Link href="/discover" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline" data-testid="link-back-discover"><ArrowLeft className="h-4 w-4" />Back to search</Link>;

  if (grant.isLoading) return <div>{back}<Skeleton className="h-10 w-2/3" /><Skeleton className="mt-4 h-64" /></div>;
  if (grant.isError || !grant.data) {
    return <div>{back}{errorStatus(grant.error) === 404
      ? <EmptyState title="Opportunity not found" description="It may have been removed or is no longer listed by the source." />
      : <ErrorState error={grant.error} onRetry={() => grant.refetch()} />}</div>;
  }

  const o = grant.data;
  const d = daysUntil(o.deadline);
  const isManual = o.source === 'state';

  return (
    <div>
      {back}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 max-w-3xl">
          <div className="mb-2 flex flex-wrap items-center gap-2"><SourcePill source={o.source} method={o.provenance?.method} /><StatusPill status={o.status} testId="status-grant" /></div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-grant-title">{o.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{o.agency}{o.number && <> · <span className="font-mono">{o.number}</span></>}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SaveGrantButton opportunity={o} />
          {o.sourceUrl && <Button asChild variant="outline" data-testid="link-source-url"><a href={o.sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1.5 h-4 w-4" />Official source</a></Button>}
          {isManual && <Button variant="outline" onClick={() => { setFormError(null); setEditOpen(true); }} data-testid="button-edit-grant"><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>}
          {isManual && isAdmin && <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setConfirmOpen(true)} data-testid="button-delete-grant"><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>}
        </div>
      </div>

      {o.warning && (
        <div className="mt-4 space-y-2">
          {o.warning && <div className="flex items-start gap-2 rounded-sm border border-[hsl(38_70%_78%)] bg-[hsl(42_95%_93%)] px-3 py-2 text-sm text-[hsl(30_70%_24%)]" role="alert" data-testid="text-grant-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{o.warning}</div>}
        </div>
      )}

      <div className="ledger-rule my-6" />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Panel title="Description">
            {o.description ? <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/90">{o.description}</p> : <p className="text-sm text-muted-foreground">No description supplied by the source. See the official listing.</p>}
          </Panel>
          <Panel title="Eligibility">
            {o.eligibility ? <p className="whitespace-pre-line text-sm leading-relaxed">{o.eligibility}</p> : <p className="text-sm text-muted-foreground">Not stated in this record. Confirm with the official source.</p>}
            {o.eligibleApplicantTypes.length > 0 && (
              <div className="mt-4"><div className="eyebrow mb-2">Eligible applicant types</div>
                <ul className="flex flex-wrap gap-1.5">{o.eligibleApplicantTypes.map((t) => <li key={t} className="rounded-sm border bg-muted px-2 py-0.5 text-xs">{t}</li>)}</ul>
              </div>
            )}
            <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">Listing information is public and does not determine your municipality's eligibility. Always verify requirements with the funding agency.</p>
          </Panel>
        </div>
        <aside className="space-y-6">
          <Panel title="Key facts" bodyClass="py-1">
            <dl>
              <DefRow label="Deadline"><span data-testid="text-grant-deadline">{dateLabel(o.deadline)}</span>{d !== null && d >= 0 && <span className="ml-1.5 text-xs text-muted-foreground">({d} days)</span>}</DefRow>
              <DefRow label="Award range"><span className="font-mono tabular" data-testid="text-grant-funding">{fundingRange(o.fundingMin, o.fundingMax)}</span></DefRow>
              <DefRow label="Local match">{o.requiresMatch === null ? 'Unknown' : o.requiresMatch ? `Required${o.matchPercent !== null ? ` · ${o.matchPercent}%` : ''}` : 'Not required'}</DefRow>
              <DefRow label="Category">{o.category || '—'}</DefRow>
              <DefRow label="States">{o.states.length ? o.states.join(', ') : 'Not specified — verify geography'}</DefRow>
              <DefRow label="Posted">{dateLabel(o.postedDate)}</DefRow>
              <DefRow label="Source updated">{dateLabel(o.updatedAt)}</DefRow>
            </dl>
          </Panel>
          <div className="rounded-md border border-dashed p-4 text-xs text-muted-foreground">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-foreground"><Clock className="h-3.5 w-3.5" />Provenance</div>
            <p data-testid="text-grant-provenance">
              {isManual ? `${o.provenance?.method === 'csv' ? 'Imported from CSV' : 'Manually entered or edited'} by your team. Not synced with any state system.` : `Retrieved from ${o.provenance?.publisher ?? 'Grants.gov'}.`}
              {' '}{isManual ? 'Local record updated' : 'Last successful retrieval'} {dateTimeLabel(o.lastCheckedAt)}.
              {' '}{o.updatedAt ? `${isManual ? 'Local record' : 'Source'} last updated ${dateLabel(o.updatedAt)}.` : 'Source update date not provided.'}
              {o.provenance?.recordId && !isManual && <> Source record ID: {o.provenance.recordId}.</>}
            </p>
            {o.provenance?.catalogUrl && <a href={o.provenance.catalogUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block text-primary hover:underline" data-testid="link-grant-dataset">Official dataset and coverage</a>}
            {o.provenance?.feedUrl && <a href={o.provenance.feedUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block text-primary hover:underline" data-testid="link-grant-feed">Public data feed</a>}
          </div>
        </aside>
      </div>

      {isManual && (
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
            <DialogHeader><DialogTitle>Edit state program</DialogTitle><DialogDescription>Update this manual record to match the official source.</DialogDescription></DialogHeader>
            <StateGrantForm initial={o} defaultState={municipality.state} pending={update.isPending} serverError={formError} submitLabel="Save changes"
              onCancel={() => setEditOpen(false)}
              onSubmit={(input) => update.mutate({ id: o.id, data: input }, {
                onSuccess: (updated) => {
                  qc.setQueryData(getGetGrantQueryKey(id), updated);
                  qc.invalidateQueries({ queryKey: ['/api/grants'] });
                  qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
                  setEditOpen(false); toast({ title: 'Program updated' });
                },
                onError: (e) => setFormError(apiErrorMessage(e)),
              })} />
          </DialogContent>
        </Dialog>
      )}
      <ConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} title="Delete this state program?"
        description={<>"{o.title}" will be removed from your workspace. This cannot be undone.</>}
        pending={del.isPending}
        onConfirm={() => del.mutate({ id: o.id }, {
          onSuccess: () => {
            qc.removeQueries({ queryKey: getGetGrantQueryKey(id) });
            qc.invalidateQueries({ queryKey: ['/api/grants'] });
            qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
            toast({ title: 'Program deleted' }); navigate('/discover');
          },
          onError: (e) => { setConfirmOpen(false); toast({ title: 'Delete failed', description: apiErrorMessage(e), variant: 'destructive' }); },
        })} />
    </div>
  );
}
