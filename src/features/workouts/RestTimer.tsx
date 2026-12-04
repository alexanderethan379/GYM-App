import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatDuration } from '../../lib/format';

interface RestTimerApi {
  start: (seconds: number) => void;
  stop: () => void;
  add: (seconds: number) => void;
  remaining: number | null;
  total: number;
}

const RestTimerContext = createContext<RestTimerApi | null>(null);

export function useRestTimer(): RestTimerApi {
  const ctx = useContext(RestTimerContext);
  if (!ctx) throw new Error('useRestTimer must be used inside RestTimerProvider');
  return ctx;
}

/** Vibrates (Android) and beeps (all devices, while the app is open) when rest is over. */
function alertRestOver(): void {
  try {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
  } catch {
    /* not supported */
  }
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [0, 0.25, 0.5].forEach((t) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.2, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.2);
    });
  } catch {
    /* audio blocked */
  }
}

export function RestTimerProvider({ children }: { children: ReactNode }): ReactNode {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);

  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [endsAt]);

  const remaining = endsAt === null ? null : Math.max(0, (endsAt - now) / 1000);

  useEffect(() => {
    if (remaining === 0 && !fired.current) {
      fired.current = true;
      alertRestOver();
    }
  }, [remaining]);

  const start = useCallback((seconds: number) => {
    fired.current = false;
    setTotal(seconds);
    setNow(Date.now());
    setEndsAt(Date.now() + seconds * 1000);
  }, []);
  const stop = useCallback(() => setEndsAt(null), []);
  const add = useCallback((seconds: number) => {
    fired.current = false;
    setTotal((t) => t + seconds);
    setEndsAt((e) => (e === null ? e : Math.max(Date.now(), e) + seconds * 1000));
  }, []);

  const api = useMemo(() => ({ start, stop, add, remaining, total }), [start, stop, add, remaining, total]);
  return <RestTimerContext.Provider value={api}>{children}</RestTimerContext.Provider>;
}

export function RestTimerBar(): ReactNode {
  const { remaining, total, stop, add } = useRestTimer();
  if (remaining === null) return null;
  const done = remaining === 0;
  const pct = total > 0 ? (1 - remaining / total) * 100 : 100;
  return (
    <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 mx-auto max-w-lg px-3">
      <div
        className={`relative overflow-hidden rounded-2xl border ${done ? 'border-accent bg-accent/20' : 'border-line bg-surface-2'} shadow-lg`}
      >
        <div className="absolute inset-y-0 left-0 bg-accent/15" style={{ width: `${pct}%` }} />
        <div className="relative flex items-center gap-2 p-2 pl-4">
          <span className="text-sm text-muted">{done ? 'Rest over' : 'Rest'}</span>
          <span className="flex-1 text-2xl font-bold tabular-nums">{formatDuration(remaining)}</span>
          <button type="button" className="min-h-11 rounded-lg px-3 text-sm active:bg-line" onClick={() => add(-15)}>
            −15
          </button>
          <button type="button" className="min-h-11 rounded-lg px-3 text-sm active:bg-line" onClick={() => add(30)}>
            +30
          </button>
          <button type="button" className="min-h-11 rounded-lg px-3 text-sm text-accent active:bg-line" onClick={stop}>
            {done ? 'Close' : 'Skip'}
          </button>
        </div>
      </div>
    </div>
  );
}
