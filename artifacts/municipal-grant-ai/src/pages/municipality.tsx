import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetMunicipality, useUpdateMunicipality, getGetMunicipalityQueryKey, getGetWorkspaceQueryKey, getListMunicipalitiesQueryKey, type Workspace,
} from '@workspace/api-client-react';
import { Lock } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, Panel, ErrorState, usePageTitle } from '@/components/common';
import { MunicipalityForm } from '@/components/forms';
import { useWorkspaceCtx } from '@/components/workspace-context';
import { useToast } from '@/hooks/use-toast';
import { apiErrorMessage, dateTimeLabel } from '@/lib/format';
import { useWorkspaceQueryClient } from '@/lib/workspace-cache';

export default function MunicipalityPage() {
  usePageTitle('Municipal profile');
  const { isAdmin } = useWorkspaceCtx();
  const qc = useQueryClient();
  const workspaceCache = useWorkspaceQueryClient();
  const { toast } = useToast();
  const muni = useGetMunicipality({ query: { queryKey: getGetMunicipalityQueryKey(), refetchOnWindowFocus: false } });
  const update = useUpdateMunicipality();
  const [err, setErr] = useState<string | null>(null);

  return (
    <div>
      <PageHeader eyebrow="Profile" title="Municipal profile"
        description="The facts funders ask for on nearly every application. Keep them current once, reuse them everywhere." />
      {!isAdmin && (
        <div className="mb-4 flex items-center gap-2 rounded-sm border bg-muted px-3 py-2 text-sm text-muted-foreground" data-testid="text-readonly-notice">
          <Lock className="h-4 w-4" />Only Admins can edit the municipal profile. You have read-only access.
        </div>
      )}
      {muni.isLoading ? <Skeleton className="h-[520px]" />
        : muni.isError || !muni.data ? <ErrorState error={muni.error} onRetry={() => muni.refetch()} />
        : (
          <Panel title={muni.data.name} action={<span className="text-xs text-muted-foreground">Updated {dateTimeLabel(muni.data.updatedAt)}</span>}>
            <MunicipalityForm key={muni.data.updatedAt} initial={muni.data} readOnly={!isAdmin} pending={update.isPending} serverError={err} submitLabel="Save profile"
              onSubmit={(input) => update.mutate({ data: input }, {
                onSuccess: (m) => {
                  setErr(null);
                  qc.setQueryData(getGetMunicipalityQueryKey(), m);
                  workspaceCache.setQueriesData<Workspace>({ queryKey: getGetWorkspaceQueryKey() }, (old) => old?.municipality?.id === m.id ? { ...old, municipality: m } : old);
                  qc.invalidateQueries({ queryKey: getListMunicipalitiesQueryKey() });
                  toast({ title: 'Profile saved' });
                },
                onError: (e) => setErr(apiErrorMessage(e)),
              })} />
          </Panel>
        )}
    </div>
  );
}
