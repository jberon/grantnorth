import { useState } from 'react';
import type { ApplicationSection } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

export function downloadWorkingCopy(sections: ApplicationSection[]) {
  const text = ['UNSAVED WORKING COPY — HUMAN REVIEW REQUIRED', '', ...sections.flatMap((s) => [`## ${s.title}`, s.content, ''])].join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'application-unsaved-working-copy.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DraftConflict({ local, latest, loading, onReload, onKeep }: {
  local: ApplicationSection[]; latest: ApplicationSection[]; loading: boolean;
  onReload: () => void; onKeep: () => void;
}) {
  const [reviewed, setReviewed] = useState(false);
  return <section role="alert" className="space-y-3 rounded-md border border-amber-400 bg-amber-50 p-4 text-sm" data-testid="panel-draft-conflict">
    <div><h2 className="font-semibold">A newer version was saved</h2><p className="mt-1">Your unsaved text is still here. Nothing was overwritten. Compare the saved version before continuing.</p></div>
    <details className="rounded border border-amber-300 bg-white p-3">
      <summary className="cursor-pointer font-medium">Compare your sections with the latest saved version</summary>
      <div className="mt-3 max-h-96 space-y-5 overflow-auto">
        {Array.from(new Set([...local.map((s) => s.id), ...latest.map((s) => s.id)])).map((id) => {
          const yours = local.find((s) => s.id === id), saved = latest.find((s) => s.id === id);
          return <div key={id}><h3 className="mb-2 font-semibold">{saved?.title ?? yours?.title}</h3><div className="grid gap-3 md:grid-cols-2">
            <div><div className="text-xs font-semibold text-muted-foreground">YOUR UNSAVED VERSION</div><p className="mt-1 whitespace-pre-wrap break-words">{yours?.content || 'Empty section'}</p><p className="mt-1 text-xs">{yours?.reviewed ? 'Reviewed' : 'Not reviewed'}</p></div>
            <div><div className="text-xs font-semibold text-muted-foreground">LATEST SAVED VERSION</div><p className="mt-1 whitespace-pre-wrap break-words">{saved?.content || 'Empty section'}</p><p className="mt-1 text-xs">{saved?.reviewed ? 'Reviewed' : 'Not reviewed'}</p></div>
          </div></div>;
        })}
      </div>
    </details>
    <Button variant="outline" size="sm" onClick={() => downloadWorkingCopy(local)} data-testid="button-download-unsaved">Download my unsaved copy</Button>
    <label className="flex items-start gap-2"><Checkbox checked={reviewed} onCheckedChange={(checked) => setReviewed(checked === true)} data-testid="checkbox-conflict-reviewed" /><span>I reviewed the differences. If I keep my sections and save, they will replace the saved sections.</span></label>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={loading} onClick={() => { if (window.confirm('Discard your unsaved section changes and load the latest saved version?')) onReload(); }} data-testid="button-load-latest">Load latest, discard mine</Button>
      <Button size="sm" disabled={loading || !reviewed} onClick={onKeep} data-testid="button-keep-my-sections">Keep my sections for review</Button>
    </div>
    <p className="text-xs text-muted-foreground">Keeping your sections does not save them. Make any final edits, then choose Save sections. New concurrent edits will still be detected.</p>
  </section>;
}
