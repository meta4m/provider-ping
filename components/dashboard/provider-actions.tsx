'use client';

import { Activity, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModelsDialog } from './models-dialog';

/**
 * Inline pill-button cluster shared by the card and row views.
 * `Ping` calls back into the parent's refresh handler; `Models` opens a
 * lazy-loaded dialog (the dialog manages its own open state and refetches
 * on demand).
 */
export interface ProviderActionsProps {
  providerId: string;
  providerName: string;
  isRefreshing: boolean;
  onRefresh: (id: string) => Promise<void>;
}

export function ProviderActions({
  providerId,
  providerName,
  isRefreshing,
  onRefresh,
}: ProviderActionsProps) {
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-6 px-2.5 rounded-full text-[11px] gap-1.5"
        disabled={isRefreshing}
        onClick={() => onRefresh(providerId)}
        aria-label={`Ping ${providerName} now`}
        title="Ping now"
      >
        {isRefreshing ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          <Activity className="size-3" />
        )}
        Ping
      </Button>
      <ModelsDialog providerId={providerId} providerName={providerName} />
    </div>
  );
}
