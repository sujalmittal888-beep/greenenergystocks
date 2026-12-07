/**
 * Shock-path finder — Paper 2's risk-weighted routing  min Σ(α·d_e + β·r_e)  re-imagined on the dependency network:
 *   cost_e = α·(1 − |E_e| / max|E|) + β·(1 / (n_e / max n))      (strength vs evidence)
 * Paths follow arrow direction (i → k iff E(i,k) > 0). Statistical association, NOT causality.
 */
import type { Edge } from './dependency';

export interface PathResult { nodes: string[]; cost: number; edges: (Edge & { cost: number })[] }

export function edgeCosts(edges: Edge[], alpha: number, beta: number) {
  const maxE = Math.max(...edges.map((e) => e.e), 1e-12), maxN = Math.max(...edges.map((e) => e.n), 1);
  return edges.map((e) => ({ ...e, cost: alpha * (1 - e.e / maxE) + beta * (1 / (e.n / maxN)) }));
}
export function dijkstra(edges: (Edge & { cost: number })[], source: string, target: string): PathResult | null {
  const dist = new Map<string, number>([[source, 0]]), prev = new Map<string, Edge & { cost: number }>(), done = new Set<string>();
  for (;;) {
    let u: string | null = null, best = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < best) { best = d; u = k; }
    if (u === null) return null;
    if (u === target) break;
    done.add(u);
    for (const e of edges) if (e.source === u && best + e.cost < (dist.get(e.target) ?? Infinity)) { dist.set(e.target, best + e.cost); prev.set(e.target, e); }
  }
  const path: (Edge & { cost: number })[] = [];
  for (let n = target; n !== source; ) { const e = prev.get(n)!; path.unshift(e); n = e.source; }
  return { nodes: [source, ...path.map((e) => e.target)], cost: dist.get(target)!, edges: path };
}
/** All simple directed paths with at most `maxHops` edges, cheapest first (12 nodes → exhaustive search is instant). */
export function allPaths(edges: (Edge & { cost: number })[], source: string, target: string, maxHops = 4, limit = 6): PathResult[] {
  const out: PathResult[] = [];
  const walk = (node: string, seen: string[], used: (Edge & { cost: number })[], cost: number) => {
    if (node === target) { out.push({ nodes: seen, cost, edges: used }); return; }
    if (used.length >= maxHops) return;
    for (const e of edges) if (e.source === node && !seen.includes(e.target)) walk(e.target, [...seen, e.target], [...used, e], cost + e.cost);
  };
  if (source !== target) walk(source, [source], [], 0);
  return out.sort((a, b) => a.cost - b.cost).slice(0, limit);
}
