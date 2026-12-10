import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetApplication, useUpdateApplication, useGenerateApplicationDraft, useRequestDocumentUpload, useCompleteDocumentUpload, useDeleteDocument,
  getGetApplicationQueryKey, getExportApplicationUrl, getDownloadDocumentUrl, scopedWorkspaceUrl,
  type Application, type ApplicationSection, type ChecklistItem, type DraftSuggestion, type Document as AppDocument,
} from '@workspace/api-client-react';
import { Download, Sparkles, Save, Plus, Trash2, Pencil, Upload, FileText, ExternalLink, Printer, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Panel, ErrorState, EmptyState, StatusPill, DefRow, ConfirmDialog, Notice, BackLink, usePageTitle } from '@/components/common';
import { TaskList } from '@/components/task-list';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateLabel, dateTimeLabel, errorStatus, fileSize, fundingRange } from '@/lib/format';
import { invalidateApi } from '@/lib/workspace-cache';
import { cn } from '@/lib/utils';
import { DraftConflict } from '@/components/draft-conflict';
import { MAX_SECTION_LENGTH, canAppendSuggestion, checklistEditStatus } from '@/lib/draft-safety';

const ALLOWED_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'text/csv': 'CSV',
  'text/plain': 'Text',
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
};
const EXT_TYPES: Record<string, string> = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const MAX_BYTES = 10 * 1024 * 1024;

