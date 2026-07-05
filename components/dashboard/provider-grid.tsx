'use client';

import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Activity } from 'lucide-react';
import { ProviderCard } from './provider-card';
import { ProviderRow } from './provider-row';
import { AddProviderDialog } from './add-provider-dialog';
import { EditProviderDialog } from './edit-provider-dialog';
import { ViewModeToggle, type ViewMode } from './view-mode-toggle';
import { useAutoPingInterval } from './auto-ping-control';
import { useSchedulerStatus } from './use-scheduler-status';
import { Button } from '@/components/ui/button';
import type { ProviderWithStatus } from '@/lib/types';

type Resp = { providers: ProviderWithStatus[] };

async function fetchProviders(): Promise<Resp> {
  const res = await fetch('/api/providers', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load providers: ${res.status}`);
  return res.json();
}

async function refreshProvider(id: string): Promise<void> {
  const res = await fetch(`/api/providers/${id}/ping`, { method: 'POST' });
  if (!res.ok) throw new Error(`Ping failed: ${res.status}`);
}

async function deleteProvider(id: string): Promise<void> {
  const res = await fetch(`/api/providers/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
}

async function pingAllProvider(): Promise<void> {
  const res = await fetch('/api/providers/ping-all', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ skipWithoutKey: true }),
  });
  if (!res.ok) throw new Error(`Ping-all failed: ${res.status}`);
}

export function ProviderGrid() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['providers'],
    queryFn: fetchProviders,
    refetchInterval: 60_000,
  });
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ProviderWithStatus | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const autoPingSeconds = useAutoPingInterval();
  const { data: scheduler } = useSchedulerStatus();
  const serverScheduling = !!scheduler?.enabled;

  // Client-side fallback loop: ONLY when the server scheduler is off.
  // Otherwise we'd double-ping every interval and burn quota. When the
  // server scheduler IS on, the dashboard still updates ~60s after each
  // sweep thanks to the providers query's own `refetchInterval: 60_000`.
  useEffect(() => {
    if (serverScheduling) return;
    if (!autoPingSeconds || autoPingSeconds <= 0) return;
    // Tick at the chosen cadence; first tick fires after one full interval.
    const t = setInterval(async () => {
      try {
        await pingAllProvider();
        await queryClient.invalidateQueries({ queryKey: ['providers'] });
      } catch {
        /* tolerated: next tick will retry */
      }
    }, autoPingSeconds * 1000);
    return () => clearInterval(t);
  }, [serverScheduling, autoPingSeconds, queryClient]);

  const onRefresh = useCallback(
    async (id: string) => {
      setPendingId(id);
      try {
        await refreshProvider(id);
        await queryClient.invalidateQueries({ queryKey: ['providers'] });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Ping failed');
      } finally {
        setPendingId(null);
      }
    },
    [queryClient]
  );

  const onDelete = useCallback(
    async (id: string) => {
      try {
        await deleteProvider(id);
        await queryClient.invalidateQueries({ queryKey: ['providers'] });
        toast.success('Provider deleted');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Delete failed');
      }
    },
    [queryClient]
  );

  const onPingAll = useCallback(async () => {
    if (!data) return;
    toast.info('Pinging all providers…');
    try {
      await pingAllProvider();
      await queryClient.invalidateQueries({ queryKey: ['providers'] });
      toast.success('All providers pinged');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ping all failed');
    }
  }, [data, queryClient]);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading providers…
      </div>
    );
  }
  if (error) {
    return (
      <div className="text-destructive text-sm">
        Failed to load providers: {String(error)}
      </div>
    );
  }
  const providers = data?.providers ?? [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onPingAll} variant="outline" size="sm">
          <Activity className="mr-2 size-3.5" /> Ping all
        </Button>
        <ViewModeToggle value={viewMode} onChange={setViewMode} />
        <AddProviderDialog onCreated={() => queryClient.invalidateQueries({ queryKey: ['providers'] })} />
      </div>

      {providers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
          No providers yet. Add one to get started.
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {providers.map((p) => (
            <ProviderCard
              key={p.id}
              provider={p}
              onEdit={(q) => setEditing(q)}
              onDelete={onDelete}
              onRefresh={onRefresh}
              isRefreshing={pendingId === p.id}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {providers.map((p) => (
            <ProviderRow
              key={p.id}
              provider={p}
              onEdit={(q) => setEditing(q)}
              onDelete={onDelete}
              onRefresh={onRefresh}
              isRefreshing={pendingId === p.id}
            />
          ))}
        </div>
      )}

      <EditProviderDialog
        provider={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          queryClient.invalidateQueries({ queryKey: ['providers'] });
        }}
      />
    </div>
  );
}
