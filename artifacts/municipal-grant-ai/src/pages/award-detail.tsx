import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetAward, useUpdateAward, useDeleteAward, useCreateExpense, useUpdateExpense, useDeleteExpense,
  useCreateMilestone, useUpdateMilestone, useDeleteMilestone, getGetAwardQueryKey,
  type Award, type AwardUpdate, type Expense, type ExpenseInput, type Milestone, type MilestoneInput,
} from '@workspace/api-client-react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Panel, ErrorState, EmptyState, ConfirmDialog, Field, Notice, BackLink, usePageTitle } from '@/components/common';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateLabel, daysUntil, errorStatus, money, toNumOrNull, todayISO } from '@/lib/format';
import { invalidateApi, WORK_PREFIXES } from '@/lib/workspace-cache';
import { cn } from '@/lib/utils';
import '@/components/responsive-table.css';

function FormErr({ msg }: { msg: string | null }) {
  return msg ? <p role="alert" className="rounded-sm border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{msg}</p> : null;
}

function AwardEditForm({ award, pending, serverError, onSubmit, onCancel }: { award: Award; pending: boolean; serverError: string | null; onSubmit: (d: AwardUpdate) => void; onCancel: () => void }) {
  const [f, setF] = useState({ amount: String(award.amount), awardDate: award.awardDate, periodStart: award.periodStart, periodEnd: award.periodEnd, notes: award.notes, completedDate: award.completedDate ?? '' });
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = toNumOrNull(f.amount);
    if (amount === null || amount <= 0) return setErr('Award amount must be greater than zero.');
    if (!f.awardDate || !f.periodStart || !f.periodEnd) return setErr('Award date and performance period are required.');
    if (f.periodEnd < f.periodStart) return setErr('Performance period end must be on or after the start.');
    setErr(null);
    onSubmit({ amount, awardDate: f.awardDate, periodStart: f.periodStart, periodEnd: f.periodEnd, notes: f.notes, completedDate: f.completedDate || null });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <FormErr msg={err ?? serverError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Actual award amount (USD)" htmlFor="ae-amt"><Input id="ae-amt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} data-testid="input-edit-award-amount" /></Field>
        <Field label="Award date" htmlFor="ae-date"><Input id="ae-date" type="date" value={f.awardDate} onChange={(e) => setF({ ...f, awardDate: e.target.value })} /></Field>
        <Field label="Period start" htmlFor="ae-ps"><Input id="ae-ps" type="date" value={f.periodStart} onChange={(e) => setF({ ...f, periodStart: e.target.value })} /></Field>
        <Field label="Period end" htmlFor="ae-pe"><Input id="ae-pe" type="date" value={f.periodEnd} onChange={(e) => setF({ ...f, periodEnd: e.target.value })} /></Field>
        <Field label="Close-out / completion date" htmlFor="ae-comp" hint="Leave blank while the award is active."><Input id="ae-comp" type="date" value={f.completedDate} onChange={(e) => setF({ ...f, completedDate: e.target.value })} data-testid="input-award-completed" /></Field>
      </div>
      <Field label="Notes" htmlFor="ae-notes"><Textarea id="ae-notes" rows={4} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={20000} /></Field>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={pending} data-testid="button-save-award">{pending ? 'Saving…' : 'Save award'}</Button></div>
    </form>
  );
}

function ExpenseForm({ initial, pending, serverError, onSubmit, onCancel }: { initial?: Expense; pending: boolean; serverError: string | null; onSubmit: (d: ExpenseInput) => void; onCancel: () => void }) {
  const [f, setF] = useState({ description: initial?.description ?? '', amount: initial ? String(initial.amount) : '', date: initial?.date ?? todayISO() });
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      const amount = toNumOrNull(f.amount);
      if (f.description.trim().length < 2) return setErr('Description must be at least 2 characters.');
      if (amount === null || amount <= 0) return setErr('Amount must be greater than zero.');
      if (!f.date) return setErr('Date is required.');
      setErr(null);
      onSubmit({ description: f.description.trim(), amount, date: f.date });
    }}>
      <FormErr msg={err ?? serverError} />
      <Field label="Description" htmlFor="ex-desc"><Input id="ex-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={2000} data-testid="input-expense-description" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (USD)" htmlFor="ex-amt"><Input id="ex-amt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} data-testid="input-expense-amount" /></Field>
        <Field label="Date" htmlFor="ex-date"><Input id="ex-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-expense-date" /></Field>
      </div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={pending} data-testid="button-submit-expense">{pending ? 'Saving…' : initial ? 'Save expense' : 'Add expense'}</Button></div>
    </form>
  );
}

