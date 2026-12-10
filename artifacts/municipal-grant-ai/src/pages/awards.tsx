import { Link, useLocation } from 'wouter';
import { useListAwards } from '@workspace/api-client-react';
import { Award as AwardIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader, ErrorState, EmptyState, TableSkeleton, usePageTitle } from '@/components/common';
import { money, dateLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import '@/components/responsive-table.css';

export default function AwardsPage() {
  usePageTitle('Awards');
  const [, navigate] = useLocation();
  const awards = useListAwards();
  const rows = awards.data ?? [];
  const totals = rows.reduce((t, a) => ({ amount: t.amount + a.amount, spent: t.spent + a.spent, remaining: t.remaining + a.remaining }), { amount: 0, spent: 0, remaining: 0 });

  return (
    <div>
      <PageHeader eyebrow="Awards" title="Awarded funding" description="Actual award amounts from award notices, with spending and reporting obligations tracked against each performance period." />
      {awards.isLoading ? <TableSkeleton />
        : awards.isError ? <ErrorState error={awards.error} onRetry={() => awards.refetch()} />
        : rows.length === 0 ? <EmptyState icon={<AwardIcon className="h-5 w-5" />} title="No awards recorded" description="When a funder approves an application, open the saved grant and choose Record award." action={<Button size="sm" asChild><Link href="/pipeline">Go to pipeline</Link></Button>} />
        : (
          <>
            <div className="mb-5 grid grid-cols-1 gap-px sm:grid-cols-3 overflow-hidden rounded-md border border-card-border bg-card-border">
              {[['Total awarded', totals.amount], ['Spent', totals.spent], ['Remaining', totals.remaining]].map(([l, v]) => (
                <div key={l as string} className="min-w-0 bg-card px-4 py-3"><div className="eyebrow">{l}</div><div className="mt-1 font-mono text-lg font-semibold tabular [overflow-wrap:anywhere] md:text-xl">{money(v as number)}</div></div>
              ))}
            </div>
            <div className="overflow-hidden rounded-md border border-card-border bg-card">
              <div className="overflow-x-auto">
                <table role="table" aria-label="Awarded funding" className="rtable w-full text-sm md:min-w-[820px]">
                  <thead className="bg-muted/60"><tr className="text-left">
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Award</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Amount</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Spent</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 text-right font-normal">Remaining</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Performance period</th>
                    <th scope="col" role="columnheader" className="eyebrow px-4 py-2.5 font-normal">Reporting</th>
                  </tr></thead>
                  <tbody>
                    {rows.map((a) => {
                      const over = a.spent > a.amount;
                      const openMs = a.milestones.filter((m) => !m.completedDate).length;
                      return (
                        <tr key={a.id} onClick={() => navigate(`/awards/${a.id}`)} className="cursor-pointer border-t hover:bg-accent/40" data-testid={`row-award-${a.id}`}>
                          <td data-primary className="max-w-[380px] px-4 py-3">
                            <Link href={`/awards/${a.id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-semibold hover:underline">{a.title}</Link>
                            <div className="text-xs text-muted-foreground">{a.agency}{a.projectTitle ? ` · ${a.projectTitle}` : ''}{a.completedDate ? ' · Closed out' : ''}</div>
                          </td>
                          <td data-label="Amount" className="px-4 py-3 text-right font-mono font-semibold tabular">{money(a.amount)}</td>
                          <td data-label="Spent" className={cn('px-4 py-3 text-right font-mono tabular', over && 'font-semibold text-destructive')}>{money(a.spent)}</td>
                          <td data-label="Remaining" className={cn('px-4 py-3 text-right font-mono tabular', a.remaining < 0 && 'font-semibold text-destructive')}>{money(a.remaining)}{over && <div className="font-sans text-[0.65rem] font-semibold uppercase">Overspent</div>}</td>
                          <td data-label="Performance period" className="whitespace-nowrap px-4 py-3 text-muted-foreground">{dateLabel(a.periodStart)} – {dateLabel(a.periodEnd)}</td>
                          <td data-label="Reporting" className="px-4 py-3 text-xs">{a.milestones.length === 0 ? <span className="text-muted-foreground">None set</span> : `${openMs} open of ${a.milestones.length}`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
    </div>
  );
}
