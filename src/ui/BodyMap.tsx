import type { ReactNode } from 'react';
import type { Heat } from '../domain/heatmap';
import { MUSCLE_LABELS, type Muscle } from '../domain/muscles';

type View = 'front' | 'back';

/**
 * Muscle shapes for the left half of each figure (x < 50) in a 100 × 200 box.
 * The right half is mirrored. Paths use absolute M/L/Q/Z only, so mirroring
 * is a matter of flipping every x.
 */
const SHAPES: Record<View, { muscle: Muscle; d: string; center?: boolean }[]> = {
  front: [
    { muscle: 'upper-back', d: 'M45.5 29 Q41 33.5 35 36.5 L45.5 37 Z' },
    { muscle: 'side-delts', d: 'M33.5 37.5 Q25.5 38.5 24.5 47 L25.5 55 L29 50.5 Q29 43 33.5 37.5 Z' },
    { muscle: 'front-delts', d: 'M35 38.5 Q30.5 42 30.5 50 L32.5 55 Q35 47 37.5 41 Z' },
    { muscle: 'chest', d: 'M38.5 40 Q44 38.5 49.2 39.5 L49.2 55.5 Q43 58.5 36.5 55 Q34.5 49 38.5 40 Z' },
    { muscle: 'biceps', d: 'M26 58 Q24 66 25 74 L30.5 74 Q33 66 32 57.5 Z' },
    { muscle: 'forearms', d: 'M25 77 Q21.5 88 22 100 L26.5 100 Q30.5 89 30.5 77 Z' },
    { muscle: 'abs', d: 'M43.5 59.5 L49.2 59.5 L49.2 68.5 L43.5 68.5 Z' },
    { muscle: 'abs', d: 'M43.5 70.5 L49.2 70.5 L49.2 79.5 L43.5 79.5 Z' },
    { muscle: 'abs', d: 'M43.5 81.5 L49.2 81.5 L49.2 92 Q45 93 43.5 90 Z' },
    { muscle: 'obliques', d: 'M37 59 L41.8 60.5 L41.8 91 Q38.5 90 37 85 Q35.8 72 37 59 Z' },
    { muscle: 'quads', d: 'M37 100 Q42 102.5 45.5 106 Q47.5 121 46.5 140 Q44.5 148 40.5 149.5 Q36 146 35 134 Q33.5 115 37 100 Z' },
    { muscle: 'adductors', d: 'M47 104.5 L49.2 104.5 L49.2 127 Q47.6 119 46.6 110 Z' },
    { muscle: 'calves', d: 'M37 158 Q41 155.5 45 158 Q46 172 43.8 188 L40 188 Q36 172 37 158 Z' },
  ],
  back: [
    { muscle: 'upper-back', d: 'M49.2 28 L45.5 29 Q40.5 34 34 37 L40 42 L44 55.5 L49.2 61 Z' },
    { muscle: 'side-delts', d: 'M33.5 37.5 Q25.5 38.5 24.5 47 L25.5 55 L29 50.5 Q29 43 33.5 37.5 Z' },
    { muscle: 'rear-delts', d: 'M34.5 38.5 Q30.5 41.5 30.5 49 L34.5 50 Q36 45 39 42 Z' },
    { muscle: 'lats', d: 'M39.5 44.5 L43.5 57.5 L49.2 63.5 L49.2 70 Q44.5 79 41.5 89 Q37.5 83 35.5 70 Q34.5 57 36 49.5 Z' },
    { muscle: 'triceps', d: 'M26 58 Q24 66 25 74 L30.5 74 Q33 66 32 57.5 Z' },
    { muscle: 'forearms', d: 'M25 77 Q21.5 88 22 100 L26.5 100 Q30.5 89 30.5 77 Z' },
    { muscle: 'lower-back', d: 'M43 90 Q46 80.5 49.2 73.5 L49.2 101 L42.5 99 Z' },
    { muscle: 'abductors', d: 'M35.5 99 L39.5 100.5 Q36.5 106 36.8 114 Q34.5 110 34.5 104 Z' },
    { muscle: 'glutes', d: 'M40.5 101 L49.2 103 L49.2 120 Q44 123.5 38.5 120 Q36.5 110 40.5 101 Z' },
    { muscle: 'hamstrings', d: 'M36.5 124 Q42 126.5 48.6 124.5 L47.5 146 Q44 152 40.5 150 Q35.5 140 36.5 124 Z' },
    { muscle: 'calves', d: 'M37 156 Q41 152 45.5 156 Q46.8 170 44 186 L40 186 Q35.5 172 37 156 Z' },
  ],
};

