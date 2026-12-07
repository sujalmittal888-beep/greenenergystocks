/**
 * Minimum spanning tree on the metric distance md(i,j) = √(2(1 − C(i,j))) (Paper 1, eqs. 5–10),
 * tree centralities, normalised tree length L and the integration index 1/L.
 */
export interface MstEdge { a: number; b: number; d: number }
export interface Mst { edges: MstEdge[]; L: number; integration: number }
export interface Centrality { degree: number[]; closeness: number[]; betweenness: number[] }

export const metricDistance = (c: number) => Math.sqrt(2 * (1 - c));

export function mst(C: number[][]): Mst {
  const N = C.length;
  const all: MstEdge[] = [];
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) all.push({ a: i, b: j, d: metricDistance(C[i]![j]!) });
  all.sort((x, y) => x.d - y.d || x.a - y.a || x.b - y.b);
  const parent = Array.from({ length: N }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x]!)));
  const edges: MstEdge[] = [];
  for (const e of all) {
    const ra = find(e.a), rb = find(e.b);
    if (ra !== rb) { parent[ra] = rb; edges.push(e); if (edges.length === N - 1) break; }
  }
  const L = edges.length ? edges.reduce((s, e) => s + e.d, 0) / edges.length : NaN;
  return { edges, L, integration: 1 / L };
}

/** Degree, closeness (weighted MST path lengths) and betweenness (share of node pairs routed through i). */
export function treeCentrality(N: number, edges: MstEdge[]): Centrality {
  const adj: { to: number; d: number }[][] = Array.from({ length: N }, () => []);
  for (const e of edges) { adj[e.a]!.push({ to: e.b, d: e.d }); adj[e.b]!.push({ to: e.a, d: e.d }); }
  const degree = adj.map((a) => a.length);
  const closeness = new Array<number>(N).fill(0);
  const between = new Array<number>(N).fill(0);
  for (let s = 0; s < N; s++) {
    const dist = new Array<number>(N).fill(Infinity), prev = new Array<number>(N).fill(-1);
    dist[s] = 0;
    const stack = [s];
    while (stack.length) {
      const u = stack.pop()!;
      for (const { to, d } of adj[u]!) if (dist[to] === Infinity) { dist[to] = dist[u]! + d; prev[to] = u; stack.push(to); }
    }
    const sum = dist.reduce((a, b, i) => (i === s || b === Infinity ? a : a + b), 0);
    closeness[s] = sum > 0 ? (N - 1) / sum : 0;
    for (let t = s + 1; t < N; t++) {
      if (dist[t] === Infinity) continue;
      for (let u = prev[t]!; u !== s && u !== -1; u = prev[u]!) between[u]!++;
    }
  }
  const norm = ((N - 1) * (N - 2)) / 2;
  return { degree, closeness, betweenness: between.map((b) => (norm > 0 ? b / norm : 0)) };
}
export const edgeId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
