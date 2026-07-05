'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { forgetApiKey } from '@/lib/client-key-cache';
import type { ProviderWithStatus } from '@/lib/types';

export interface EditProviderDialogProps {
  provider: ProviderWithStatus | null;
  onClose: () => void;
  onSaved: () => void;
}

interface ServerError {
  error?: string;
  detail?: string;
  field?: string | null;
}

/**
 * Outer wrapper holds only the open/close Radix Dialog. The actual
 * form is rendered inside an inner child keyed on `provider.id` so
 * that when the user edits a *different* provider, React unmounts
 * and remounts the form with reset state — no useEffect sync needed.
 *
 * Note: there used to be a Model-kinds multi-select here. We
 * removed it because user-entered kinds were guesswork at edit-time
 * (we don't yet know what the provider serves until we fetch its
 * live model list). Capabilities now live on each model returned by
 * the live fetch — see `ModelsDialog` and `classifyModel` in
 * `lib/model-category.ts` for the per-model category pipeline. The
 * dialog stays focused on the host-identity fields (name, baseUrl,
 * websiteUrl) and the key.
 */
export function EditProviderDialog({ provider, onClose, onSaved }: EditProviderDialogProps) {
  return (
    <Dialog open={!!provider} onOpenChange={(o: boolean) => !o && onClose()}>
      {provider && (
        <EditForm
          key={provider.id}
          provider={provider}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}

function EditForm({
  provider,
  onClose,
  onSaved,
}: {
  provider: ProviderWithStatus;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(() => ({
    name: provider.name,
    baseUrl: provider.baseUrl,
    websiteUrl: provider.websiteUrl ?? '',
    apiKey: '',
  }));
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name,
        baseUrl: form.baseUrl,
      };
      // websiteUrl: include it as null to clear, include it as a string
      // to set, or omit to leave as-is.
      if (form.websiteUrl !== (provider.websiteUrl ?? '')) {
        body.websiteUrl = form.websiteUrl === '' ? null : form.websiteUrl;
      }
      if (form.apiKey) body.apiKey = form.apiKey;

      const res = await fetch(`/api/providers/${provider.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data: ServerError = await res.json().catch(() => ({}));
        toast.error(data.error ?? 'Update failed', {
          description: data.detail,
        });
        return;
      }
      toast.success('Provider updated');
      // Only invalidate the in-tab cache when the user actually rotated
      // the API key; for cosmetic edits (name / baseUrl / websiteUrl)
      // the cached plaintext is still valid.
      if (form.apiKey) forgetApiKey(provider.id);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Network error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent className="max-w-xl">
      <DialogHeader>
        <DialogTitle>Edit {provider.name}</DialogTitle>
        <DialogDescription>
          Leave the API key field blank to keep the existing key.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="ename">Display name</Label>
          <Input
            id="ename"
            autoComplete="off"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <p className="text-[11px] text-muted-foreground tabular-nums">
            ID: <span className="font-mono">{provider.id}</span>
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ebase">Base URL</Label>
          <Input
            id="ebase"
            autoComplete="off"
            value={form.baseUrl}
            onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="ewebsite">Website URL (optional)</Label>
          <Input
            id="ewebsite"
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
          <Label htmlFor="ekey">New API key (optional)</Label>
          <Input
            id="ekey"
            type="password"
            autoComplete="off"
            placeholder="leave blank to keep existing"
            value={form.apiKey}
            onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
          />
        </div>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
