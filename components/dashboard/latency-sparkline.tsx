'use client';

import { cn } from '@/lib/cn';

export interface LatencySparklineProps {
  values: number[];
  className?: string;
  height?: number;
}

/** Tiny SVG sparkline — avoids pulling Recharts into a tiny card. */
export function LatencySparkline({
  values,
  className,
  height = 24,
}: LatencySparklineProps) {
  const data = values.slice(-30);
  if (data.length === 0) {
    return (
      <div
        className={cn('w-full rounded bg-muted/40', className)}
        style={{ height }}
      />
    );
  }
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = Math.max(1, max - min);
  const stepX = 100 / Math.max(1, data.length - 1);
  const points = data.map((v, i) => {
    const x = i * stepX;
    const y = 100 - ((v - min) / range) * 100;
    return `${x},${y}`;
  });
  const polyline = points.join(' ');
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn('w-full', className)}
      style={{ height }}
    >
      <polyline
        points={polyline}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity={0.85}
      />
    </svg>
  );
}
