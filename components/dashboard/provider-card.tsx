'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BadgeCheck,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Trash2,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { deriveStatus, StatusDot } from './status-dot';
import { LatencySparkline } from './latency-sparkline';
import { ProviderActions } from './provider-actions';
import { hintProvider, mask } from '@/lib/mask';
import { getOrFetchApiKey } from '@/lib/client-key-cache';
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

export interface ProviderCardProps {
  provider: ProviderWithStatus;
  onEdit: (p: ProviderWithStatus) => void;
  onDelete: (id: string) => void;
  onRefresh: (id: string) => Promise<void>;
  isRefreshing: boolean;
}

export function ProviderCard({
  provider: p,
  onEdit,
  onDelete,
  onRefresh,
  isRefreshing,
}: ProviderCardProps) {
  const [showKey, setShowKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const status = deriveStatus(p.lastPing);
  const masked = mask(p.apiKeyFingerprint, hintProvider(p.type));
  const lastLatency = p.lastPing?.latencyMs ?? null;
  const isPending = !p.hasKey && status === 'unknown';

  // The api-key slot shows different things depending on the user choice:
  //   masked fingerprint  — default
  //   plaintext key       — when the user has clicked the eye toggle
  //   "(loading…)"        — mid-fetch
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
        // No key set — fall back to the deterministic fingerprint hash so
        // the user at least gets *something* meaningful on the clipboard.
        await copyText(p.apiKeyFingerprint, 'API key fingerprint');
        return;
      }
      await copyText(key, 'API key');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reveal failed');
    }
  }

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn(
        'relative rounded-xl border border-border bg-card/80 backdrop-blur p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col gap-3',
        isPending && 'opacity-75'
      )}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <StatusDot status={status} size="md" />
          {p.websiteUrl ? (
            // When the provider has a website URL, the whole name becomes a
            // obvious click target — rounded pill with a hover accent so
            // it can't be missed (the previous tiny trailing arrow was
            // routinely overlooked by users).
            <a
              href={p.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-center gap-1.5 min-w-0 max-w-full rounded-md px-1.5 py-0.5 -mx-1.5 text-base font-semibold hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              title={`Open ${p.websiteUrl} in a new tab`}
            >
              <span className="truncate group-hover:underline">{p.name}</span>
              <ExternalLink className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
            </a>
          ) : (
            <h3 className="text-base font-semibold truncate" title={p.name}>
              {p.name}
            </h3>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground h-7 w-7 p-0"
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
      </header>

      {/* Each field reads as "value → icons": truncate-friendly text first,
          copy/eye icons AFTER the text — addresses the cramped-before
          layout. sr-only <dt> preserves the description-list semantics. */}
      <dl className="grid gap-y-1.5 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <dt className="sr-only">Base URL</dt>
          <dd className="font-mono text-[11px] truncate flex-1 min-w-0" title={p.baseUrl}>
            {p.baseUrl}
          </dd>
          <button
            type="button"
            onClick={() => copyText(p.baseUrl, 'Base URL')}
            className="text-muted-foreground hover:text-foreground shrink-0"
            aria-label={`Copy base URL for ${p.name}`}
            title="Copy base URL"
          >
            <Copy className="size-3" />
          </button>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <dt className="sr-only">API key</dt>
          <dd
            className={cn(
              'font-mono text-[11px] truncate flex-1 min-w-0',
              showKey && revealedKey && 'text-foreground'
            )}
            title={showKey && revealedKey ? revealedKey : masked}
          >
            {shown}
          </dd>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={copyApiKey}
              className="text-muted-foreground hover:text-foreground inline-flex"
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
                className="text-muted-foreground hover:text-foreground inline-flex disabled:opacity-50"
                aria-label={showKey ? 'Hide key' : 'Reveal key'}
                title={showKey ? 'Hide key' : 'Reveal key'}
              >
                {revealing ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : showKey ? (
                  <EyeOff className="size-3" />
                ) : (
                  <Eye className="size-3" />
                )}
              </button>
            )}
          </div>
        </div>
      </dl>

      <div className="flex flex-wrap gap-1.5 text-xs">
        {p.lastPing ? (
          <Badge variant={status === 'ok' ? 'default' : status === 'fail' ? 'destructive' : 'secondary'}>
            {p.lastPing.statusCode ?? '—'} · {p.lastPing.description.split('·')[0].trim()}
          </Badge>
        ) : (
          <Badge variant="secondary">Not yet pinged</Badge>
        )}
        {lastLatency !== null && (
          <Badge variant="outline">{lastLatency} ms</Badge>
        )}
        {p.uptimePct24h !== null && (
          <Badge variant="outline" className="gap-1">
            <BadgeCheck className="size-3" /> {p.uptimePct24h}% uptime
          </Badge>
        )}
        {p.balanceSupported && (
          <Badge variant="outline" className="gap-1">
            <Wallet className="size-3" /> balance
          </Badge>
        )}
      </div>

      <div className="text-emerald-400">
        <LatencySparkline values={p.recentLatencies} />
      </div>

      {/* Footer: ping + models pills — relocated from the cramped header. */}
      <footer className="mt-auto pt-2 border-t border-border/60 flex items-center justify-end gap-1.5">
        <ProviderActions
          providerId={p.id}
          providerName={p.name}
          isRefreshing={isRefreshing}
          onRefresh={onRefresh}
        />
      </footer>
    </motion.article>
  );
}
