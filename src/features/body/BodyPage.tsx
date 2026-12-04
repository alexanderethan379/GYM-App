import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { useCoachConfig } from '../../app/hooks';
import { db } from '../../db/db';
import { addWeighIn, alive, deleteWeighIn } from '../../db/repo';
import { trendSeries, weeklyRate } from '../../domain/bodyweight';
import { formatDate, formatNumber, formatShortDay, formatSigned, formatTime, toLocalInputValue } from '../../lib/format';
import { Badge, Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';

export function BodyPage(): ReactNode {
  const config = useCoachConfig();
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);
  const [kg, setKg] = useState('');
  const [at, setAt] = useState(() => toLocalInputValue(new Date()));
  const [showAll, setShowAll] = useState(false);

  if (!weighIns) return <Empty>Loading…</Empty>;

  const series = trendSeries(weighIns, config.body.trendWindowDays);
  const rate = weeklyRate(weighIns, config.body.trendWindowDays);
  const latest = series.at(-1);
  const targetKg = latest ? (latest.trend * config.body.targetGainPctPerWeek) / 100 : undefined;
  const band = config.body.gainBandPctPerWeek;
  const lowConfidence = !rate || rate.weighInsUsed < config.body.minWeighInsForRate;
  const status = rate
    ? rate.pctPerWeek < band.min
      ? { text: 'Below target', tone: 'warn' as const }
      : rate.pctPerWeek > band.max
        ? { text: 'Above target', tone: 'warn' as const }
        : { text: 'On target', tone: 'accent' as const }
    : undefined;
  const value = Number(kg.replace(',', '.'));
  const chart = series.slice(-42).map((p) => ({ day: formatShortDay(p.date), raw: p.raw, trend: Math.round(p.trend * 100) / 100 }));

  return (
    <div className="pb-24">
      <PageHeader title="Body" />
      <div className="space-y-4 px-4">
        <Card>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!(value > 30 && value < 250)) return;
              void addWeighIn(value, new Date(at)).then(() => {
                setKg('');
                setAt(toLocalInputValue(new Date()));
              });
            }}
          >
            <div className="grid grid-cols-5 gap-2">
              <label className="col-span-2">
                <Label>Morning weight (kg)</Label>
                <Input inputMode="decimal" placeholder={latest ? formatNumber(latest.trend) : '72.5'} value={kg} onChange={(e) => setKg(e.target.value)} />
              </label>
              <label className="col-span-3">
                <Label>When</Label>
                <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
              </label>
            </div>
            <Button type="submit" variant="primary" className="w-full" disabled={!(value > 30 && value < 250)}>
              Save weigh-in
            </Button>
          </form>
        </Card>

        <div className="grid grid-cols-2 gap-2">
          <Card className="p-3">
            <p className="text-xs text-muted">7-day trend</p>
            <p className="text-2xl font-bold">{latest ? `${formatNumber(latest.trend, 2)} kg` : '–'}</p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-muted">Weekly change</p>
            <p className="text-2xl font-bold">{rate ? formatSigned(rate.kgPerWeek, 2, ' kg') : '–'}</p>
            {rate && <p className="text-xs text-muted">{formatSigned(rate.pctPerWeek, 2, '%')} per week</p>}
          </Card>
        </div>
        {rate && targetKg !== undefined && (
          <Card className="p-3 text-sm">
            <div className="flex items-center justify-between">
              <span>
                Target: +{formatNumber(targetKg, 2)} kg/week ({band.min}–{band.max}% band)
              </span>
              {status && <Badge tone={status.tone}>{status.text}</Badge>}
            </div>
            {lowConfidence && <p className="mt-1 text-warn">Low confidence: fewer than {config.body.minWeighInsForRate} weigh-ins in the last 2 weeks.</p>}
          </Card>
        )}
        {!rate && weighIns.length > 0 && <p className="text-sm text-muted">The weekly rate appears after 8 days of weigh-ins.</p>}

        {chart.length > 1 && (
          <Card>
            <p className="mb-2 text-sm text-muted">Dots = daily weigh-ins, line = 7-day average</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chart} margin={{ left: -20, right: 8, top: 4, bottom: 0 }}>
                  <CartesianGrid stroke="#263142" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: '#8b98aa', fontSize: 11 }} interval="preserveStartEnd" />
                  <YAxis domain={['dataMin - 0.5', 'dataMax + 0.5']} tick={{ fill: '#8b98aa', fontSize: 11 }} tickFormatter={(v: number) => v.toFixed(1)} />
                  <Tooltip contentStyle={{ background: '#1a2230', border: '1px solid #263142', borderRadius: 8 }} />
                  <Scatter dataKey="raw" fill="#8b98aa" />
                  <Line type="monotone" dataKey="trend" stroke="#34d399" strokeWidth={2.5} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        <nav className="grid grid-cols-3 gap-2" aria-label="Body shortcuts">
          {[
            ['/body/measurements', 'Measurements & photos'],
            ['/progress', 'Charts'],
            ['/review', 'Weekly review'],
          ].map(([to, label]) => (
            <Link key={to} to={to!} className="flex min-h-14 items-center justify-center rounded-xl border border-line bg-surface px-2 text-center text-sm font-medium active:bg-surface-2">
              {label}
            </Link>
          ))}
        </nav>

        <section>
          <h2 className="mb-2 text-lg font-semibold">Weigh-ins</h2>
          {weighIns.length === 0 && <Empty>No weigh-ins yet.</Empty>}
          <ul className="space-y-1">
            {[...weighIns]
              .reverse()
              .slice(0, showAll ? undefined : 10)
              .map((w) => (
                <li key={w.id} className="flex min-h-12 items-center justify-between rounded-xl border border-line bg-surface px-4">
                  <span>
                    {formatDate(w.at)} <span className="text-muted">{formatTime(w.at)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <strong>{formatNumber(w.kg, 2)} kg</strong>
                    <button type="button" aria-label="Delete weigh-in" className="min-h-11 min-w-11 text-muted" onClick={() => void deleteWeighIn(w.id)}>
                      ✕
                    </button>
                  </span>
                </li>
              ))}
          </ul>
          {weighIns.length > 10 && (
            <Button variant="ghost" className="w-full" onClick={() => setShowAll((s) => !s)}>
              {showAll ? 'Show fewer' : `Show all ${weighIns.length}`}
            </Button>
          )}
        </section>
      </div>
    </div>
  );
}