function MilestoneForm({ initial, pending, serverError, onSubmit, onCancel }: { initial?: Milestone; pending: boolean; serverError: string | null; onSubmit: (d: MilestoneInput) => void; onCancel: () => void }) {
  const [f, setF] = useState({ title: initial?.title ?? '', dueDate: initial?.dueDate ?? '', deliverable: initial?.deliverable ?? '', completedDate: initial?.completedDate ?? '' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      if (f.title.trim().length < 2) return setErr('Title must be at least 2 characters.');
      if (!f.dueDate) return setErr('Due date is required.');
      setErr(null);
      onSubmit({ title: f.title.trim(), dueDate: f.dueDate, deliverable: f.deliverable, completedDate: f.completedDate || null });
    }}>
      <FormErr msg={err ?? serverError} />
      <Field label="Report or milestone" htmlFor="ms-title"><Input id="ms-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={300} placeholder="Quarterly financial report" data-testid="input-milestone-title" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Due date" htmlFor="ms-due"><Input id="ms-due" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} data-testid="input-milestone-due" /></Field>
        <Field label="Completed on" htmlFor="ms-comp" hint="Leave blank if not yet submitted."><Input id="ms-comp" type="date" value={f.completedDate} onChange={(e) => setF({ ...f, completedDate: e.target.value })} data-testid="input-milestone-completed" /></Field>
      </div>
      <Field label="Deliverable" htmlFor="ms-del"><Textarea id="ms-del" rows={3} value={f.deliverable} onChange={(e) => setF({ ...f, deliverable: e.target.value })} maxLength={10000} /></Field>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={pending} data-testid="button-submit-milestone">{pending ? 'Saving…' : initial ? 'Save milestone' : 'Add milestone'}</Button></div>
    </form>
  );
}

