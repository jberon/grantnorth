import { useEffect, type ReactNode } from 'react';
import { Link } from 'wouter';
import { AlertTriangle, RotateCw, Inbox, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { apiErrorMessage, errorStatus } from '@/lib/format';

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · GrantNorth`;
  }, [title]);
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
          <h1 className="text-2xl md:text-[1.75rem] font-bold tracking-tight text-foreground" data-testid="text-page-title">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground leading-relaxed">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className="ledger-rule mt-5" />
    </header>
  );
}

export function Panel({ title, action, children, className, bodyClass }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn('rounded-md border border-card-border bg-card', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-card-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {action}
        </div>
      )}
      <div className={cn('p-4', bodyClass)}>{children}</div>
    </section>
  );
}

export function ErrorState({ error, onRetry, title = 'Could not load this data' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-5" role="alert" data-testid="status-error">
      <div className="flex items-center gap-2 font-semibold text-destructive"><AlertTriangle className="h-4 w-4" />{title}</div>
      <p className="text-sm text-foreground/80">{apiErrorMessage(error)}</p>
      {errorStatus(error) === 401 && typeof window !== 'undefined' && window.self !== window.top && (
        <div className="space-y-2 text-sm">
          <p>Your browser may be blocking session cookies in this embedded preview. Open the app in a separate tab and allow its cookies.</p>
          <Button size="sm" variant="outline" asChild><a href={window.location.href} target="_blank" rel="noopener noreferrer">Open app in a new tab</a></Button>
        </div>
      )}
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry} data-testid="button-retry"><RotateCw className="mr-1.5 h-3.5 w-3.5" />Try again</Button>}
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/40 px-6 py-12 text-center" data-testid="status-empty">
      <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-foreground">{icon ?? <Inbox className="h-5 w-5" />}</div>
      <div className="font-semibold">{title}</div>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

const STATUS_TONE: Record<string, string> = {
  Open: 'bg-accent text-accent-foreground border-[hsl(174_45%_78%)]',
  Forecasted: 'bg-[hsl(38_90%_94%)] text-[hsl(30_75%_28%)] border-[hsl(38_70%_80%)]',
  Closed: 'bg-muted text-muted-foreground border-border',
  Archived: 'bg-muted text-muted-foreground border-border',
  Unknown: 'bg-muted text-muted-foreground border-border',
  Planning: 'bg-secondary text-secondary-foreground border-border',
  'Seeking funding': 'bg-accent text-accent-foreground border-[hsl(174_45%_78%)]',
  'In progress': 'bg-[hsl(216_60%_94%)] text-primary border-[hsl(216_50%_82%)]',
  Completed: 'bg-muted text-muted-foreground border-border',
  'On hold': 'bg-[hsl(38_90%_94%)] text-[hsl(30_75%_28%)] border-[hsl(38_70%_80%)]',
  Identified: 'bg-secondary text-secondary-foreground border-border',
  Evaluating: 'bg-[hsl(216_60%_94%)] text-primary border-[hsl(216_50%_82%)]',
  Preparing: 'bg-accent text-accent-foreground border-[hsl(174_45%_78%)]',
  Submitted: 'bg-[hsl(216_62%_24%)] text-white border-[hsl(216_62%_24%)]',
  Awarded: 'bg-[hsl(152_50%_90%)] text-[hsl(152_60%_22%)] border-[hsl(152_40%_70%)]',
  Declined: 'bg-destructive/10 text-destructive border-destructive/30',
  Pending: 'bg-[hsl(38_90%_94%)] text-[hsl(30_75%_28%)] border-[hsl(38_70%_80%)]',
};

export function Notice({ tone = 'warn', children, testId }: { tone?: 'warn' | 'info' | 'danger'; children: ReactNode; testId?: string }) {
  const cls = tone === 'danger' ? 'border-destructive/40 bg-destructive/5 text-destructive' : tone === 'info' ? 'border-[hsl(216_50%_82%)] bg-[hsl(216_60%_96%)] text-primary' : 'border-[hsl(38_70%_78%)] bg-[hsl(42_95%_93%)] text-[hsl(30_70%_24%)]';
  return <div role="note" data-testid={testId} className={cn('flex items-start gap-2 rounded-sm border px-3 py-2 text-sm', cls)}><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div className="min-w-0">{children}</div></div>;
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return <Link href={href} className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline" data-testid="link-back"><ArrowLeft className="h-4 w-4" />{label}</Link>;
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return <div className="space-y-2 rounded-md border bg-card p-4" aria-busy="true">{Array.from({ length: rows }).map((_, i) => <div key={i} className="h-11 animate-pulse rounded-sm bg-muted" />)}</div>;
}

export function StatusPill({ status, testId }: { status: string; testId?: string }) {
  return (
    <span data-testid={testId} className={cn('inline-flex items-center whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[0.7rem] font-semibold', STATUS_TONE[status] ?? STATUS_TONE.Unknown)}>
      {status}
    </span>
  );
}

export function SourcePill({ source, method }: { source: string; method?: string }) {
  const label = source === 'federal' ? 'Federal · Grants.gov' : source === 'state_feed' ? 'State · official feed' : source === 'state' ? method === 'csv' ? 'State · CSV import' : 'State · manual entry' : 'Unverified source';
  const tone = source === 'federal' ? 'border-primary/30 text-primary' : ['state', 'state_feed'].includes(source) ? 'border-[hsl(174_50%_60%)] text-accent-foreground' : 'border-[hsl(38_70%_70%)] text-[hsl(30_75%_30%)]';
  return <span className={cn('inline-flex whitespace-nowrap rounded-sm border bg-card px-1.5 py-0.5 font-mono text-[0.65rem] uppercase tracking-wide', tone)}>{label}</span>;
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Delete', onConfirm, pending }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description: ReactNode; confirmLabel?: string; onConfirm: () => void; pending?: boolean;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-confirm">Cancel</AlertDialogCancel>
          <AlertDialogAction
            data-testid="button-confirm"
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={pending}
            onClick={(e) => { e.preventDefault(); onConfirm(); }}
          >
            {pending ? 'Working…' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-foreground">{label}</label>
      {children}
      {hint && <p className="text-[0.7rem] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function DefRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(110px,38%)_1fr] gap-3 border-b border-border/70 py-2.5 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-foreground">{children}</dd>
    </div>
  );
}
