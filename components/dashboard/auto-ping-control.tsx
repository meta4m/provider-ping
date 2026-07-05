'use client';

import { Activity, ChevronDown, Loader2, Pause, Server as ServerIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useSchedulerStatus } from './use-scheduler-status';

/** Seconds. 0 = off. Drives BOTH the server-scheduler config endpoint and
 * the legacy localStorage-based client loop. */
export type AutoPingInterval = 0 | 30 | 60 | 300 | 900 | 1800;

export const AUTO_PING_OPTIONS: ReadonlyArray<{ value: AutoPingInterval; label: string }> = [
  { value: 0, label: 'Off' },
  { value: 30, label: 'Every 30 seconds' },
  { value: 60, label: 'Every minute' },
  { value: 300, label: 'Every 5 minutes' },
  { value: 900, label: 'Every 15 minutes' },
  { value: 1800, label: 'Every 30 minutes' },
];

const LS_KEY = 'pp.autoPing.interval';
const BROADCAST = 'pp:settings-change';

export function readAutoPingInterval(): AutoPingInterval {
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    const n = Number(raw);
    if (AUTO_PING_OPTIONS.some((o) => o.value === n)) return n as AutoPingInterval;
  } catch { /* private mode */ }
  return 0;
}

function writeAutoPingInterval(value: AutoPingInterval) {
  try {
    window.localStorage.setItem(LS_KEY, String(value));
  } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(BROADCAST));
}

export function setAutoPingInterval(value: AutoPingInterval) {
  writeAutoPingInterval(value);
}

export function useAutoPingInterval(): AutoPingInterval {
  const [interval, setInterval] = useState<AutoPingInterval>(0);
  // Hydrate from localStorage on mount. The first setInterval call drops
  // the cached value into React state — the value lives in localStorage
  // and cannot be initialized during SSR, so this setState cannot be
  // hoisted into the initial useState. Subsequent updates go through
  // onChange / onStorage, where the setter lives inside an event handler
  // and is therefore not flagged by react-hooks/set-state-in-effect.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- hydration from localStorage on mount */
    setInterval(readAutoPingInterval());
    /* eslint-enable react-hooks/set-state-in-effect */
    function onChange() {
      setInterval(readAutoPingInterval());
    }
    function onStorage(e: StorageEvent) {
      if (e.key === LS_KEY) onChange();
    }
    window.addEventListener(BROADCAST, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(BROADCAST, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return interval;
}

function labelFor(value: AutoPingInterval): string {
  const opt = AUTO_PING_OPTIONS.find((o) => o.value === value);
  if (!opt) return 'Off';
  if (value === 0) return 'Auto-ping: Off';
  if (value < 60) return `Auto-ping: ${value}s`;
  if (value < 3600) return `Auto-ping: ${value / 60}m`;
  return `Auto-ping: ${value / 3600}h`;
}

/** "Xs ago" / "in Ys" / "—". Pure function so multiples callers reuse it. */
function relativeFromIso(iso: string | null, nowMs: number): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '—';
  const delta = Math.round((t - nowMs) / 1000);
  if (delta === 0) return 'now';
  const abs = Math.abs(delta);
  const suffix = delta < 0 ? ' ago' : ' in ';
  if (abs < 60) return `${abs}s${suffix}`;
  if (abs < 3600) return `${Math.round(abs / 60)}m${suffix}`;
  return `${Math.round(abs / 3600)}h${suffix}`;
}

interface ServerErrorBody {
  error?: string;
  detail?: string;
}

/**
 * Push the chosen interval to the server scheduler. On failure we surface
 * `data.detail ?? data.error` so the user knows why the change didn't
 * stick (vs the previous hard "couldn't update" toast).
 */
async function pushIntervalToServer(seconds: AutoPingInterval): Promise<boolean> {
  const res = await fetch('/api/ping-scheduler/config', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ intervalSeconds: seconds }),
  });
  if (!res.ok) {
    const data: ServerErrorBody = await res.json().catch(() => ({}));
    toast.error(data.error ?? 'Could not update auto-ping', {
      description: data.detail,
    });
    return false;
  }
  return true;
}

/**
 * Single AutoPingControl: always shows a dropdown that picks the same
 * six cadences (incl. Off). When the server scheduler is on, every
 * selection is forwarded to the server. Otherwise the dropdown falls
 * back to the legacy localStorage-driven client loop. The status pill
 * sits beside the dropdown so the user always sees scheduler state.
 */
