'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { AutoPingControl } from './auto-ping-control';

type ThemeVal = 'system' | 'light' | 'dark';

function ThemeCycleButton() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-only
  useEffect(() => setMounted(true), []);
  const current = (mounted ? theme ?? 'system' : 'system') as ThemeVal;
  function next(t: ThemeVal): ThemeVal {
    return t === 'system' ? 'light' : t === 'light' ? 'dark' : 'system';
  }
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Theme: ${current} (click to switch)`}
      title={`Theme: ${current} — click to cycle`}
      onClick={() => setTheme(next(current))}
    >
      {current === 'dark' && <Moon className="size-4" />}
      {current === 'light' && <Sun className="size-4" />}
      {current === 'system' && <Monitor className="size-4" />}
    </Button>
  );
}

export function Header() {
  const router = useRouter();
  async function logout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.replace('/login');
      router.refresh();
    } catch {
      toast.error('Logout failed');
    }
  }
  return (
    <header className="sticky top-0 z-30 backdrop-blur bg-background/80 border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="size-7 rounded-md bg-gradient-to-br from-emerald-400 via-teal-400 to-sky-500 shadow-sm" />
          <h1 className="font-semibold tracking-tight">provider-ping</h1>
          <span className="text-xs text-muted-foreground hidden sm:inline">
            · LLM endpoint monitor
          </span>
        </div>
        <div className="flex items-center gap-2">
          <AutoPingControl />
          <ThemeCycleButton />
          <Button variant="ghost" size="icon" onClick={logout} aria-label="Sign out">
            <LogOut className="size-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
