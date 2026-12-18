/**
 * Lead–Lag Lab: country-wise, two-way analysis of GEGG and four macro-financial indicators.
 *  - Which series moves first? (two-lag Granger test on ADF/KPSS-stationary series, both directions; lagged Kendall τ as a second check)
 *  - Does the other series help machine-learning models forecast later years? (walk-forward, 2016–2023)
 * Statistics and ML are computed by scripts/leadlag.py → public/results/leadlag.json.
 * The time-series chart is drawn live from the loaded workbook.
 */
import { useEffect, useMemo, useState } from 'react';
import { EChart, axis, base, type Opt } from '@/components/charts/EChart';
import { Badge, LowN, Note, PageHead, Panel, Seg, Stat, cn } from '@/components/ui';
import { type VarKey } from '@/data/constants';
import { fmt, mean, sd } from '@/lib/stats';
import { useColors, usePanel } from '@/state/hooks';

type Verdict = 'gegg_first' | 'ind_first' | 'both' | 'weak_gegg' | 'weak_ind' | 'same_year' | 'none' | 'insufficient';
interface StatRow {
  gegg: string; indicator: string; objective: string; country: string; verdict: Verdict; verdict_text: string;
  granger_gegg_to_ind_p: number | null; granger_ind_to_gegg_p: number | null; granger_gegg_to_ind_coef: number | null; granger_ind_to_gegg_coef: number | null;
  n_gegg_to_ind: number; n_ind_to_gegg: number; [k: string]: unknown;
}
interface MLRow { gegg: string; indicator: string; direction: 'gegg_to_ind' | 'ind_to_gegg'; country: string; median_gain_adv?: number | null; n_models_improved?: number; helps?: boolean; n_test?: number; [k: string]: unknown }
interface PredRow { country: string; year: number; actual: number; pred: number; model: string; features: 'own' | 'full'; indicator: string; direction: string }
interface StatRec { country: string; series: string; d: number; adf_p: number | null; kpss_p: number | null; n: number; status: string }
interface LL { stationarity: StatRec[]; meta: { source: string; rows: number; alpha: number; test_years: number[]; countries: string[]; ml_sources: string[]; models: string[]; advanced_models: string[] }; stats: StatRow[]; ml: MLRow[]; pred: PredRow[]; ml_verdict: { gegg: string; indicator: string; country: string; verdict: Verdict }[] }

