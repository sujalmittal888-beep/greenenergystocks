import { useMemo } from 'react';
import { EChart, axis, base, eventLines } from '@/components/charts/EChart';
import { SvgFrame } from '@/components/charts/SvgFrame';
import { Badge, Note, PageHead, Panel, Slider } from '@/components/ui';
import { EVENTS, LOW_N, VAR, type VarKey } from '@/data/constants';
import { fmt, fmtSigned, survival, type WindowResult } from '@/lib/stats';
import { useColors, useKeys, useRolling, type Colors } from '@/state/hooks';
import { useApp } from '@/state/store';

function Ridgeline({ windows, keys, c }: { windows: WindowResult[]; keys: VarKey[]; c: Colors }) {
  const rowH = 46, left = 132, top = 26, maxAbs = Math.max(...windows.flatMap((w) => Object.values(w.net).map(Math.abs)), 1e-9);
  return (
    <SvgFrame height={top + keys.length * rowH + 30} name="net-ridgeline" label="Net dependency per node across rolling windows">
      {(w) => {
        const x = (i: number) => left + 10 + (i / Math.max(1, windows.length - 1)) * (w - left - 30), amp = (rowH * 0.48) / maxAbs;
        return (
          <g>
            {EVENTS.map((e) => { const i = windows.findIndex((q) => q.end === e.year); return i < 0 ? null : (
              <g key={e.year}><line x1={x(i)} x2={x(i)} y1={top - 6} y2={top + keys.length * rowH} stroke={c.mute} strokeDasharray="2 3" /><text x={x(i) + 3} y={top - 10} fontSize={9.5} fill={c.mute}>{e.year} {e.label}</text></g>); })}
            {keys.map((k, r) => {
              const base = top + r * rowH + rowH / 2, v = windows.map((q) => q.net[k] ?? null);
              const area = (sign: 1 | -1) => { let d = ''; let open = false; v.forEach((val, i) => {
                if (val === null) { if (open) { d += `L${x(i - 1)},${base}Z`; open = false; } return; }
                const y = base - Math.max(0, sign * val) * sign * amp;
                d += open ? `L${x(i)},${y}` : `M${x(i)},${base}L${x(i)},${y}`; open = true;
                if (i === v.length - 1) d += `L${x(i)},${base}Z`;
              }); return d; };
              return (
                <g key={k}>
                  <text x={left - 4} y={base + 4} textAnchor="end" fontSize={11.5} fill={c.v(k)} fontWeight={600}>{VAR[k].short}</text>
                  <line x1={left} x2={w - 10} y1={base} y2={base} stroke={c.line} />
                  <path d={area(1)} fill={c.transmit} fillOpacity={0.75} /><path d={area(-1)} fill={c.receive} fillOpacity={0.75} />
                  {v.map((val, i) => <rect key={i} x={x(i) - 8} y={base - rowH / 2} width={16} height={rowH} fill="transparent"><title>{`${VAR[k].label}, window ${windows[i].start}–${windows[i].end}: ${val === null ? 'node dropped (insufficient overlap)' : `Net = ${fmtSigned(val)} (${val >= 0 ? 'transmitter' : 'receiver'})`} · min pairwise n = ${windows[i].minPairN}`}</title></rect>)}
                </g>);
            })}
            {windows.map((q, i) => (i % Math.ceil(windows.length / 9) === 0 || i === windows.length - 1) && <text key={q.end} x={x(i)} y={top + keys.length * rowH + 16} textAnchor="middle" fontSize={10.5} fill={c.mute}>{q.end}</text>)}
            <text x={left} y={top + keys.length * rowH + 28} fontSize={10} fill={c.mute}>window end year · ▲ above the line (warm) = net transmitter, ▼ below (cool) = net receiver · common scale ±{fmt(maxAbs, 2)}</text>
          </g>);
      }}
    </SvgFrame>
  );
}

