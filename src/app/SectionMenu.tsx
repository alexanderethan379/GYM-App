import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Chevron } from '../ui/kit';
import { SectionMenuContext, type SectionMenuApi } from '../ui/sectionMenuContext';

interface MenuLink {
  to: string;
  label: string;
}

interface MenuGroup {
  label: string;
  dot: string;
  links: MenuLink[];
}

/** The grouped sections that replace the old bottom tabs. */
export const MENU_GROUPS: readonly MenuGroup[] = [
  {
    label: 'Workout',
    dot: 'bg-accent',
    links: [
      { to: '/train', label: 'Train' },
      { to: '/programme', label: 'Programme' },
      { to: '/exercises', label: 'Exercises' },
      { to: '/volume', label: 'Muscle map' },
      { to: '/blocks', label: 'Blocks' },
      { to: '/plates', label: 'Plates' },
    ],
  },
  {
    label: 'Progress',
    dot: 'bg-accent-soft',
    links: [
      { to: '/progression', label: 'Progression' },
      { to: '/prs', label: 'PRs' },
      { to: '/progress', label: 'Charts' },
    ],
  },
  {
    label: 'Cardio',
    dot: 'bg-info',
    links: [{ to: '/cardio', label: 'This week & log' }],
  },
  {
    label: 'Nutrition',
    dot: 'bg-warn',
    links: [
      { to: '/food', label: 'Food diary' },
      { to: '/food/add', label: 'Add or scan' },
      { to: '/food/meals', label: 'Saved meals' },
    ],
  },
  {
    label: 'Body',
    dot: 'bg-ink',
    links: [
      { to: '/body', label: 'Weight' },
      { to: '/body/measurements', label: 'Measurements' },
      { to: '/body/photos', label: 'Photos' },
    ],
  },
  {
    label: 'Review',
    dot: 'bg-[#b794f6]',
    links: [
      { to: '/review', label: 'Weekly review' },
      { to: '/settings/coach', label: 'Coach settings' },
    ],
  },
];

function isActive(pathname: string, to: string): boolean {
  return pathname === to;
}

export function SectionMenuProvider({ children }: { children: ReactNode }): ReactNode {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const api = useMemo<SectionMenuApi>(() => ({ open: () => setOpen(true) }), []);

  return (
    <SectionMenuContext.Provider value={api}>
      {children}
      {open && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Sections">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <nav
            aria-label="Sections"
            className="relative mx-auto mt-[max(env(safe-area-inset-top),12px)] max-h-[calc(100vh-24px)] w-[calc(100%-24px)] max-w-md overflow-y-auto rounded-3xl border border-line bg-surface p-4 shadow-2xl shadow-black/60"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-baseline gap-4">
                <Link to="/" className={`flex min-h-11 items-center gap-1.5 font-display text-2xl font-bold ${pathname === '/' ? 'text-accent' : ''}`}>
                  Overview
                </Link>
                <Link to="/glance" className={`flex min-h-11 items-center font-display text-lg font-semibold ${pathname === '/glance' ? 'text-accent' : 'text-muted'}`}>
                  Glance
                </Link>
              </div>
              <button type="button" aria-label="Close menu" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted active:bg-surface-2" onClick={() => setOpen(false)}>
                <Chevron dir="up" />
              </button>
            </div>
            <div className="space-y-4">
              {MENU_GROUPS.map((g) => (
                <section key={g.label}>
                  <p className="eyebrow flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 rounded-full ${g.dot}`} aria-hidden />
                    {g.label}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {g.links.map((l) => {
                      const active = isActive(pathname, l.to);
                      return (
                        <li key={l.to}>
                          <Link
                            to={l.to}
                            aria-current={active ? 'page' : undefined}
                            className={`inline-flex min-h-11 items-center rounded-xl border px-3.5 text-sm font-medium ${active ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface-2 active:bg-line'}`}
                          >
                            {l.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
            <div className="mt-4 flex justify-end border-t border-line pt-2">
              <Link to="/settings" className="flex min-h-11 items-center text-sm text-muted">
                Settings
              </Link>
            </div>
          </nav>
        </div>
      )}
    </SectionMenuContext.Provider>
  );
}
