import { ArrowLeftRight } from 'lucide-react';
import { useMemo } from 'react';
import { ForceNetwork } from '@/components/charts/ForceNetwork';
import { Badge, Btn, LowN, Note, PageHead, Panel, Slider } from '@/components/ui';
import { LOW_N, VAR, type VarKey } from '@/data/constants';
import { graphFrom, linkId } from '@/lib/graphModel';
import { allPaths, dijkstra, edgeCosts, edgesOf, fmt } from '@/lib/stats';
import { useNetwork } from '@/state/hooks';
import { scopeLabel } from '@/state/misc';
import { useApp } from '@/state/store';

export default function ShockPath() {
  const { net } = useNetwork(), s = useApp();
  const src = net.keys.includes(s.src) ? s.src : net.keys[0], dst = net.keys.includes(s.dst) ? s.dst : net.keys.at(-1)!;
  const graph = useMemo(() => graphFrom(net, null), [net]);
  const { best, alts } = useMemo(() => {
    if (net.keys.length < 3) return { best: null, alts: [] };
    const ec = edgeCosts(edgesOf(net), s.alpha, s.beta), b = dijkstra(ec, src, dst);
    return { best: b, alts: allPaths(ec, src, dst, 4, 7).filter((p) => !b || p.nodes.join() !== b.nodes.join()).slice(0, 5) };
  }, [net, src, dst, s.alpha, s.beta]);
  const L = (k: string) => VAR[k as VarKey].label, S = (k: string) => VAR[k as VarKey].short;
  if (net.keys.length < 3) return <div className="p-6"><PageHead title="Shock Path Finder" /><Note tone="warn">Not enough overlapping observations for this selection.</Note></div>;
  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Shock Path Finder">Paper 2 routes vehicles by minimising Σ(α·distance + β·risk). Here the same idea finds the cheapest route along the arrows of the dependency network, where an edge is cheap when it is strong (large |E|) and well evidenced (large pairwise n).</PageHead>
      <Note tone="warn">This is a statistical association path, not a causal mechanism. It says “dependency flows most strongly along this chain in the data”, not “a shock to the source will cause the target to move”.</Note>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title={`Strongest transmission route · ${scopeLabel(s.country, s.from, s.to)}`} subtitle="The highlighted chain carries pulses from source to target; all other edges are dimmed."
          right={<LowN n={net.minPairN} label="min pairwise n" />}>
          <ForceNetwork data={graph} height={500} highlight={best ? { nodes: best.nodes, links: best.edges.map(linkId) } : { nodes: [src, dst], links: [] }} name="shock-path" />
        </Panel>
        <div className="space-y-5">
          <Panel title="Route settings">
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-mute">Source<br /><select value={src} onChange={(e) => s.set({ src: e.target.value })}>{net.keys.map((k) => <option key={k} value={k}>{L(k)}</option>)}</select></label>
              <Btn title="Swap source and target" onClick={() => s.set({ src: dst, dst: src })}><ArrowLeftRight size={13} /></Btn>
              <label className="text-xs text-mute">Target<br /><select value={dst} onChange={(e) => s.set({ dst: e.target.value })}>{net.keys.map((k) => <option key={k} value={k}>{L(k)}</option>)}</select></label>
            </div>
            <div className="mt-3 space-y-2">
              <Slider label="α · weight on strength" value={s.alpha} min={0} max={2} step={0.05} onChange={(alpha) => s.set({ alpha })} fmt={(v) => v.toFixed(2)} />
              <Slider label="β · weight on evidence" value={s.beta} min={0} max={2} step={0.05} onChange={(beta) => s.set({ beta })} fmt={(v) => v.toFixed(2)} />
            </div>
            <p className="mono mt-3 text-[11px] leading-relaxed text-mute">cost(e) = α·(1 − |E|/max|E|) + β·(1 / (n/max n))</p>
          </Panel>
          <Panel title="Best path">
            {src === dst ? <p className="text-sm text-mute">Source and target are the same node.</p> : !best ? (
              <Note tone="warn">No directed path from {L(src)} to {L(dst)}: every arrow chain runs the other way ({S(dst)} sits upstream of {S(src)}). Try swapping source and target.</Note>
            ) : <>
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">{best.nodes.map((n, i) => <span key={n} className="flex items-center gap-1.5">{i > 0 && <span className="text-warm">→</span>}<Badge tone={i === 0 ? 'warm' : i === best.nodes.length - 1 ? 'cool' : 'mute'}>{S(n)}</Badge></span>)}</div>
              <p className="mt-2 text-xs text-mute">Total cost <span className="mono text-ink">{fmt(best.cost)}</span> over {best.edges.length} hop{best.edges.length > 1 ? 's' : ''}.</p>
              <table className="data mt-2"><thead><tr><th>Hop</th><th>|E|</th><th>τ</th><th>n</th><th>cost</th></tr></thead><tbody>
                {best.edges.map((e) => <tr key={linkId(e)}><td>{S(e.source)} → {S(e.target)}</td><td className="mono">{e.e.toFixed(4)}</td><td className="mono">{e.tau.toFixed(3).replace('-', '−')}</td><td className={`mono ${e.n < LOW_N ? 'text-warn' : ''}`}>{e.n}{e.n < LOW_N ? ' ⚠' : ''}</td><td className="mono">{fmt(e.cost)}</td></tr>)}
              </tbody></table>
            </>}
          </Panel>
          <Panel title="Alternative paths" subtitle="Next-cheapest simple directed paths with at most four hops.">
            {alts.length === 0 ? <p className="text-sm text-mute">No alternatives.</p> : (
              <ol className="space-y-1.5 text-xs">{alts.map((p, i) => (
                <li key={p.nodes.join()} className="flex items-center justify-between gap-2 rounded-lg border border-line/10 px-2.5 py-1.5"><span>{i + 2}. {p.nodes.map(S).join(' → ')}</span><span className="mono whitespace-nowrap text-mute">cost {fmt(p.cost)} · min n {Math.min(...p.edges.map((e) => e.n))}</span></li>))}</ol>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
