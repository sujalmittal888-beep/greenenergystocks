/** Rolling-window (W years, pooled, step 1 year) dependency networks, MSTs and edge-survival ratios. */
import type { Row } from '@/data/schema';
import type { VarKey } from '@/data/constants';
import { computeNetwork, type Network } from './dependency';
import { edgeId, mst, treeCentrality } from './mst';
import { toColumns } from './panel';

export interface WindowResult {
  start: number; end: number; nObs: number; keys: string[]; minPairN: number;
  total: number; integration: number; L: number;
  net: Record<string, number>; to: Record<string, number>; from: Record<string, number>;
  degree: Record<string, number>; mstEdges: string[]; dropped: string[];
}

export function summarise(net: Network, start: number, end: number): WindowResult {
  const rec = (a: number[]) => Object.fromEntries(net.keys.map((k, i) => [k, a[i]!]));
  const ok = net.keys.length >= 3;
  const tree = ok ? mst(net.C) : { edges: [], L: NaN, integration: NaN };
  const cen = ok ? treeCentrality(net.keys.length, tree.edges) : { degree: [] as number[] };
  return {
    start, end, nObs: net.nObs, keys: net.keys, minPairN: net.minPairN,
    total: ok ? net.total : NaN, integration: tree.integration, L: tree.L,
    net: rec(net.net), to: rec(net.to), from: rec(net.from), degree: rec(cen.degree),
    mstEdges: tree.edges.map((e) => edgeId(net.keys[e.a]!, net.keys[e.b]!)),
    dropped: net.dropped.map((d) => d.key),
  };
}
export function windowNetwork(rows: Row[], keys: VarKey[], start: number, end: number, minN: number): WindowResult {
  const sub = rows.filter((r) => r.year >= start && r.year <= end);
  return summarise(computeNetwork(toColumns(sub, keys), keys, minN, false), start, end);
}
export function rollingNetworks(rows: Row[], keys: VarKey[], W: number, minN: number, first = 2001, last = 2023): WindowResult[] {
  const out: WindowResult[] = [];
  for (let end = first + W - 1; end <= last; end++) out.push(windowNetwork(rows, keys, end - W + 1, end, minN));
  return out;
}
/** σ(t,k) = |E(t) ∩ E(t−1) ∩ … ∩ E(t−k)| / (N_t − 1); null for the first k windows. */
export function survival(windows: WindowResult[], k: number): (number | null)[] {
  return windows.map((w, t) => {
    if (t < k || w.mstEdges.length === 0) return null;
    let keep = new Set(w.mstEdges);
    for (let s = 1; s <= k; s++) { const prev = new Set(windows[t - s]!.mstEdges); keep = new Set([...keep].filter((e) => prev.has(e))); }
    return keep.size / w.mstEdges.length;
  });
}
