import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useListReminderDeliveries, useRetryReminderDelivery, useRecheckReminderDelivery,
  getListReminderDeliveriesQueryKey, getGetReminderSettingsQueryKey, type ReminderDelivery,
} from '@workspace/api-client-react';
import { RotateCw, Search, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Panel, ErrorState, EmptyState, ConfirmDialog } from '@/components/common';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { formatInZone } from './timezones';

const STATUS: Record<ReminderDelivery['status'], { label: string; tone: string }> = {
  queued: { label: 'Queued', tone: 'border-border bg-muted text-muted-foreground' },
  preparing: { label: 'Preparing', tone: 'border-[hsl(216_50%_82%)] bg-[hsl(216_60%_96%)] text-primary' },
  sending: { label: 'Sending', tone: 'border-[hsl(216_50%_82%)] bg-[hsl(216_60%_96%)] text-primary' },
  retry: { label: 'Waiting to retry', tone: 'border-[hsl(38_70%_78%)] bg-[hsl(42_95%_93%)] text-[hsl(30_70%_24%)]' },
  accepted: { label: 'Accepted by Gmail', tone: 'border-[hsl(174_45%_70%)] bg-accent text-accent-foreground' },
  failed: { label: 'Failed', tone: 'border-destructive/30 bg-destructive/5 text-destructive' },
  uncertain: { label: 'Outcome uncertain', tone: 'border-[hsl(38_70%_70%)] bg-[hsl(42_95%_93%)] text-[hsl(30_70%_24%)]' },
  cancelled: { label: 'Cancelled', tone: 'border-border bg-muted text-muted-foreground' },
  expired: { label: 'Expired', tone: 'border-border bg-muted text-muted-foreground' },
};
const KIND: Record<ReminderDelivery['kind'], string> = {
  grant: 'Grant deadline', task: 'Assigned task', milestone: 'Reporting milestone', verification: 'Verification code', test: 'Test message',
};

export function ReminderHistory() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const list = useListReminderDeliveries({ query: { queryKey: getListReminderDeliveriesQueryKey(), refetchInterval: 30000, refetchOnWindowFocus: true } });
  const retry = useRetryReminderDelivery();
  const recheck = useRecheckReminderDelivery();
  const [retrying, setRetrying] = useState<ReminderDelivery | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListReminderDeliveriesQueryKey() });
    qc.invalidateQueries({ queryKey: getGetReminderSettingsQueryKey() });
  };

  return (
    <Panel title="Your reminder history" bodyClass="p-0"
      action={<Button size="sm" variant="ghost" className="h-7" onClick={() => list.refetch()} disabled={list.isFetching} data-testid="button-refresh-history"><RotateCw className={cn('mr-1 h-3.5 w-3.5', list.isFetching && 'animate-spin')} />Refresh</Button>}>
      <p className="border-b px-4 py-2 text-xs text-muted-foreground">"Accepted by Gmail" means Gmail took the message for sending. Arrival in your inbox is not confirmed.</p>
      {list.isLoading ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        : list.isError ? <div className="p-4"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div>
        : (list.data ?? []).length === 0 ? <div className="p-4"><EmptyState icon={<History className="h-5 w-5" />} title="Nothing has been queued" description="Verification codes, test messages and reminders you receive will be listed here with their real status." /></div>
        : (
          <ul className="divide-y">
            {(list.data ?? []).map((d) => {
              const st = STATUS[d.status] ?? STATUS.queued;
              return (
                <li key={d.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto]" data-testid={`row-delivery-${d.id}`}>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{KIND[d.kind]}</span>
                      <span className={cn('rounded-sm border px-1.5 py-0.5 text-[0.7rem] font-semibold', st.tone)} data-testid={`status-delivery-${d.id}`}>{st.label}</span>
                      {d.dueDate && <span className="text-xs text-muted-foreground">Due {dateLabel(d.dueDate)}{d.leadDays != null ? ` · ${d.leadDays} day${d.leadDays === 1 ? '' : 's'} before` : ''}</span>}
                    </div>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 break-words font-mono text-[0.7rem] text-muted-foreground">
                      <dt>Scheduled</dt><dd className="tabular">{formatInZone(d.scheduledAt, d.timezone)}{d.timezone ? ` (${d.timezone})` : ' (UTC, no timezone recorded)'}</dd>
                      <dt>Attempts</dt><dd className="tabular">{d.attempts}</dd>
                      {d.acceptedAt && <><dt>Acceptance confirmed</dt><dd className="tabular">{formatInZone(d.acceptedAt, d.timezone)}</dd></>}
                    </dl>
                    {d.lastError && <p className="text-xs text-destructive" data-testid={`text-delivery-error-${d.id}`}>{d.lastError}</p>}
                    {d.status === 'uncertain' && <p className="text-xs text-[hsl(30_70%_24%)]">The send may or may not have reached Gmail. It will not be resent automatically; check its status instead.</p>}
                  </div>
                  <div className="flex items-start gap-2">
                    {d.canRecheck && (
                      <Button size="sm" variant="outline" disabled={recheck.isPending} data-testid={`button-recheck-${d.id}`}
                        onClick={() => recheck.mutate({ id: d.id }, {
                          onSuccess: (r) => { refresh(); toast({ title: `Status read back: ${STATUS[r.status]?.label ?? r.status}` }); },
                          onError: (e) => toast({ title: 'Could not check status', description: apiErrorMessage(e), variant: 'destructive' }),
                        })}><Search className="mr-1 h-3.5 w-3.5" />Check status</Button>
                    )}
                    {d.canRetry && (
                      <Button size="sm" variant="outline" onClick={() => setRetrying(d)} data-testid={`button-retry-${d.id}`}><RotateCw className="mr-1 h-3.5 w-3.5" />Retry</Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      <ConfirmDialog open={!!retrying} onOpenChange={(o) => !o && setRetrying(null)} title="Retry this message?" confirmLabel="Queue retry"
        pending={retry.isPending}
        description={<>This queues the {retrying ? KIND[retrying.kind].toLowerCase() : 'message'} again for your verified address. The server only allows this when the earlier attempt definitely did not reach Gmail. Queuing is not sending.</>}
        onConfirm={() => retrying && retry.mutate({ id: retrying.id, data: { consent: true } }, {
          onSuccess: () => { refresh(); setRetrying(null); toast({ title: 'Retry queued', description: 'Not sent yet. Watch the status in history.' }); },
          onError: (e) => { refresh(); setRetrying(null); toast({ title: 'Retry not queued', description: apiErrorMessage(e), variant: 'destructive' }); },
        })} />
    </Panel>
  );
}
