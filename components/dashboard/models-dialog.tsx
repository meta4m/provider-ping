'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AudioLines,
  Box,
  Code2,
  Copy,
  Eye,
  Loader2,
  MessageSquare,
  RefreshCw,
  Sigma,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { classifyModel } from '@/lib/model-category';
import { cn } from '@/lib/cn';
import type { ModelDescriptor, ModelCategory } from '@/lib/types';

interface ModelsResponse {
  models: ModelDescriptor[];
  fetchedAt?: string;
  source?: 'cache' | 'upstream';
}

async function fetchModels(id: string, refresh = false): Promise<ModelsResponse> {
  const url = refresh
    ? `/api/providers/${id}/models?refresh=1`
    : `/api/providers/${id}/models`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data?.error ?? `Failed to load models: ${res.status}`);
  }
  return res.json();
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copied', { description: text });
  } catch {
    toast.error('Clipboard unavailable');
  }
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return String(n);
}

function formatBytes(n: number): string {
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${n} B`;
}

function relativeTime(iso: string | undefined): string {
  if (!iso) return 'never';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 'never';
  const delta = Math.max(0, Date.now() - t);
  const m = Math.floor(delta / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function CategoryIcon({ category }: { category: ModelCategory }) {
  const cls = 'size-3.5 text-muted-foreground';
  switch (category) {
    case 'chat': return <MessageSquare className={cls} aria-label="chat" />;
    case 'embedding': return <Sigma className={cls} aria-label="embedding" />;
    case 'vision': return <Eye className={cls} aria-label="vision" />;
    case 'image': return <Sparkles className={cls} aria-label="image" />;
    case 'audio': return <AudioLines className={cls} aria-label="audio" />;
    case 'code': return <Code2 className={cls} aria-label="code" />;
    case 'reasoning': return <Sparkles className={cls} aria-label="reasoning" />;
    case 'tools': return <Wrench className={cls} aria-label="tools" />;
    default: return <Box className={cls} aria-label="model" />;
  }
}

export interface ModelsDialogProps {
  providerId: string;
  providerName: string;
  /** Trigger slot — used to compose a custom button (the row version). */
  children?: React.ReactNode;
}

export function ModelsDialog({ providerId, providerName, children }: ModelsDialogProps) {
  const [open, setOpen] = useState(false);
  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery<ModelsResponse>({
    queryKey: ['models', providerId],
    queryFn: () => fetchModels(providerId, false),
    enabled: open,
    staleTime: Infinity, // we serve the in-memory cache until user clicks Refresh
    retry: 1,
  });

  async function onRefresh() {
    try {
      await fetchModels(providerId, true); // hit ?refresh=1, write to disk
      await refetch();
      toast.success('Models refreshed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Refresh failed');
    }
  }

  const fetchedAt = data?.fetchedAt;
  const source = data?.source;
  const models = data?.models;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children ?? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-6 px-2.5 rounded-full text-[11px] gap-1.5"
            aria-label={`List models for ${providerName}`}
            title="List available models"
          >
            <Box className="size-3" />
            Models
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Models · {providerName}
          </DialogTitle>
          <DialogDescription>
            {fetchedAt
              ? `Last fetched ${relativeTime(fetchedAt)}${source ? ` · source: ${source}` : ''}`
              : 'Live list of model IDs returned by the configured base URL.'}
          </DialogDescription>
        </DialogHeader>

        {/* Legend: explains icons + metrics each row carries. */}
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-[10px] uppercase tracking-wider text-muted-foreground">
          <span className="flex items-center gap-1.5 normal-case tracking-normal">
            <Copy className="size-3" /> copy slug
          </span>
          <span className="flex items-center gap-1.5 normal-case tracking-normal">
            <CategoryIcon category="chat" />
            <CategoryIcon category="embedding" />
            <CategoryIcon category="vision" />
            <CategoryIcon category="image" />
            <CategoryIcon category="audio" />
            <CategoryIcon category="code" /> category
          </span>
          <span className="hidden sm:inline-block ml-auto" />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 ml-auto rounded-full text-[11px] gap-1.5"
            onClick={onRefresh}
            disabled={isLoading || isFetching}
            aria-label="Refresh model list from upstream"
          >
            <RefreshCw className={cn('size-3', (isLoading || isFetching) && 'animate-spin')} />
            Refresh
          </Button>
        </div>

        <div className="-mx-2 px-2 max-h-[60vh] overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-10 justify-center">
              <Loader2 className="size-4 animate-spin" />
              Loading models…
            </div>
          ) : error ? (
            <div className="text-sm text-destructive py-8 text-center">
              {error instanceof Error ? error.message : 'Failed to load models'}
            </div>
          ) : !models || models.length === 0 ? (
            <div className="text-sm text-muted-foreground py-8 text-center">
              No models available.
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border bg-card/40">
              {models.map((m) => {
                const cat = m.aiCategory ?? classifyModel(m);
                return (
                  <li
                    key={m.id}
                    className="flex items-center gap-2 px-3 py-2 hover:bg-accent/40"
                  >
                    <CategoryIcon category={cat} />
                    <span className="font-mono text-xs truncate flex-1 min-w-0" title={m.id}>
                      {m.id}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(m.id)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                      aria-label={`Copy model id ${m.id}`}
                      title="Copy model id"
                    >
                      <Copy className="size-3.5" />
                    </button>
                    {m.ownedBy && (
                      <Badge variant="secondary" className="shrink-0 text-[10px]">
                        {m.ownedBy}
                      </Badge>
                    )}
                    {typeof m.contextWindow === 'number' && (
                      <Badge variant="outline" className="shrink-0 text-[10px]" title="Context window">
                        ctx {formatNumber(m.contextWindow)}
                      </Badge>
                    )}
                    {typeof m.maxTokens === 'number' && (
                      <Badge variant="outline" className="shrink-0 text-[10px]" title="Max output tokens">
                        out {formatNumber(m.maxTokens)}
                      </Badge>
                    )}
                    {m.parameterSize && (
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        {m.parameterSize}
                      </Badge>
                    )}
                    {m.family && m.family !== m.ownedBy && (
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        {m.family}
                      </Badge>
                    )}
                    {typeof m.sizeBytes === 'number' && (
                      <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums" title="Model file size">
                        {formatBytes(m.sizeBytes)}
                      </span>
                    )}
                    {m.displayName && m.displayName !== m.id && (
                      <span className="hidden md:inline text-[10px] text-muted-foreground shrink-0">
                        {m.displayName}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
