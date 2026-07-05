'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Copy, ExternalLink, Eye, EyeOff, Loader2, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { deriveStatus, StatusDot } from './status-dot';
import { LatencySparkline } from './latency-sparkline';
import { ProviderActions } from './provider-actions';
import { hintProvider, mask } from '@/lib/mask';
import { getOrFetchApiKey } from '@/lib/client-key-cache';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import type { ProviderWithStatus } from '@/lib/types';

async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`, { description: text });
  } catch {
    toast.error('Clipboard unavailable');
  }
}

export interface ProviderRowProps {
  provider: ProviderWithStatus;
  onEdit: (p: ProviderWithStatus) => void;
  onDelete: (id: string) => void;
  onRefresh: (id: string) => Promise<void>;
  isRefreshing: boolean;
}

export function ProviderRow({
  provider: p,
  onEdit,
  onDelete,
  onRefresh,
  isRefreshing,
}: ProviderRowProps) {
  const [showKey, setShowKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const status = deriveStatus(p.lastPing);
  const masked = mask(p.apiKeyFingerprint, hintProvider(p.type));
  const lastLatency = p.lastPing?.latencyMs ?? null;

  const shown = revealing
    ? 'loading…'
    : showKey && revealedKey
      ? revealedKey
      : masked;

  async function toggleReveal() {
    if (showKey) {
      setShowKey(false);
      return;
    }
    if (!p.hasKey) {
      toast.info('No API key is set on this provider');
      return;
    }
    setRevealing(true);
    try {
      const key = await getOrFetchApiKey(p.id);
      if (key === null) {
        toast.info('No API key is set on this provider');
      } else {
        setRevealedKey(key);
        setShowKey(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reveal key');
    } finally {
      setRevealing(false);
    }
  }

  async function copyApiKey() {
    try {
      const key = await getOrFetchApiKey(p.id);
      if (!key) {
        await copyText(p.apiKeyFingerprint, 'API key fingerprint');
        return;
      }
      await copyText(key, 'API key');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reveal failed');
    }
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn(
        'group flex items-center gap-3 rounded-lg border border-border bg-card/80 px-3 py-2',
        'hover:bg-accent/30 transition-colors'
      )}
    >
      <StatusDot status={status} size="sm" />
      <div className="flex items-center gap-1 min-w-0 w-44 shrink-0">
        {p.websiteUrl ? (
          // Same name-is-the-link treatment as the card view. The whole
          // name pill becomes the click target; the arrow stays as the
          // affordance cue and the row already has row-level hover.
          <a
            href={p.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-1 min-w-0 max-w-full rounded px-1 py-0.5 -mx-1 text-sm font-medium hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            title={`Open ${p.websiteUrl} in a new tab`}
          >
            <span className="truncate group-hover:underline">{p.name}</span>
            <ExternalLink className="size-3 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
          </a>
        ) : (
          <span className="text-sm font-medium truncate" title={p.name}>
            {p.name}
          </span>
        )}
      </div>
      <div className="hidden xl:block w-64 min-w-0 flex items-center gap-2">
        <span className="font-mono text-[10px] text-muted-foreground truncate flex-1 min-w-0" title={p.baseUrl}>
          {p.baseUrl}
        </span>
        <button
          type="button"
          onClick={() => copyText(p.baseUrl, 'Base URL')}
          className="text-muted-foreground hover:text-foreground shrink-0"
          aria-label="Copy base URL"
          title="Copy base URL"
        >
          <Copy className="size-3" />
        </button>
      </div>
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <span
          className={cn(
            'font-mono text-[11px] truncate flex-1 min-w-0',
            showKey && revealedKey ? 'text-foreground' : 'text-muted-foreground'
          )}
          title={showKey && revealedKey ? revealedKey : masked}
        >
          {shown}
        </span>
        <button
          type="button"
          onClick={copyApiKey}
          className="text-muted-foreground hover:text-foreground shrink-0"
          aria-label={`Copy API key for ${p.name}`}
          title="Copy API key"
        >
          <Copy className="size-3" />
        </button>
        {p.hasKey && (
          <button
            type="button"
            onClick={toggleReveal}
            disabled={revealing}
            className="text-muted-foreground hover:text-foreground shrink-0 disabled:opacity-50"
            aria-label={showKey ? 'Hide key' : 'Reveal key'}
            title={showKey ? 'Hide key' : 'Reveal key'}
          >
            {revealing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : showKey ? (
              <EyeOff className="size-3.5" />
            ) : (
              <Eye className="size-3.5" />
            )}
          </button>
        )}
      </div>
      <div className="hidden md:flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-[120px]">
        {p.lastPing ? (
          <>
            <span className="tabular-nums">{p.lastPing.statusCode ?? '—'}</span>
            <span>·</span>
            <span className="tabular-nums">{lastLatency ?? '—'}ms</span>
            {p.uptimePct24h !== null && (
              <>
                <span>·</span>
                <span className="tabular-nums">{p.uptimePct24h}%</span>
              </>
            )}
          </>
        ) : (
          <span>Not yet pinged</span>
        )}
      </div>
      <div className="hidden lg:block w-20 h-6 text-emerald-400">
        <LatencySparkline values={p.recentLatencies} height={20} />
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <ProviderActions
          providerId={p.id}
          providerName={p.name}
          isRefreshing={isRefreshing}
          onRefresh={onRefresh}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground"
              aria-label={`More actions for ${p.name}`}
            >
              ⋯
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onEdit(p)}>
              <Pencil className="mr-2 size-3.5" /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => onDelete(p.id)}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 size-3.5" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </motion.div>
  );
}
