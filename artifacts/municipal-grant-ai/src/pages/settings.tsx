import { useState } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  useListMunicipalities, useSwitchWorkspace, useListMembers, useUpdateMember, useRemoveMember,
  useCreateInvitation, useJoinMunicipality, useCreateMunicipality, getListMembersQueryKey, getGetWorkspaceQueryKey,
  type Invitation, type Role,
} from '@workspace/api-client-react';
import { Check, Copy, UserMinus, KeyRound, Building2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { PageHeader, Panel, ErrorState, ConfirmDialog, Field, usePageTitle } from '@/components/common';
import { MunicipalityForm } from '@/components/forms';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateTimeLabel } from '@/lib/format';
import { applyWorkspace, refreshWorkspace, useWorkspaceQueryClient, invalidateApi } from '@/lib/workspace-cache';
import { cn } from '@/lib/utils';
import { ReminderSettingsPanel } from '@/components/reminders/reminder-settings-panel';
import { ReminderHistory } from '@/components/reminders/reminder-history';

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || '?';
}

export function JoinWithCode({ onJoined }: { onJoined?: () => void }) {
  const qc = useWorkspaceQueryClient();
  const join = useJoinMunicipality();
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => {
      e.preventDefault();
      const c = code.trim();
      if (c.length < 16) return setErr('Invitation codes are at least 16 characters.');
      setErr(null);
      join.mutate({ data: { code: c } }, {
        onSuccess: async (result) => { setCode(''); await refreshWorkspace(qc, result.municipalityId); onJoined?.(); },
        onError: (er) => setErr(apiErrorMessage(er, 'That code could not be accepted. It may be expired or already used.')),
      });
    }}>
      <Field label="Invitation code" htmlFor="join-code"><Input id="join-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={200} className="font-mono" autoComplete="off" data-testid="input-join-code" /></Field>
      {err && <p className="text-sm text-destructive" role="alert" data-testid="text-join-error">{err}</p>}
      <Button type="submit" variant="outline" disabled={join.isPending} data-testid="button-join"><KeyRound className="mr-1.5 h-4 w-4" />{join.isPending ? 'Joining…' : 'Join municipality'}</Button>
    </form>
  );
}