const SOURCES: { key: VarKey; label: string }[] = [
  { key: 'all', label: 'All RE' }, { key: 'solar', label: 'Solar' }, { key: 'wind', label: 'Wind' }, { key: 'hydro', label: 'Hydro' }, { key: 'bio', label: 'Bio' }, { key: 'geo', label: 'Geo' },
];
const OBJ: { ro: string; ind: VarKey; name: string; short: string; how: string; extra?: boolean }[] = [
  { ro: 'RO1', ind: 'gdp', name: 'GDP growth', short: 'GDP growth', how: 'GDP growth, % per year' },
  { ro: 'RO2', ind: 'car', name: 'Capital adequacy', short: 'Capital adequacy', how: 'capital adequacy ratio, yearly change (pp)' },
  { ro: 'RO3', ind: 'bm', name: 'External finance', short: 'External finance', how: 'broad money to reserves, yearly change' },
  { ro: 'RO4', ind: 'npi', name: 'Foreign portfolio investment', short: 'Portfolio inv.', how: 'net portfolio investment' },
  { ro: 'RO3+', ind: 'fxchg', name: 'Exchange-rate change', short: 'FX change', how: 'exchange-rate change, % per year', extra: true },
];
const ROWS = ['India', 'Indonesia', 'Malaysia', 'Philippines', 'Thailand', 'Vietnam', 'Pooled'];
const pct = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(0)}%`);
const pv = (p: number | null | undefined) => (p === null || p === undefined ? '—' : p < 0.001 ? '< 0.001' : p.toFixed(3));

export default function LeadLag() {
  const panel = usePanel(), c = useColors();
  const [data, setData] = useState<LL | null>(null), [err, setErr] = useState<string | null>(null);
  const [src, setSrc] = useState<VarKey>('all'), [ind, setInd] = useState<VarKey>('car'), [country, setCountry] = useState('Thailand');
  const [dir, setDir] = useState<'gegg_to_ind' | 'ind_to_gegg'>('ind_to_gegg');
  useEffect(() => { fetch('./results/leadlag.json').then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then(setData).catch((e: Error) => setErr(e.message)); }, []);

  const GLYPH: Record<Verdict, { g: string; label: string; color: string; weak?: boolean }> = {
    gegg_first: { g: '→', label: 'GEGG moves first', color: c.transmit }, ind_first: { g: '←', label: 'Indicator moves first', color: c.receive },
    both: { g: '⇄', label: 'Two-way', color: '#A78BFA' }, weak_gegg: { g: '→', label: 'weak: GEGG first', color: c.transmit, weak: true },
    weak_ind: { g: '←', label: 'weak: indicator first', color: c.receive, weak: true }, same_year: { g: '=', label: 'same year only', color: c.ink, weak: true },
    none: { g: '·', label: 'no clear link', color: c.mute, weak: true }, insufficient: { g: 'n/a', label: 'too few years', color: c.mute, weak: true },
  };
  const stat = (s: string, i: string, k: string) => data?.stats.find((r) => r.gegg === s && r.indicator === i && r.country === k);
  const mlv = (s: string, i: string, k: string) => data?.ml_verdict.find((r) => r.gegg === s && r.indicator === i && r.country === k)?.verdict;
  const ml = (s: string, i: string, k: string, d: string) => data?.ml.find((r) => r.gegg === s && r.indicator === i && r.country === k && r.direction === d);
  const o = OBJ.find((x) => x.ind === ind)!, S = stat(src, ind, country), srcLabel = SOURCES.find((x) => x.key === src)!.label;
  const hasML = !!data?.meta.ml_sources.includes(src);

  /** Auto-generated one-liners per objective, from the computed verdicts. */
  const summary = useMemo(() => {
    if (!data) return [];
    return OBJ.filter((x) => !x.extra).map((x) => {
      const rs = ROWS.slice(0, 6).map((k) => stat(src, x.ind, k)!).filter(Boolean), tested = rs.filter((r) => r.verdict !== 'insufficient');
      const g = rs.filter((r) => r.verdict === 'gegg_first' || r.verdict === 'both').map((r) => r.country), h = rs.filter((r) => r.verdict === 'ind_first' || r.verdict === 'both').map((r) => r.country);
      const conf = ROWS.slice(0, 6).filter((k) => { const sr = stat(src, x.ind, k), v = mlv(src, x.ind, k); if (!sr || !v) return false; const sg = sr.verdict === 'gegg_first' || sr.verdict === 'both', sh = sr.verdict === 'ind_first' || sr.verdict === 'both'; return (sg && (v === 'gegg_first' || v === 'both')) || (sh && (v === 'ind_first' || v === 'both')); });
      return { ...x, tested: tested.length, g, h, conf };
    });
  }, [data, src]); // eslint-disable-line react-hooks/exhaustive-deps

  const chance = useMemo(() => {
    if (!data) return null;
    const rs = data.stats.filter((r) => r.gegg === src && r.country !== 'Pooled' && r.indicator !== 'fxchg');
    const ps = rs.flatMap((r) => [r.granger_gegg_to_ind_p, r.granger_ind_to_gegg_p]).filter((p): p is number => p !== null);
    return { tests: ps.length, hits: ps.filter((p) => p < data.meta.alpha).length, exp: ps.length * data.meta.alpha };
  }, [data, src]);

  // live: both series for the selected country, in standard-deviation units
  const seriesOpt = useMemo((): Opt => {
    const rows = panel.rows.filter((r) => r.country === country).sort((a, b) => a.year - b.year);
    const dOf = (k: VarKey) => data?.stationarity.find((r) => r.country === country && r.series === k)?.d ?? 0;
    const tf = (k: VarKey) => { let v: (number | null)[] = rows.map((r) => r.v[k]); for (let t = 0; t < dOf(k); t++) v = v.map((x, i) => (i && x !== null && v[i - 1] !== null && v[i - 1] !== undefined ? x - v[i - 1]! : null)); return v; };
    const z = (a: (number | null)[]) => { const f = a.filter((x): x is number => x !== null), m = mean(f), s = sd(f) || 1; return a.map((x) => (x === null ? null : +((x - m) / s).toFixed(3))); };
    const a = z(tf(src)), b = z(tf(ind)), years = rows.map((r) => String(r.year));
    return { ...base(c), legend: { ...base(c).legend, data: [`${srcLabel} growth`, o.name] },
      xAxis: { type: 'category', data: years, ...axis(c, 'Year'), splitLine: { show: false } },
      yAxis: { type: 'value', ...axis(c, 'Standardised (SD units)', { nameGap: 36 }) },
      series: [
        { name: `${srcLabel} growth`, type: 'line', data: a, connectNulls: false, symbolSize: 5, lineStyle: { width: 2.2, color: c.v(src) }, itemStyle: { color: c.v(src) } },
        { name: o.name, type: 'line', data: b, connectNulls: false, symbolSize: 5, symbol: 'rect', lineStyle: { width: 2.2, color: c.v(ind) }, itemStyle: { color: c.v(ind) } },
      ] };
  }, [panel, country, src, ind, c, srcLabel, o.name, data]);

  const lagOpt = useMemo((): Opt | null => {
    if (!S) return null;
    const ks = [-2, -1, 0, 1, 2], key = (k: number) => `tau_lag${k > 0 ? '+' : k === 0 ? '+' : ''}${k}`;
    const pts = ks.map((k) => ({ t: S[key(k)] as number | null, p: S[`${key(k)}_p`] as number | null, n: S[`${key(k)}_n`] as number }));
    const cats = ['Indicator\n2 yrs ahead', 'Indicator\n1 yr ahead', 'Same\nyear', 'GEGG\n1 yr ahead', 'GEGG\n2 yrs ahead'];
    return { ...base(c), legend: { show: false }, grid: { left: 52, right: 14, top: 22, bottom: 52 },
      tooltip: { ...base(c).tooltip, trigger: 'item', formatter: (q0: unknown) => { const q = q0 as { dataIndex: number }; const x = pts[q.dataIndex]!; return `${cats[q.dataIndex]!.replace('\n', ' ')}<br/>τ = <b>${fmt(x.t, 3)}</b> · p = ${pv(x.p)} · n = ${x.n}`; } },
      xAxis: { type: 'category', data: cats, ...axis(c, ''), axisLabel: { color: c.mute, fontSize: 10, interval: 0 }, splitLine: { show: false } },
      yAxis: { type: 'value', min: -1, max: 1, ...axis(c, 'Kendall τ', { nameGap: 34 }) },
      series: [{ type: 'bar', barWidth: '46%', data: pts.map((x, i) => ({ value: x.t, itemStyle: { color: i < 2 ? c.receive : i > 2 ? c.transmit : c.mute, opacity: x.p !== null && x.p < 0.1 ? 1 : 0.35, borderRadius: x.t !== null && x.t < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0] } })),
        label: { show: true, position: 'top', color: c.ink, fontSize: 11, formatter: (q: { dataIndex: number }) => { const x = pts[q.dataIndex]!; return x.t === null ? 'n/a' : `${x.t.toFixed(2)}${x.p !== null && x.p < 0.05 ? '**' : x.p !== null && x.p < 0.1 ? '*' : ''}`; } },
        markLine: { silent: true, symbol: 'none', data: [{ yAxis: 0 }], lineStyle: { color: c.mute, type: 'solid' }, label: { show: false } } }] };
  }, [S, c]);

  const mlOpt = useMemo((): Opt | null => {
    if (!data || !hasML) return null;
    const a = ml(src, ind, country, 'gegg_to_ind'), b = ml(src, ind, country, 'ind_to_gegg'), ms = data.meta.models;
    const val = (r: MLRow | undefined, m: string) => { const g = r?.[`${m}|gain`]; return typeof g === 'number' ? +(g * 100).toFixed(1) : null; };
    return { ...base(c), grid: { left: 52, right: 14, top: 34, bottom: 44 },
      tooltip: { ...base(c).tooltip, valueFormatter: (v: unknown) => (typeof v === 'number' ? `${v > 0 ? '+' : ''}${v}% lower error` : 'n/a') },
      xAxis: { type: 'category', data: ms.map((m) => m.replace(' (MLP)', '')), ...axis(c, ''), axisLabel: { color: c.mute, fontSize: 10, interval: 0 }, splitLine: { show: false } },
      yAxis: { type: 'value', ...axis(c, 'Error reduction (%)', { nameGap: 36 }) },
      series: [
        { name: `${srcLabel} → ${o.short}`, type: 'bar', data: ms.map((m) => val(a, m)), itemStyle: { color: c.transmit, borderRadius: 3 } },
        { name: `${o.short} → ${srcLabel}`, type: 'bar', data: ms.map((m) => val(b, m)), itemStyle: { color: c.receive, borderRadius: 3 } },
        { type: 'line', data: [], markLine: { silent: true, symbol: 'none', data: [{ yAxis: 0 }], lineStyle: { color: c.mute }, label: { show: false } } },
      ] };
  }, [data, src, ind, country, c, hasML, srcLabel, o.short]); // eslint-disable-line react-hooks/exhaustive-deps

  const predOpt = useMemo((): Opt | null => {
    if (!data || src !== 'all' || country === 'Pooled') return null;
    const P = data.pred.filter((p) => p.indicator === ind && p.direction === dir && p.country === country && p.model === 'XGBoost');
    if (!P.length) return null;
    const yrs = data.meta.test_years.map(String), get = (f: 'own' | 'full', k: 'actual' | 'pred') => yrs.map((y) => P.find((p) => String(p.year) === y && p.features === f)?.[k] ?? null);
    const target = dir === 'gegg_to_ind' ? o.short : `${srcLabel} (signed log)`;
    return { ...base(c), grid: { left: 52, right: 14, top: 34, bottom: 44 },
      xAxis: { type: 'category', data: yrs, ...axis(c, 'Test year (model trained only on earlier years)'), splitLine: { show: false } },
      yAxis: { type: 'value', scale: true, ...axis(c, target, { nameGap: 40 }) },
      series: [
        { name: 'Actual', type: 'line', data: get('own', 'actual'), symbolSize: 7, lineStyle: { width: 2.4, color: c.ink }, itemStyle: { color: c.ink } },
        { name: 'XGBoost · own past only', type: 'line', data: get('own', 'pred'), symbol: 'rect', symbolSize: 6, lineStyle: { width: 1.6, type: 'dashed', color: c.mute }, itemStyle: { color: c.mute } },
        { name: `XGBoost · + ${dir === 'gegg_to_ind' ? srcLabel : o.short}`, type: 'line', data: get('full', 'pred'), symbol: 'triangle', symbolSize: 7, lineStyle: { width: 2, color: dir === 'gegg_to_ind' ? c.transmit : c.receive }, itemStyle: { color: dir === 'gegg_to_ind' ? c.transmit : c.receive } },
      ] };
  }, [data, src, ind, country, dir, c, srcLabel, o.short]);

  if (err) return <div className="p-6"><Note tone="warn">The lead–lag results could not be loaded ({err}). Run <code>python3 scripts/leadlag.py</code> to create public/results/leadlag.json.</Note></div>;
  if (!data) return <div className="grid h-[60vh] place-items-center text-sm text-mute">Loading lead–lag results…</div>;
  const dTxt = (k: VarKey) => { const r = data.stationarity.find((x) => x.country === country && x.series === k); return !r || r.status === 'too short' ? 'too few years' : r.d === 0 ? 'used as is' : r.d === 1 ? 'differenced once' : 'differenced twice'; };
  const stale = data.meta.source !== panel.source || data.meta.rows !== panel.rows.length;
  const A = ml(src, ind, country, 'gegg_to_ind'), B = ml(src, ind, country, 'ind_to_gegg'), V = S ? GLYPH[S.verdict] : null, MV = mlv(src, ind, country);

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PageHead title="Lead–Lag Lab">
        Country-wise, two-way analysis: for each economy, does green energy generation growth (GEGG) move first, or does GDP growth, capital adequacy, external finance or foreign portfolio investment?
        Two independent checks: a lead–lag statistical test, and machine-learning models trained on earlier years and tested on 2016–2023.
      </PageHead>
      {stale && <Note tone="warn">These results were computed from {data.meta.source} ({data.meta.rows} rows); the loaded workbook differs. Re-run scripts/leadlag.py to refresh them.</Note>}

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-mute">GEGG source</span>
        <Seg<VarKey> label="GEGG source" value={src} onChange={setSrc} options={SOURCES.map((s) => ({ value: s.key, label: s.label }))} />
        {chance && <Badge tone={chance.hits > chance.exp * 1.5 ? 'accent' : 'warn'} title="At p < 0.10, about 1 test in 10 looks significant by chance">{chance.hits} of {chance.tests} country tests significant · ≈{chance.exp.toFixed(1)} expected by chance</Badge>}
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {summary.map((x) => (
          <button key={x.ro} onClick={() => setInd(x.ind)} className={cn('glass lift rounded-2xl p-4 text-left transition-colors', ind === x.ind && 'ring-1 ring-accent/60')}>
            <div className="text-[11px] uppercase tracking-[0.12em] text-mute">{x.ro} · GEGG ⇄ {x.name}</div>
            <div className="mt-2 text-sm leading-relaxed">
              <span style={{ color: c.transmit }}>GEGG first</span> in <b className="num">{x.g.length}</b> · <span style={{ color: c.receive }}>{x.short} first</span> in <b className="num">{x.h.length}</b> of {x.tested} countries
            </div>
            <div className="mt-1 text-xs text-mute">{x.g.length + x.h.length ? [...new Set([...x.g, ...x.h])].join(', ') : 'No country shows a clear lead'}{x.conf.length ? ` · ML agrees: ${x.conf.join(', ')}` : ''}</div>
          </button>
        ))}
      </div>

      <Panel title={`Who moves first? · ${srcLabel} growth vs each indicator`} subtitle="Arrow = which series moves first (two-lag Granger test on ADF/KPSS-stationary series, p < 0.10). Faded = weaker evidence (lagged rank correlation only, or same-year link). A filled dot = machine learning agrees on the direction. Click a cell for details.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-1.5 text-sm">
            <thead><tr><th className="w-28" />{OBJ.map((x) => <th key={x.ro} className={cn('px-1 text-left text-[11px] font-medium uppercase tracking-wider text-mute', x.extra && 'opacity-70')}>{x.ro}{x.extra ? ' · extra' : ''}<div className="normal-case tracking-normal text-[12px] text-ink">{x.name}</div></th>)}</tr></thead>
            <tbody>{ROWS.map((k) => (
              <tr key={k}><td className={cn('pr-2 text-[13px]', k === 'Pooled' ? 'text-mute' : 'font-medium')}>{k === 'Pooled' ? 'All six (pooled)' : k}</td>
                {OBJ.map((x) => { const r = stat(src, x.ind, k), g = r ? GLYPH[r.verdict] : GLYPH.insufficient, m = mlv(src, x.ind, k), sel = k === country && x.ind === ind;
                  const agree = r && m && m !== 'none' && m !== 'insufficient' && ((m === 'gegg_first' || m === 'both') && (r.verdict === 'gegg_first' || r.verdict === 'both' || r.verdict === 'weak_gegg') || (m === 'ind_first' || m === 'both') && (r.verdict === 'ind_first' || r.verdict === 'both' || r.verdict === 'weak_ind'));
                  return (
                    <td key={x.ro}>
                      <button onClick={() => { setCountry(k); setInd(x.ind); }} aria-label={`${k} ${x.name}: ${g.label}`}
                        className={cn('flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors', sel ? 'border-accent/70 bg-accent/10' : 'border-line/10 hover:border-line/30', x.extra && 'opacity-80')}>
                        <span className="num w-8 text-center text-xl font-semibold leading-none" style={{ color: g.color, opacity: g.weak ? 0.55 : 1 }}>{g.g}</span>
                        <span className="min-w-0 flex-1 text-[11.5px] leading-tight text-mute">{g.label}</span>
                        {m && m !== 'insufficient' && <span title={`ML: ${m === 'none' ? 'neither series improves forecasts' : m === 'both' ? 'each improves the other’s forecasts' : m === 'gegg_first' ? 'GEGG improves forecasts of the indicator' : 'the indicator improves forecasts of GEGG'}`}
                          className="h-2.5 w-2.5 shrink-0 rounded-full border" style={{ borderColor: m === 'none' ? c.mute : m === 'gegg_first' ? c.transmit : m === 'ind_first' ? c.receive : '#A78BFA', background: agree ? (m === 'gegg_first' ? c.transmit : m === 'ind_first' ? c.receive : '#A78BFA') : 'transparent' }} />}
                      </button>
                    </td>); })}
              </tr>))}</tbody>
          </table>
        </div>
      </Panel>

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-semibold tracking-tight">{country === 'Pooled' ? 'All six countries (pooled)' : country} · {o.ro} · {srcLabel} growth ⇄ {o.name}</h2>
        {V && <Badge tone={S!.verdict.includes('gegg') ? 'warm' : S!.verdict.includes('ind') ? 'cool' : S!.verdict === 'both' ? 'accent' : 'mute'}>{V.g} {S!.verdict_text}</Badge>}
        {MV && <Badge tone="mute">ML: {MV === 'none' ? 'no forecasting gain' : MV === 'both' ? 'helps both ways' : MV === 'gegg_first' ? 'GEGG helps forecast the indicator' : 'indicator helps forecast GEGG'}</Badge>}
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Stat label="Does GEGG move first?" sub={<>last 2 yrs of {srcLabel} → {o.short} · <LowN n={S?.n_gegg_to_ind ?? 0} /></>}>p = {pv(S?.granger_gegg_to_ind_p)}</Stat>
        <Stat label={`Does ${o.short} move first?`} sub={<>last 2 yrs of {o.short} → {srcLabel} · <LowN n={S?.n_ind_to_gegg ?? 0} /></>}>p = {pv(S?.granger_ind_to_gegg_p)}</Stat>
        <Stat label={`ML: ${srcLabel} → ${o.short}`} sub={hasML ? `${A?.n_models_improved ?? 0} of 4 advanced models improve · ${A?.n_test ?? 0} test forecasts` : 'ML run for All RE, Solar, Wind, Hydro'}>{hasML ? pct(A?.median_gain_adv) : '—'}</Stat>
        <Stat label={`ML: ${o.short} → ${srcLabel}`} sub={hasML ? `${B?.n_models_improved ?? 0} of 4 advanced models improve · ${B?.n_test ?? 0} test forecasts` : 'ML run for All RE, Solar, Wind, Hydro'}>{hasML ? pct(B?.median_gain_adv) : '—'}</Stat>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Both series over time" subtitle={`The two series as tested: raw units, differenced where the ADF/KPSS tests found drift (${srcLabel}: ${dTxt(src)}; ${o.name}: ${dTxt(ind)}), shown in standard-deviation units so they share one axis.`}>
          {country === 'Pooled' ? <Note>Pick a single country to see its two series.</Note> : <EChart option={seriesOpt} height={290} name={`leadlag-series-${country}-${src}-${ind}`} />}
        </Panel>
        <Panel title="Which way does the link lean in time?" subtitle="Kendall τ between the two series when one is shifted 1–2 years ahead. Orange bars: GEGG ahead; teal bars: indicator ahead. Solid = p < 0.10 (* p < 0.10, ** p < 0.05).">
          {lagOpt ? <EChart option={lagOpt} height={290} name={`leadlag-tau-${country}-${src}-${ind}`} /> : <Note>Too few overlapping years.</Note>}
        </Panel>
        <Panel title="Machine learning: does the other series improve forecasts?" subtitle="Walk-forward test 2016–2023: each model is trained only on earlier years (six countries pooled), then forecasts the next year. Bars = % reduction in forecast error (RMSE) when the other series' past is added. Above 0 = it helps.">
          {mlOpt ? <EChart option={mlOpt} height={290} name={`leadlag-ml-${country}-${src}-${ind}`} /> : <Note>Machine-learning runs cover All RE, Solar, Wind and Hydro (Bio and Geo are too sparse for a fair test).</Note>}
        </Panel>
        <Panel title="Forecasts vs what actually happened" subtitle="XGBoost forecasts for the test years, with and without the other series' past."
          right={<Seg<'gegg_to_ind' | 'ind_to_gegg'> label="Direction" value={dir} onChange={setDir} options={[{ value: 'gegg_to_ind', label: `Forecast ${o.short}` }, { value: 'ind_to_gegg', label: `Forecast ${srcLabel}` }]} />}>
          {predOpt ? <EChart option={predOpt} height={290} name={`leadlag-pred-${country}-${ind}-${dir}`} /> : <Note>Forecast paths are shown for All RE and a single country.</Note>}
        </Panel>
      </div>

      <Panel title="How these results were obtained">
        <div className="grid gap-3 text-xs leading-relaxed text-mute md:grid-cols-3">
          <p><b className="text-ink">Which moves first (statistics).</b> Each country's series is first checked with the ADF and KPSS tests (5%) and differenced, at most twice, until both agree it does not drift. Then a two-lag Granger test asks whether the last two years of one series help explain the other beyond its own last two years (joint F-test, both directions). With at most 21 usable years per country we flag p &lt; 0.10 and need at least 12 complete years. Lagged rank correlations (τ) are a second, simpler check.</p>
          <p><b className="text-ink">Machine learning (earlier → later years).</b> Ridge, Random Forest, XGBoost, Support Vector Regression and a neural network (MLP) forecast next year's value. To forecast year T they are trained only on years before T (2016–2023 tested). Each model is run with its own past only, and with the other series' past added; a lower error means the other series carries useful early information. (The ML inputs are unchanged: GEGG as a signed log of % growth.)</p>
          <p><b className="text-ink">Read with care.</b> These are timing patterns, not proof of cause. Series are used in raw units (no signed log), so a few extreme growth years can weigh heavily; differencing and two lags cost years, so capital adequacy is testable in only a few countries. Indonesia has no portfolio-investment data. Full code: <code>scripts/leadlag.py</code>.</p>
        </div>
      </Panel>
    </div>
  );
}
