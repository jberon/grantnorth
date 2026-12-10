import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetReminderSettings, useUpdateReminderPreferences, useUpdateReminderTimezone, useRequestReminderVerification,
  useConfirmReminderVerification, useSendReminderTest,
  getGetReminderSettingsQueryKey, getListReminderDeliveriesQueryKey,
  type ReminderPreferencesInput, type ReminderSettings,
} from '@workspace/api-client-react';
import { Mail, ShieldCheck, Clock, Send, X, Plus, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Panel, ErrorState, Notice, Field } from '@/components/common';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateTimeLabel, errorStatus } from '@/lib/format';
import { cn } from '@/lib/utils';
import { US_TIMEZONES, otherTimezones, hourLabel } from './timezones';

const same = (a: ReminderPreferencesInput, b: ReminderPreferencesInput) => JSON.stringify(a) === JSON.stringify(b);

function Confirm({ open, onOpenChange, title, children, label, pending, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; children: ReactNode; label: string; pending: boolean; onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription asChild><div className="space-y-2 text-sm text-muted-foreground">{children}</div></AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-reminder-confirm">Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); onConfirm(); }} data-testid="button-reminder-confirm">{pending ? 'Working…' : label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ServiceStatus({ s }: { s: ReminderSettings['service'] }) {
  return (
    <div className={cn('rounded-sm border p-3', s.ready ? 'border-[hsl(174_45%_70%)] bg-accent' : 'border-[hsl(38_70%_70%)] bg-[hsl(42_95%_93%)]')} data-testid="status-reminder-service">
      <div className="flex items-center gap-2 text-sm font-semibold">
        {s.ready ? <ShieldCheck className="h-4 w-4 text-accent-foreground" /> : <AlertTriangle className="h-4 w-4 text-[hsl(30_70%_24%)]" />}
        {s.ready ? 'Email service is ready' : s.deliveryEnabled ? 'Email service needs attention' : 'Email service is not configured'}
      </div>
      {s.reasons.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-[hsl(30_70%_20%)]" data-testid="list-service-reasons">
          {s.reasons.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
      )}
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 font-mono text-[0.7rem] text-muted-foreground">
        <dt>Provider</dt><dd>{s.provider}</dd>
        <dt>Delivery</dt><dd>{s.deliveryEnabled ? 'enabled' : 'disabled'}</dd>
        <dt>Scheduler</dt><dd>{s.scheduler}</dd>
        <dt>Published URL</dt><dd className="break-all">{s.publishedUrl ?? 'none'}</dd>
        <dt>Last worker run</dt><dd>{s.lastWorkerAt ? dateTimeLabel(s.lastWorkerAt) : 'never'}</dd>
      </dl>
      {!s.ready && <p className="mt-2 text-xs text-muted-foreground">Verification and test messages are unavailable until this is resolved. You can still save preferences with reminders off, or turn reminders off at any time.</p>}
    </div>
  );
}

export function ReminderSettingsPanel() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { isAdmin } = useWorkspaceCtx();
  const settings = useGetReminderSettings({ query: { queryKey: getGetReminderSettingsQueryKey(), refetchInterval: 30000, refetchOnWindowFocus: true } });
  const savePrefs = useUpdateReminderPreferences();
  const saveTz = useUpdateReminderTimezone();
  const requestCode = useRequestReminderVerification();
  const confirmCode = useConfirmReminderVerification();
  const sendTest = useSendReminderTest();

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: getGetReminderSettingsQueryKey() });
    qc.invalidateQueries({ queryKey: getListReminderDeliveriesQueryKey() });
  };

  // Only actual edits create a draft. A clean form follows server polling;
  // unsaved changes remain local until explicitly saved or discarded.
  const server = settings.data?.preferences;
  const [draft, setDraft] = useState<ReminderPreferencesInput | null>(null);
  const dirty = !!draft && !!server && !same(draft, server);
  const prefs = draft ?? server;
  const [prefErr, setPrefErr] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const [tz, setTz] = useState<string>('');
  const tzInit = useRef(false);
  useEffect(() => { if (settings.data && !tzInit.current) { tzInit.current = true; setTz(settings.data.timezone ?? ''); } }, [settings.data]);
  const others = useMemo(otherTimezones, []);

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState<string | null>(null);

  const [testOpen, setTestOpen] = useState(false);
  const [testRequestId, setTestRequestId] = useState<string | null>(null);
  const [testOutcomeLost, setTestOutcomeLost] = useState(false);
  const [testQueued, setTestQueued] = useState(false);
  const [addLead, setAddLead] = useState('');

  if (settings.isLoading) return <Panel title="Deadline reminders"><div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-10" /><Skeleton className="h-32" /></div></Panel>;
  if (settings.isError || !settings.data || !prefs) return <Panel title="Deadline reminders"><ErrorState error={settings.error} title="Could not load reminder settings" onRetry={() => settings.refetch()} /></Panel>;

  const s = settings.data;
  const ready = s.service.ready;
  const canEnable = s.emailVerified && !!s.timezone && ready;
  const enableBlockers = [
    !s.emailVerified && 'verify your email address',
    !s.timezone && 'an admin must choose the workspace timezone',
    !ready && 'the email service must be configured',
  ].filter(Boolean) as string[];

  const set = (patch: Partial<ReminderPreferencesInput>) => {
    setPrefErr(null); setSavedAt(null);
    const next = { ...prefs, ...patch };
    setDraft(server && same(next, server) ? null : next);
  };
  const leadErr = prefs.leadDays.length < 1 ? 'Choose at least one reminder offset.' : prefs.leadDays.length > 4 ? 'Choose at most four offsets.' : null;
  const turningOn = prefs.enabled && !(server?.enabled);

  const doSavePrefs = () => {
    if (leadErr) return setPrefErr(leadErr);
    if (turningOn && !canEnable) return setPrefErr(`Reminders cannot be turned on yet: ${enableBlockers.join('; ')}.`);
    const body = { ...prefs, leadDays: [...prefs.leadDays].sort((a, b) => b - a) };
    savePrefs.mutate({ data: body }, {
      onSuccess: (res) => {
        setDraft(null); setSavedAt(new Date().toISOString());
        qc.setQueryData(getGetReminderSettingsQueryKey(), res); invalidate();
      },
      onError: (e) => setPrefErr(apiErrorMessage(e, 'Preferences were not saved.')),
    });
  };
  const optOutNow = () => {
    const body = { ...(server ?? prefs), enabled: false };
    savePrefs.mutate({ data: body }, {
      onSuccess: (res) => { setDraft(null); qc.setQueryData(getGetReminderSettingsQueryKey(), res); invalidate(); toast({ title: 'Reminders turned off', description: 'No further reminder emails will be queued for you.' }); },
      onError: (e) => toast({ title: 'Could not turn reminders off', description: apiErrorMessage(e), variant: 'destructive' }),
    });
  };

  const submitTest = (requestId: string) => {
    setTestOutcomeLost(false);
    sendTest.mutate({ data: { consent: true, requestId } }, {
      onSuccess: () => { setTestOpen(false); setTestRequestId(null); setTestQueued(true); invalidate(); },
      onError: (e) => {
        const st = errorStatus(e);
        if (!st || st >= 500) { setTestOutcomeLost(true); } // keep the requestId so a retry cannot double-send
        else { setTestRequestId(null); setTestOpen(false); toast({ title: 'Test not queued', description: apiErrorMessage(e), variant: 'destructive' }); }
        invalidate();
      },
    });
  };

  return (
    <Panel title="Deadline reminders" className="min-w-0" action={<span className="eyebrow">Your email only</span>}>
      <div className="min-w-0 space-y-5">
        <ServiceStatus s={s.service} />

        {/* Recipient */}
        <section className="space-y-2" aria-labelledby="rem-recipient">
          <h3 id="rem-recipient" className="eyebrow">1 · Recipient</h3>
          <div className="flex flex-wrap items-center gap-3 rounded-sm border bg-muted/40 px-3 py-2">
            <Mail className="h-4 w-4 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-mono text-sm" data-testid="text-recipient-email">{s.recipientEmail ?? 'No email on your sign-in account'}</div>
              <div className="text-[0.7rem] text-muted-foreground">From your sign-in account. Read only. Admins cannot opt anyone else in.</div>
            </div>
            <span className={cn('rounded-sm border px-1.5 py-0.5 text-[0.7rem] font-semibold', s.emailVerified ? 'border-[hsl(174_45%_70%)] bg-accent text-accent-foreground' : 'text-muted-foreground')} data-testid="status-email-verified">{s.emailVerified ? 'Verified' : 'Not verified'}</span>
          </div>
          {!s.emailVerified && s.recipientEmail && (
            <div className="space-y-2">
              <Button size="sm" variant="outline" disabled={!ready || requestCode.isPending} onClick={() => setVerifyOpen(true)} data-testid="button-request-verification">Send verification code</Button>
              {(codeSentTo || s.verificationExpiresAt) && (
                <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  if (!/^\d{8}$/.test(code)) return setCodeErr('Enter the 8-digit code from the email.');
                  setCodeErr(null);
                  confirmCode.mutate({ data: { code } }, {
                    onSuccess: () => { setCode(''); setCodeSentTo(null); invalidate(); toast({ title: 'Email verified', description: 'Your reminder preferences are unchanged. Verification does not opt you in.' }); },
                    onError: (er) => setCodeErr(apiErrorMessage(er, 'That code was not accepted.')),
                  });
                }}>
                  <Field label={`Code requested for ${codeSentTo ?? s.recipientEmail}`} htmlFor="rem-code" hint={s.verificationExpiresAt ? `Expires ${dateTimeLabel(s.verificationExpiresAt)}. Enter it only after the email arrives.` : undefined}>
                    <Input id="rem-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="w-40 font-mono tracking-widest" data-testid="input-verification-code" />
                  </Field>
                  <Button type="submit" size="sm" disabled={confirmCode.isPending} data-testid="button-confirm-verification">{confirmCode.isPending ? 'Checking…' : 'Verify'}</Button>
                  {codeErr && <p role="alert" className="w-full text-xs text-destructive">{codeErr}</p>}
                </form>
              )}
            </div>
          )}
        </section>

        {/* Timezone */}
        <section className="space-y-2" aria-labelledby="rem-tz">
          <h3 id="rem-tz" className="eyebrow">2 · Workspace timezone</h3>
          {isAdmin ? (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Timezone (IANA)" htmlFor="rem-tz-select" className="min-w-0 flex-1" hint="Applies to everyone in this municipality. Chosen by an admin; never detected automatically.">
                <Select value={tz} onValueChange={setTz}>
                  <SelectTrigger id="rem-tz-select" data-testid="select-timezone"><SelectValue placeholder="Not set - choose a timezone" /></SelectTrigger>
                  <SelectContent className="max-h-80 max-w-[calc(100vw-2rem)]">
                    <SelectGroup><SelectLabel>U.S. states, D.C. and territories</SelectLabel>
                      {US_TIMEZONES.map((z) => <SelectItem key={z.value} value={z.value}>{z.label} · {z.value}</SelectItem>)}
                    </SelectGroup>
                    {others.length > 0 && <SelectGroup><SelectLabel>All other IANA zones</SelectLabel>{others.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectGroup>}
                  </SelectContent>
                </Select>
              </Field>
              <Button size="sm" disabled={!tz || tz === s.timezone || saveTz.isPending} data-testid="button-save-timezone"
                onClick={() => saveTz.mutate({ data: { timezone: tz } }, {
                  onSuccess: (res) => { qc.setQueryData(getGetReminderSettingsQueryKey(), res); invalidate(); toast({ title: `Timezone saved: ${res.timezone}` }); },
                  onError: (e) => toast({ title: 'Timezone not saved', description: apiErrorMessage(e), variant: 'destructive' }),
                })}>{saveTz.isPending ? 'Saving…' : 'Save timezone'}</Button>
            </div>
          ) : (
            <div className="rounded-sm border bg-muted/40 px-3 py-2 text-sm" data-testid="text-timezone">
              <span className="font-mono">{s.timezone ?? 'Not set'}</span>
              <span className="ml-2 text-xs text-muted-foreground">{s.timezone ? 'Set by an admin.' : 'Ask an admin to choose one.'}</span>
            </div>
          )}
          {isAdmin && s.timezone && tz !== s.timezone && tz && <p className="text-xs text-[hsl(30_70%_24%)]">Unsaved: currently {s.timezone}.</p>}
        </section>

        {/* Preferences */}
        <section className="space-y-3" aria-labelledby="rem-prefs">
          <h3 id="rem-prefs" className="eyebrow">3 · Your preferences</h3>
          <div className="flex items-start justify-between gap-3 rounded-sm border px-3 py-2.5">
            <div>
              <label htmlFor="rem-enabled" className="text-sm font-semibold">Email me reminders</label>
              <p className="text-xs text-muted-foreground">{canEnable ? 'Takes effect when you save.' : `To turn on: ${enableBlockers.join('; ')}. Turning off is always allowed.`}</p>
            </div>
            <Switch id="rem-enabled" checked={prefs.enabled} disabled={!prefs.enabled && !canEnable && !server?.enabled} onCheckedChange={(v) => set({ enabled: v })} data-testid="switch-reminders-enabled" />
          </div>
          {server?.enabled && (
            <Button size="sm" variant="outline" className="w-full" disabled={savePrefs.isPending} onClick={optOutNow} data-testid="button-opt-out">Turn reminders off now</Button>
          )}

          <fieldset className="space-y-2">
            <legend className="mb-1 text-xs font-semibold">What to remind me about</legend>
            {([
              ['grantDeadlines', 'Saved grant deadlines', 'Workspace-wide: every active saved grant in this municipality.'],
              ['reportingMilestones', 'Reporting milestones', 'Workspace-wide: incomplete milestones on active awards.'],
              ['assignedTasks', 'Tasks assigned to me', 'Only pending tasks explicitly assigned to your member ID. Typed owner names never count.'],
            ] as const).map(([k, label, hint]) => (
              <label key={k} className="flex items-start gap-2.5 rounded-sm px-1 py-1 hover:bg-muted/50">
                <Checkbox className="mt-0.5" checked={prefs[k]} onCheckedChange={(c) => set({ [k]: !!c })} data-testid={`checkbox-${k}`} />
                <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
              </label>
            ))}
          </fieldset>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Days before the due date (1 to 4 choices, 1-30 days)</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[...prefs.leadDays].sort((a, b) => b - a).map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-sm border bg-secondary px-2 py-0.5 font-mono text-xs" data-testid={`chip-lead-${d}`}>
                  {d} day{d === 1 ? '' : 's'}
                  <button type="button" aria-label={`Remove ${d} days`} className="text-muted-foreground hover:text-destructive" onClick={() => set({ leadDays: prefs.leadDays.filter((x) => x !== d) })} data-testid={`button-remove-lead-${d}`}><X className="h-3 w-3" /></button>
                </span>
              ))}
              {prefs.leadDays.length < 4 && (
                <div className="flex items-center gap-1">
                  <Select value={addLead} onValueChange={(v) => { const n = Number(v); if (n >= 1 && n <= 30 && !prefs.leadDays.includes(n)) set({ leadDays: [...prefs.leadDays, n] }); setAddLead(''); }}>
                    <SelectTrigger className="h-7 w-32 text-xs" data-testid="select-add-lead"><Plus className="h-3 w-3" /><SelectValue placeholder="Add offset" /></SelectTrigger>
                    <SelectContent className="max-h-64">
                      {Array.from({ length: 30 }, (_, i) => i + 1).filter((n) => !prefs.leadDays.includes(n)).map((n) => (
                        <SelectItem key={n} value={String(n)}>{n} day{n === 1 ? '' : 's'} before</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            {leadErr && <p className="text-xs text-destructive">{leadErr}</p>}
          </div>

          <Field label="Reminder time" htmlFor="rem-hour" hint="When the reminder email is queued in the workspace timezone. This is not the funder's submission cutoff.">
            <Select value={String(prefs.sendHour)} onValueChange={(v) => set({ sendHour: Number(v) })}>
              <SelectTrigger id="rem-hour" className="w-48" data-testid="select-send-hour"><Clock className="mr-1 h-3.5 w-3.5" /><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-64">{Array.from({ length: 24 }, (_, h) => <SelectItem key={h} value={String(h)}>{hourLabel(h)}{s.timezone ? '' : ' (timezone not set)'}</SelectItem>)}</SelectContent>
            </Select>
          </Field>

          <ul className="space-y-1 rounded-sm border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <li>Date-only deadlines stay exactly as saved; reminders do not shift them. Always confirm the exact cutoff time and timezone with the funder.</li>
            <li>Daylight saving: if your reminder hour repeats, it sends once. If the hour is skipped, it moves to the next valid time.</li>
            <li>Emails contain only the reminder type, due date and a sign-in link. No grant titles, notes, drafts or attachments leave the workspace.</li>
          </ul>

          {prefErr && <Notice tone="danger" testId="text-pref-error">{prefErr}</Notice>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-xs" aria-live="polite" data-testid="status-pref-save">
              {savePrefs.isPending ? <span className="text-muted-foreground">Saving…</span>
                : dirty ? <span className="font-semibold text-[hsl(30_70%_24%)]">Unsaved changes</span>
                : savedAt ? <span className="text-accent-foreground">Saved {dateTimeLabel(savedAt)}</span>
                : <span className="text-muted-foreground">All changes saved</span>}
            </span>
            {dirty && <Button size="sm" variant="ghost" onClick={() => { setDraft(null); setPrefErr(null); }} data-testid="button-discard-prefs">Discard</Button>}
            <Button size="sm" disabled={!dirty || savePrefs.isPending} onClick={doSavePrefs} data-testid="button-save-prefs">Save preferences</Button>
          </div>
        </section>

        {/* Test */}
        <section className="space-y-2 border-t pt-4" aria-labelledby="rem-test">
          <h3 id="rem-test" className="eyebrow">4 · Test message</h3>
          <p className="text-xs text-muted-foreground">Queues a generic test email with no grant data to your verified address.</p>
          <Button size="sm" variant="outline" disabled={!ready || !s.emailVerified || sendTest.isPending}
            onClick={() => { if (!testRequestId) setTestRequestId(crypto.randomUUID()); setTestQueued(false); setTestOpen(true); }} data-testid="button-send-test">
            <Send className="mr-1 h-3.5 w-3.5" />{testRequestId && testOutcomeLost ? 'Resume test request' : 'Send test message'}
          </Button>
          {!s.emailVerified && <p className="text-[0.7rem] text-muted-foreground">Verify your email first.</p>}
          {testQueued && <Notice tone="info" testId="text-test-queued">Test request recorded. Check its current status in your reminder history; queueing does not confirm sending.</Notice>}
        </section>
      </div>

      <Confirm open={verifyOpen} onOpenChange={setVerifyOpen} title="Send a verification code?" label="Send code" pending={requestCode.isPending}
        onConfirm={() => requestCode.mutate({ data: { consent: true } }, {
          onSuccess: () => { setCodeSentTo(s.recipientEmail); setVerifyOpen(false); invalidate(); toast({ title: 'Verification code queued', description: `Queued for ${s.recipientEmail}. Not yet confirmed as sent.` }); },
          onError: (e) => { setVerifyOpen(false); invalidate(); toast({ title: 'Code not queued', description: apiErrorMessage(e), variant: 'destructive' }); },
        })}>
        <p>An 8-digit code will be queued for:</p>
        <p className="rounded-sm border bg-muted px-2 py-1 font-mono text-foreground">{s.recipientEmail}</p>
        <p>Entering the code verifies this address. It does not turn reminders on.</p>
      </Confirm>

      <Confirm open={testOpen} onOpenChange={(o) => { if (!sendTest.isPending) setTestOpen(o); }} title="Queue a test message?" label={testOutcomeLost ? 'Retry same request' : 'Queue test'} pending={sendTest.isPending}
        onConfirm={() => testRequestId && submitTest(testRequestId)}>
        <p>To your verified address:</p>
        <p className="rounded-sm border bg-muted px-2 py-1 font-mono text-foreground">{s.recipientEmail}</p>
        <p>Content: a generic test message and a sign-in link. No grant, task or award data.</p>
        {testOutcomeLost && <p className="font-medium text-[hsl(30_70%_24%)]">The last attempt's outcome was not received. Retrying reuses the same request ID, so the server will not create a duplicate.</p>}
      </Confirm>
    </Panel>
  );
}