/** Outline of the left half, top centre → round the outside → up the inside leg to the crotch. */
const OUTLINE = [
  [50, 26], [45, 27], [45, 32], [36, 34.5], [28.5, 36.5], [23.5, 41], [22.5, 50], [22.5, 58], [21.5, 76], [19.5, 90], [19.5, 102],
  [22, 106], [27.5, 104], [32, 82], [33.5, 66], [35, 92], [33.5, 104], [32.5, 132], [34.5, 152], [34.5, 172], [37.5, 190],
  [37, 196], [45, 196], [46.5, 186], [47.5, 156], [49.2, 132], [50, 108],
] as const;

const mirrorPath = (d: string): string => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_m, x: string, y: string) => `${Math.round((100 - Number(x)) * 100) / 100} ${y}`);

const outlinePath = (() => {
  const right = [...OUTLINE].reverse().map(([x, y]) => [100 - x, y] as const);
  const pts = [...OUTLINE, ...right];
  return `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')} Z`;
})();

function fillFor(heat: Heat | undefined): { cls: string; opacity: number } {
  switch (heat?.status) {
    case 'in-range':
      return { cls: 'fill-accent', opacity: 0.95 };
    case 'above':
      return { cls: 'fill-danger', opacity: 0.9 };
    case 'below':
      return { cls: 'fill-warn', opacity: 0.3 + 0.6 * heat.level };
    case 'none':
      return { cls: 'fill-warn', opacity: 0.16 };
    default:
      return { cls: 'fill-line', opacity: 1 };
  }
}

function Figure({ view, heat, selected, onSelect }: { view: View; heat: Partial<Record<Muscle, Heat>>; selected?: Muscle; onSelect: (m: Muscle) => void }): ReactNode {
  return (
    <figure className="flex-1">
      <svg viewBox="12 6 76 194" className="mx-auto block h-auto w-full max-w-[170px]" role="group" aria-label={`${view === 'front' ? 'Front' : 'Back'} view`}>
        <circle cx="50" cy="16" r="9.5" className="fill-surface-2" />
        <path d={outlinePath} className="fill-surface-2 stroke-surface-2" strokeWidth="2" strokeLinejoin="round" />
        {SHAPES[view].flatMap(({ muscle, d }, i) => {
          const f = fillFor(heat[muscle]);
          const isSel = selected === muscle;
          const common = {
            className: `${f.cls} cursor-pointer transition-[fill-opacity] ${isSel ? 'stroke-ink' : 'stroke-bg'}`,
            fillOpacity: f.opacity,
            strokeWidth: isSel ? 1.1 : 0.9,
            strokeLinejoin: 'round' as const,
            onClick: () => onSelect(muscle),
          };
          return [
            <path key={`${i}l`} d={d} {...common}>
              <title>{MUSCLE_LABELS[muscle]}</title>
            </path>,
            <path key={`${i}r`} d={mirrorPath(d)} {...common} aria-hidden />,
          ];
        })}
      </svg>
      <figcaption className="eyebrow mt-1 text-center">{view}</figcaption>
    </figure>
  );
}

/** Front and back body diagram, each muscle coloured by its weekly sets against target. Tap a muscle to select it. */
export function BodyMap({ heat, selected, onSelect }: { heat: Partial<Record<Muscle, Heat>>; selected?: Muscle; onSelect: (m: Muscle) => void }): ReactNode {
  return (
    <div className="flex gap-2">
      <Figure view="front" heat={heat} {...(selected && { selected })} onSelect={onSelect} />
      <Figure view="back" heat={heat} {...(selected && { selected })} onSelect={onSelect} />
    </div>
  );
}

export function HeatLegend(): ReactNode {
  const items = [
    ['bg-warn/25', 'Under'],
    ['bg-warn', 'Nearly'],
    ['bg-accent', 'On target'],
    ['bg-danger', 'Over'],
  ] as const;
  return (
    <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-muted">
      {items.map(([c, l]) => (
        <li key={l} className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${c}`} aria-hidden />
          {l}
        </li>
      ))}
    </ul>
  );
}
