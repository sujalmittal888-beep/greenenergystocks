import { ArrowDownUp, FileDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EChart, axis, base } from '@/components/charts/EChart';
import { MatrixHeatmap } from '@/components/charts/MatrixHeatmap';
import { Badge, Btn, Note, PageHead, Panel, Seg } from '@/components/ui';
import { LOW_N, VAR, VARS, YEAR_MAX, YEAR_MIN, type VarKey } from '@/data/constants';
import { exportRows } from '@/data/loader';
import type { Row } from '@/data/schema';
import { makeTransform, tickFmt, type Transform } from '@/lib/outlier';
import { coverage, fmt, mulberry32, quantile } from '@/lib/stats';
import { useColors, usePanel, useRows, type Colors } from '@/state/hooks';
import { useApp } from '@/state/store';

const ALL_KEYS = VARS.map((v) => v.key);

function Cell({ rows, k, t, lo, hi, hover, setHover, c, color }: { rows: Row[]; k: VarKey; t: Transform; lo: number; hi: number; hover: number | null; setHover: (y: number | null) => void; c: Colors; color: string }) {
  const W = 150, H = 58, x = (y: number) => 4 + ((y - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * (W - 8), y = (v: number) => H - 5 - ((t.f(v) - lo) / (hi - lo || 1)) * (H - 10);
  let d = '', pen = false;
  for (const r of rows) { const v = r.v[k]; if (v === null) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${x(r.year).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }
  const hv = hover === null ? undefined : rows.find((r) => r.year === hover), n = rows.filter((r) => r.v[k] !== null).length;
  return (
    <svg width={W} height={H} className="shrink-0 rounded-md border border-line/10" role="img" aria-label={`${VAR[k].label}, ${rows[0]?.country}: ${n} of ${rows.length} years`}
      onMouseMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHover(Math.round(YEAR_MIN + ((e.clientX - b.left - 4) / (W - 8)) * (YEAR_MAX - YEAR_MIN))); }} onMouseLeave={() => setHover(null)}>
      {lo < 0 && hi > 0 && <line x1={0} x2={W} y1={y(t.inv(0))} y2={y(t.inv(0))} stroke={c.line} />}
      {n === 0 ? <text x={W / 2} y={H / 2 + 4} textAnchor="middle" fontSize={10.5} fill={c.mute}>no data</text> : <path d={d} fill="none" stroke={color} strokeWidth={1.6} />}
      {rows.filter((r) => r.v[k] !== null).length === 1 && rows.map((r) => r.v[k] !== null && <circle key={r.year} cx={x(r.year)} cy={y(r.v[k]!)} r={2} fill={color} />)}
      {hv && hover !== null && <>
        <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke={c.mute} strokeDasharray="2 2" />
        {hv.v[k] !== null && <circle cx={x(hover)} cy={y(hv.v[k]!)} r={2.6} fill={color} />}
        <text x={x(hover) > W / 2 ? x(hover) - 4 : x(hover) + 4} y={11} textAnchor={x(hover) > W / 2 ? 'end' : 'start'} fontSize={10} fill={c.ink} className="mono">{hover}: {hv.v[k] === null ? 'missing' : fmt(hv.v[k], 2)}</text>
      </>}
    </svg>
  );
}

export default function Explorer() {
  const panel = usePanel(), rows = useRows(), c = useColors(), s = useApp();
  const [group, setGroup] = useState<'energy' | 'macro' | 'all'>('energy'), [hover, setHover] = useState<number | null>(null);
  const [q, setQ] = useState(''), [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: 'Country', dir: 1 }), [dv, setDv] = useState<VarKey>('solar');
  const countries = s.country === 'All' ? panel.countries : [s.country];
  const cov = useMemo(() => coverage(panel.rows, panel.countries, ALL_KEYS), [panel]);
  const keys = ALL_KEYS.filter((k) => (group === 'all' ? true : group === 'energy' ? VAR[k].family !== 'macro' : VAR[k].family === 'macro'));

  const table = useMemo(() => {
    const f = rows.filter((r) => !q || `${r.country} ${r.year}`.toLowerCase().includes(q.toLowerCase()));
    const get = (r: Row) => (sort.k === 'Country' ? r.country : sort.k === 'Year' ? r.year : r.v[sort.k as VarKey]);
    return [...f].sort((a, b) => { const x = get(a), y = get(b); if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : x > y ? 1 : a.year - b.year) * sort.dir; });
  }, [rows, q, sort]);
  const sheet = () => table.map((r) => ({ Country: r.country, Year: r.year, ...Object.fromEntries(VARS.map((v) => [v.col, r.v[v.key]])) }));

  const dist = useMemo(() => {
    const vals = rows.map((r) => r.v[dv]).filter((v): v is number => v !== null), t = makeTransform(s.outlier, vals, !!VAR[dv].heavy), rng = mulberry32(5);
    const box = countries.map((cn) => { const v = rows.filter((r) => r.country === cn && r.v[dv] !== null).map((r) => t.f(r.v[dv]!)); return v.length ? [Math.min(...v), quantile(v, 0.25), quantile(v, 0.5), quantile(v, 0.75), Math.max(...v)] : []; });
    const pts = countries.flatMap((cn, i) => rows.filter((r) => r.country === cn && r.v[dv] !== null).map((r) => ({ value: [i + (rng() - 0.5) * 0.5, t.f(r.v[dv]!)], raw: r.v[dv]!, year: r.year, country: cn, itemStyle: { color: c.country(cn) } })));
    return {
      t, n: vals.length,
      option: {
        ...base(c), legend: { show: false },
        tooltip: { ...base(c).tooltip, trigger: 'item', formatter: (p: { data: { country: string; year: number; raw: number }; seriesType: string; name: string }) => p.seriesType === 'scatter' ? `${p.data.country} ${p.data.year}<br/><b>${fmt(p.data.raw, 3)}</b> ${VAR[dv].unit}` : `${p.name}: quartile box (n in panel footer)` },
        xAxis: [{ type: 'category', data: countries, ...axis(c, ''), splitLine: { show: false } }, { type: 'value', min: -0.5, max: countries.length - 0.5, show: false }],
        yAxis: { type: 'value', scale: true, ...axis(c, `${VAR[dv].label} (${VAR[dv].unit})${t.active ? ' · ' + (s.outlier === 'symlog' ? 'symlog' : 'clipped') : ''}`, { nameGap: 44, axisLabel: { color: c.mute, fontSize: 11, formatter: tickFmt(t) } }) },
        series: [
          { type: 'boxplot', data: box, itemStyle: { color: 'transparent', borderColor: c.mute }, boxWidth: ['30%', '55%'], silent: true },
          { type: 'scatter', xAxisIndex: 1, data: pts, symbolSize: 7, itemStyle: { opacity: 0.85 } },
        ],
      },
    };
  }, [rows, dv, s.outlier, c, countries]);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Data Explorer">Look at the gaps before trusting any result. Missing values stay missing — they are never replaced by zeros — and every correlation downstream uses pairwise-complete observations.</PageHead>
      <Panel id="coverage" title="Data quality · coverage heatmap" subtitle={`Cells = number of non-missing years (0–${panel.years.length}) per country × variable. ⚠ corner = fewer than ${LOW_N} years. Year 2000 has no growth rates by construction (growth needs a prior year).`}>
        <MatrixHeatmap name="coverage" label="Coverage heatmap: non-missing years per country and variable" rows={panel.countries} cols={ALL_KEYS.map((k) => VAR[k].short)} left={96}
          value={(i, j) => cov[i][j]} fill={(v) => (v === 0 ? 'transparent' : c.seq(v / panel.years.length))} text={(v) => String(v)} mark={(i, j) => cov[i][j] > 0 && cov[i][j] < LOW_N}
          tip={(i, j) => `${panel.countries[i]} · ${VAR[ALL_KEYS[j]].label}: ${cov[i][j]} of ${panel.years.length} years${cov[i][j] === 0 ? ' — no data at all' : cov[i][j] < LOW_N ? ' — low coverage' : ''}${VAR[ALL_KEYS[j]].note ? `\n${VAR[ALL_KEYS[j]].note}` : ''}`} />
      </Panel>

      <Panel title="Small multiples · country × variable" subtitle="Hover any cell: the year crosshair is synced across all cells. Each row shares one y-scale across countries (the exchange-rate level is scaled per country — it is not comparable across currencies)."
        right={<Seg value={group} onChange={setGroup} options={[{ value: 'energy', label: 'Energy growth' }, { value: 'macro', label: 'Macro-financial' }, { value: 'all', label: 'All' }]} />}>
        <div className="overflow-x-auto pb-1">
          <div className="inline-grid gap-1.5" style={{ gridTemplateColumns: `120px repeat(${countries.length}, 150px)` }}>
            <div />
            {countries.map((cn) => <div key={cn} className="text-center text-xs font-semibold" style={{ color: c.country(cn) }}>{cn}</div>)}
            {keys.map((k) => {
              const vals = rows.map((r) => r.v[k]).filter((v): v is number => v !== null), t = makeTransform(s.outlier, vals, !!VAR[k].heavy);
              const range = (v: number[]) => (v.length ? [Math.min(...v.map(t.f)), Math.max(...v.map(t.f))] : [0, 1]);
              return [
                <div key={k} className="flex flex-col justify-center pr-1 text-[11.5px] leading-tight"><span className="font-medium" style={{ color: c.v(k) }}>{VAR[k].short}</span><span className="text-[10px] text-mute">{VAR[k].unit}{t.active ? ` · ${s.outlier === 'symlog' ? 'symlog' : 'clipped'}` : ''}</span></div>,
                ...countries.map((cn) => {
                  const cr = rows.filter((r) => r.country === cn), [lo, hi] = k === 'fx' ? range(cr.map((r) => r.v[k]).filter((v): v is number => v !== null)) : range(vals);
                  return <Cell key={k + cn} rows={cr} k={k} t={t} lo={lo} hi={hi} hover={hover} setHover={setHover} c={c} color={c.v(k)} />;
                }),
              ];
            })}
          </div>
        </div>
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Distribution by country" subtitle={`Every dot is one country-year (jittered); boxes show quartiles. ${dist.t.note ? `Axis: ${dist.t.note}.` : ''} Tooltips always show the raw value.`}
          right={<select aria-label="Variable" value={dv} onChange={(e) => setDv(e.target.value as VarKey)}>{ALL_KEYS.filter((k) => k !== 'fx').map((k) => <option key={k} value={k}>{VAR[k].label}</option>)}</select>}>
          <EChart option={dist.option as never} height={360} name={`distribution-${dv}`} />
          <div className="mt-1 flex flex-wrap gap-1.5">{countries.map((cn) => { const n = rows.filter((r) => r.country === cn && r.v[dv] !== null).length; return <Badge key={cn} tone={n < LOW_N ? 'warn' : 'mute'}>{cn}: n = {n}</Badge>; })}</div>
        </Panel>
        <Panel title={`Raw panel · ${table.length} rows`} subtitle="Click a header to sort; search by country or year. Exports respect the current filters."
          right={<>
            <input type="search" placeholder="Search…" aria-label="Search rows" value={q} onChange={(e) => setQ(e.target.value)} className="w-28" />
            <Btn onClick={() => exportRows(sheet(), 'gegg-panel', 'csv')} title="Export CSV"><FileDown size={13} /> CSV</Btn>
            <Btn onClick={() => exportRows(sheet(), 'gegg-panel', 'xlsx')} title="Export XLSX"><FileDown size={13} /> XLSX</Btn>
          </>}>
          <div className="max-h-[420px] overflow-auto">
            <table className="data">
              <thead className="sticky top-0 bg-bg2"><tr>{['Country', 'Year', ...ALL_KEYS].map((k) => (
                <th key={k}><button className="inline-flex items-center gap-1" onClick={() => setSort({ k, dir: sort.k === k ? (-sort.dir as 1 | -1) : 1 })} title={VAR[k as VarKey]?.label ?? k}>{VAR[k as VarKey]?.short ?? k}{sort.k === k && <ArrowDownUp size={10} />}</button></th>))}</tr></thead>
              <tbody>{table.map((r) => <tr key={r.country + r.year}><td>{r.country}</td><td>{r.year}</td>{ALL_KEYS.map((k) => <td key={k} className={r.v[k] === null ? 'text-mute' : ''}>{r.v[k] === null ? '·' : fmt(r.v[k], Math.abs(r.v[k]!) >= 1000 ? 0 : 2)}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <div className="mt-2"><Note>“·” marks a missing value. Units — {VARS.map((v) => `${v.short}: ${v.unit}`).join('; ')}.</Note></div>
        </Panel>
      </div>
    </div>
  );
}
