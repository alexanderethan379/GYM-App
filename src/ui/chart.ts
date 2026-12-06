/** Shared Recharts styling for the Graphite theme. */
export const CHART = {
  grid: '#2a302c',
  tick: { fill: '#8a938e', fontSize: 11, fontFamily: 'JetBrains Mono Variable, monospace' },
  tooltip: { contentStyle: { background: '#1d221f', border: '1px solid #2a302c', borderRadius: 10 }, labelStyle: { color: '#e9eeea' } },
  accent: '#c6f432',
  muted: '#8a938e',
  sky: '#5ab4f0',
  amber: '#f5a524',
  violet: '#b794f6',
  rose: '#fb7185',
  margin: { left: -20, right: 8, top: 4, bottom: 0 },
} as const;
