import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-black font-semibold active:bg-accent-strong disabled:opacity-40',
  secondary: 'bg-surface-2 text-white border border-line active:bg-line disabled:opacity-40',
  ghost: 'text-accent active:bg-surface-2',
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
      className={`min-h-12 w-full rounded-xl border border-line bg-surface-2 px-3 text-white placeholder:text-muted focus:border-accent focus:outline-none ${className}`}
      {...props}
    />
  );
}

export function Label({ children }: { children: ReactNode }): ReactNode {
  return <span className="mb-1 block text-sm text-muted">{children}</span>;
}

export function PageHeader({ title, right }: { title: string; right?: ReactNode }): ReactNode {
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between bg-bg/95 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 backdrop-blur">
      <h1 className="text-2xl font-bold">{title}</h1>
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
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }): ReactNode {
  return <p className="py-6 text-center text-muted">{children}</p>;
}
