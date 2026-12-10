import { useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useSaveGrant, useListProjects, getListProjectsQueryKey, type Opportunity } from '@workspace/api-client-react';
import { BookmarkPlus, BookmarkCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Field } from '@/components/common';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage } from '@/lib/format';
import { invalidateApi } from '@/lib/workspace-cache';
import { cn } from '@/lib/utils';

/**
 * Saves an opportunity to the pipeline. If already saved (savedId), renders a link
 * to the existing pipeline record instead of offering a duplicate save.
 */
export function SaveGrantButton({ opportunity, defaultProjectId, size = 'default', className }: {
  opportunity: Opportunity; defaultProjectId?: string; size?: 'sm' | 'default'; className?: string;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { workspace } = useWorkspaceCtx();
  const [savedId, setSavedId] = useState<string | null>(opportunity.savedId);
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState(defaultProjectId ?? 'none');
  const [owner, setOwner] = useState(workspace.userName ?? '');
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const save = useSaveGrant();
  const projects = useListProjects(undefined, { query: { enabled: open, queryKey: getListProjectsQueryKey() } });

  const existing = opportunity.savedId ?? savedId;
  if (existing) {
    return (
      <Button asChild size={size} variant="outline" className={className}>
        <Link href={`/pipeline/${existing}`} onClick={(e) => e.stopPropagation()} data-testid={`link-saved-${opportunity.id}`}>
          <BookmarkCheck className="mr-1.5 h-4 w-4 text-[hsl(var(--sidebar-primary))]" />View in pipeline
        </Link>
      </Button>
    );
  }

  return (
    <>
      <Button size={size} className={className} data-testid={`button-save-${opportunity.id}`}
        onClick={(e) => { e.stopPropagation(); setErr(null); setOpen(true); }}>
        <BookmarkPlus className="mr-1.5 h-4 w-4" />Save to pipeline
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="grid-cols-1 w-[calc(100%-2rem)] max-w-lg max-h-[calc(100dvh-2rem)] [overflow-wrap:anywhere]" onClick={(e) => e.stopPropagation()}>
          <DialogHeader className="min-w-0 pr-5">
            <DialogTitle>Save to pipeline</DialogTitle>
            <DialogDescription className="line-clamp-2">{opportunity.title}</DialogDescription>
          </DialogHeader>
          <form className="flex min-w-0 flex-col gap-4" onSubmit={(e) => {
            e.preventDefault();
            setErr(null);
            save.mutate({ data: { opportunityId: opportunity.id, projectId: projectId === 'none' ? null : projectId, owner: owner.trim(), notes } }, {
              onSuccess: (rec) => {
                setSavedId(rec.id); setOpen(false);
                invalidateApi(qc, ['/api/grants', '/api/pipeline', '/api/dashboard', '/api/activity', '/api/projects']);
                toast({ title: 'Saved to pipeline', description: 'Tracked as Identified. Open it from the pipeline to plan next steps.' });
              },
              onError: (er) => setErr(apiErrorMessage(er)),
            });
          }}>
            {opportunity.isDemo && <p className="rounded-sm bg-[hsl(42_95%_93%)] px-3 py-2 text-xs text-[hsl(30_70%_24%)]">This is a fictional example record, not a live opportunity.</p>}
            <Field label="Link to project (optional)" htmlFor="sg-project">
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger id="sg-project" className="min-w-0 gap-2 [&>span]:min-w-0 [&>svg]:shrink-0" data-testid="select-save-project"><SelectValue /></SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-2rem)] [&_[role=option]]:break-words">
                  <SelectItem value="none">No project</SelectItem>
                  {(projects.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Owner" htmlFor="sg-owner" hint="Person responsible for evaluating this opportunity.">
              <Input id="sg-owner" value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={200} data-testid="input-save-owner" />
            </Field>
            <Field label="Notes" htmlFor="sg-notes">
              <Textarea id="sg-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={20000} data-testid="input-save-notes" />
            </Field>
            {err && <p role="alert" className="text-sm text-destructive" data-testid="text-save-error">{err}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={save.isPending} className={cn()} data-testid="button-confirm-save">{save.isPending ? 'Saving…' : 'Save'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
