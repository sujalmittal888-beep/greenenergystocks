import { Pause, Play, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { EChart, axis, base } from '@/components/charts/EChart';
import { ForceNetwork } from '@/components/charts/ForceNetwork';
import { Sparkline } from '@/components/charts/SvgFrame';
import { Badge, Btn, LowN, Note, PageHead, Panel, Seg, Slider, Toggle } from '@/components/ui';
import { MIN_PAIR_N, PERIODS, VAR, type VarKey } from '@/data/constants';
import { download, toGraphML } from '@/lib/export';
import { graphFrom, type GraphData } from '@/lib/graphModel';
import { crossesZero, fmt, fmtSigned, type BootResult, type Network } from '@/lib/stats';
import { useBootstrap, useColors, useNetwork, useRolling, type Colors } from '@/state/hooks';
import { scopeLabel, useFilterId } from '@/state/misc';
import { reducedMotion, useApp } from '@/state/store';

const Network3D = lazy(() => import('@/components/charts/Network3D'));

/** Linear blend of two networks on their common nodes (used by the A → B morph). */
function blend(a: Network, b: Network, t: number): GraphData {
  const keys = a.keys.filter((k) => b.keys.includes(k)), ia = keys.map((k) => a.keys.indexOf(k)), ib = keys.map((k) => b.keys.indexOf(k)), mix = (x: number, y: number) => x + (y - x) * t;
  const nodes = keys.map((id, i) => ({ id, net: mix(a.net[ia[i]], b.net[ib[i]]), to: mix(a.to[ia[i]], b.to[ib[i]]), from: mix(a.from[ia[i]], b.from[ib[i]]) }));
  const links: GraphData['links'] = [];
  for (let i = 0; i < keys.length; i++) for (let k = i + 1; k < keys.length; k++) {
    const e = mix(a.E[ia[i]][ia[k]], b.E[ib[i]][ib[k]]);
    if (e !== 0) links.push({ source: keys[e > 0 ? i : k], target: keys[e > 0 ? k : i], e: Math.abs(e), n: Math.min(a.n[ia[i]][ia[k]], b.n[ib[i]][ib[k]]), tau: mix(a.C[ia[i]][ia[k]], b.C[ib[i]][ib[k]]), faded: false });
  }
  return { nodes, links: links.sort((x, y) => y.e - x.e) };
}

export function NetBars({ net, boot, c, height = 340, name = 'net-dependency' }: { net: Network; boot: BootResult | null; c: Colors; height?: number; name?: string }) {
  const option = useMemo(() => {
    const order = net.keys.map((_, i) => i).sort((x, y) => net.net[x] - net.net[y]);
    const ci = (i: number) => { const j = boot ? boot.keys.indexOf(net.keys[i]) : -1; return j >= 0 ? boot!.net[j] : null; };
    return {
      ...base(c), legend: { show: false }, grid: { left: 150, right: 30, top: 10, bottom: 44 },
      tooltip: { ...base(c).tooltip, trigger: 'item', formatter: (p: { dataIndex: number }) => { const i = order[p.dataIndex], q = ci(i); return `<b>${VAR[net.keys[i] as VarKey].label}</b><br/>Net = ${fmtSigned(net.net[i])} (${net.net[i] >= 0 ? 'net transmitter' : 'net receiver'})<br/>To = ${fmt(net.to[i])} · From = ${fmt(net.from[i])}<br/>${q ? `90% CI ${fmtSigned(q[0])} – ${fmtSigned(q[1])}${crossesZero(q) ? ' — includes 0' : ''}` : 'CI computing…'}`; } },
      xAxis: { type: 'value', ...axis(c, 'Net dependency = To − From (zero baseline)') },
      yAxis: { type: 'category', data: order.map((i) => `${net.net[i] >= 0 ? '▲' : '▼'} ${VAR[net.keys[i] as VarKey].label}`), ...axis(c, ''), splitLine: { show: false }, axisLabel: { color: c.ink, fontSize: 11 } },
      series: [
        { type: 'bar', data: order.map((i) => { const q = ci(i), weak = q ? crossesZero(q) : false; return { value: net.net[i], itemStyle: { color: net.net[i] >= 0 ? c.transmit : c.receive, opacity: weak ? 0.45 : 0.95, borderRadius: 3, decal: weak ? { symbol: 'none', dashArrayX: [1, 0], dashArrayY: [3, 3], rotation: -Math.PI / 4, color: 'rgba(0,0,0,0.35)' } : undefined } }; }), barWidth: '58%' },
        { type: 'custom', silent: true, z: 5, data: order.map((i, row) => { const q = ci(i); return q ? [q[0], q[1], row] : [NaN, NaN, row]; }),
          renderItem: (_p: unknown, api: { value: (i: number) => number; coord: (v: number[]) => number[] }) => {
            if (!Number.isFinite(api.value(0))) return { type: 'group', children: [] };
            const a = api.coord([api.value(0), api.value(2)]), b = api.coord([api.value(1), api.value(2)]), st = { stroke: c.ink, lineWidth: 1.4 };
            return { type: 'group', children: [{ type: 'line', shape: { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }, style: st }, { type: 'line', shape: { x1: a[0], y1: a[1] - 4, x2: a[0], y2: a[1] + 4 }, style: st }, { type: 'line', shape: { x1: b[0], y1: b[1] - 4, x2: b[0], y2: b[1] + 4 }, style: st }] };
          } },
      ],
    };
  }, [net, boot, c]);
  return <EChart option={option as never} height={height} name={name} />;
}

export function DependencyTable({ net, c, spark }: { net: Network; c: Colors; spark?: Record<string, (number | null)[]> }) {
  const max = Math.max(...net.D.flat().map(Math.abs), 1e-9), maxNet = Math.max(...net.net.map(Math.abs), 1e-9);
  return (
    <div className="overflow-x-auto">
      <table className="data">
        <thead><tr><th>i depends on k →</th>{net.keys.map((k) => <th key={k} title={VAR[k as VarKey].label}>{VAR[k as VarKey].short}</th>)}<th className="!text-ink">From</th>{spark && <th>Net over time</th>}</tr></thead>
        <tbody>
          {net.keys.map((k, i) => (
            <tr key={k}>
              <td className="whitespace-nowrap font-medium"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: c.v(k) }} />{VAR[k as VarKey].label}</td>
              {net.D[i].map((d, j) => <td key={j} className="mono" style={{ background: i === j ? 'transparent' : c.div(d / max) }} title={i === j ? '' : `D(${VAR[k as VarKey].short}, ${VAR[net.keys[j] as VarKey].short}) = ${d.toFixed(5)} · pairwise n = ${net.n[i][j]}`}>{i === j ? '0' : d.toFixed(3).replace('-', '−')}</td>)}
              <td className="mono font-semibold">{fmt(net.from[i])}</td>
              {spark && <td><Sparkline values={spark[k] ?? []} color={c.v(k)} /></td>}
            </tr>
          ))}
          <tr><td className="font-semibold">To</td>{net.to.map((v, j) => <td key={j} className="mono font-semibold">{fmt(v)}</td>)}<td className="mono font-semibold text-accent" title="Total dependency = mean(From)">{fmt(net.total, 4)}</td>{spark && <td />}</tr>
          <tr><td className="font-semibold">Net = To − From</td>{net.net.map((v, j) => <td key={j} className="mono font-semibold" style={{ background: c.div(v / maxNet) }}>{v >= 0 ? '▲' : '▼'} {fmtSigned(v)}</td>)}<td className="text-[10.5px] text-mute">total</td>{spark && <td />}</tr>
        </tbody>
      </table>
    </div>
  );
}

