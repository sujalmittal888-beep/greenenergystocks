import { VAR, type VarKey } from '@/data/constants';
import type { Centrality, MstEdge } from '@/lib/stats';
import { useColors } from '@/state/hooks';
import { SvgFrame } from './SvgFrame';

/** Radial MST: every edge is drawn with length ∝ metric distance md = √(2(1−τ)). Circle = energy, square = macro-financial. */
export function MstTree({ keys, edges, cen, height = 520 }: { keys: string[]; edges: MstEdge[]; cen: Centrality; height?: number }) {
  const c = useColors();
  const N = keys.length;
  const adj: { to: number; d: number }[][] = keys.map(() => []);
  edges.forEach((e) => { adj[e.a]!.push({ to: e.b, d: e.d }); adj[e.b]!.push({ to: e.a, d: e.d }); });
  const root = keys.map((_, i) => i).sort((a, b) => cen.degree[b]! - cen.degree[a]! || cen.betweenness[b]! - cen.betweenness[a]!)[0] ?? 0;
  const pos: [number, number][] = keys.map(() => [0, 0]);
  const leaves = (u: number, p: number): number => { const k = adj[u]!.filter((x) => x.to !== p); return k.length ? k.reduce((a, x) => a + leaves(x.to, u), 0) : 1; };
  const place = (u: number, p: number, a0: number, a1: number) => {
    const kids = adj[u]!.filter((x) => x.to !== p), total = kids.reduce((a, x) => a + leaves(x.to, u), 0);
    let a = a0;
    for (const k of kids) {
      const span = ((a1 - a0) * leaves(k.to, u)) / total, th = a + span / 2;
      pos[k.to] = [pos[u]![0] + k.d * Math.cos(th), pos[u]![1] + k.d * Math.sin(th)];
      place(k.to, u, a, a + span); a += span;
    }
  };
  if (N) place(root, -1, 0, 2 * Math.PI);
  return (
    <SvgFrame height={height} name="mst" label="Minimum spanning tree of the dependency network, edge length proportional to metric distance">
      {(w) => {
        const xs = pos.map((p) => p[0]), ys = pos.map((p) => p[1]), pad = 58;
        const s = Math.min((w - 2 * pad) / (Math.max(...xs) - Math.min(...xs) || 1), (height - 2 * pad) / (Math.max(...ys) - Math.min(...ys) || 1));
        const ox = (w - s * (Math.max(...xs) + Math.min(...xs))) / 2, oy = (height - s * (Math.max(...ys) + Math.min(...ys))) / 2;
        const P = (i: number): [number, number] => [ox + s * pos[i]![0], oy + s * pos[i]![1]];
        return (
          <g>
            {edges.map((e) => {
              const [x1, y1] = P(e.a), [x2, y2] = P(e.b);
              const cross = (VAR[keys[e.a] as VarKey].family === 'macro') !== (VAR[keys[e.b] as VarKey].family === 'macro');
              return (
                <g key={`${e.a}-${e.b}`}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={cross ? c.transmit : c.mute} strokeOpacity={0.75} strokeWidth={cross ? 2.2 : 1.4} strokeDasharray={cross ? '5 3' : undefined}>
                    <title>{`${VAR[keys[e.a] as VarKey].label} — ${VAR[keys[e.b] as VarKey].label}: distance ${e.d.toFixed(3)}${cross ? ' (links an energy node to a macro-financial node)' : ''}`}</title>
                  </line>
                  <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} textAnchor="middle" fontSize={9.5} fill={c.mute} className="mono">{e.d.toFixed(2)}</text>
                </g>
              );
            })}
            {keys.map((k, i) => {
              const [x, y] = P(i), r = 9 + 3.5 * cen.degree[i]!, macro = VAR[k as VarKey].family === 'macro';
              return (
                <g key={k}>
                  {macro ? <rect x={x - r} y={y - r} width={2 * r} height={2 * r} rx={4} fill={c.v(k)} fillOpacity={0.9} stroke={c.ink} strokeOpacity={0.5} /> : <circle cx={x} cy={y} r={r} fill={c.v(k)} fillOpacity={0.9} stroke={c.ink} strokeOpacity={0.5} />}
                  <title>{`${VAR[k as VarKey].label}: degree ${cen.degree[i]}, closeness ${cen.closeness[i]!.toFixed(3)}, betweenness ${cen.betweenness[i]!.toFixed(3)}`}</title>
                  <text x={x} y={y + r + 13} textAnchor="middle" fontSize={11.5} fontWeight={600} fill={c.ink}>{VAR[k as VarKey].short}</text>
                </g>
              );
            })}
          </g>
        );
      }}
    </SvgFrame>
  );
}
