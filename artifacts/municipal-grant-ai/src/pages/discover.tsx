import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useSearchGrants, useCreateStateGrant, useImportStateGrants, getSearchGrantsQueryKey, getGetDashboardQueryKey,
  useListGrantSources, getListGrantSourcesQueryKey,
  type SearchGrantsParams, type SearchGrantsSource, type SearchGrantsStatus,
} from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { SaveGrantButton } from '@/components/save-grant';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { PageHeader, ErrorState, EmptyState, StatusPill, SourcePill, usePageTitle } from '@/components/common';
import { StateGrantForm } from '@/components/forms';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateLabel, dateTimeLabel, daysUntil, fundingRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import '@/components/responsive-table.css';
import { Search, Plus, Upload, ChevronLeft, ChevronRight, Clock, AlertTriangle, ExternalLink, Download, RefreshCw } from 'lucide-react';
import { StateFeedStatus } from '@/components/state-feed-status';

const PAGE_SIZE = 25;
const CSV_HEADERS = 'title,agency,state,category,description,deadline,fundingMin,fundingMax,sourceUrl,eligibility,requiresMatch,matchPercent';

const CACHE_COPY: Record<string, { label: string; tone: string }> = {
  live: { label: 'Live from Grants.gov', tone: 'text-accent-foreground bg-accent' },
  cached: { label: 'Cached result', tone: 'text-primary bg-secondary' },
  stale: { label: 'Stale cache — live source unavailable', tone: 'text-[hsl(30_75%_28%)] bg-[hsl(42_95%_92%)]' },
  local: { label: 'Workspace records', tone: 'text-primary bg-secondary' },
  unavailable: { label: 'Official feed unavailable', tone: 'text-destructive bg-destructive/10' },
  unsupported: { label: 'No connected feed for this state', tone: 'text-muted-foreground bg-muted' },
};