export default function NetworkPage() {
  const s = useApp(), c = useColors(), id = useFilterId();
  const { net, cols } = useNetwork(), { boot, progress } = useBootstrap(net, cols, id);
  const cmpP = PERIODS.find((p) => p.id === s.cmp), other = useNetwork(cmpP ? { from: cmpP.from, to: cmpP.to } : undefined).net;
  const rolling = useRolling(s.W);
  const [view, setView] = useState<'2d' | '3d'>('2d'), [sel, setSel] = useState<string | null>(null), [t, setT] = useState(0), [playing, setPlaying] = useState(false);
  const raf = useRef(0);
  const graph = useMemo(() => graphFrom(net, boot, s.top50), [net, boot, s.top50]);
  const shown = useMemo(() => (cmpP && t > 0 ? blend(net, other, t) : graph), [cmpP, t, net, other, graph]);
  const graphB = useMemo(() => graphFrom(other, null, s.top50), [other, s.top50]);
  useEffect(() => {
    if (!playing) return;
    if (reducedMotion()) { setT(1); setPlaying(false); return; }
    const t0 = performance.now(), from = t >= 1 ? 0 : t;
    const tick = (now: number) => { const v = Math.min(1, from + (now - t0) / 3000); setT(v); if (v < 1) raf.current = requestAnimationFrame(tick); else setPlaying(false); };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const spark = useMemo(() => (rolling ? Object.fromEntries(net.keys.map((k) => [k, rolling.map((w) => w.net[k] ?? null)])) : undefined), [rolling, net.keys]);
  const ok = net.keys.length >= 3, si = sel ? net.keys.indexOf(sel) : -1;
  const exports = [
    { label: 'JSON', run: () => download('dependency-network.json', JSON.stringify({ scope: scopeLabel(s.country, s.from, s.to), keys: net.keys, C: net.C, n: net.n, D: net.D, E: net.E, to: net.to, from: net.from, net: net.net, total: net.total, edges: graph.links, bootstrap: boot }, null, 1), 'application/json') },
    { label: 'GraphML', run: () => download('dependency-network.graphml', toGraphML(graph.nodes.map((n) => ({ ...n, label: VAR[n.id as VarKey].label })), graph.links), 'application/xml') },
  ];
  const ciOf = (k: string) => { const i = boot ? boot.keys.indexOf(k) : -1; return i >= 0 ? boot!.net[i] : null; };

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Dependency Network">An arrow i → k means k depends on i more than i depends on k (E(i,k) = D(k,i) − D(i,k) &gt; 0), measured with partial Kendall correlations as in Arfaoui et al. (2023). These are asymmetric statistical dependencies — not proof of causation.</PageHead>
      <Panel title={`Directed network · ${scopeLabel(s.country, s.from, s.to)}`}
        subtitle="Node size = |Net| · ▲ warm = net transmitter, ▼ cool = net receiver · ring = variable family · square = macro-financial, circle = energy · edge width & particle speed ∝ |E| · dashed/faded = 90% bootstrap CI crosses 0. Click a node."
        right={<>
          <Seg value={view} onChange={setView} options={[{ value: '2d', label: '2D' }, { value: '3d', label: '3D' }]} />
          <Toggle checked={s.top50} onChange={(top50) => s.set({ top50 })} label="Top 50% of edges" />
          <label className="flex items-center gap-1.5 text-xs text-mute">Compare with
            <select value={s.cmp} onChange={(e) => { s.set({ cmp: e.target.value }); setT(0); }}><option value="">— off —</option>{PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          </label>
        </>}>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-mute">
          <Badge>{net.keys.length} nodes · {graph.links.length} edges shown</Badge><LowN n={net.minPairN} label="min pairwise n" />
          <Badge tone={boot ? 'accent' : 'mute'}>{boot ? `bootstrap: ${boot.valid}/${boot.B} valid resamples by country-year` : `bootstrap ${Math.round(progress * 100)}%`}</Badge>
          {net.dropped.map((d) => <Badge key={d.key} tone="warn">{VAR[d.key as VarKey].short} dropped: {d.reason}</Badge>)}
          {net.guarded > 0 && <Badge tone="warn">{net.guarded} partial correlations guarded (|τ| → 1)</Badge>}
        </div>
        {!ok ? <Note tone="warn">Fewer than three variables have at least {MIN_PAIR_N} overlapping observations for this selection, so a dependency network cannot be computed honestly. Widen the period or use the pooled panel.</Note> : (
          <div className={`grid gap-4 ${cmpP || sel ? 'lg:grid-cols-2' : ''}`}>
            <div className="min-w-0">
              {cmpP && <div className="mb-1 text-xs font-medium">{t > 0 ? `Morph ${Math.round(t * 100)}% → ${cmpP.label}` : `A · ${scopeLabel(s.country, s.from, s.to)}`}</div>}
              {view === '2d' ? <ForceNetwork data={shown} selected={sel} onSelect={setSel} extraExports={exports} />
                : <Suspense fallback={<p className="p-8 text-sm text-mute">Loading 3D…</p>}><Network3D data={shown} selected={sel} onSelect={setSel} fallback={<ForceNetwork data={shown} selected={sel} onSelect={setSel} />} /></Suspense>}
            </div>
            {cmpP && !sel && (
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs font-medium">B · {cmpP.label} <LowN n={other.minPairN} label="min n" />
                  <Btn onClick={() => setPlaying((p) => !p)} title="Animate A into B">{playing ? <Pause size={12} /> : <Play size={12} />} Morph A → B</Btn>
                  <div className="w-40"><Slider label="t" value={t} min={0} max={1} step={0.01} onChange={(v) => { setPlaying(false); setT(v); }} fmt={(v) => v.toFixed(2)} /></div>
                </div>
                {other.keys.length >= 3 ? <ForceNetwork data={graphB} name="dependency-network-B" /> : <Note tone="warn">Period B has too little overlap to compute a network.</Note>}
              </div>
            )}
            {sel && si >= 0 && (
              <aside className="rounded-xl border border-line/10 p-4" aria-label="Node details">
                <div className="flex items-start justify-between"><h3 className="font-display text-lg font-semibold" style={{ color: c.v(sel) }}>{VAR[sel as VarKey].label}</h3><Btn onClick={() => setSel(null)} title="Close"><X size={13} /></Btn></div>
                <p className="text-xs text-mute">{VAR[sel as VarKey].unit}{VAR[sel as VarKey].note ? ` · ${VAR[sel as VarKey].note}` : ''}</p>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {[['To', net.to[si], 'how much it shapes the system'], ['From', net.from[si], 'how much it depends on the system'], ['Net', net.net[si], net.net[si] >= 0 ? '▲ net transmitter' : '▼ net receiver']].map(([l, v, d]) => (
                    <div key={l as string} className="rounded-lg border border-line/10 p-2"><div className="text-[10.5px] uppercase tracking-wider text-mute">{l}</div><div className="num text-lg font-semibold">{l === 'Net' ? fmtSigned(v as number) : fmt(v as number)}</div><div className="text-[10.5px] leading-tight text-mute">{d}</div></div>))}
                </div>
                <p className="mt-2 text-xs text-mute">{ciOf(sel) ? <>Net 90% CI: <span className="mono text-ink">{fmtSigned(ciOf(sel)![0])} – {fmtSigned(ciOf(sel)![1])}</span>{crossesZero(ciOf(sel)!) && <span className="text-warn"> · includes 0</span>}</> : 'CI computing…'}</p>
                {(['out', 'in'] as const).map((dir) => {
                  const list = graphFrom(net, boot).links.filter((l) => (dir === 'out' ? l.source : l.target) === sel).slice(0, 4);
                  return (
                    <div key={dir} className="mt-3">
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-mute">{dir === 'out' ? 'Strongest outgoing (it drives →)' : 'Strongest incoming (→ drives it)'}</div>
                      {list.length === 0 && <p className="text-xs text-mute">none</p>}
                      {list.map((l) => { const o = dir === 'out' ? l.target : l.source; return (
                        <button key={o} onClick={() => setSel(o)} className="flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs hover:bg-line/5">
                          <span>{dir === 'out' ? '→' : '←'} {VAR[o as VarKey].label}</span><span className="mono text-mute">|E| {l.e.toFixed(4)} · n {l.n}{l.faded ? ' · CI∋0' : ''}</span>
                        </button>); })}
                    </div>);
                })}
              </aside>
            )}
          </div>
        )}
      </Panel>
      {ok && <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="To / From / Net table" subtitle={`Cell (row i, column k) = D(i,k), the dependency of i on k. Row sums = From, column sums = To, corner = total dependency = mean(From). Sparklines: Net across rolling ${s.W}-year windows.`}><DependencyTable net={net} c={c} spark={spark} /></Panel>
        <Panel title="Net dependency per node" subtitle="Bars start at zero; whiskers = 90% bootstrap CI; hatched, faded bars have a CI that includes 0."><NetBars net={net} boot={boot} c={c} /></Panel>
      </div>}
      {ok && cmpP && other.keys.length >= 3 && (
        <Panel title={`Period comparison · A (${scopeLabel(s.country, s.from, s.to)}) vs B (${cmpP.label})`}>
          <table className="data"><thead><tr><th>Node</th><th>Net A</th><th>Net B</th><th>Δ (B − A)</th><th>Role change</th></tr></thead><tbody>
            {net.keys.filter((k) => other.keys.includes(k)).map((k) => { const x = net.net[net.keys.indexOf(k)], y = other.net[other.keys.indexOf(k)]; return (
              <tr key={k}><td>{VAR[k as VarKey].label}</td><td className="mono">{fmtSigned(x)}</td><td className="mono">{fmtSigned(y)}</td><td className="mono" style={{ background: c.div((y - x) / 0.4) }}>{fmtSigned(y - x)}</td><td className="text-mute">{x >= 0 === y >= 0 ? 'same' : x >= 0 ? 'transmitter → receiver' : 'receiver → transmitter'}</td></tr>); })}
          </tbody></table>
          <div className="mt-2 flex gap-2 text-xs text-mute">Total dependency: A {fmt(net.total, 4)} · B {fmt(other.total, 4)}</div>
        </Panel>
      )}
    </div>
  );
}
