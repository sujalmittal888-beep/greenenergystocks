import { useMemo, useState } from 'react';
import { EChart, axis, base } from '@/components/charts/EChart';
import { MatrixHeatmap } from '@/components/charts/MatrixHeatmap';
import { LowN, Note, PageHead, Panel, Seg } from '@/components/ui';
import { LOW_N, SUBPERIODS, VAR, type VarKey } from '@/data/constants';
import { makeTransform, tickFmt } from '@/lib/outlier';
import { clusterOrder, filterRows, fmt, fmtSigned, tauMatrix, toColumns } from '@/lib/stats';
import { useColors, useKeys, usePanel, useRows } from '@/state/hooks';
import { scopeLabel } from '@/state/misc';
import { useApp } from '@/state/store';

export default function Correlation() {
  const panel = usePanel(), rows = useRows(), keys = useKeys(), c = useColors(), s = useApp();
  const [mode, setMode] = useState<'level' | 'diff'>('level'), [a, setA] = useState('covid'), [b, setB] = useState('pre-gfc'), [cell, setCell] = useState<[number, number] | null>(null);
  const tm = useMemo(() => tauMatrix(toColumns(rows, keys), keys), [rows, keys]);
  const per = (id: string) => { const p = SUBPERIODS.find((x) => x.id === id)!; return tauMatrix(toColumns(filterRows(panel.rows, { country: s.country, from: p.from, to: p.to }), keys), keys); };
  const ta = useMemo(() => per(a), [panel, keys, a, s.country]), tb = useMemo(() => per(b), [panel, keys, b, s.country]); // eslint-disable-line react-hooks/exhaustive-deps
  const order = useMemo(() => clusterOrder(tm.C.map((r) => r.map((v) => (Number.isFinite(v) ? v : 0)))), [tm]);
  const K = order.map((i) => keys[i]);
  const val = (i: number, j: number): number | null => {
    const [x, y] = [order[i], order[j]];
    if (mode === 'level') return Number.isFinite(tm.C[x][y]) ? tm.C[x][y] : null;
    const d = ta.C[x][y] - tb.C[x][y];
    return Number.isFinite(d) ? d : null;
  };
  const nOf = (i: number, j: number) => (mode === 'level' ? tm.n[order[i]][order[j]] : Math.min(ta.n[order[i]][order[j]], tb.n[order[i]][order[j]]));
  const labA = SUBPERIODS.find((p) => p.id === a)!.label, labB = SUBPERIODS.find((p) => p.id === b)!.label;
  const sel = cell && cell[0] !== cell[1] ? { x: K[cell[1]], y: K[cell[0]], i: order[cell[0]], j: order[cell[1]] } : null;

  const scatter = useMemo(() => {
    if (!sel) return null;
    const pts = rows.filter((r) => r.v[sel.x] !== null && r.v[sel.y] !== null);
    const tx = makeTransform(s.outlier, pts.map((r) => r.v[sel.x]!), !!VAR[sel.x].heavy), ty = makeTransform(s.outlier, pts.map((r) => r.v[sel.y]!), !!VAR[sel.y].heavy);
    const countries = [...new Set(pts.map((r) => r.country))];
    return {
      ...base(c),
      tooltip: { ...base(c).tooltip, trigger: 'item', formatter: (p: { data: { c: string; y: number; rx: number; ry: number } }) => `${p.data.c} ${p.data.y}<br/>${VAR[sel.x].short}: <b>${fmt(p.data.rx, 3)}</b><br/>${VAR[sel.y].short}: <b>${fmt(p.data.ry, 3)}</b>` },
      xAxis: { type: 'value', scale: true, ...axis(c, `${VAR[sel.x].label} (${VAR[sel.x].unit})${tx.active ? ' · transformed' : ''}`, { axisLabel: { color: c.mute, fontSize: 11, formatter: tickFmt(tx) } }) },
      yAxis: { type: 'value', scale: true, ...axis(c, `${VAR[sel.y].label} (${VAR[sel.y].unit})${ty.active ? ' · transformed' : ''}`, { nameGap: 44, axisLabel: { color: c.mute, fontSize: 11, formatter: tickFmt(ty) } }) },
      series: countries.map((cn, k) => ({ name: cn, type: 'scatter', symbol: ['circle', 'rect', 'triangle', 'diamond', 'roundRect', 'pin'][k % 6], symbolSize: 9, itemStyle: { color: c.country(cn), opacity: 0.85 },
        data: pts.filter((r) => r.country === cn).map((r) => ({ value: [tx.f(r.v[sel.x]!), ty.f(r.v[sel.y]!)], c: cn, y: r.year, rx: r.v[sel.x]!, ry: r.v[sel.y]! })) })),
    };
  }, [sel?.x, sel?.y, rows, s.outlier, c]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Correlation Lab">Kendall's τ-b on pairwise-complete observations — rank-based, so the extreme solar and wind growth rates cannot dominate. Rows and columns are ordered by average-linkage hierarchical clustering on 1 − |τ|.</PageHead>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Panel title={mode === 'level' ? `Kendall τ · ${scopeLabel(s.country, s.from, s.to)}` : `Δτ = (${labA}) − (${labB})`} subtitle="Click a cell to see the underlying scatter. ⚠ corner = fewer than 15 pairwise observations; dashed = not computable."
          right={<>
            <Seg value={mode} onChange={setMode} options={[{ value: 'level', label: 'τ' }, { value: 'diff', label: 'Period difference' }]} />
            {mode === 'diff' && <>
              <select aria-label="Period A" value={a} onChange={(e) => setA(e.target.value)}>{SUBPERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
              <span className="text-xs text-mute">minus</span>
              <select aria-label="Period B" value={b} onChange={(e) => setB(e.target.value)}>{SUBPERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            </>}
          </>}>
          <MatrixHeatmap name={`kendall-${mode}`} label="Kendall tau correlation heatmap" rows={K.map((k) => VAR[k as VarKey].label)} cols={K.map((k) => VAR[k as VarKey].short)} left={176}
            value={val} fill={(v) => c.div(mode === 'level' ? v : v / 1.2)} text={(v) => v.toFixed(2).replace('-', '−')} active={cell} onCell={(i, j) => setCell([i, j])}
            mark={(i, j) => i !== j && nOf(i, j) < LOW_N}
            tip={(i, j) => { const [x, y] = [order[i], order[j]]; return mode === 'level'
              ? `${VAR[K[i] as VarKey].label} × ${VAR[K[j] as VarKey].label}\nτ = ${fmtSigned(tm.C[x][y])}${i === j ? '' : `, p = ${fmt(tm.p[x][y], 4)}`}, pairwise n = ${tm.n[x][y]}`
              : `${VAR[K[i] as VarKey].label} × ${VAR[K[j] as VarKey].label}\nτ(A) = ${fmtSigned(ta.C[x][y])} (n = ${ta.n[x][y]}), τ(B) = ${fmtSigned(tb.C[x][y])} (n = ${tb.n[x][y]})\nΔ = ${fmtSigned(ta.C[x][y] - tb.C[x][y])}`; }} />
          <div className="mt-2 flex items-center gap-2 text-[11px] text-mute"><span>−1</span><span className="h-2 w-40 rounded-full" style={{ background: `linear-gradient(90deg, ${c.receive}, transparent, ${c.transmit})` }} /><span>+1 · sign is also printed in every cell</span></div>
          {mode === 'diff' && <div className="mt-2"><Note tone="warn">Sub-period τ values rest on at most {s.country === 'All' ? '7 × 6 = 42' : '7'} observations per pair; differences between two noisy estimates are noisier still.</Note></div>}
        </Panel>
        <Panel title={sel ? `${VAR[sel.y].label} vs ${VAR[sel.x].label}` : 'Pair detail'} subtitle={sel ? `Scatter of every country-year in ${scopeLabel(s.country, s.from, s.to)} where both values exist; colour and marker shape = country.` : 'Click an off-diagonal cell in the heatmap.'}>
          {sel && scatter ? <>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="num text-xl font-semibold">τ = {fmtSigned(tm.C[sel.i][sel.j])}</span>
              <span className="text-mute">p = {fmt(tm.p[sel.i][sel.j], 4)} <span className="text-[11px]">(normal approx., tie-corrected)</span></span>
              <LowN n={tm.n[sel.i][sel.j]} />
            </div>
            <EChart option={scatter as never} height={400} name={`scatter-${sel.x}-${sel.y}`} />
          </> : <p className="py-24 text-center text-sm text-mute">No pair selected.</p>}
        </Panel>
      </div>
    </div>
  );
}
