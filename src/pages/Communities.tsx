import { useMemo, useState } from 'react';
import { EChart, axis, base } from '@/components/charts/EChart';
import { ForceNetwork } from '@/components/charts/ForceNetwork';
import { Badge, LowN, Note, PageHead, Panel, Seg, Stat } from '@/components/ui';
import { VAR, type VarKey } from '@/data/constants';
import { graphFrom } from '@/lib/graphModel';
import { HUB_Z, ROLE_NAMES, computeRoles, fmt } from '@/lib/stats';
import { useColors, useNetwork } from '@/state/hooks';
import { scopeLabel } from '@/state/misc';
import { useApp } from '@/state/store';

const PAL = ['#F472B6', '#34D399', '#FBBF24', '#60A5FA', '#A78BFA', '#F87171'], PAL_CB = ['#CC79A7', '#009E73', '#F0E442', '#0072B2', '#E69F00', '#D55E00'], SYMS = ['circle', 'rect', 'triangle', 'diamond', 'pin', 'arrow'];

export default function Communities() {
  const { net } = useNetwork(), c = useColors(), s = useApp();
  const [basis, setBasis] = useState<'tau' | 'e'>('tau');
  const roles = useMemo(() => computeRoles(net.keys, (basis === 'tau' ? net.C : net.E).map((r, i) => r.map((v, j) => (i === j ? 0 : Math.abs(v))))), [net, basis]);
  const graph = useMemo(() => graphFrom(net, null, true), [net]);
  const pal = c.cb ? PAL_CB : PAL, commOf = Object.fromEntries(roles.nodes.map((n) => [n.key, n.community]));
  const top = roles.nodes.find((n) => n.z === roles.maxZ);
  const option = useMemo(() => {
    const zs = roles.nodes.map((n) => n.z), y0 = Math.min(-2, Math.floor(Math.min(...zs, 0) - 0.5)), y1 = Math.max(3.4, Math.ceil(Math.max(...zs, 0) + 0.5));
    const area = (name: string, x0: number, x1: number, a: number, b: number, col: string) => [{ name, xAxis: x0, yAxis: a, itemStyle: { color: col, opacity: 0.1 } }, { xAxis: x1, yAxis: b }];
    return {
      ...base(c), legend: { show: false },
      tooltip: { ...base(c).tooltip, trigger: 'item', formatter: (p: { data: { k: string; value: number[]; role: number; comm: number } }) => `<b>${VAR[p.data.k as VarKey].label}</b><br/>community C${p.data.comm + 1}<br/>z = ${fmt(p.data.value[1])} · P = ${fmt(p.data.value[0])}<br/>${ROLE_NAMES[p.data.role]}` },
      xAxis: { type: 'value', min: 0, max: 1, ...axis(c, 'Participation coefficient P (0 = all links inside own module)') },
      yAxis: { type: 'value', min: y0, max: y1, ...axis(c, 'Within-module degree z-score', { nameGap: 36 }) },
      series: [{
        type: 'scatter', symbolSize: 15,
        data: roles.nodes.map((n) => ({ value: [n.P, n.z], k: n.key, role: n.role, comm: n.community, symbol: SYMS[n.community % 6], itemStyle: { color: pal[n.community % 6], borderColor: c.ink, borderWidth: 1 } })),
        label: { show: true, position: 'right', color: c.ink, fontSize: 10.5, formatter: (p: { data: { k: string } }) => VAR[p.data.k as VarKey].short },
        markLine: { silent: true, symbol: 'none', lineStyle: { color: '#FBBF24', type: 'dashed' }, label: { formatter: `hub threshold z = ${HUB_Z}`, color: c.mute, fontSize: 10, position: 'insideMiddleBottom' }, data: [{ yAxis: HUB_Z }] },
        markArea: { silent: true, label: { color: c.mute, fontSize: 9.5, position: 'insideBottomLeft' }, data: [
          area('R1', 0, 0.05, y0, HUB_Z, '#64748B'), area('R2 peripheral', 0.05, 0.62, y0, HUB_Z, '#38BDF8'), area('R3 connector', 0.62, 0.8, y0, HUB_Z, '#34D399'), area('R4 kinless', 0.8, 1, y0, HUB_Z, '#A78BFA'),
          area('R5 provincial hub', 0, 0.3, HUB_Z, y1, '#FBBF24'), area('R6 connector hub', 0.3, 0.75, HUB_Z, y1, '#FB923C'), area('R7 kinless hub', 0.75, 1, HUB_Z, y1, '#F43F5E'),
        ] },
      }],
    };
  }, [roles, c, pal]);
  if (net.keys.length < 3) return <div className="p-6"><PageHead title="Communities & Roles" /><Note tone="warn">Not enough overlapping observations for this selection.</Note></div>;
  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Communities & Roles">Louvain community detection and the Guimerà–Amaral role cartography that Maria, Ballini & Souza (2023) apply to a citation network — applied here to the variable network instead.</PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Communities (Louvain)" sub={`modularity Q = ${fmt(roles.modularity)}`}>{roles.nCommunities}</Stat>
        <Stat label="Largest z observed" sub={top ? VAR[top.key as VarKey].label : ''}>{fmt(roles.maxZ, 2)}</Stat>
        <Stat label={`Hubs (z ≥ ${HUB_Z})`} sub={roles.hubs.length ? roles.hubs.map((k) => VAR[k as VarKey].short).join(', ') : 'none in this network'}>{roles.hubs.length}</Stat>
        <Stat label="Graph basis" sub="undirected, weighted, complete">{basis === 'tau' ? '|τ|' : '|E|'}</Stat>
      </div>
      <Note tone="warn">With only {net.keys.length} nodes a module holds a handful of variables, so a within-module z-score of {HUB_Z} is mathematically hard or impossible to reach (in a module of m nodes, |z| ≤ √(m − 1)). The largest z observed here is {fmt(roles.maxZ, 2)}{roles.hubs.length ? '' : ' — no node qualifies as a hub, and that is the honest result'}. Low modularity also means the partition is weak; read the roles as descriptive.</Note>
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title={`Louvain communities · ${scopeLabel(s.country, s.from, s.to)}`} subtitle="Fill colour = community (also listed below); ring = variable family. Arrows show the top 50% of net-dependency edges for orientation."
          right={<><Seg value={basis} onChange={setBasis} options={[{ value: 'tau', label: 'Weights |τ|' }, { value: 'e', label: 'Weights |E|' }]} /><LowN n={net.minPairN} label="min n" /></>}>
          <ForceNetwork data={graph} height={440} fill={(id) => pal[(commOf[id] ?? 0) % 6]} name="communities" />
          <div className="mt-2 space-y-1">{Array.from({ length: roles.nCommunities }, (_, k) => (
            <div key={k} className="flex flex-wrap items-center gap-1.5 text-xs"><Badge><span className="h-2 w-2 rounded-full" style={{ background: pal[k % 6] }} /> C{k + 1}</Badge>{roles.nodes.filter((n) => n.community === k).map((n) => <span key={n.key} className="text-mute">{VAR[n.key as VarKey].label};</span>)}</div>))}</div>
        </Panel>
        <Panel title="Role cartography · z–P plane" subtitle="Seven Guimerà–Amaral regions are shaded. Marker shape = community. R1 ultra-peripheral · R2 peripheral · R3 non-hub connector · R4 non-hub kinless · R5–R7 hubs.">
          <EChart option={option as never} height={440} name="role-cartography" />
          <table className="data mt-2"><thead><tr><th>Node</th><th>Community</th><th>z</th><th>P</th><th>Role</th></tr></thead><tbody>
            {[...roles.nodes].sort((a, b) => b.z - a.z).map((n) => <tr key={n.key}><td>{VAR[n.key as VarKey].label}</td><td>C{n.community + 1}</td><td className="mono">{fmt(n.z, 2)}</td><td className="mono">{fmt(n.P, 2)}</td><td className="text-mute">{ROLE_NAMES[n.role]}</td></tr>)}
          </tbody></table>
        </Panel>
      </div>
    </div>
  );
}
