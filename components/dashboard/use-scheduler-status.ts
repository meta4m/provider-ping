'use client';

import { useQuery } from '@tanstack/react-query';
import type { SchedulerStatusDto } from '@/lib/types';

async function fetchStatus(): Promise<SchedulerStatusDto> {
  const res = await fetch('/api/ping-scheduler/status', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Scheduler status failed: ${res.status}`);
  return res.json();
}

/**
 * React Query hook for the server scheduler. Re-poll every 30s so the
 * header pill stays fresh; short `staleTime` keeps the enabled/disabled
 * toggle responsive when the admin toggles the env via restart.
 */
export function useSchedulerStatus() {
  return useQuery({
    queryKey: ['scheduler-status'],
    queryFn: fetchStatus,
    refetchInterval: 30_000,
    staleTime: 5_000,
  });
}