export default function TimeMachine() {
  const s = useApp(), c = useColors(), keys = useKeys(), windows = useRolling(s.W);
  const charts = useMemo(() => {
    if (!windows) return null;
    const cats = windows.map((w) => String(w.end));
    const tipHead = (i: number) => { const w = windows[i]; return `<b>Window ${w.start}–${w.end}</b><br/>${w.keys.length} nodes · ${w.nObs} country-years · min pairwise n = ${w.minPairN}${w.minPairN < LOW_N ? ' ⚠ low n' : ''}${w.dropped.length ? `<br/>dropped: ${w.dropped.map((k) => VAR[k as VarKey].short).join(', ')}` : ''}`; };
    const line = (name: string, data: (number | null)[], color: string, yName: string, zero: boolean) => ({
      ...base(c), legend: { show: false },
      tooltip: { ...base(c).tooltip, formatter: (ps: { dataIndex: number; data: { value: number | null } }[]) => `${tipHead(ps[0].dataIndex)}<br/>${name}: <b>${fmt(ps[0].data.value, 4)}</b>` },
      xAxis: { type: 'category', data: cats, ...axis(c, `End year of the ${s.W}-year window`), splitLine: { show: false } },
      yAxis: { type: 'value', scale: !zero, ...axis(c, yName, { nameGap: 44 }) },
      series: [{ name, type: 'line', data: data.map((v, i) => ({ value: v, symbol: windows[i].minPairN < LOW_N ? 'emptyCircle' : 'circle' })), symbolSize: 8, lineStyle: { color, width: 2.2 }, itemStyle: { color }, markLine: eventLines(c, cats) }],
    });
    const sv = [1, 2, 4].map((k) => survival(windows, k));
    return {
      total: line('Total dependency', windows.map((w) => (Number.isFinite(w.total) ? w.total : null)), c.transmit, 'Total dependency = mean(From)', false),
      integ: line('Integration index', windows.map((w) => (Number.isFinite(w.integration) ? w.integration : null)), c.receive, 'Integration index 1/L', false),
      surv: {
        ...base(c),
        tooltip: { ...base(c).tooltip, formatter: (ps: { dataIndex: number; seriesName: string; marker: string; data: number | null }[]) => `${tipHead(ps[0].dataIndex)}<br/>` + ps.map((p) => `${p.marker}${p.seriesName}: <b>${p.data === null ? 'n/a' : fmt(p.data, 3)}</b>`).join('<br/>') },
        xAxis: { type: 'category', data: cats, ...axis(c, `End year of the ${s.W}-year window`), splitLine: { show: false } },
        yAxis: { type: 'value', min: 0, max: 1, ...axis(c, 'Share of MST edges surviving', { nameGap: 38 }) },
        series: sv.map((d, i) => ({ name: `σ(t, k = ${[1, 2, 4][i]})`, type: 'line', data: d, connectNulls: false, symbol: ['circle', 'rect', 'triangle'][i], symbolSize: 7, lineStyle: { width: 2, type: (['solid', 'dashed', 'dotted'] as const)[i] }, ...(i === 0 ? { markLine: eventLines(c, cats) } : {}) })),
        color: [c.transmit, c.v('gdp'), c.receive],
      },
    };
  }, [windows, c, s.W]);
  const low = windows?.filter((w) => w.minPairN < LOW_N).length ?? 0;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Time Machine">Paper 1 rolls a 260-day window over daily prices; with annual data the analogue is a W-year window pooled across countries, stepped one year at a time. Change W and everything recomputes in a Web Worker.</PageHead>
      <Panel right={<div className="w-64"><Slider label="Window W (years)" value={s.W} min={6} max={12} onChange={(W) => s.set({ W })} /></div>}
        title={`Rolling networks · ${s.country === 'All' ? 'pooled' : s.country} · W = ${s.W}`} subtitle={windows ? `${windows.length} overlapping windows (${windows[0]?.start}–${windows[0]?.end} … ${windows.at(-1)?.start}–${windows.at(-1)?.end}). Hollow markers = a window whose thinnest pair has fewer than ${LOW_N} observations.` : 'Computing…'}>
        <div className="flex flex-wrap gap-2">
          <Badge tone={low ? 'warn' : 'mute'}>{low} of {windows?.length ?? 0} windows are low-n</Badge>
          <Badge>Adjacent windows share {s.W - 1} of {s.W} years — the series is smooth by construction</Badge>
        </div>
      </Panel>
      {!charts || !windows ? <Note>Computing rolling windows…</Note> : <>
        <div className="grid gap-5 xl:grid-cols-2">
          <Panel title="Total dependency over time" subtitle="Analogue of Paper 1, Fig. 6. Higher = variables explain more of each other's co-movement."><EChart option={charts.total as never} height={300} name="rolling-total-dependency" /></Panel>
          <Panel title="System integration index" subtitle="Analogue of Fig. 9: inverse normalised MST length. Rises when the tree contracts (variables move closer together)."><EChart option={charts.integ as never} height={300} name="rolling-integration" /></Panel>
        </div>
        <Panel title="Net dependency per node over time" subtitle="Analogue of Fig. 7, drawn as a ridgeline with one common scale. Gaps = node dropped in that window (too little overlap) — hover for exact values and n."><Ridgeline windows={windows} keys={keys} c={c} /></Panel>
        <Panel title="MST edge survival ratios" subtitle="Analogue of Fig. 10: σ(t,k) = share of window t's MST edges that also existed in each of the previous k windows. Low values = the tree's backbone keeps rewiring."><EChart option={charts.surv as never} height={300} name="survival-ratios" /></Panel>
      </>}
    </div>
  );
}