export function AutoPingControl() {
  const { data, isLoading } = useSchedulerStatus();
  const queryClient = useQueryClient();
  const serverEnabled = !!data?.enabled;
  const paused = !!data?.paused;
  const local = useAutoPingInterval();

  // When the server scheduler is on, the dropdown reads from server
  // state. `paused` overrides `intervalSeconds` so the trigger label
  // reads "Auto-ping: Off" even when the cadence is still 60s.
  const selected: AutoPingInterval = serverEnabled
    ? paused
      ? 0
      : ((data?.intervalSeconds ?? 0) as AutoPingInterval)
    : local;

  async function onPick(value: AutoPingInterval) {
    if (serverEnabled) {
      const ok = await pushIntervalToServer(value);
      if (ok) {
        // Nudge the scheduler status hook so the dropdown trigger +
        // status pill reflect the new cadence immediately instead of
        // waiting for the next 30s poll.
        await queryClient.invalidateQueries({ queryKey: ['scheduler-status'] });
      }
    } else {
      writeAutoPingInterval(value);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-8 rounded-full text-[11px] gap-1.5"
            aria-label={`Auto-ping interval (currently ${labelFor(selected)})`}
            title="Auto-ping interval"
          >
            {selected === 0 ? <Pause className="size-3" /> : <Activity className="size-3" />}
            {labelFor(selected)}
            <ChevronDown className="size-3 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Auto-ping interval</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {AUTO_PING_OPTIONS.map((o) => (
            <DropdownMenuItem
              key={o.value}
              onSelect={() => onPick(o.value)}
              className={selected === o.value ? 'bg-accent text-accent-foreground' : undefined}
            >
              <span className="mr-2 inline-block size-3.5">
                {selected === o.value && <span className="block size-1.5 rounded-full bg-foreground" />}
              </span>
              {o.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ServerStatusBadge isLoading={isLoading && !data} />
    </div>
  );
}

/** Sidecar pill — communicating scheduler state (running / paused / error)
 * without competing with the dropdown for clicks. */
function ServerStatusBadge({ isLoading }: { isLoading?: boolean }) {
  const { data } = useSchedulerStatus();
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const nowMs = now;
  const last = useMemo(
    () => relativeFromIso(data?.lastRunAt ?? null, nowMs),
    [data?.lastRunAt, nowMs]
  );
  const next = useMemo(
    () => relativeFromIso(data?.nextRunAt ?? null, nowMs),
    [data?.nextRunAt, nowMs]
  );

  if (!data?.enabled) {
    return (
      <div
        className="h-8 inline-flex items-center gap-1.5 rounded-full px-2.5 text-[11px] border border-border bg-card/60 text-muted-foreground"
        title="Server scheduler is disabled (SERVER_SCHEDULER_ENABLED=0). Auto-ping runs in this browser tab only."
        aria-label="Local-only auto-ping"
      >
        <span className="text-[10px] uppercase tracking-wider">Local</span>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="h-8 inline-flex items-center gap-1.5 rounded-full px-2.5 text-[11px] border border-border bg-card/60 text-muted-foreground">
        <Loader2 className="size-3 animate-spin" />
      </div>
    );
  }

  const titleParts: string[] = [];
  if (data.lastError) titleParts.push(`Last error: ${data.lastError}`);
  if (data.paused) titleParts.push('Paused — choose a cadence to resume');
  if (data.intervalSeconds) titleParts.push(`Cadence: ${data.intervalSeconds}s`);
  if (!data.lastError && !data.paused && data.lastRunAt) {
    titleParts.push(`Last pinged ${last}`);
  }
  const dot =
    data.lastError
      ? 'bg-rose-400'
      : data.paused
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  return (
    <div
      className="h-8 inline-flex items-center gap-1.5 rounded-full px-2.5 text-[11px] border border-border bg-card/60"
      title={titleParts.join(' · ') || 'Server scheduler'}
      aria-label={`Server scheduler ${data.paused ? 'paused' : 'running'}`}
    >
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      <ServerIcon className="size-3 text-muted-foreground" />
      {data.paused ? (
        <span className="text-amber-300">paused</span>
      ) : (
        <>
          <span className="tabular-nums">{last}</span>
          {data.nextRunAt && (
            <>
              <span className="opacity-40">·</span>
              <span className="opacity-70 tabular-nums">next {next}</span>
            </>
          )}
        </>
      )}
    </div>
  );
}
