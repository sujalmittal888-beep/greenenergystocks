import { Pause, Play } from 'lucide-react';
import { useMemo } from 'react';
import { AsiaMap } from '@/components/charts/AsiaMap';
import { EChart, axis, base, eventLines } from '@/components/charts/EChart';
import { Badge, Btn, Note, PageHead, Panel, Slider, Stat } from '@/components/ui';
import { COUNTRY_CCY, ENERGY_KEYS, MACRO_KEYS, NODE_KEYS, VAR, YEAR_MAX, YEAR_MIN, type Country, type VarKey } from '@/data/constants';
import { makeTransform, tickFmt } from '@/lib/outlier';
import { fmt, fmtSigned, mean, sd } from '@/lib/stats';
import { useColors, usePanel } from '@/state/hooks';
import { usePlay } from '@/state/misc';
import { useApp } from '@/state/store';

export default function CountryLens() {
  const panel = usePanel(), s = useApp(), c = useColors(), play = usePlay();
  const lens = panel.countries.includes(s.lens) ? s.lens : panel.countries[0];
  const rows = useMemo(() => panel.rows.filter((r) => r.country === lens), [panel, lens]);
  const years = rows.map((r) => String(r.year)), upTo = (k: VarKey, f = (v: number) => v) => rows.map((r) => (r.year <= play.year && r.v[k] !== null ? f(r.v[k]!) : null));
  const now = rows.find((r) => r.year === play.year);
  const gdp = rows.map((r) => r.v.gdp).filter((v): v is number => v !== null);
  const cover = NODE_KEYS.reduce((a, k) => a + rows.filter((r) => r.v[k] !== null).length, 0);
  const tip = (unit: (k: string) => string) => ({ ...base(c).tooltip, valueFormatter: undefined, formatter: (ps: { seriesName: string; axisValue: string; marker: string; data: number | null; seriesId?: string }[]) =>
    `<b>${ps[0]?.axisValue}</b><br/>` + ps.map((p) => { const k = p.seriesId as VarKey, raw = rows.find((r) => String(r.year) === p.axisValue)?.v[k]; return `${p.marker}${p.seriesName}: <b>${raw === null || raw === undefined ? 'missing' : fmt(raw, 2)}</b> ${raw === null || raw === undefined ? '' : unit(k)}`; }).join('<br/>') });

  const energy = useMemo(() => {
    const vals = rows.flatMap((r) => ENERGY_KEYS.map((k) => r.v[k])).filter((v): v is number => v !== null), t = makeTransform(s.outlier, vals, true);
    return { t, option: {
      ...base(c), tooltip: tip((k) => VAR[k as VarKey].unit),
      xAxis: { type: 'category', data: years, ...axis(c, 'Year'), splitLine: { show: false } },
      yAxis: { type: 'value', ...axis(c, `Generation growth (% y/y)${t.active ? ` · ${s.outlier === 'symlog' ? 'symlog' : 'clipped'}` : ''}`, { nameGap: 42, axisLabel: { color: c.mute, fontSize: 11, formatter: tickFmt(t) } }) },
      series: ENERGY_KEYS.map((k, i) => ({ id: k, name: VAR[k].short, type: 'line', data: upTo(k, t.f), smooth: 0.25, connectNulls: false, symbolSize: 5, symbol: ['circle', 'rect', 'triangle', 'diamond', 'pin', 'arrow'][i], lineStyle: { width: k === 'all' ? 2.6 : 1.6, color: c.v(k) }, itemStyle: { color: c.v(k) }, areaStyle: k === 'all' ? { color: c.v(k), opacity: 0.06 } : undefined, ...(i === 0 ? { markLine: eventLines(c, years) } : {}) })),
    } };
  }, [rows, s.outlier, c, play.year]); // eslint-disable-line react-hooks/exhaustive-deps

  const gdpOpt = useMemo(() => ({
    ...base(c), legend: { show: false }, tooltip: tip((k) => VAR[k as VarKey].unit),
    xAxis: { type: 'category', data: years, ...axis(c, 'Year'), splitLine: { show: false } },
    yAxis: { type: 'value', ...axis(c, 'Real GDP growth (% y/y)', { nameGap: 38 }) },
    series: [{ id: 'gdp', name: 'GDP growth', type: 'line', data: upTo('gdp'), symbolSize: 5, lineStyle: { width: 2.2, color: c.v('gdp') }, itemStyle: { color: c.v('gdp') },
      markLine: { ...eventLines(c, years), data: [...eventLines(c, years).data, { yAxis: 0, name: '', lineStyle: { color: c.mute, type: 'solid' }, label: { show: false } }] },
      markArea: { silent: true, itemStyle: { color: c.receive, opacity: 0.1 }, label: { show: false }, data: [[{ xAxis: '2020' }, { xAxis: '2021' }]] } }],
  }), [rows, c, play.year]); // eslint-disable-line react-hooks/exhaustive-deps

  const fxOpt = useMemo(() => ({
    ...base(c), legend: { show: false }, tooltip: tip(() => `${COUNTRY_CCY[lens as Country] ?? 'LCU'} per USD`),
    xAxis: { type: 'category', data: years, ...axis(c, 'Year'), splitLine: { show: false } },
    yAxis: { type: 'value', scale: true, ...axis(c, `${COUNTRY_CCY[lens as Country] ?? 'LCU'} per USD (level)`, { nameGap: 48 }) },
    series: [{ id: 'fx', name: 'Exchange rate', type: 'line', data: upTo('fx'), symbolSize: 4, lineStyle: { width: 2, color: c.v('fx') }, itemStyle: { color: c.v('fx') }, areaStyle: { color: c.v('fx'), opacity: 0.07 }, markLine: eventLines(c, years) }],
  }), [rows, c, play.year, lens]); // eslint-disable-line react-hooks/exhaustive-deps

  const radar = useMemo(() => {
    const stats = Object.fromEntries(MACRO_KEYS.map((k) => { const v = panel.rows.map((r) => r.v[k]).filter((x): x is number => x !== null); return [k, { m: mean(v), s: sd(v) }]; }));
    const z = (k: VarKey, v: number) => (v - stats[k]!.m) / (stats[k]!.s || 1);
    const avail = MACRO_KEYS.filter((k) => now && now.v[k] !== null), missing = MACRO_KEYS.filter((k) => !avail.includes(k));
    const avg = (k: VarKey) => { const v = rows.map((r) => r.v[k]).filter((x): x is number => x !== null); return v.length ? z(k, mean(v)) : 0; };
    return { avail, missing, option: {
      ...base(c), tooltip: { ...base(c).tooltip, trigger: 'item' },
      radar: { indicator: avail.map((k) => ({ name: VAR[k].short, min: -3, max: 3 })), axisName: { color: c.mute, fontSize: 11 }, splitLine: { lineStyle: { color: c.line } }, splitArea: { show: false }, axisLine: { lineStyle: { color: c.line } } },
      series: [{ type: 'radar', data: [
        { name: `${lens} ${play.year} (z-score)`, value: avail.map((k) => +z(k, now!.v[k]!).toFixed(3)), lineStyle: { color: c.transmit, width: 2 }, itemStyle: { color: c.transmit }, areaStyle: { color: c.transmit, opacity: 0.15 } },
        { name: `${lens} all-year mean (z-score)`, value: avail.map((k) => +avg(k).toFixed(3)), lineStyle: { color: c.mute, type: 'dashed' }, itemStyle: { color: c.mute }, symbol: 'rect' },
      ] }],
    } };
  }, [panel, rows, now, c, lens, play.year]);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Country Lens">One economy at a time. Press ▶ to replay 2000 → 2023 — every chart and the map follow the year scrubber.</PageHead>
      <div className="glass sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
        <select aria-label="Country" value={lens} onChange={(e) => s.set({ lens: e.target.value })} className="!text-base !font-semibold">{panel.countries.map((cn) => <option key={cn}>{cn}</option>)}</select>
        <Btn active={play.playing} onClick={play.toggle} title="Play 2000 → 2023">{play.playing ? <Pause size={13} /> : <Play size={13} />} {play.playing ? 'Pause' : 'Play'}</Btn>
        <div className="min-w-[220px] flex-1"><Slider label="Year" value={play.year} min={YEAR_MIN} max={YEAR_MAX} onChange={play.setYear} /></div>
        <Badge tone="warn">single-country view: n ≤ 23 per series</Badge>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`GDP growth ${play.year}`} sub={`mean ${fmt(mean(gdp), 2)}% over ${gdp.length} years`}>{now?.v.gdp === null || !now ? '—' : `${fmtSigned(now.v.gdp, 2)}%`}</Stat>
        <Stat label={`All-renewables growth ${play.year}`} sub="% y/y; year 2000 is undefined">{now?.v.all === null || !now ? 'missing' : `${fmtSigned(now.v.all, 1)}%`}</Stat>
        <Stat label={`${COUNTRY_CCY[lens as Country] ?? 'LCU'} per USD ${play.year}`} sub={now?.v.fxchg === null || !now ? 'change: missing' : `change ${fmtSigned(now.v.fxchg, 1)}% y/y`}>{now?.v.fx === null || !now ? '—' : fmt(now.v.fx, now.v.fx > 1000 ? 0 : 2)}</Stat>
        <Stat label="Data coverage" sub={`of ${NODE_KEYS.length * rows.length} possible node values`}>{cover}</Stat>
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Energy growth by source" subtitle={`Growth rates cannot be stacked into a true stream (they are not additive), so each source is its own line; marker shapes differ per source. ${energy.t.note ? `Axis: ${energy.t.note}.` : ''}`}><EChart option={energy.option as never} height={330} name={`${lens}-energy-growth`} /></Panel>
        <Panel title="Real GDP growth" subtitle="Shaded band = COVID-19 (2020–2021); dotted lines = annotated events; solid line = zero."><EChart option={gdpOpt as never} height={330} name={`${lens}-gdp`} /></Panel>
        <Panel title={`Macro radar · ${play.year}`} subtitle="Each axis is a z-score against the pooled six-country, all-year mean and SD (range −3 … +3). Missing indicators are left out, not plotted as zero.">
          {radar.avail.length >= 3 ? <EChart option={radar.option as never} height={330} name={`${lens}-radar-${play.year}`} /> : <p className="py-16 text-center text-sm text-mute">Fewer than three macro indicators are available for {lens} in {play.year}.</p>}
          {radar.missing.length > 0 && <Note tone="warn">Missing in {play.year}: {radar.missing.map((k) => VAR[k].label).join(', ')}.</Note>}
        </Panel>
        <Panel title="Exchange rate · level" subtitle="Local currency per USD. Levels are not comparable across countries, so they appear only here — all cross-country maths uses the % change."><EChart option={fxOpt as never} height={330} name={`${lens}-fx`} /></Panel>
      </div>
      <Panel title="In the region" subtitle="GDP growth in the scrubbed year; the selected country is outlined."><AsiaMap rows={panel.rows} metric="gdp" year={play.year} selected={lens} onSelect={(l) => s.set({ lens: l })} height={340} /></Panel>
    </div>
  );
}
