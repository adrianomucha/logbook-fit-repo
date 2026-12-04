'use client';

import { UserAvatar } from '@/components/UserAvatar';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePastClients } from '@/hooks/api/useCoachClients';
import { useCoachDashboard } from '@/hooks/api/useCoachDashboard';
import type { PastClient } from '@/types/api';
import { CoachNav } from '@/components/coach/CoachNav';
import { LoadErrorState } from '@/components/coach/EmptyStates';
import { PageHeader } from '@/components/coach/PageHeader';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api-client';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ChevronRight, Loader2, RotateCcw } from 'lucide-react';
import { NO_PAST_CLIENTS_COPY, PAST_CLIENTS_LOAD_ERROR_COPY } from '@logbook/shared/state-copy';
import { PAST_CLIENT } from '@logbook/shared/coach-copy';
import { StateView } from '@/components/states/StateView';

function PastClientRow({
  client,
  onOpen,
  onRestore,
  isRestoring,
}: {
  client: PastClient;
  /** Opens their read-only record */
  onOpen: () => void;
  onRestore: () => void;
  isRestoring: boolean;
}) {
  const displayName = client.user.name || client.user.email;
  const leftThemselves = client.endedBy === 'CLIENT';

  return (
    <div className="flex items-center gap-3 sm:gap-4 pr-3 sm:pr-4">
      {/* The row opens the record; Restore sits beside it, not inside it */}
      <button
        onClick={onOpen}
        aria-label={`Open ${displayName}'s record`}
        className="group flex flex-1 min-w-0 items-center gap-3 sm:gap-4 py-3.5 pl-3 sm:py-4 sm:pl-4 text-start transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
      <UserAvatar
        name={displayName}
        avatarUrl={client.user.avatarUrl}
        className="w-10 h-10 sm:w-11 sm:h-11 text-sm sm:text-base opacity-50"
      />
      <div className="flex-1 min-w-0">
        <h3 className="text-sm sm:text-[15px] font-semibold truncate leading-tight text-muted-foreground">
          {displayName}
        </h3>
        <p className="text-xs sm:text-sm text-muted-foreground/80 truncate mt-0.5 leading-snug">
          {PAST_CLIENT.ended(
            leftThemselves,
            client.endedAt ? format(new Date(client.endedAt), 'MMM d, yyyy') : null
          )}
          {client.deleted
            ? ` · ${PAST_CLIENT.accountDeleted}`
            : leftThemselves
              ? ` · ${PAST_CLIENT.canRejoin}`
              : ''}
        </p>
      </div>
      <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
      </button>
      {!leftThemselves && !client.deleted && (
        <Button
          size="sm"
          variant="outline"
          onClick={onRestore}
          disabled={isRestoring}
          className="shrink-0"
        >
          {isRestoring ? (
            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
          ) : (
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
          )}
          Restore
        </Button>
      )}
    </div>
  );
}

export function PastClientsPage() {
  const router = useRouter();
  const { pastClients, error, isLoading, refresh: refreshPast } = usePastClients();
  const { refresh: refreshDashboard } = useCoachDashboard();
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const handleRestore = async (client: PastClient) => {
    if (restoringId) return;
    setRestoringId(client.clientProfileId);
    try {
      const result = await apiFetch<{ planRestored: boolean }>(
        `/api/coach/clients/${client.clientProfileId}/restore`,
        { method: 'POST' }
      );
      toast.success(
        `${client.user.name ?? client.user.email} is back on your roster${
          result.planRestored ? ' with their plan' : ''
        }`
      );
      await Promise.all([refreshDashboard(), refreshPast()]);
    } catch (err) {
      // A 4xx carries the reason, e.g. the client chose to leave
      toast.error(
        err instanceof ApiError && (err.status === 403 || err.status === 409) ? err.message : 'Failed to restore this client. Please try again.'
      );
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="min-h-dvh bg-background pb-24 sm:pb-4">
      <CoachNav activeTab="clients" />

      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8 px-4 pt-5 sm:px-6 sm:pt-10 lg:px-8">
        <div className="animate-enter">
          <PageHeader
            eyebrow="Your coaching"
            title="Past clients"
            subtitle={
              pastClients.length > 0
                ? PAST_CLIENT.summary(pastClients.length)
                : undefined
            }
            breadcrumb={{ label: 'Clients', onClick: () => router.push('/coach') }}
          />
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12 animate-enter">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : error && pastClients.length === 0 ? (
          <LoadErrorState copy={PAST_CLIENTS_LOAD_ERROR_COPY} onRetry={() => refreshPast()} />
        ) : pastClients.length === 0 ? (
          <StateView
            fill
            art={NO_PAST_CLIENTS_COPY.art}
            title={NO_PAST_CLIENTS_COPY.title}
            tail={NO_PAST_CLIENTS_COPY.tail}
          >
            <Button onClick={() => router.push('/coach')}>
              {NO_PAST_CLIENTS_COPY.back}
            </Button>
          </StateView>
        ) : (
          <div className="bg-card rounded-2xl divide-y divide-border/50 overflow-hidden border border-border/70 animate-enter">
            {pastClients.map((client) => (
              <PastClientRow
                key={client.clientProfileId}
                client={client}
                onOpen={() => router.push(`/coach/clients/past/${client.clientProfileId}`)}
                onRestore={() => handleRestore(client)}
                isRestoring={restoringId === client.clientProfileId}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
