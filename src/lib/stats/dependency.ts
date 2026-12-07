/**
 * Partial-correlation dependency network (Arfaoui et al. 2023, eqs. 1–4; after Kenett/Sandoval).
 *   PC(i,j|k) = [C(i,j) − C(i,k)·C(j,k)] / √[(1 − C(i,k)²)(1 − C(j,k)²)]
 *   d(i,j|k)  = C(i,j) − PC(i,j|k)
 *   D(i,k)    = (1/(N−2)) Σ_{j≠i,k} d(i,j|k)        (dependency of i on k)
 *   E(i,k)    = D(k,i) − D(i,k)                     (> 0 ⇒ arrow i → k: i drives k)
 */
import { kendallPairwise } from './kendall';
import { zeros } from './util';

export type Columns = Record<string, (number | null)[]>;
export interface TauMatrix { keys: string[]; C: number[][]; n: number[][]; p: number[][] }
export interface Dependency { D: number[][]; E: number[][]; from: number[]; to: number[]; net: number[]; total: number; guarded: number }
export interface Network extends TauMatrix, Dependency {
  dropped: { key: string; reason: string }[];
  /** Smallest pairwise n among the active nodes. */
  minPairN: number;
  nObs: number;
}
export interface Edge { source: string; target: string; e: number; n: number; tau: number }

const DENOM_EPS = 1e-9;

export function tauMatrix(cols: Columns, keys: string[], withP = true): TauMatrix {
  const N = keys.length;
  const C = zeros(N), n = zeros(N), p = zeros(N);
  for (let i = 0; i < N; i++) {
    C[i]![i] = 1;
    n[i]![i] = cols[keys[i]!]!.filter((x) => x !== null).length;
    for (let j = i + 1; j < N; j++) {
      const r = kendallPairwise(cols[keys[i]!]!, cols[keys[j]!]!, withP);
      C[i]![j] = C[j]![i] = r.tau;
      n[i]![j] = n[j]![i] = r.n;
      p[i]![j] = p[j]![i] = r.p;
    }
  }
  return { keys, C, n, p };
}

/** Partial correlation, clamped to [−1, 1]. Returns null when the denominator is ~0 (|C| → 1). */
export function partialCorr(cij: number, cik: number, cjk: number): number | null {
  const den = Math.sqrt((1 - cik * cik) * (1 - cjk * cjk));
  if (!(den > DENOM_EPS)) return null;
  return Math.max(-1, Math.min(1, (cij - cik * cjk) / den));
}

export function dependencyFromC(C: number[][]): Dependency {
  const N = C.length;
  const D = zeros(N), E = zeros(N);
  let guarded = 0;
  if (N >= 3) {
    for (let i = 0; i < N; i++)
      for (let k = 0; k < N; k++) {
        if (i === k) continue;
        let s = 0;
        for (let j = 0; j < N; j++) {
          if (j === i || j === k) continue;
          const pc = partialCorr(C[i]![j]!, C[i]![k]!, C[j]![k]!);
          if (pc === null) guarded++; // i or j is (numerically) collinear with k → contributes d = 0
          else s += C[i]![j]! - pc;
        }
        D[i]![k] = s / (N - 2);
      }
    for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) E[i]![k] = i === k ? 0 : D[k]![i]! - D[i]![k]!;
  }
  const from = D.map((r) => r.reduce((a, b) => a + b, 0));
  const to = D.map((_, k) => D.reduce((a, r) => a + r[k]!, 0));
  const net = to.map((t, i) => t - from[i]!);
  const total = N ? from.reduce((a, b) => a + b, 0) / N : NaN;
  return { D, E, from, to, net, total, guarded };
}

function pairCounts(cols: Columns, keys: string[]) {
  const N = keys.length;
  const n = zeros(N);
  for (let i = 0; i < N; i++)
    for (let j = i + 1; j < N; j++) {
      const a = cols[keys[i]!]!, b = cols[keys[j]!]!;
      let c = 0;
      for (let r = 0; r < a.length; r++) if (a[r] !== null && b[r] !== null) c++;
      n[i]![j] = n[j]![i] = c;
    }
  return n;
}

/**
 * Full pipeline with honest handling of gaps: a node is dropped (and reported) when any of its
 * pairs has fewer than `minN` complete observations or an undefined τ. Nothing is imputed.
 */
export function computeNetwork(cols: Columns, keys: string[], minN: number, withP = true): Network {
  let active = [...keys];
  const dropped: Network['dropped'] = [];
  const nObs = keys.length ? cols[keys[0]!]!.length : 0;
  let tm: TauMatrix = { keys: [], C: [], n: [], p: [] };
  for (;;) {
    if (active.length < 3) { tm = { keys: active, C: [], n: [], p: [] }; active = []; break; }
    const n = pairCounts(cols, active);
    let bad = active.map((_, i) => n[i]!.filter((c, j) => j !== i && c < minN).length);
    let reason = `fewer than ${minN} pairwise observations`;
    if (bad.every((b) => b === 0)) {
      tm = tauMatrix(cols, active, withP);
      bad = active.map((_, i) => tm.C[i]!.filter((c) => !Number.isFinite(c)).length);
      reason = 'constant in the overlap (τ undefined)';
      if (bad.every((b) => b === 0)) break;
    }
    const worst = Math.max(...bad);
    const cand = active.map((_, i) => i).filter((i) => bad[i] === worst);
    const tot = (i: number) => n[i]!.reduce((a, b) => a + b, 0);
    const drop = cand.reduce((a, b) => (tot(b) < tot(a) ? b : a));
    dropped.push({ key: active[drop]!, reason });
    active = active.filter((_, i) => i !== drop);
  }
  const dep = dependencyFromC(active.length >= 3 ? tm.C : []);
  let minPairN = Infinity;
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) minPairN = Math.min(minPairN, tm.n[i]![j]!);
  return { ...tm, keys: active, ...dep, dropped, minPairN: Number.isFinite(minPairN) ? minPairN : 0, nObs };
}

/** Directed edges: source → target iff E(source, target) > 0. */
export function edgesOf(net: Network): Edge[] {
  const out: Edge[] = [];
  for (let i = 0; i < net.keys.length; i++)
    for (let k = i + 1; k < net.keys.length; k++) {
      const e = net.E[i]![k]!;
      if (e === 0) continue;
      const [s, t] = e > 0 ? [i, k] : [k, i];
      out.push({ source: net.keys[s]!, target: net.keys[t]!, e: Math.abs(e), n: net.n[i]![k]!, tau: net.C[i]![k]! });
    }
  return out.sort((a, b) => b.e - a.e);
}
/** Paper 1, Fig. 3b: keep the strongest half of the connections. */
export const topHalf = (edges: Edge[]) => edges.slice(0, Math.ceil(edges.length / 2));
