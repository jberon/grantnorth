import type { GrantFeedStatus } from '@workspace/api-client-react';
import { Clock, ExternalLink } from 'lucide-react';
import { dateTimeLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

const LABELS: Record<GrantFeedStatus['status'], string> = {
  not_checked: 'Not retrieved yet',
  live: 'Retrieved successfully',
  cached: 'Cached official data',
  stale: 'Stale results — refresh needed',
  unavailable: 'Feed unavailable',
};

export function StateFeedStatus({ sources }: { sources: GrantFeedStatus[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-4 space-y-3" aria-label="Official state feed coverage">
      {sources.map((source) => (
        <section key={source.id} className="rounded-md border border-card-border bg-card p-4 text-sm" data-testid={`feed-status-${source.id}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{source.name} · {source.state}</h2>
            <span className={cn('rounded-sm px-2 py-0.5 text-xs font-semibold',
              ['stale', 'unavailable'].includes(source.status) ? 'bg-[hsl(42_95%_92%)] text-[hsl(30_75%_28%)]' : 'bg-accent text-accent-foreground')}
              data-testid={`feed-health-${source.id}`}>{LABELS[source.status]}</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{source.coverage}</p>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
            <div><dt className="inline font-medium"><Clock className="mr-1 inline h-3 w-3" />Last successful retrieval: </dt>
              <dd className="inline" data-testid={`feed-last-success-${source.id}`}>{source.lastSuccessfulRetrieval ? dateTimeLabel(source.lastSuccessfulRetrieval) : 'Never retrieved successfully'}</dd></div>
            <div><dt className="inline font-medium">Last attempt: </dt>
              <dd className="inline">{source.lastAttemptedRetrieval ? dateTimeLabel(source.lastAttemptedRetrieval) : 'Not attempted yet'}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            Checked on demand, at most once per {source.refreshIntervalMinutes} minutes when healthy. Outages retry after five minutes.
            {source.nextCheckAt && <> Next source check available {dateTimeLabel(source.nextCheckAt)}.</>}
          </p>
          <div className="mt-3 flex flex-wrap gap-4 text-xs font-medium text-primary">
            <a href={source.catalogUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" data-testid={`link-feed-catalog-${source.id}`}>Official dataset and documentation<ExternalLink className="h-3 w-3" /></a>
            <a href={source.feedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline" data-testid={`link-feed-api-${source.id}`}>Public data feed<ExternalLink className="h-3 w-3" /></a>
          </div>
        </section>
      ))}
    </div>
  );
}