export default function DiscoverPage() {
  usePageTitle('Discover funding');
  const { municipality } = useWorkspaceCtx();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();

  const [draft, setDraft] = useState('');
  const [params, setParams] = useState<SearchGrantsParams>({ q: '', source: 'federal', status: 'posted', page: 1, pageSize: PAGE_SIZE });
  const [feedState, setFeedState] = useState(municipality.state);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [csv, setCsv] = useState('');
  const [importResult, setImportResult] = useState<{ imported: number; errors: string[] } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const isOfficialState = params.source === 'state_feed';
  const query: SearchGrantsParams = { ...params, q: params.q || undefined, state: isOfficialState ? feedState : undefined };
  const search = useSearchGrants(query, { query: { queryKey: getSearchGrantsQueryKey(query) } });
  const sources = useListGrantSources({ query: { queryKey: getListGrantSourcesQueryKey(), enabled: isOfficialState } });
  const createGrant = useCreateStateGrant();
  const importGrants = useImportStateGrants();

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['/api/grants'] });
    qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
  };

  const submitSearch = (e: FormEvent) => { e.preventDefault(); setParams((p) => ({ ...p, q: draft.trim(), page: 1 })); };
  const data = search.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / (data.pageSize || PAGE_SIZE))) : 1;
  const isState = params.source === 'state';
  const sourceStates = [...new Map((sources.data ?? []).map((source) => [source.state, source.stateName])).entries()];
  const feedUnavailable = data?.cacheStatus === 'unavailable';
  const unsupported = data?.cacheStatus === 'unsupported';

  return (
    <div>
      <PageHeader
        eyebrow="Discover"
        title="Funding opportunities"
        description="Search Grants.gov and connected official state-agency feeds, or keep your team's manual and CSV records. Initial automatic state coverage is California only. Listings do not confirm eligibility."
        actions={<>
          <Button variant="outline" onClick={() => { setImportResult(null); setImportOpen(true); }} data-testid="button-open-import"><Upload className="mr-1.5 h-4 w-4" />Import state CSV</Button>
          <Button onClick={() => { setFormError(null); setAddOpen(true); }} data-testid="button-add-state-grant"><Plus className="mr-1.5 h-4 w-4" />Add state grant</Button>
        </>}
      />

      <div className="rounded-md border border-card-border bg-card">
        <div className="flex overflow-x-auto border-b border-card-border" role="tablist" aria-label="Source">
          {(['federal', 'state_feed', 'state'] as SearchGrantsSource[]).map((s) => (
            <button key={s} role="tab" aria-selected={params.source === s} data-testid={`tab-source-${s}`}
              onClick={() => setParams((p) => ({ ...p, source: s, status: s === 'federal' && p.status === 'unknown' ? 'all' : p.status, page: 1 }))}
              className={cn('relative shrink-0 px-4 py-3 text-sm font-semibold transition-colors sm:px-5', params.source === s ? 'text-primary' : 'text-muted-foreground hover:text-foreground')}>
              {s === 'federal' ? 'Federal · Grants.gov' : s === 'state_feed' ? 'State · official feeds' : 'State · workspace records'}
              {params.source === s && <span className="absolute inset-x-3 bottom-0 h-[2px] bg-[hsl(var(--sidebar-primary))]" />}
            </button>
          ))}
        </div>
        {isOfficialState && <div className="border-b border-card-border px-4 py-3 text-xs text-muted-foreground" data-testid="text-state-coverage">
          Automatic coverage: California Grants Portal only, not every state or agency. Select a connected state to browse without entering grants individually.
          {municipality.state !== 'CA' && <> Your workspace is in {municipality.state}; a California listing does not establish eligibility for your municipality.</>}
        </div>}
        <form onSubmit={submitSearch} className="flex flex-col gap-3 p-4 md:flex-row md:items-end">
          {isOfficialState && <div className="w-full md:w-56">
            <label htmlFor="search-feed-state" className="mb-1 block text-xs font-medium">Feed state</label>
            <Select value={feedState} onValueChange={(value) => { setFeedState(value); setParams((p) => ({ ...p, page: 1 })); }}>
              <SelectTrigger id="search-feed-state" data-testid="select-feed-state"><SelectValue /></SelectTrigger>
              <SelectContent>
                {!sourceStates.some(([state]) => state === municipality.state) && <SelectItem value={municipality.state}>{municipality.state} · Your state{sources.data ? ' (not connected)' : ''}</SelectItem>}
                {sourceStates.map(([state, name]) => <SelectItem key={state} value={state}>{name} · {state}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>}
          <div className="relative flex-1">
            <label htmlFor="search-q" className="sr-only">Keywords</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="search-q" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={200} placeholder="Keywords, e.g. stormwater, broadband, lead service line" className="pl-9" data-testid="input-search" />
          </div>
          <div className="w-full md:w-48">
            <label htmlFor="search-status" className="sr-only">Status</label>
            <Select value={params.status} onValueChange={(v) => setParams((p) => ({ ...p, status: v as SearchGrantsStatus, page: 1 }))}>
              <SelectTrigger id="search-status" data-testid="select-search-status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="posted">Posted (open)</SelectItem>
                <SelectItem value="forecasted">Forecasted</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
                {params.source !== 'federal' && <SelectItem value="unknown">Unknown / not supplied</SelectItem>}
                <SelectItem value="all">All statuses</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" data-testid="button-search">Search</Button>
          {isOfficialState && <Button type="button" variant="outline" disabled={search.isFetching} data-testid="button-refresh-state-feed"
            onClick={() => { void search.refetch(); void sources.refetch(); }}><RefreshCw className="mr-1 h-4 w-4" />Refresh results</Button>}
        </form>

        {data && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-card-border bg-muted/40 px-4 py-2 text-xs" data-testid="status-freshness">
            <span className={cn('rounded-sm px-1.5 py-0.5 font-semibold', CACHE_COPY[data.cacheStatus]?.tone)}>{isOfficialState && data.cacheStatus === 'live' ? 'Retrieved from official state feed' : CACHE_COPY[data.cacheStatus]?.label ?? data.cacheStatus}</span>
            {data.lastUpdated && <span className="flex items-center gap-1 text-muted-foreground"><Clock className="h-3 w-3" />{data.cacheStatus === 'local' ? 'Record updated' : 'Last successful retrieval'} {dateTimeLabel(data.lastUpdated)}</span>}
            {!feedUnavailable && !unsupported && <span className="text-muted-foreground"><span className="font-mono font-semibold text-foreground tabular" data-testid="text-result-total">{data.total.toLocaleString()}</span> results</span>}
            {search.isFetching && <span className="text-muted-foreground">Refreshing…</span>}
          </div>
        )}
        {data?.warning && (
          <div className="flex items-start gap-2 border-t border-[hsl(38_70%_80%)] bg-[hsl(42_95%_94%)] px-4 py-2 text-sm text-[hsl(30_70%_25%)]" role="alert" data-testid="text-search-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{data.warning}
          </div>
        )}
      </div>
      {isOfficialState && <StateFeedStatus sources={data?.sources ?? (sources.data ?? []).filter((source) => source.state === feedState)} />}
      {isOfficialState && sources.isError && <div className="mt-3"><ErrorState title="Could not load the connected-state list" error={sources.error} onRetry={() => sources.refetch()} /></div>}

      <div className="mt-4">
        {search.isLoading ? (
          <div className="space-y-2 rounded-md border bg-card p-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : search.isError ? (
          <ErrorState title="Search failed" error={search.error} onRetry={() => search.refetch()} />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            title={feedUnavailable ? 'Official state feed is unavailable' : unsupported ? `No automatic feed connected for ${feedState}` : isState ? 'No workspace state programs on file' : isOfficialState ? 'No official state notices match' : 'No federal opportunities match'}
            description={feedUnavailable ? 'The source could not be refreshed and no recent cached results are available. This is an outage, not confirmation that no grants exist. Check the official dataset above or use manual records.' : unsupported ? 'Only California is connected in this initial release. Browse that feed, or add and import official records for your own state.' : isState ? `Add programs for ${municipality.state} manually or import a CSV. Workspace records remain separate from official feeds.` : 'Try broader keywords or All statuses. Unknown deadlines and eligibility are never filled in with estimates.'}
            action={unsupported ? <div className="flex flex-wrap justify-center gap-2">
              {sourceStates.map(([state, name]) => <Button key={state} size="sm" data-testid={`button-browse-feed-${state}`} onClick={() => { setFeedState(state); setDraft(''); setParams((p) => ({ ...p, q: '', status: 'posted', page: 1 })); }}>Browse {name}</Button>)}
              <Button size="sm" variant="outline" data-testid="button-add-manual-unsupported" onClick={() => setAddOpen(true)}>Add state grant</Button>
            </div> : isState || feedUnavailable ? <Button size="sm" data-testid="button-add-manual-empty" onClick={() => setAddOpen(true)}>Add state grant</Button> : undefined}
          />
        ) : (
          <div className="overflow-hidden rounded-md border border-card-border bg-card">
            {/* Anchor the absolute sr-only heading inside this clipping container,
                not the document, so a wide table cannot expand the mobile page. */}
            <div className="relative overflow-x-auto">
              <table role="table" aria-label="Funding opportunities" className="rtable w-full text-sm md:min-w-[820px]">
                <thead className="bg-muted/60">
                  <tr className="text-left">
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Opportunity</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Status</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Deadline</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Award range</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal"><span className="sr-only">Source</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((o) => {
                    const d = daysUntil(o.deadline);
                    const href = `/grants/${encodeURIComponent(o.id)}`;
                    return (
                      <tr key={o.id} onClick={() => navigate(href)} className="cursor-pointer border-t border-border hover:bg-accent/40" data-testid={`row-opportunity-${o.id}`}>
                        <td data-primary className="max-w-[460px] px-4 py-3">
                          <Link href={href} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-semibold text-foreground hover:underline" data-testid={`link-opportunity-${o.id}`}>{o.title}</Link>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                            <span>{o.agency}</span>{o.number && <span className="font-mono">{o.number}</span>}
                            {o.source === 'state_feed' && <span className="w-full" data-testid={`text-eligibility-unconfirmed-${o.id}`}>{o.states.join(', ')} · Eligibility unconfirmed · {o.provenance?.publisher}</span>}
                          </div>
                        </td>
                        <td data-label="Status" className="px-4 py-3"><StatusPill status={o.status} /></td>
                        <td data-label="Deadline" className="whitespace-nowrap px-4 py-3">
                          <div>{dateLabel(o.deadline)}</div>
                          {d !== null && d >= 0 && <div className={cn('text-xs', d <= 14 ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{d} days left</div>}
                        </td>
                        <td data-label="Award range" className={cn('whitespace-nowrap px-4 py-3 text-right font-mono tabular', o.fundingMin === null && o.fundingMax === null && 'font-sans text-xs text-muted-foreground')}>{fundingRange(o.fundingMin, o.fundingMax)}</td>
                        <td data-actions className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <SourcePill source={o.source} method={o.provenance?.method} />
                            <SaveGrantButton opportunity={o} size="sm" />
                            {o.sourceUrl && <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Open source listing for ${o.title} in new tab`} data-testid={`link-official-source-${o.id}`} className="rounded-sm text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ExternalLink className="h-3.5 w-3.5" /></a>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-sm">
              <span className="text-muted-foreground">Page {data.page} of {totalPages.toLocaleString()}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={search.isFetching || (params.page ?? 1) <= 1} onClick={() => setParams((p) => ({ ...p, page: (p.page ?? 1) - 1 }))} data-testid="button-prev-page"><ChevronLeft className="h-4 w-4" />Prev</Button>
                <Button size="sm" variant="outline" disabled={search.isFetching || (params.page ?? 1) >= totalPages || (params.page ?? 1) >= 1000} onClick={() => setParams((p) => ({ ...p, page: (p.page ?? 1) + 1 }))} data-testid="button-next-page">Next<ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Add state grant program</DialogTitle><DialogDescription>Record a state-administered program from its official source.</DialogDescription></DialogHeader>
          <StateGrantForm
            defaultState={municipality.state}
            pending={createGrant.isPending}
            serverError={formError}
            submitLabel="Add program"
            onCancel={() => setAddOpen(false)}
            onSubmit={(input) => createGrant.mutate({ data: input }, {
              onSuccess: (o) => { invalidate(); setAddOpen(false); toast({ title: 'State program added' }); navigate(`/grants/${encodeURIComponent(o.id)}`); },
              onError: (e) => setFormError(apiErrorMessage(e)),
            })}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Import state programs from CSV</DialogTitle><DialogDescription>Choose your CSV file or paste its text. Import is all-or-nothing: if any row has an error, no rows are saved.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div>
              <div className="eyebrow mb-1">Required header row</div>
              <code className="block overflow-x-auto whitespace-nowrap rounded-sm border bg-muted px-3 py-2 font-mono text-xs" data-testid="text-csv-headers">{CSV_HEADERS}</code>
              <p className="mt-1.5 text-xs text-muted-foreground">Dates as YYYY-MM-DD. Leave unknown amounts, match, or deadlines blank. requiresMatch is true or false.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(`${CSV_HEADERS}\n`)}`} download="state-grants-template.csv" data-testid="link-csv-download"><Download className="mr-1.5 h-3.5 w-3.5" />Download blank template</a>
              </Button>
            </div>
            <div>
              <label htmlFor="csv-file" className="mb-1 block text-sm font-medium">Your CSV file</label>
              <Input id="csv-file" type="file" accept=".csv,text/csv" disabled={importGrants.isPending} data-testid="input-csv-file" onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 500_000) { setImportResult({ imported: 0, errors: ['CSV files must be under 500 KB.'] }); return; }
                try { setCsv(await file.text()); setImportResult(null); }
                catch { setImportResult({ imported: 0, errors: ['This file could not be read. Try again or paste the CSV text.'] }); }
              }} />
            </div>
            <label htmlFor="csv-text" className="sr-only">CSV text</label>
            <Textarea id="csv-text" rows={10} value={csv} maxLength={500000} disabled={importGrants.isPending} onChange={(e) => setCsv(e.target.value)} className="font-mono text-xs" placeholder={CSV_HEADERS} data-testid="input-csv" />
            {importResult && (
              <div className={cn('rounded-sm border px-3 py-2 text-sm', importResult.errors.length ? 'border-destructive/30 bg-destructive/5' : 'border-[hsl(174_45%_70%)] bg-accent')} role="status" data-testid="text-import-result">
                <div className="font-semibold">{importResult.errors.length ? 'Import rejected — no rows saved' : `Imported ${importResult.imported} program${importResult.imported === 1 ? '' : 's'}`}</div>
                {importResult.errors.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">{importResult.errors.map((er, i) => <li key={i}>{er}</li>)}</ul>}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setImportOpen(false)}>Close</Button>
              <Button disabled={!csv.trim() || importGrants.isPending} data-testid="button-submit-import"
                onClick={() => importGrants.mutate({ data: { csv } }, {
                  onSuccess: (r) => { setImportResult(r); if (!r.errors.length) { invalidate(); setCsv(''); setParams((p) => ({ ...p, source: 'state', page: 1 })); } },
                  onError: (e) => setImportResult({ imported: 0, errors: [apiErrorMessage(e)] }),
                })}>
                {importGrants.isPending ? 'Importing…' : 'Import'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
