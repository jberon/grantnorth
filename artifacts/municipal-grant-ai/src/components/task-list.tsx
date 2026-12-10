import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useListTasks, useCreateTask, useUpdateTask, useDeleteTask, useListPipeline, useListMembers,
  getListTasksQueryKey, getListPipelineQueryKey, getListMembersQueryKey,
  type Task, type TaskInput, type ListTasksParams,
} from '@workspace/api-client-react';
import { Plus, Pencil, Trash2, CheckSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, ErrorState, EmptyState, ConfirmDialog, StatusPill, TableSkeleton } from '@/components/common';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateLabel, daysUntil } from '@/lib/format';
import { invalidateApi } from '@/lib/workspace-cache';
import { cn } from '@/lib/utils';

const TASK_PREFIXES = ['/api/tasks', '/api/dashboard', '/api/activity', '/api/reminders'];

function toInput(t: Task, patch: Partial<TaskInput> = {}): TaskInput {
  return { title: t.title, owner: t.owner, assigneeUserId: t.assigneeUserId ?? null, dueDate: t.dueDate, status: t.status, pipelineId: t.pipelineId ?? null, ...patch };
}

function TaskForm({ initial, fixedPipelineId, pending, serverError, onSubmit, onCancel, open }: {
  initial?: Task; fixedPipelineId?: string; pending: boolean; serverError: string | null; onSubmit: (d: TaskInput) => void; onCancel: () => void; open: boolean;
}) {
  const [f, setF] = useState({
    title: initial?.title ?? '', owner: initial?.owner ?? '', dueDate: initial?.dueDate ?? '',
    status: (initial?.status ?? 'Pending') as TaskInput['status'], pipelineId: fixedPipelineId ?? initial?.pipelineId ?? 'none',
    assignee: initial?.assigneeUserId ?? 'none',
  });
  const [err, setErr] = useState<string | null>(null);
  const pipeline = useListPipeline(undefined, { query: { enabled: open && !fixedPipelineId, queryKey: getListPipelineQueryKey() } });
  const members = useListMembers({ query: { enabled: open, queryKey: getListMembersQueryKey() } });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (f.title.trim().length < 2) return setErr('Task title must be at least 2 characters.');
    setErr(null);
    const picked = f.assignee === 'none' ? null : f.assignee;
    const member = picked ? (members.data ?? []).find((m) => m.id === picked) : undefined;
    // Display name comes only from the explicitly selected member record; never matched by name.
    const owner = picked ? (member?.name ?? f.owner).trim() : f.owner.trim();
    onSubmit({ title: f.title.trim(), owner, assigneeUserId: picked, dueDate: f.dueDate || null, status: f.status, pipelineId: f.pipelineId === 'none' ? null : f.pipelineId });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {(err ?? serverError) && <p role="alert" className="rounded-sm border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{err ?? serverError}</p>}
      <Field label="Task" htmlFor="t-title"><Input id="t-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={500} data-testid="input-task-title" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assigned member" htmlFor="t-assignee" className="sm:col-span-2" hint="Only an assigned member can receive task reminders, and only if they opted in themselves.">
          <Select value={f.assignee} onValueChange={(v) => {
            const m = (members.data ?? []).find((x) => x.id === v);
            setF({ ...f, assignee: v, owner: v === 'none' ? (initial?.assigneeUserId ? '' : f.owner) : (m?.name ?? f.owner) });
          }}>
            <SelectTrigger id="t-assignee" data-testid="select-task-assignee"><SelectValue placeholder={members.isLoading ? 'Loading members...' : 'Not assigned'} /></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="none">Not assigned to a member</SelectItem>
              {f.assignee !== 'none' && !members.isLoading && !(members.data ?? []).some((m) => m.id === f.assignee) && (
                <SelectItem value={f.assignee}>{(f.owner || 'Former member') + ' (no longer a current member)'}</SelectItem>
              )}
              {(members.data ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{m.name}{m.email ? ` · ${m.email}` : ''}</SelectItem>)}
            </SelectContent>
          </Select>
          {members.isError && <p className="text-[0.7rem] text-destructive">Members could not be loaded. <button type="button" className="underline" onClick={() => members.refetch()}>Retry</button></p>}
        </Field>
        {f.assignee === 'none' && (
          <Field label="Owner label (optional)" htmlFor="t-owner" className="sm:col-span-2" hint="Display text only. A typed name is never matched to a member and receives no email.">
            <Input id="t-owner" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} maxLength={200} data-testid="input-task-owner" />
          </Field>
        )}
        <Field label="Due date" htmlFor="t-due"><Input id="t-due" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} data-testid="input-task-due" /></Field>
        <Field label="Status" htmlFor="t-status">
          <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v as TaskInput['status'] })}>
            <SelectTrigger id="t-status" data-testid="select-task-status"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="Pending">Pending</SelectItem><SelectItem value="Completed">Completed</SelectItem></SelectContent>
          </Select>
        </Field>
        {!fixedPipelineId && (
          <Field label="Saved grant (optional)" htmlFor="t-pipe">
            <Select value={f.pipelineId} onValueChange={(v) => setF({ ...f, pipelineId: v })}>
              <SelectTrigger id="t-pipe" data-testid="select-task-pipeline"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="none">Not linked</SelectItem>
                {(pipeline.data ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.opportunity.title.slice(0, 70)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={pending} data-testid="button-submit-task">{pending ? 'Saving…' : initial ? 'Save task' : 'Add task'}</Button>
      </div>
    </form>
  );
}

export function TaskList({ pipelineId, showGrant = true, statusFilter = 'all', emptyHint, headerless }: {
  pipelineId?: string; showGrant?: boolean; statusFilter?: 'all' | 'Pending' | 'Completed'; emptyHint?: string; headerless?: boolean;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const params: ListTasksParams | undefined = pipelineId ? { pipelineId } : undefined;
  const tasks = useListTasks(params, { query: { queryKey: getListTasksQueryKey(params) } });
  const create = useCreateTask();
  const update = useUpdateTask();
  const del = useDeleteTask();
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [removing, setRemoving] = useState<Task | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [linkedHash, setLinkedHash] = useState(() => window.location.hash);
  useEffect(() => {
    const changed = () => setLinkedHash(window.location.hash);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => {
    if (/^#task-[0-9a-f-]{36}$/i.test(linkedHash)) document.getElementById(linkedHash.slice(1))?.scrollIntoView({ block: 'center' });
  }, [tasks.data, linkedHash, statusFilter]);

  const list = (tasks.data ?? []).filter((t) => statusFilter === 'all' || t.status === statusFilter)
    .sort((a, b) => (a.status === b.status ? (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') : a.status === 'Pending' ? -1 : 1));

  const refresh = () => invalidateApi(qc, TASK_PREFIXES);

  return (
    <div>
      {!headerless && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{(tasks.data ?? []).filter((t) => t.status === 'Pending').length} pending</span>
          <Button size="sm" variant="outline" onClick={() => { setFormErr(null); setEditing('new'); }} data-testid="button-add-task"><Plus className="mr-1 h-4 w-4" />Add task</Button>
        </div>
      )}
      {headerless && (
        <div className="mb-3 flex justify-end"><Button onClick={() => { setFormErr(null); setEditing('new'); }} data-testid="button-add-task"><Plus className="mr-1.5 h-4 w-4" />New task</Button></div>
      )}
      {tasks.isLoading ? <TableSkeleton rows={3} />
        : tasks.isError ? <ErrorState error={tasks.error} onRetry={() => tasks.refetch()} />
        : list.length === 0 ? <EmptyState icon={<CheckSquare className="h-5 w-5" />} title={statusFilter === 'all' ? 'No tasks yet' : `No ${statusFilter.toLowerCase()} tasks`} description={emptyHint} />
        : (
          <ul className="divide-y rounded-md border border-card-border bg-card">
            {list.map((t) => {
              const d = daysUntil(t.dueDate);
              const done = t.status === 'Completed';
              return (
                <li key={t.id} id={`task-${t.id}`} aria-current={linkedHash === `#task-${t.id}` ? 'location' : undefined}
                  className={cn('flex scroll-mt-24 items-start gap-3 px-3 py-2.5', linkedHash === `#task-${t.id}` && 'border-l-4 border-primary bg-accent')}
                  data-testid={`row-task-${t.id}`}>
                  <Checkbox className="mt-0.5" checked={done} aria-label={done ? `Mark "${t.title}" pending` : `Mark "${t.title}" complete`} data-testid={`checkbox-task-${t.id}`}
                    disabled={update.isPending}
                    onCheckedChange={(c) => update.mutate({ id: t.id, data: toInput(t, { status: c ? 'Completed' : 'Pending' }) }, {
                      onSuccess: refresh, onError: (e) => toast({ title: 'Task not updated', description: apiErrorMessage(e), variant: 'destructive' }),
                    })} />
                  <div className="min-w-0 flex-1">
                    <div className={cn('text-sm font-medium', done && 'text-muted-foreground line-through')}>{t.title}</div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      <span data-testid={`text-task-owner-${t.id}`}>{t.owner || 'Unassigned'}{t.owner && !t.assigneeUserId ? ' (label only)' : ''}</span>
                      {t.dueDate && <span className={cn(!done && d !== null && d < 0 && 'font-semibold text-destructive', !done && d !== null && d >= 0 && d <= 7 && 'font-semibold text-[hsl(30_75%_30%)]')}>Due {dateLabel(t.dueDate)}{!done && d !== null && d < 0 ? ' · overdue' : ''}</span>}
                      {showGrant && t.pipelineId && <Link href={`/pipeline/${t.pipelineId}`} className="truncate text-primary hover:underline">{t.grantTitle ?? 'Saved grant'}</Link>}
                    </div>
                  </div>
                  <StatusPill status={t.status} />
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Edit ${t.title}`} onClick={() => { setFormErr(null); setEditing(t); }} data-testid={`button-edit-task-${t.id}`}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label={`Delete ${t.title}`} onClick={() => setRemoving(t)} data-testid={`button-delete-task-${t.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                </li>
              );
            })}
          </ul>
        )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New task' : 'Edit task'}</DialogTitle></DialogHeader>
          {editing && (
            <TaskForm key={editing === 'new' ? 'new' : editing.id} open={!!editing} initial={editing === 'new' ? undefined : editing} fixedPipelineId={pipelineId}
              pending={create.isPending || update.isPending} serverError={formErr} onCancel={() => setEditing(null)}
              onSubmit={(data) => {
                const opts = { onSuccess: () => { refresh(); setEditing(null); toast({ title: editing === 'new' ? 'Task added' : 'Task saved' }); }, onError: (e: unknown) => setFormErr(apiErrorMessage(e)) };
                if (editing === 'new') create.mutate({ data }, opts); else update.mutate({ id: editing.id, data }, opts);
              }} />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Delete task?" description={<>"{removing?.title}" will be permanently removed.</>}
        pending={del.isPending}
        onConfirm={() => removing && del.mutate({ id: removing.id }, {
          onSuccess: () => { refresh(); setRemoving(null); toast({ title: 'Task deleted' }); },
          onError: (e) => { setRemoving(null); toast({ title: 'Delete failed', description: apiErrorMessage(e), variant: 'destructive' }); },
        })} />
    </div>
  );
}
