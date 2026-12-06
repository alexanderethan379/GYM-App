import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { useSectionMenu } from './sectionMenuContext';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink font-semibold active:bg-accent-strong disabled:opacity-40',
  secondary: 'bg-surface-2 text-ink font-medium border border-line active:bg-line disabled:opacity-40',
  ghost: 'text-accent font-medium active:bg-surface-2',
  danger: 'bg-danger/15 text-danger border border-danger/40 active:bg-danger/25',
};

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }): ReactNode {
  return (
    <button
      type="button"
      className={`min-h-12 rounded-xl px-4 text-base transition-colors ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }): ReactNode {
  return <section className={`rounded-2xl border border-line bg-surface p-4 ${className}`}>{children}</section>;
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>): ReactNode {
  return (
    <input
      className={`min-h-12 w-full rounded-xl border border-line bg-surface-2 px-3 text-ink placeholder:text-muted focus:border-accent focus:outline-none ${className}`}
      {...props}
    />
  );
}

export function Label({ children }: { children: ReactNode }): ReactNode {
  return <span className="mb-1 block text-sm text-muted">{children}</span>;
}

export function Chevron({ dir = 'down', className = '' }: { dir?: 'down' | 'up' | 'right'; className?: string }): ReactNode {
  const d = dir === 'down' ? 'M6 9l6 6 6-6' : dir === 'up' ? 'M6 15l6-6 6 6' : 'M9 6l6 6-6 6';
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={d} />
    </svg>
  );
}

/**
 * Page title. The title doubles as the section menu: tap it to jump to
 * Workout, Cardio, PRs, Nutrition, Body or Review.
 */
export function PageHeader({ title, right }: { title: string; right?: ReactNode }): ReactNode {
  const menu = useSectionMenu();
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-bg/90 px-4 pt-[max(env(safe-area-inset-top),14px)] pb-3 backdrop-blur-md">
      <button type="button" onClick={menu.open} aria-haspopup="menu" aria-label={`${title}. Open section menu`} className="-ml-1 flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg px-1 active:bg-surface-2">
        <h1 className="truncate font-display text-[26px] leading-tight font-bold tracking-tight">{title}</h1>
        <Chevron className="shrink-0 text-accent" />
      </button>
      {right}
    </header>
  );
}

export function Badge({ children, tone = 'accent' }: { children: ReactNode; tone?: 'accent' | 'warn' | 'muted' }): ReactNode {
  const tones = {
    accent: 'bg-accent/15 text-accent',
    warn: 'bg-warn/15 text-warn',
    muted: 'bg-surface-2 text-muted',
  };
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }): ReactNode {
  return <p className="py-6 text-center text-muted">{children}</p>;
}

/** Small uppercase label used above figures. */
export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }): ReactNode {
  return <p className={`eyebrow ${className}`}>{children}</p>;
}

/** Thin progress bar, 0–1. */
export function Meter({ value, tone = 'accent', className = '' }: { value: number; tone?: 'accent' | 'ink' | 'info' | 'warn'; className?: string }): ReactNode {
  const tones = { accent: 'bg-accent', ink: 'bg-ink', info: 'bg-info', warn: 'bg-warn' };
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className={`h-1 overflow-hidden rounded-full bg-line ${className}`}>
      <div className={`h-full rounded-full ${tones[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** A collapsed row that expands in place: keeps busy screens calm. */
export function Disclosure({ title, summary, dot, children, defaultOpen = false }: { title: ReactNode; summary?: ReactNode; dot?: 'accent' | 'warn' | 'info'; children: ReactNode; defaultOpen?: boolean }): ReactNode {
  const dots = { accent: 'bg-accent', warn: 'bg-warn', info: 'bg-info' };
  return (
    <details className="group rounded-2xl border border-line bg-surface" open={defaultOpen}>
      <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2.5">
          {dot && <span className={`h-2 w-2 shrink-0 rounded-full ${dots[dot]}`} aria-hidden />}
          <span className="shrink-0 text-sm font-semibold">{title}</span>
          {summary && <span className="truncate text-sm text-muted">{summary}</span>}
        </span>
        <Chevron dir="down" className="shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
