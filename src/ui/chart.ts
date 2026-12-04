/** Shared Recharts styling for the dark theme. */
export const CHART = {
  grid: '#263142',
  tick: { fill: '#8b98aa', fontSize: 11 },
  tooltip: { contentStyle: { background: '#1a2230', border: '1px solid #263142', borderRadius: 8 }, labelStyle: { color: '#e6edf5' } },
  accent: '#34d399',
  muted: '#8b98aa',
  sky: '#38bdf8',
  amber: '#fbbf24',
  violet: '#a78bfa',
  rose: '#fb7185',
  margin: { left: -20, right: 8, top: 4, bottom: 0 },
} as const;
