'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';

export interface StatusDotProps {
  status: 'ok' | 'warn' | 'fail' | 'unknown';
  size?: 'sm' | 'md' | 'lg';
  pulse?: boolean;
  className?: string;
}

const colorMap: Record<StatusDotProps['status'], { c: string; ring: string }> = {
  ok: { c: 'bg-emerald-400', ring: 'ring-emerald-400/30' },
  warn: { c: 'bg-amber-400', ring: 'ring-amber-400/30' },
  fail: { c: 'bg-rose-500', ring: 'ring-rose-500/30' },
  unknown: { c: 'bg-zinc-500', ring: 'ring-zinc-500/30' },
};

const sizeMap: Record<NonNullable<StatusDotProps['size']>, string> = {
  sm: 'size-2',
  md: 'size-3',
  lg: 'size-4',
};

export function StatusDot({ status, size = 'md', pulse = true, className }: StatusDotProps) {
  const { c, ring } = colorMap[status];
  return (
    <span className={cn('relative inline-flex items-center justify-center', className)}>
      {pulse && (
        <motion.span
          className={cn('absolute inline-flex rounded-full', ring, sizeMap[size])}
          initial={{ opacity: 0.6, scale: 1 }}
          animate={{ opacity: [0.6, 0, 0.6], scale: [1, 2.2, 1] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <span className={cn('relative inline-flex rounded-full ring-2', c, ring, sizeMap[size])} />
    </span>
  );
}

export function deriveStatus(lastPing: {
  ok?: boolean;
  statusCode?: number | null;
} | null | undefined): StatusDotProps['status'] {
  if (!lastPing) return 'unknown';
  // 200 only is treated as healthy; 429 = warn; everything else = fail.
  if (lastPing.ok && lastPing.statusCode === 200) return 'ok';
  if (lastPing.statusCode === 429) return 'warn';
  if (lastPing.statusCode === null) return 'unknown';
  return 'fail';
}