export default function AwardDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { isAdmin } = useWorkspaceCtx();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const award = useGetAward(id, { query: { enabled: !!id, queryKey: getGetAwardQueryKey(id) } });
  const updateAward = useUpdateAward();
  const deleteAward = useDeleteAward();
  const createExpense = useCreateExpense();
  const updateExpense = useUpdateExpense();
  const deleteExpense = useDeleteExpense();
  const createMs = useCreateMilestone();
  const updateMs = useUpdateMilestone();
  const deleteMs = useDeleteMilestone();

  const [editAward, setEditAward] = useState(false);
  const [expEdit, setExpEdit] = useState<Expense | 'new' | null>(null);
  const [msEdit, setMsEdit] = useState<Milestone | 'new' | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'award' } | { kind: 'expense'; item: Expense } | { kind: 'milestone'; item: Milestone } | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  usePageTitle(award.data?.title ?? 'Award');

  const back = <BackLink href="/awards" label="Awards" />;
  if (award.isLoading) return <div>{back}<Skeleton className="h-10 w-2/3" /><Skeleton className="mt-4 h-80" /></div>;
  if (award.isError || !award.data) return <div>{back}{errorStatus(award.error) === 404 ? <EmptyState title="Award not found" /> : <ErrorState error={award.error} onRetry={() => award.refetch()} />}</div>;

  const a = award.data;
  const refresh = () => { qc.invalidateQueries({ queryKey: getGetAwardQueryKey(id) }); invalidateApi(qc, ['/api/awards', '/api/dashboard', '/api/activity']); };
  const fail = (title: string) => (e: unknown) => toast({ title, description: apiErrorMessage(e), variant: 'destructive' });
  const over = a.spent > a.amount;
  const outside = a.expenses.filter((x) => x.date < a.periodStart || x.date > a.periodEnd);
  const pct = a.amount > 0 ? a.spent / a.amount : 0;
  const expenses = [...a.expenses].sort((x, y) => y.date.localeCompare(x.date));
  const milestones = [...a.milestones].sort((x, y) => x.dueDate.localeCompare(y.dueDate));

  const toggleMs = (m: Milestone, done: boolean) => updateMs.mutate({ id: m.id, data: { title: m.title, dueDate: m.dueDate, deliverable: m.deliverable, completedDate: done ? todayISO() : null } }, { onSuccess: refresh, onError: fail('Milestone not updated') });

  return (
    <div>
      {back}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 max-w-3xl [overflow-wrap:anywhere]">
          <div className="mb-2 flex flex-wrap items-center gap-2"><span className="eyebrow">Award</span>{a.completedDate ? <span className="rounded-sm border bg-muted px-1.5 py-0.5 text-[0.7rem] font-semibold">Closed out {dateLabel(a.completedDate)}</span> : <span className="rounded-sm border border-[hsl(152_40%_70%)] bg-[hsl(152_50%_92%)] px-1.5 py-0.5 text-[0.7rem] font-semibold text-[hsl(152_60%_22%)]">Active</span>}</div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-award-title">{a.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{a.agency}{a.projectTitle ? ` · ${a.projectTitle}` : ''} · <Link href={`/pipeline/${a.pipelineId}`} className="text-primary hover:underline">Saved grant record</Link></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => { setFormErr(null); setEditAward(true); }} data-testid="button-edit-award"><Pencil className="mr-1.5 h-4 w-4" />Edit award</Button>
          {isAdmin && <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setConfirm({ kind: 'award' })} data-testid="button-delete-award"><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-card-border bg-card-border md:grid-cols-4">
        {[['Awarded', money(a.amount), ''], ['Spent', money(a.spent), over ? 'text-destructive' : ''], ['Remaining', money(a.remaining), a.remaining < 0 ? 'text-destructive' : ''], ['Performance period', `${dateLabel(a.periodStart)} – ${dateLabel(a.periodEnd)}`, 'text-sm md:text-base']].map(([l, v, c]) => (
          <div key={l} className="min-w-0 bg-card px-4 py-4"><div className="eyebrow">{l}</div><div className={cn('mt-2 font-mono text-lg font-semibold tabular [overflow-wrap:anywhere] sm:text-xl', c)} data-testid={`stat-${l.toLowerCase().replace(/\s+/g, '-')}`}>{v}</div></div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-1.5 w-48 overflow-hidden rounded-full bg-muted"><span className={cn('block h-full origin-left', over ? 'bg-destructive' : 'bg-[hsl(var(--chart-2))]')} style={{ transform: `scaleX(${Math.min(1, pct)})` }} /></span>
        {(pct * 100).toFixed(1)}% of award spent · awarded {dateLabel(a.awardDate)}
      </div>

      <div className="mt-4 space-y-2">
        {over && <Notice tone="danger" testId="notice-overspend">Recorded expenses exceed the award by {money(a.spent - a.amount)}. Review entries or confirm an amendment with the funder.</Notice>}
        {outside.length > 0 && <Notice testId="notice-outside-period">{outside.length} expense{outside.length === 1 ? '' : 's'} dated outside the performance period. Costs outside the period may be unallowable.</Notice>}
      </div>

      <div className="mt-6 grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Expenses" action={<Button size="sm" variant="outline" onClick={() => { setFormErr(null); setExpEdit('new'); }} data-testid="button-add-expense"><Plus className="mr-1 h-4 w-4" />Add expense</Button>} bodyClass="p-0">
          {expenses.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No expenses recorded. Add spending entries manually as invoices are paid.</p> : (
            <div className="overflow-x-auto">
              <table role="table" aria-label="Award expenses" className="rtable w-full text-sm md:min-w-[480px]">
                <thead><tr className="border-b text-left"><th scope="col" role="columnheader" className="eyebrow px-4 py-2 font-normal">Date</th><th scope="col" role="columnheader" className="eyebrow px-4 py-2 font-normal">Description</th><th scope="col" role="columnheader" className="eyebrow px-4 py-2 text-right font-normal">Amount</th><th scope="col" role="columnheader" className="px-2"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {expenses.map((x) => {
                    const out = x.date < a.periodStart || x.date > a.periodEnd;
                    return (
                      <tr key={x.id} className="border-b last:border-0" data-testid={`row-expense-${x.id}`}>
                        <td data-label="Date" className={cn('whitespace-nowrap px-4 py-2.5', out && 'font-semibold text-[hsl(30_75%_30%)]')}>{dateLabel(x.date)}{out && <div className="text-[0.65rem] uppercase">Outside period</div>}</td>
                        <td data-label="Description" className="px-4 py-2.5">{x.description}</td>
                        <td data-label="Amount" className="px-4 py-2.5 text-right font-mono tabular">{money(x.amount)}</td>
                        <td data-actions className="whitespace-nowrap px-2 py-2.5 text-right">
                          <Button size="icon" variant="ghost" className="h-7 w-7" data-testid={`button-edit-expense-${x.id}`} aria-label={`Edit ${x.description}`} onClick={() => { setFormErr(null); setExpEdit(x); }}><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label={`Delete ${x.description}`} onClick={() => setConfirm({ kind: 'expense', item: x })} data-testid={`button-delete-expense-${x.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot><tr className="border-t-2 bg-muted/40 font-semibold"><td data-primary className="px-4 py-2" colSpan={2}>Total spent</td><td data-label="Amount" className="px-4 py-2 text-right font-mono tabular">{money(a.spent)}</td><td /></tr></tfoot>
              </table>
            </div>
          )}
        </Panel>

        <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
          <Panel title="Reporting milestones" action={<Button size="sm" variant="outline" onClick={() => { setFormErr(null); setMsEdit('new'); }} data-testid="button-add-milestone"><Plus className="mr-1 h-4 w-4" />Add</Button>} bodyClass="p-0">
            {milestones.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No reporting milestones. Add progress reports, financial reports, and close-out deliverables from the award terms.</p> : (
              <ul className="divide-y">
                {milestones.map((m) => {
                  const d = daysUntil(m.dueDate);
                  const done = !!m.completedDate;
                  return (
                    <li key={m.id} className="flex items-start gap-3 px-4 py-3" data-testid={`row-milestone-${m.id}`}>
                      <Checkbox className="mt-0.5" checked={done} disabled={updateMs.isPending} onCheckedChange={(c) => toggleMs(m, !!c)} aria-label={done ? `Mark "${m.title}" incomplete` : `Mark "${m.title}" complete`} data-testid={`checkbox-milestone-${m.id}`} />
                      <div className="min-w-0 flex-1">
                        <div className={cn('text-sm font-medium', done && 'text-muted-foreground line-through')}>{m.title}</div>
                        <div className={cn('text-xs text-muted-foreground', !done && d !== null && d < 0 && 'font-semibold text-destructive')}>Due {dateLabel(m.dueDate)}{done ? ` · completed ${dateLabel(m.completedDate)}` : d !== null && d < 0 ? ' · overdue' : d !== null ? ` · ${d} days` : ''}</div>
                        {m.deliverable && <p className="mt-1 line-clamp-3 text-xs">{m.deliverable}</p>}
                      </div>
                      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Edit ${m.title}`} onClick={() => { setFormErr(null); setMsEdit(m); }}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label={`Delete ${m.title}`} onClick={() => setConfirm({ kind: 'milestone', item: m })} data-testid={`button-delete-milestone-${m.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Award notes">{a.notes ? <p className="whitespace-pre-line text-sm">{a.notes}</p> : <p className="text-sm text-muted-foreground">No notes.</p>}</Panel>
        </div>
      </div>

      <Dialog open={editAward} onOpenChange={setEditAward}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle>Edit award</DialogTitle></DialogHeader>
          <AwardEditForm award={a} pending={updateAward.isPending} serverError={formErr} onCancel={() => setEditAward(false)}
            onSubmit={(data) => updateAward.mutate({ id: a.id, data }, { onSuccess: (u) => { qc.setQueryData(getGetAwardQueryKey(id), u); refresh(); setEditAward(false); toast({ title: 'Award saved' }); }, onError: (e) => setFormErr(apiErrorMessage(e)) })} />
        </DialogContent>
      </Dialog>
      <Dialog open={!!expEdit} onOpenChange={(o) => !o && setExpEdit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{expEdit === 'new' ? 'Add expense' : 'Edit expense'}</DialogTitle></DialogHeader>
          {expEdit && <ExpenseForm key={expEdit === 'new' ? 'new' : expEdit.id} initial={expEdit === 'new' ? undefined : expEdit} pending={createExpense.isPending || updateExpense.isPending} serverError={formErr} onCancel={() => setExpEdit(null)}
            onSubmit={(data) => {
              const opts = { onSuccess: () => { refresh(); setExpEdit(null); toast({ title: 'Expense saved' }); }, onError: (e: unknown) => setFormErr(apiErrorMessage(e)) };
              if (expEdit === 'new') createExpense.mutate({ id: a.id, data }, opts); else updateExpense.mutate({ id: expEdit.id, data }, opts);
            }} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!msEdit} onOpenChange={(o) => !o && setMsEdit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{msEdit === 'new' ? 'Add milestone' : 'Edit milestone'}</DialogTitle></DialogHeader>
          {msEdit && <MilestoneForm key={msEdit === 'new' ? 'new' : msEdit.id} initial={msEdit === 'new' ? undefined : msEdit} pending={createMs.isPending || updateMs.isPending} serverError={formErr} onCancel={() => setMsEdit(null)}
            onSubmit={(data) => {
              const opts = { onSuccess: () => { refresh(); setMsEdit(null); toast({ title: 'Milestone saved' }); }, onError: (e: unknown) => setFormErr(apiErrorMessage(e)) };
              if (msEdit === 'new') createMs.mutate({ id: a.id, data }, opts); else updateMs.mutate({ id: msEdit.id, data }, opts);
            }} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.kind === 'award' ? 'Delete this award?' : confirm?.kind === 'expense' ? 'Delete expense?' : confirm?.kind === 'milestone' ? 'Delete milestone?' : 'Delete record?'}
        description={confirm?.kind === 'award' ? 'This removes the award record and all of its expenses and reporting milestones. The saved grant stays in your pipeline. This cannot be undone.' : confirm?.kind === 'expense' ? `"${confirm.item.description}" (${money(confirm.item.amount)}) will be removed.` : confirm?.kind === 'milestone' ? `"${confirm.item.title}" will be removed.` : ''}
        pending={deleteAward.isPending || deleteExpense.isPending || deleteMs.isPending}
        onConfirm={() => {
          if (!confirm) return;
          const done = () => setConfirm(null);
          if (confirm.kind === 'award') deleteAward.mutate({ id: a.id }, { onSuccess: () => { qc.removeQueries({ queryKey: getGetAwardQueryKey(id) }); invalidateApi(qc, WORK_PREFIXES); done(); toast({ title: 'Award deleted' }); navigate('/awards'); }, onError: (e) => { done(); fail('Delete failed')(e); } });
          else if (confirm.kind === 'expense') deleteExpense.mutate({ id: confirm.item.id }, { onSuccess: () => { refresh(); done(); }, onError: (e) => { done(); fail('Delete failed')(e); } });
          else deleteMs.mutate({ id: confirm.item.id }, { onSuccess: () => { refresh(); done(); }, onError: (e) => { done(); fail('Delete failed')(e); } });
        }} />
    </div>
  );
}
