import { crossesZero, edgesOf, topHalf, type BootResult, type Network } from './stats';

export interface GNode { id: string; net: number; to: number; from: number }
export interface GLink { source: string; target: string; e: number; n: number; tau: number; faded: boolean }
export interface GraphData { nodes: GNode[]; links: GLink[] }

/** Directed graph (i → k iff E(i,k) > 0). Edges whose 90% bootstrap CI crosses 0 are flagged `faded`. */
export function graphFrom(net: Network, boot?: BootResult | null, top50 = false): GraphData {
  const nodes = net.keys.map((id, i) => ({ id, net: net.net[i]!, to: net.to[i]!, from: net.from[i]! }));
  let edges = edgesOf(net);
  if (top50) edges = topHalf(edges);
  const links = edges.map((e) => {
    const i = boot ? boot.keys.indexOf(e.source) : -1, k = boot ? boot.keys.indexOf(e.target) : -1;
    return { ...e, faded: i >= 0 && k >= 0 ? crossesZero(boot!.e[i]![k]) : false };
  });
  return { nodes, links };
}
export const linkId = (l: { source: string; target: string }) => `${l.source}>${l.target}`;

/** Deterministic 3D spring layout (11 nodes → a hand-rolled simulation is plenty). */
export function layout3d(g: GraphData, radius = 4.2): Record<string, [number, number, number]> {
  const n = g.nodes.length, pos = g.nodes.map((_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
    return [Math.cos(a) * r * radius, y * radius, Math.sin(a) * r * radius] as [number, number, number];
  });
  const idx = new Map(g.nodes.map((d, i) => [d.id, i])), maxE = Math.max(...g.links.map((l) => l.e), 1e-9);
  for (let it = 0; it < 240; it++) {
    const f = pos.map(() => [0, 0, 0]);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const d = [0, 1, 2].map((k) => pos[a]![k]! - pos[b]![k]!), len = Math.hypot(...d) || 0.01, rep = 6 / (len * len);
      for (let k = 0; k < 3; k++) { f[a]![k]! += (d[k]! / len) * rep; f[b]![k]! -= (d[k]! / len) * rep; }
    }
    for (const l of g.links) {
      const a = idx.get(l.source)!, b = idx.get(l.target)!, d = [0, 1, 2].map((k) => pos[b]![k]! - pos[a]![k]!), len = Math.hypot(...d) || 0.01;
      const pull = 0.06 * (l.e / maxE) * (len - 2.6);
      for (let k = 0; k < 3; k++) { f[a]![k]! += (d[k]! / len) * pull; f[b]![k]! -= (d[k]! / len) * pull; }
    }
    for (let a = 0; a < n; a++) for (let k = 0; k < 3; k++) pos[a]![k] = (pos[a]![k]! + Math.max(-0.4, Math.min(0.4, f[a]![k]!))) * 0.985;
  }
  return Object.fromEntries(g.nodes.map((d, i) => [d.id, pos[i]!]));
}
