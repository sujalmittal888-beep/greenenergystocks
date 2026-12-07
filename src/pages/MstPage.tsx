import { useMemo, useState } from 'react';
import { EChart, axis, base } from '@/components/charts/EChart';
import { MstTree } from '@/components/charts/MstTree';
import { Badge, LowN, Note, PageHead, Panel, Seg, Stat } from '@/components/ui';
import { VAR, type VarKey } from '@/data/constants';
import { periodNetworks } from '@/lib/findings';
import { fmt, mst, treeCentrality } from '@/lib/stats';
import { useColors, useKeys, useNetwork, usePanel } from '@/state/hooks';
import { scopeLabel } from '@/state/misc';
import { useApp } from '@/state/store';

type Metric = 'degree' | 'closeness' | 'betweenness';
export default function MstPage() {
  const { net } = useNetwork(), c = useColors(), s = useApp(), panel = usePanel(), keys = useKeys();
  const [metric, setMetric] = useState<Metric>('betweenness');
  const ok = net.keys.length >= 3;
  const tree = useMemo(() => (ok ? mst(net.C) : null), [net, ok]), cen = useMemo(() => (tree ? treeCentrality(net.keys.length, tree.edges) : null), [tree, net.keys.length]);
  const cross = tree?.edges.filter((e) => (VAR[net.keys[e.a] as VarKey].family === 'macro') !== (VAR[net.keys[e.b] as VarKey].family === 'macro')).length ?? 0;
  const bump = useMemo(() => {
    const per = periodNetworks(panel.rows, keys, s.country).map(({ period, net: n }) => {
      if (n.keys.length < 3) return { period, rank: {} as Record<string, number>, n };
      const cn = treeCentrality(n.keys.length, mst(n.C).edges)[metric];
      const order = n.keys.map((_, i) => i).sort((a, b) => cn[b] - cn[a]);
      return { period, n, rank: Object.fromEntries(order.map((i) => [n.keys[i], 1 + order.findIndex((j) => cn[j] === cn[i])])) };
    });
    const cats = per.map((p) => p.period.label.replace(/ ·.*/, '').replace('Full sample ', 'Full '));
    return { per, option: {
      ...base(c), grid: { left: 44, right: 96, top: 30, bottom: 40 },
      tooltip: { ...base(c).tooltip, trigger: 'item', formatter: (p: { seriesName: string; name: string; value: number }) => `${p.seriesName}<br/>${p.name}: rank <b>${p.value}</b> by ${metric}` },
      xAxis: { type: 'category', data: cats, ...axis(c, ''), splitLine: { show: false } },
      yAxis: { type: 'value', inverse: true, min: 1, max: keys.length, interval: 1, ...axis(c, `Rank by ${metric} (1 = most central)`, { nameGap: 28 }) },
      series: keys.map((k) => ({ name: VAR[k].label, type: 'line', data: per.map((p) => p.rank[k] ?? null), connectNulls: false, symbol: VAR[k].family === 'macro' ? 'rect' : 'circle', symbolSize: 9, lineStyle: { color: c.v(k), width: 2 }, itemStyle: { color: c.v(k) }, endLabel: { show: true, formatter: VAR[k].short, color: c.v(k), fontSize: 10.5 }, emphasis: { focus: 'series' } })),
    } };
  }, [panel, keys, s.country, metric, c]);

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="MST & Centrality">The minimum spanning tree keeps only the N − 1 strongest links of the correlation structure, using the metric distance md(i,j) = √(2(1 − τ)). Short edges = tightly coupled variables.</PageHead>
      {!ok || !tree || !cen ? <Note tone="warn">Not enough overlapping observations to build a tree for this selection.</Note> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Normalised tree length L" sub="mean MST edge distance">{fmt(tree.L, 4)}</Stat>
          <Stat label="Integration index 1/L" sub="higher = more tightly integrated">{fmt(tree.integration, 4)}</Stat>
          <Stat label="Energy ↔ macro bridges" sub={`of ${tree.edges.length} MST edges`}>{cross}</Stat>
          <Stat label="Most central (betweenness)" sub="share of node pairs routed through it">{VAR[net.keys[cen.betweenness.indexOf(Math.max(...cen.betweenness))] as VarKey].short}</Stat>
        </div>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Panel title={`Minimum spanning tree · ${scopeLabel(s.country, s.from, s.to)}`} subtitle="Edge length ∝ distance (labelled). Circles = energy nodes, squares = macro-financial nodes; dashed warm edges bridge the two clusters. Node size grows with degree."
            right={<LowN n={net.minPairN} label="min pairwise n" />}>
            <MstTree keys={net.keys} edges={tree.edges} cen={cen} />
          </Panel>
          <Panel title="Centrality" subtitle="Degree = MST neighbours · closeness = (N−1) / Σ path distance · betweenness = share of node pairs whose tree path passes through the node.">
            <table className="data"><thead><tr><th>Node</th><th>Family</th><th>Degree</th><th>Closeness</th><th>Betweenness</th></tr></thead><tbody>
              {net.keys.map((_, i) => i).sort((a, b) => cen.betweenness[b] - cen.betweenness[a] || cen.degree[b] - cen.degree[a]).map((i) => (
                <tr key={i}><td><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: c.v(net.keys[i]) }} />{VAR[net.keys[i] as VarKey].label}</td><td className="text-mute">{VAR[net.keys[i] as VarKey].family === 'macro' ? '■ macro' : '● energy'}</td>
                  <td className="mono">{cen.degree[i]}</td><td className="mono">{fmt(cen.closeness[i])}</td><td className="mono" style={{ background: c.seq(cen.betweenness[i] * 0.8) }}>{fmt(cen.betweenness[i])}</td></tr>))}
            </tbody></table>
          </Panel>
        </div>
      </>}
      <Panel title="Centrality ranks across periods" subtitle="Bump chart: rank 1 at the top. Gaps mean the node was dropped in that period for insufficient overlap. Ties share a rank."
        right={<Seg value={metric} onChange={setMetric} options={[{ value: 'betweenness', label: 'Betweenness' }, { value: 'closeness', label: 'Closeness' }, { value: 'degree', label: 'Degree' }]} />}>
        <EChart option={bump.option as never} height={380} name={`centrality-bump-${metric}`} />
        <div className="mt-2 flex flex-wrap gap-1.5">{bump.per.map((p) => <Badge key={p.period.id} tone={p.n.minPairN < 15 ? 'warn' : 'mute'}>{p.period.label.replace(/ ·.*/, '')}: {p.n.keys.length} nodes · min n = {p.n.minPairN}</Badge>)}</div>
      </Panel>
    </div>
  );
}
