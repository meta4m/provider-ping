'use client';

import { useEffect } from 'react';
import { LayoutGrid, Rows3 } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ViewMode = 'cards' | 'list';
const LS_KEY = 'pp.viewMode';

export interface ViewModeToggleProps {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
}

/**
 * Two-icon segmented pill toggle. Persists selection to localStorage and
 * hydrates from it on mount. SSR-safe: starts in the parent's initial value
 * and swaps to the stored value after mount, so the markup on first paint
 * matches the server render.
 */
export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  // Hydrate from localStorage on mount. Empty deps by design — we only want
  // this to fire once on mount to bootstrap the persisted preference. Without
  // the eslint-disable, exhaustive-deps would re-fire whenever the parent
  // re-renders with a new `value`, creating an infinite update loop.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(LS_KEY);
      if (stored === 'cards' || stored === 'list') {
        if (stored !== value) onChange(stored);
      }
    } catch {
      /* localStorage may be disabled in private mode — silently ignore. */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function persist(v: ViewMode) {
    onChange(v);
    try {
      window.localStorage.setItem(LS_KEY, v);
    } catch {
      /* see above */
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label="View mode"
      className="inline-flex items-center rounded-full border border-border bg-muted/40 p-0.5 gap-0.5"
    >
      <ToggleBtn
        active={value === 'cards'}
        onClick={() => persist('cards')}
        title="Cards"
      >
        <LayoutGrid className="size-3.5" />
      </ToggleBtn>
      <ToggleBtn
        active={value === 'list'}
        onClick={() => persist('list')}
        title="List"
      >
        <Rows3 className="size-3.5" />
      </ToggleBtn>
    </div>
  );
}

function ToggleBtn({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-label={title}
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex items-center justify-center size-7 rounded-full transition-colors',
        'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
        active
          ? 'bg-background shadow-sm text-foreground'
          : 'text-muted-foreground hover:text-foreground'
      )}
    >
      {children}
    </button>
  );
}
