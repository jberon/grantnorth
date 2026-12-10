import { cn } from '@/lib/utils';

export const BRAND_NAME = 'GrantNorth';

/** GrantNorth mark: a north pointer over a civic baseline. Source: public/brand/grantnorth-icon-v1.svg */
export function BrandMark({ className, onDark }: { className?: string; onDark?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={cn('h-8 w-8 shrink-0', className)}>
      <rect width="64" height="64" rx="14" fill={onDark ? '#173458' : '#102540'} />
      <path d="M32 9 L32 41 L17 49 Z" fill="#7fd6cb" />
      <path d="M32 9 L47 49 L32 41 Z" fill="#29ad9f" />
      <rect x="14" y="53" width="36" height="3.5" rx="1.75" fill="#f8f6f2" />
    </svg>
  );
}

/** Mark + wordmark lockup. */
export function BrandLockup({ onDark, size = 'md', className }: { onDark?: boolean; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <BrandMark onDark={onDark} className={size === 'sm' ? 'h-7 w-7' : 'h-8 w-8'} />
      <span className={cn('truncate font-extrabold tracking-[-0.02em]', size === 'sm' ? 'text-[0.95rem]' : 'text-base', onDark ? 'text-white' : 'text-foreground')}>
        Grant<span className={onDark ? 'text-sidebar-primary' : 'text-[hsl(var(--chart-2))]'}>North</span>
      </span>
    </span>
  );
}
