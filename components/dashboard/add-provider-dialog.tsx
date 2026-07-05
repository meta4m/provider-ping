'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Wand2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  detectProviderHost,
  slugifyProviderId,
} from '@/lib/provider-detect';
import type { ProviderType } from '@/lib/types';

interface AddForm {
  name: string;
  /**
   * Internal-only. Driven by `detectProviderHost()` from the Base URL.
   * Never user-edited; falls back to its previous value when a Base
   * URL doesn't match a known host (registering as 'custom' is the
   * route taken when the user later opens Edit after we add a
   * defaulting pass for unmatched URLs).
   */
  type: ProviderType;
  baseUrl: string;
  websiteUrl: string;
  apiKey: string;
}

const DEFAULT_FORM: AddForm = {
  name: '',
  type: 'openai',
  // Single canonical starting point — OpenAI's API URL — overwritten
  // the moment the user types anything different. The `type` will then
  // re-derive from the new URL via `detectProviderHost()`.
  baseUrl: 'https://api.openai.com/v1',
  websiteUrl: '',
  apiKey: '',
};

interface ServerError {
  error?: string;
  detail?: string;
  field?: string | null;
}

/**
 * AddProviderDialog — slug auto-derived from the typed name; the
 * provider host (`type`) is auto-detected from the Base URL so users
 * don't have to pick a host manually.
 *
 * Model kinds are deliberately NOT in this dialog. At add-time we
 * haven't fetched the live model list yet, so any user-entered
 * capability tags would be guesses. Capabilities live on each
 * model's `aiCategory` (see ModelsDialog + classifyModel).
 */
export function AddProviderDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<AddForm>(DEFAULT_FORM);

  // Live slug preview derived from the typed name. Stable so React
  // doesn't churn a child component every keystroke.
  const derivedId = useMemo(() => slugifyProviderId(form.name) || '', [form.name]);

  /**
   * Reset the form whenever the dialog closes, so reopening never
   * shows stale values from a previous (unsubmitted) attempt. This
   * is also what makes the Website URL field behave like a
   * placeholder-only field even though it has a `value` prop.
   */
  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setForm(DEFAULT_FORM);
  }

  /**
   * Called from the Base-URL input's onChange. Auto-detects the host
   * from the URL and updates the (internal) `type` so the registry
   * routes to the correct provider class. When the URL doesn't match
   * a known host, type falls back to 'custom' so on-disk metadata
   * reflects what was actually pasted — never silently inherit
   * 'openai' from DEFAULT_FORM (which would mislead `hintProvider`
   * on the dashboard forever).
   */
  function handleBaseUrlChange(url: string) {
    const detected = detectProviderHost(url);
    setForm((f) => ({
      ...f,
      baseUrl: url,
      type: detected ?? 'custom',
    }));
  }

  async function submit() {
    if (!form.name.trim()) {
      toast.error('Display name is required');
      return;
    }
    if (!derivedId) {
      toast.error('Display name must contain at least one letter or digit');
      return;
    }
    if (!form.baseUrl.trim()) {
      toast.error('Base URL is required');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/providers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: derivedId,
          name: form.name.trim(),
          type: form.type,
          baseUrl: form.baseUrl.trim(),
          websiteUrl: form.websiteUrl.trim() || undefined,
          apiKey: form.apiKey.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const data: ServerError = await res.json().catch(() => ({}));
        toast.error(data.error ?? 'Could not create provider', {
          description: data.detail,
        });
        return;
      }
      toast.success('Provider added');
      handleOpenChange(false);
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="mr-2 size-3.5" /> Add provider
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a provider</DialogTitle>
          <DialogDescription>
            Configure an inference endpoint. Keys are encrypted at rest.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="name">Display name</Label>
            <Input
              id="name"
              autoComplete="off"
              placeholder="My OpenAI"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            {derivedId ? (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                ID: <span className="font-mono">{derivedId}</span>
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Type a name — the id is auto-derived.
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="base">Base URL</Label>
            <Input
              id="base"
              autoComplete="off"
              placeholder="https://api.openai.com/v1"
              value={form.baseUrl}
              onChange={(e) => handleBaseUrlChange(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">
              The provider host is auto-detected from this URL.
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="website">Website URL (optional)</Label>
            <Input
              id="website"
              // type="text" (not type="url") to kill Chrome's URL autofill
              // heuristics; `inputMode="url"` still gives the URL keyboard
              // on mobile. `name` + `data-*` attributes are non-standard so
              // Chrome and password manager heuristics (1Password, LastPass)
              // don't fill the field even with autoComplete="off".
              type="text"
              inputMode="url"
              autoComplete="off"
              data-1password-ignore="true"
              data-lpignore="true"
              name="provider_website_url"
              placeholder="https://provider.example.com"
              value={form.websiteUrl}
              onChange={(e) => setForm((f) => ({ ...f, websiteUrl: e.target.value }))}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="key">API key (optional)</Label>
            <Input
              id="key"
              type="password"
              autoComplete="off"
              placeholder="sk-…"
              value={form.apiKey}
              onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={!form.name.trim() || !derivedId || !form.baseUrl.trim() || submitting}
          >
            <Wand2 className="mr-2 size-3.5" />
            {submitting ? 'Adding…' : 'Add provider'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