function newId() {
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/* ---------------- Section editor ---------------- */

function SectionCard({ section, index, onChange, aiEnabled, aiBlockedReason, appId }: {
  section: ApplicationSection; index: number; onChange: (s: ApplicationSection) => void; aiEnabled: boolean; aiBlockedReason: string | null; appId: string;
}) {
  const { toast } = useToast();
  const draft = useGenerateApplicationDraft();
  const [suggestion, setSuggestion] = useState<DraftSuggestion | null>(null);
  const words = section.content.trim() ? section.content.trim().split(/\s+/).length : 0;

  return (
    <section className="rounded-md border border-card-border bg-card" aria-labelledby={`sec-${section.id}`} data-testid={`section-${section.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-card-border px-4 py-2.5">
        <h3 id={`sec-${section.id}`} className="text-sm font-semibold"><span className="mr-2 font-mono text-xs text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>{section.title}</h3>
        <div className="flex items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
            <Checkbox checked={section.reviewed} onCheckedChange={(c) => onChange({ ...section, reviewed: !!c })} data-testid={`checkbox-reviewed-${section.id}`} />
            Reviewed by staff
          </label>
          {aiEnabled ? (
            <Button size="sm" variant="outline" className="h-7" disabled={draft.isPending} data-testid={`button-ai-${section.id}`}
              onClick={() => draft.mutate({ id: appId, data: { sectionId: section.id } }, {
                onSuccess: (s) => setSuggestion(s),
                onError: (e) => toast({ title: 'Draft not generated', description: apiErrorMessage(e), variant: 'destructive' }),
              })}>
              <Sparkles className="mr-1 h-3.5 w-3.5" />{draft.isPending ? 'Drafting…' : 'Suggest draft'}
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="h-7" disabled title={aiBlockedReason ?? undefined} aria-label={`AI drafting unavailable: ${aiBlockedReason}`}><Sparkles className="mr-1 h-3.5 w-3.5" />Suggest draft</Button>
          )}
        </div>
      </div>
      <div className="p-4">
        <label htmlFor={`content-${section.id}`} className="sr-only">{section.title} content</label>
        <Textarea id={`content-${section.id}`} rows={7} value={section.content} maxLength={MAX_SECTION_LENGTH}
          onChange={(e) => onChange({ ...section, content: e.target.value, reviewed: false })}
          placeholder="Write this section, or request a suggested draft to start from." className="font-[inherit] leading-relaxed" data-testid={`textarea-section-${section.id}`} />
        <div className="mt-1.5 flex justify-between text-[0.7rem] text-muted-foreground">
          <span>{section.reviewed ? <span className="font-semibold text-accent-foreground">Marked reviewed</span> : 'Not yet reviewed — editing clears the reviewed mark'}</span>
          <span className="font-mono">{words} words</span>
        </div>

        {suggestion && (
          <div className="mt-4 rounded-sm border border-[hsl(216_50%_82%)] bg-[hsl(216_60%_97%)] p-3" data-testid={`suggestion-${section.id}`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="eyebrow">Suggested draft · not saved</div>
              {suggestion.reviewRequired && <span className="rounded-sm border border-[hsl(38_70%_70%)] bg-[hsl(42_95%_93%)] px-1.5 py-0.5 text-[0.65rem] font-semibold text-[hsl(30_70%_24%)]">Human review required</span>}
            </div>
            <div className="max-h-72 overflow-y-auto whitespace-pre-line rounded-sm border bg-card p-3 text-sm leading-relaxed">{suggestion.content}</div>
            {suggestion.missingInfo.length > 0 && (
              <div className="mt-3"><div className="eyebrow mb-1">Information the draft could not supply</div>
                <ul className="list-disc space-y-0.5 pl-5 text-sm">{suggestion.missingInfo.map((m, i) => <li key={i}>{m}</li>)}</ul>
              </div>
            )}
            {suggestion.sources.length > 0 && (
              <div className="mt-3"><div className="eyebrow mb-1">Sources referenced</div>
                <ul className="space-y-0.5 text-sm">{suggestion.sources.map((s, i) => /^https?:\/\//.test(s)
                  ? <li key={i}><a href={s} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-primary hover:underline">{s}<ExternalLink className="h-3 w-3 shrink-0" /></a></li>
                  : <li key={i} className="text-muted-foreground">{s}</li>)}</ul>
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">A generated draft is a starting point, not a submission. Verify every fact before use. Applying replaces this section's text in the editor and clears its reviewed mark; you still need to save.</p>
            {!canAppendSuggestion(section.content, suggestion.content) && <p role="alert" className="mt-2 text-xs text-destructive">Appending would exceed the 40,000-character section limit. Shorten your existing text or use Apply suggestion to replace it.</p>}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setSuggestion(null)} data-testid={`button-discard-suggestion-${section.id}`}><X className="mr-1 h-3.5 w-3.5" />Discard</Button>
              <Button size="sm" variant="outline" disabled={!canAppendSuggestion(section.content, suggestion.content)} onClick={() => { onChange({ ...section, content: section.content ? `${section.content}\n\n${suggestion.content}` : suggestion.content, reviewed: false }); setSuggestion(null); }} data-testid={`button-append-suggestion-${section.id}`}>Append</Button>
              <Button size="sm" onClick={() => { onChange({ ...section, content: suggestion.content, reviewed: false }); setSuggestion(null); }} data-testid={`button-apply-suggestion-${section.id}`}><Check className="mr-1 h-3.5 w-3.5" />Apply suggestion</Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------------- Checklist ---------------- */

function Checklist({ items, onSave, saving, onDirtyChange }: { items: ChecklistItem[]; onSave: (next: ChecklistItem[]) => Promise<boolean>; saving: boolean; onDirtyChange: (dirty: boolean) => void }) {
  const [newTitle, setNewTitle] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [originalTitle, setOriginalTitle] = useState('');
  const editStatus = editId ? checklistEditStatus(items, editId, originalTitle, editTitle) : 'ready';
  const done = items.filter((i) => i.done).length;
  useEffect(() => { onDirtyChange(!!newTitle.trim() || !!editId); }, [newTitle, editId, onDirtyChange]);
  return (
    <div>
      <div className="mb-2 text-xs text-muted-foreground">{done} of {items.length} complete</div>
      {editStatus === 'missing' && <div role="alert" className="mb-3 space-y-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
        <p>This item was removed while you were editing it. Your unsaved title is retained below.</p>
        <label htmlFor="removed-checklist-title" className="sr-only">Unsaved checklist title</label>
        <Input id="removed-checklist-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={500} disabled={saving} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={saving || !editTitle.trim() || items.length >= 100} onClick={async () => { if (await onSave([...items, { id: newId(), title: editTitle.trim(), done: false }])) setEditId(null); }}>Add as a new item</Button>
          <Button size="sm" variant="outline" disabled={saving} onClick={() => setEditId(null)}>Discard unsaved title</Button>
        </div>
      </div>}
      {items.length === 0 ? <p className="mb-3 text-sm text-muted-foreground">No checklist items.</p> : (
        <ul className="mb-3 divide-y rounded-sm border">
          {items.map((it) => (
            <li key={it.id} className="flex items-start gap-2 px-2.5 py-2" data-testid={`row-checklist-${it.id}`}>
              <Checkbox checked={it.done} disabled={saving} aria-label={`Mark "${it.title}" ${it.done ? 'incomplete' : 'complete'}`}
                onCheckedChange={(c) => onSave(items.map((x) => (x.id === it.id ? { ...x, done: !!c } : x)))} data-testid={`checkbox-checklist-${it.id}`} />
              {editId === it.id ? (
                <form className="min-w-0 flex-1 space-y-2" onSubmit={async (e) => {
                  e.preventDefault(); const t = editTitle.trim(); if (!t || saving) return;
                  if (editStatus === 'conflict' && !window.confirm(`Another editor changed this title to "${it.title}". Replace that saved title with your version?`)) return;
                  if (await onSave(items.map((x) => (x.id === it.id ? { ...x, title: t } : x)))) setEditId(null);
                }}>
                  <label htmlFor={`edit-${it.id}`} className="sr-only">Checklist item</label>
                  <Input id={`edit-${it.id}`} autoFocus disabled={saving} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={500} className="h-7 text-sm" />
                  {editStatus === 'conflict' && <p role="alert" className="text-xs text-amber-800">The saved title changed: {it.title}. Saving your version requires confirmation.</p>}
                  <div className="flex gap-2">
                    <Button size="sm" type="submit" className="h-7" disabled={saving || !editTitle.trim()}>Save</Button>
                    <Button size="sm" type="button" variant="ghost" className="h-7" disabled={saving} onClick={() => setEditId(null)}>Cancel</Button>
                  </div>
                </form>
              ) : (
                <>
                  <span className={cn('min-w-0 flex-1 break-words text-sm', it.done && 'text-muted-foreground line-through')}>{it.title}</span>
                  <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label={`Edit ${it.title}`} disabled={saving} onClick={() => {
                    if (editId && !window.confirm('Discard your current unsaved checklist title and edit another item?')) return;
                    setEditId(it.id); setEditTitle(it.title); setOriginalTitle(it.title);
                  }}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Delete ${it.title}`} disabled={saving} onClick={() => { if (window.confirm('Delete this checklist item? This cannot be undone.')) void onSave(items.filter((x) => x.id !== it.id)); }} data-testid={`button-delete-checklist-${it.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const t = newTitle.trim(); if (!t || items.length >= 100 || saving) return; if (await onSave([...items, { id: newId(), title: t, done: false }])) setNewTitle(''); }}>
        <label htmlFor="new-check" className="sr-only">New checklist item</label>
        <Input id="new-check" disabled={saving} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={500} placeholder="Add a notice-specific requirement" className="h-8 text-sm" data-testid="input-new-checklist" />
        <Button size="sm" type="submit" variant="outline" className="h-8" disabled={saving || !newTitle.trim() || items.length >= 100} data-testid="button-add-checklist"><Plus className="h-4 w-4" /><span className="sr-only">Add</span></Button>
      </form>
      {items.length >= 100 && <p className="mt-2 text-xs text-muted-foreground">The checklist has reached its 100-item limit. Remove an item before adding another.</p>}
    </div>
  );
}

/* ---------------- Documents ---------------- */

function Documents({ app, enabled, blockedReason }: { app: Application; enabled: boolean; blockedReason: string | null }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const requestUpload = useRequestDocumentUpload();
  const complete = useCompleteDocumentUpload();
  const del = useDeleteDocument();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AppDocument | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const reload = () => qc.invalidateQueries({ queryKey: getGetApplicationQueryKey(app.id) });

  const upload = async (file: File) => {
    setErr(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const type = file.type && ALLOWED_TYPES[file.type] ? file.type : EXT_TYPES[ext];
    if (!type || !ALLOWED_TYPES[type]) return setErr('That file type is not allowed. Use PDF, DOCX, XLSX, CSV, plain text, PNG, or JPEG. Macro-enabled and HTML files are blocked.');
    if (file.size <= 0) return setErr('The file is empty.');
    if (file.size > MAX_BYTES) return setErr(`File is ${fileSize(file.size)}; the limit is 10 MB.`);
    setBusy(true);
    try {
      const up = await requestUpload.mutateAsync({ id: app.id, data: { name: file.name.slice(0, 200), size: file.size, contentType: type } });
      const res = await fetch(up.uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': type }, credentials: 'omit' });
      if (!res.ok) throw new Error(`Storage rejected the upload (HTTP ${res.status}).`);
      await complete.mutateAsync({ id: up.id });
      await reload();
      toast({ title: 'Document uploaded', description: file.name });
    } catch (e) {
      setErr(apiErrorMessage(e, e instanceof Error ? e.message : 'Upload failed.'));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      {enabled ? (
        <div className="mb-3">
          <input ref={inputRef} id="doc-file" type="file" className="sr-only" accept=".pdf,.docx,.xlsx,.csv,.txt,.png,.jpg,.jpeg" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} data-testid="input-document-file" />
          <Button size="sm" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()} data-testid="button-upload-document"><Upload className="mr-1.5 h-4 w-4" />{busy ? 'Uploading…' : 'Upload document'}</Button>
          <p className="mt-1.5 text-[0.7rem] text-muted-foreground">Private to your municipality. PDF, DOCX, XLSX, CSV, TXT, PNG, JPEG up to 10 MB.</p>
        </div>
      ) : (
        <p className="mb-3 text-xs text-muted-foreground" data-testid="text-uploads-disabled">{blockedReason}</p>
      )}
      {err && <p role="alert" className="mb-3 text-sm text-destructive" data-testid="text-upload-error">{err}</p>}
      {app.documents.length === 0 ? <p className="text-sm text-muted-foreground">No documents attached.</p> : (
        <ul className="divide-y rounded-sm border">
          {app.documents.map((d) => (
            <li key={d.id} className="flex items-center gap-2 px-2.5 py-2 text-sm" data-testid={`row-document-${d.id}`}>
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1"><div className="truncate font-medium">{d.name}</div><div className="text-[0.7rem] text-muted-foreground">{fileSize(d.size)} · {dateLabel(d.createdAt)}</div></div>
              <Button size="icon" variant="ghost" className="h-7 w-7" asChild><a href={scopedWorkspaceUrl(getDownloadDocumentUrl(d.id))} download aria-label={`Download ${d.name}`} data-testid={`link-download-${d.id}`}><Download className="h-3.5 w-3.5" /></a></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label={`Delete ${d.name}`} onClick={() => setRemoving(d)} data-testid={`button-delete-document-${d.id}`}><Trash2 className="h-3.5 w-3.5" /></Button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Files are private to your municipality. Upload trusted files only; uploads are not malware-scanned.</p>
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Delete document?" description={<>Access to "{removing?.name}" will be removed immediately. Permanent storage deletion is queued and retried if the storage service is unavailable.</>}
        pending={del.isPending}
        onConfirm={() => removing && del.mutate({ id: removing.id }, {
          onSuccess: () => { setRemoving(null); reload(); toast({ title: 'Document deleted' }); },
          onError: (e) => { setRemoving(null); toast({ title: 'Delete failed', description: apiErrorMessage(e), variant: 'destructive' }); },
        })} />
    </div>
  );
}

/* ---------------- Page ---------------- */

export default function ApplicationDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { workspace, municipality } = useWorkspaceCtx();
  const qc = useQueryClient();
  const { toast } = useToast();
  const app = useGetApplication(id, { query: { enabled: !!id, refetchOnWindowFocus: true, queryKey: getGetApplicationQueryKey(id) } });
  const update = useUpdateApplication();
  const [sections, setSections] = useState<ApplicationSection[]>([]);
  const [dirty, setDirty] = useState(false);
  const [checklistDirty, setChecklistDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const baseline = useRef<{ id: string; revision: string; sections: ApplicationSection[] } | null>(null);
  usePageTitle(app.data ? `Application · ${app.data.pipeline.opportunity.title}` : 'Application');

  useEffect(() => {
    if (!app.data) return;
    if (baseline.current?.id !== id || !dirty) {
      baseline.current = { id, revision: app.data.revision, sections: app.data.sections };
      setSections(app.data.sections);
      setDirty(false);
      setConflict(false);
    } else if (JSON.stringify(app.data.sections) === JSON.stringify(baseline.current.sections)) {
      // A checklist-only change cannot overwrite the sections being edited.
      baseline.current.revision = app.data.revision;
    } else {
      setConflict(true);
    }
  }, [app.data, id, dirty]);

  useEffect(() => {
    if (!dirty && !checklistDirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const currentUrl = window.location.href;
    const popGuard = () => {
      if (window.location.href !== currentUrl && !window.confirm('Leave this application without saving your changes?')) {
        window.history.pushState(null, '', currentUrl);
      }
    };
    const navigationGuard = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!window.confirm('Leave this application without saving your changes?')) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('beforeunload', h);
    window.addEventListener('popstate', popGuard, true);
    document.addEventListener('click', navigationGuard, true);
    return () => { window.removeEventListener('beforeunload', h); window.removeEventListener('popstate', popGuard, true); document.removeEventListener('click', navigationGuard, true); };
  }, [dirty, checklistDirty]);

  const back = <BackLink href="/applications" label="Applications" />;
  if (app.isLoading) return <div>{back}<Skeleton className="h-10 w-2/3" /><Skeleton className="mt-4 h-96" /></div>;
  if (!app.data) return <div>{back}{errorStatus(app.error) === 404 ? <EmptyState title="Application not found" /> : <ErrorState error={app.error} onRetry={() => app.refetch()} />}</div>;

  const a = app.data;
  const o = a.pipeline.opportunity;
  const aiReason = workspace.aiEnabled ? null : 'AI drafting is not enabled for this workspace.';
  const uploadReason = workspace.documentUploadsEnabled ? null : 'Document uploads are not enabled for this workspace.';

  const patchCache = (u: Application) => qc.setQueryData(getGetApplicationQueryKey(id), u);

  const saveSections = () => update.mutate({ id: a.id, data: { sections, revision: baseline.current?.revision ?? a.revision } }, {
    onSuccess: (u) => { patchCache(u); setSections(u.sections); setDirty(false); invalidateApi(qc, ['/api/applications', '/api/activity']); toast({ title: 'Sections saved' }); },
    onError: (e) => {
      if (errorStatus(e) === 409) { setConflict(true); void app.refetch(); }
      toast({ title: 'Not saved — your text is retained', description: apiErrorMessage(e), variant: 'destructive' });
    },
  });

  const saveChecklist = async (checklist: ChecklistItem[]) => {
    try {
      const u = await update.mutateAsync({ id: a.id, data: { checklist, revision: a.revision } });
      patchCache(u); void invalidateApi(qc, ['/api/activity']); return true;
    } catch (e) {
      if (errorStatus(e) === 409) void app.refetch();
      toast({ title: 'Checklist not saved', description: apiErrorMessage(e), variant: 'destructive' }); return false;
    }
  };

  const reviewedCount = sections.filter((s) => s.reviewed).length;

  return (
    <div className="pb-20">
      {back}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 max-w-3xl">
          <div className="mb-2 flex flex-wrap items-center gap-2"><StatusPill status={a.pipeline.stage} /><span className="eyebrow">Application workspace</span></div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-application-title">{o.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{o.agency} · <Link href={`/pipeline/${a.pipeline.id}`} className="text-primary hover:underline">Saved grant record</Link></p>
        </div>
        <div className="flex flex-wrap gap-2">
          {dirty || checklistDirty ? <Button variant="outline" disabled title="Save or discard all changes before exporting.">Save changes before exporting</Button> :
            <><Button variant="outline" asChild><a href={scopedWorkspaceUrl(getExportApplicationUrl(a.id, { format: 'html' }))} target="_blank" rel="noopener noreferrer" data-testid="link-export-pdf"><Printer className="mr-1.5 h-4 w-4" />Print / Save PDF</a></Button>
            <Button variant="outline" asChild><a href={scopedWorkspaceUrl(getExportApplicationUrl(a.id))} download data-testid="link-export-markdown"><Download className="mr-1.5 h-4 w-4" />Markdown</a></Button></>}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <Notice tone="info">Drafts here are for preparation only. Submit through the funder's official system; this app does not submit applications.</Notice>
        {workspace.aiEnabled && <p className="text-xs text-muted-foreground">Optional AI drafting sends the selected municipal/project facts and grant notice to the configured AI service and incurs usage charges. Share only approved information. Drafting is limited to 20 requests per municipality per day.</p>}
        {app.isError && <Notice>Could not refresh the saved version. Your text has been retained. <button className="underline" onClick={() => app.refetch()}>Try again</button></Notice>}
        {conflict && <DraftConflict key={a.revision} local={sections} latest={a.sections} loading={app.isFetching || app.isError}
          onReload={() => { setSections(a.sections); baseline.current = { id, revision: a.revision, sections: a.sections }; setDirty(false); setConflict(false); }}
          onKeep={() => { baseline.current = { id, revision: a.revision, sections: a.sections }; setConflict(false); }} />}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        <fieldset disabled={update.isPending} className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Sections <span className="ml-1 font-mono text-xs text-muted-foreground">{reviewedCount}/{sections.length} reviewed</span></h2>
            <span className="text-xs text-muted-foreground" role="status" data-testid="text-section-save-status">{update.isPending ? 'Saving…' : dirty ? 'Unsaved section changes' : 'Sections saved'}</span>
            {aiReason && <span className="text-xs text-muted-foreground">{aiReason}</span>}
          </div>
          {sections.map((s, i) => (
            <SectionCard key={s.id} section={s} index={i} appId={a.id} aiEnabled={!aiReason} aiBlockedReason={aiReason}
              onChange={(next) => { setSections((prev) => prev.map((x) => (x.id === next.id ? next : x))); setDirty(true); }} />
          ))}
        </fieldset>

        <aside className="space-y-6">
          <Panel title="Checklist"><Checklist items={a.checklist} onSave={saveChecklist} saving={update.isPending} onDirtyChange={setChecklistDirty} /></Panel>
          <Panel title="Missing information">
            {a.missingInfo.length === 0 ? <p className="text-sm text-muted-foreground">Nothing flagged.</p>
              : <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="list-missing-info">{a.missingInfo.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          </Panel>
          <Panel title="Saved notice details" bodyClass="py-1">
            <dl>
              <DefRow label="Deadline">{dateLabel(o.deadline)}</DefRow>
              <DefRow label="Award range"><span className="font-mono">{fundingRange(o.fundingMin, o.fundingMax)}</span></DefRow>
              <DefRow label="Local match">{o.requiresMatch === null ? 'Unknown' : o.requiresMatch ? `Required${o.matchPercent !== null ? ` · ${o.matchPercent}%` : ''}` : 'Not required'}</DefRow>
              <DefRow label="Applicant types">{o.eligibleApplicantTypes.length ? o.eligibleApplicantTypes.join('; ') : 'Unknown'}</DefRow>
              <DefRow label="Eligibility">{o.eligibility ? <span className="line-clamp-6 whitespace-pre-line font-normal">{o.eligibility}</span> : 'Unknown — check source'}</DefRow>
              <DefRow label="Retrieved">{dateTimeLabel(o.lastCheckedAt)}</DefRow>
            </dl>
            <p className="my-2 text-xs text-muted-foreground">This is the notice snapshot saved with your grant. Verify amendments and dates against the current listing.</p>
            <Link href={`/grants/${encodeURIComponent(o.id)}`} className="mb-2 inline-flex text-sm text-primary hover:underline">View current opportunity details</Link>
            {o.sourceUrl && <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer" className="mb-2 ml-3 inline-flex items-center gap-1 text-sm text-primary hover:underline">Source listing<ExternalLink className="h-3.5 w-3.5" /></a>}
          </Panel>
          <Panel title="Reusable municipal information" action={<Link href="/municipality" className="text-xs font-semibold text-primary hover:underline">Edit profile</Link>} bodyClass="py-1">
            <dl>
              <DefRow label="Applicant">{municipality.name}, {municipality.state}</DefRow>
              <DefRow label="UEI"><span className="font-mono">{municipality.uei || 'Not on file'}</span></DefRow>
              <DefRow label="Population">{municipality.population > 0 ? municipality.population.toLocaleString() : 'Not on file'}</DefRow>
              <DefRow label="Contact">{municipality.contactName ? `${municipality.contactName}${municipality.contactEmail ? ` · ${municipality.contactEmail}` : ''}` : 'Not on file'}</DefRow>
            </dl>
            {municipality.applicationInfo
              ? <p className="mb-2 mt-1 line-clamp-6 whitespace-pre-line text-xs text-muted-foreground">{municipality.applicationInfo}</p>
              : <p className="mb-2 mt-1 text-xs text-muted-foreground">No standard application information saved yet.</p>}
          </Panel>
          <Panel title="Documents"><Documents app={a} enabled={!uploadReason} blockedReason={uploadReason} /></Panel>
          <Panel title="Tasks"><TaskList pipelineId={a.pipeline.id} showGrant={false} /></Panel>
        </aside>
      </div>

      {dirty && <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-4 py-3 backdrop-blur lg:pl-[17rem]" data-testid="bar-unsaved-sections">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[hsl(30_75%_30%)]" role="status">Unsaved section changes</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={!dirty || update.isPending} onClick={() => { if (window.confirm('Discard your unsaved section changes?')) { setSections(a.sections); setDirty(false); setConflict(false); } }} data-testid="button-revert-sections">Discard</Button>
            <Button size="sm" disabled={!dirty || update.isPending || conflict} onClick={saveSections} data-testid="button-save-sections"><Save className="mr-1.5 h-4 w-4" />{update.isPending ? 'Saving…' : conflict ? 'Review conflict first' : 'Save sections'}</Button>
          </div>
        </div>
      </div>}
    </div>
  );
}
