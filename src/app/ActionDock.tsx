import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useNextWorkout } from '../features/workouts/useNextWorkout';

/** Routes where the dock gets in the way (live logging has its own controls). */
export function dockHidden(pathname: string): boolean {
  return pathname.startsWith('/session/');
}

/** Floating quick-log bar, always under the thumb. Replaces the bottom tabs. */
export function ActionDock(): ReactNode {
  const { pathname } = useLocation();
  const { open } = useNextWorkout();
  if (dockHidden(pathname)) return null;
  const items = [
    { to: '/food/add', label: 'Food' },
    { to: '/body', label: 'Weight' },
    { to: '/cardio', label: 'Cardio' },
  ];
  return (
    <nav aria-label="Quick log" className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
      <div className="flex gap-1.5 rounded-[20px] border border-line bg-surface/90 p-1.5 shadow-xl shadow-black/50 backdrop-blur-md">
        <Link
          to={open ? `/session/${open.id}` : '/train'}
          className="flex min-h-12 flex-[1.5] items-center justify-center gap-1.5 rounded-[14px] bg-accent text-[15px] font-semibold text-accent-ink active:bg-accent-strong"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          {open ? 'Resume' : 'Workout'}
        </Link>
        {items.map((i) => (
          <Link
            key={i.to}
            to={i.to}
            aria-current={pathname === i.to ? 'page' : undefined}
            className={`flex min-h-12 flex-1 items-center justify-center rounded-[14px] text-[13px] font-semibold ${pathname === i.to ? 'bg-line text-accent' : 'bg-surface-2 active:bg-line'}`}
          >
            {i.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