export default function SettingsPage() {
  usePageTitle('Team & settings');
  const { municipality, isAdmin } = useWorkspaceCtx();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const workspaceCache = useWorkspaceQueryClient();
  const { toast } = useToast();

  const munis = useListMunicipalities();
  const members = useListMembers();
  const switchWs = useSwitchWorkspace();
  const updateMember = useUpdateMember();
  const removeMember = useRemoveMember();
  const createInvite = useCreateInvitation();
  const createMuni = useCreateMunicipality();

  const [inviteRole, setInviteRole] = useState<Role>('Member');
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newErr, setNewErr] = useState<string | null>(null);

  const doSwitch = (municipalityId: string) => switchWs.mutate({ data: { municipalityId } }, {
    onSuccess: (ws) => { void applyWorkspace(workspaceCache, ws); navigate('/'); toast({ title: `Switched to ${ws.municipality?.name ?? 'municipality'}` }); },
    onError: (e) => toast({ title: 'Could not switch', description: apiErrorMessage(e), variant: 'destructive' }),
  });

  return (
    <div>
      <PageHeader eyebrow="Settings" title="Team & settings" description="Who can see and edit this municipality's funding work, and which municipality you are working in." />

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Panel title="Members" action={<span className="text-xs text-muted-foreground">{municipality.name}</span>} bodyClass="p-0">
            {members.isLoading ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
              : members.isError ? <div className="p-4"><ErrorState error={members.error} onRetry={() => members.refetch()} /></div>
              : (
                <ul className="divide-y">
                  {(members.data ?? []).map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid={`row-member-${m.id}`}>
                      <div className="grid h-9 w-9 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">{initials(m.name)}</div>
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{m.name}</div><div className="truncate text-xs text-muted-foreground">{m.email ?? 'No email on file'}</div></div>
                      {isAdmin ? (
                        <>
                          <Select value={m.role} onValueChange={(r) => updateMember.mutate({ id: m.id, data: { role: r as Role } }, {
                            onSuccess: () => { qc.invalidateQueries({ queryKey: getListMembersQueryKey() }); workspaceCache.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() }); toast({ title: `${m.name} is now ${r}` }); },
                            onError: (e) => toast({ title: 'Role not changed', description: apiErrorMessage(e), variant: 'destructive' }),
                          })}>
                            <SelectTrigger className="h-8 w-28" aria-label={`Role for ${m.name}`} data-testid={`select-role-${m.id}`}><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="Admin">Admin</SelectItem><SelectItem value="Member">Member</SelectItem></SelectContent>
                          </Select>
                          <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label={`Remove ${m.name}`} onClick={() => setRemoving({ id: m.id, name: m.name })} data-testid={`button-remove-${m.id}`}><UserMinus className="h-4 w-4" /></Button>
                        </>
                      ) : (
                        <span className={cn('rounded-sm border px-2 py-0.5 text-xs font-semibold', m.role === 'Admin' ? 'border-primary/30 text-primary' : 'text-muted-foreground')}>{m.role}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
          </Panel>

          <Panel title="Invite a colleague">
            {!isAdmin ? (
              <p className="text-sm text-muted-foreground">Ask an Admin of {municipality.name} to generate an invitation code.</p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <Field label="Role for the new member" htmlFor="invite-role" className="sm:w-48">
                    <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)}>
                      <SelectTrigger id="invite-role" data-testid="select-invite-role"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="Member">Member</SelectItem><SelectItem value="Admin">Admin</SelectItem></SelectContent>
                    </Select>
                  </Field>
                  <Button disabled={createInvite.isPending} data-testid="button-create-invite"
                    onClick={() => createInvite.mutate({ data: { role: inviteRole } }, {
                      onSuccess: (inv) => { setInvite(inv); setCopied(false); },
                      onError: (e) => toast({ title: 'Could not create invitation', description: apiErrorMessage(e), variant: 'destructive' }),
                    })}>{createInvite.isPending ? 'Generating…' : 'Generate invitation code'}</Button>
                </div>
                {invite && (
                  <div className="rounded-sm border border-[hsl(174_45%_70%)] bg-accent p-3">
                    <div className="eyebrow mb-1.5">Share privately · {invite.role} · expires {dateTimeLabel(invite.expiresAt)}</div>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 break-all rounded-sm bg-card px-2 py-1.5 font-mono text-sm" data-testid="text-invite-code">{invite.code}</code>
                      <Button size="sm" variant="outline" data-testid="button-copy-invite" onClick={async () => {
                        try { await navigator.clipboard.writeText(invite.code); setCopied(true); }
                        catch { setCopied(false); toast({ title: 'Copy unavailable', description: 'Select the invitation code above and copy it manually.' }); }
                      }}>
                        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}<span className="ml-1">{copied ? 'Copied' : 'Copy'}</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Panel>
        </div>

        <div className="min-w-0 space-y-6">
          <ReminderSettingsPanel />
          <ReminderHistory />
          <Panel title="Your municipalities" bodyClass="p-0">
            {munis.isLoading ? <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
              : munis.isError ? <div className="p-4"><ErrorState error={munis.error} onRetry={() => munis.refetch()} /></div>
              : (munis.data ?? []).length === 0 ? <p className="p-4 text-sm text-muted-foreground">No memberships found.</p>
              : (
                <ul className="divide-y">
                  {(munis.data ?? []).map((m) => {
                    const current = m.id === municipality.id;
                    return (
                      <li key={m.id} className="flex items-center gap-3 px-4 py-3" data-testid={`row-municipality-${m.id}`}>
                        <Building2 className={cn('h-4 w-4', current ? 'text-[hsl(var(--sidebar-primary))]' : 'text-muted-foreground')} />
                        <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{m.name}</div><div className="text-xs text-muted-foreground">{m.role}</div></div>
                        {current ? <span className="text-xs font-semibold text-accent-foreground">Current</span>
                          : <Button size="sm" variant="outline" disabled={switchWs.isPending} onClick={() => doSwitch(m.id)} data-testid={`button-switch-${m.id}`}>Switch</Button>}
                      </li>
                    );
                  })}
                </ul>
              )}
          </Panel>

          <Panel title="Join or create">
              <div className="space-y-5">
                <JoinWithCode onJoined={() => { navigate('/'); toast({ title: 'Joined municipality' }); }} />
                <div className="border-t pt-4">
                  <Button variant="ghost" className="w-full justify-start" onClick={() => { setNewErr(null); setNewOpen(true); }} data-testid="button-new-municipality"><Plus className="mr-1.5 h-4 w-4" />Create another municipality</Button>
                </div>
              </div>
          </Panel>
        </div>
      </div>

      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Remove member?" confirmLabel="Remove"
        description={<>{removing?.name} will lose access to {municipality.name} immediately.</>}
        pending={removeMember.isPending}
        onConfirm={() => removing && removeMember.mutate({ id: removing.id }, {
          onSuccess: () => { qc.invalidateQueries({ queryKey: getListMembersQueryKey() }); workspaceCache.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() }); void invalidateApi(qc, ['/api/tasks', '/api/reminders']); toast({ title: 'Member removed' }); setRemoving(null); },
          onError: (e) => { setRemoving(null); toast({ title: 'Could not remove member', description: apiErrorMessage(e), variant: 'destructive' }); },
        })} />

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Create a municipality</DialogTitle><DialogDescription>You will become its Admin and switch to it.</DialogDescription></DialogHeader>
          <MunicipalityForm compact pending={createMuni.isPending} serverError={newErr} submitLabel="Create municipality"
            onSubmit={(input) => createMuni.mutate({ data: input }, {
              onSuccess: async (created) => { setNewOpen(false); await refreshWorkspace(workspaceCache, created.id); navigate('/'); toast({ title: 'Municipality created' }); },
              onError: (e) => setNewErr(apiErrorMessage(e)),
            })} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
