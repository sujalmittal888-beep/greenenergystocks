/**
 * A small, dependency-free CART regression tree with multi-output targets (variance reduction).
 * With one-hot targets the leaf means are class probabilities, so the same tree powers
 * Random-Forest regression/classification and gradient boosting.
 */
export type TreeNode = { f: number; thr: number; l: TreeNode; r: TreeNode } | { v: number[] };
export interface TreeOpts { maxDepth: number; minLeaf: number; mtry?: number; rng: () => number }

export function fitTree(X: number[][], Y: number[][], idx: number[], o: TreeOpts, depth = 0): TreeNode {
  const K = Y[0]!.length, n = idx.length;
  const sum = new Array<number>(K).fill(0);
  for (const i of idx) for (let k = 0; k < K; k++) sum[k]! += Y[i]![k]!;
  const leaf = (): TreeNode => ({ v: sum.map((s) => s / n) });
  if (depth >= o.maxDepth || n < 2 * o.minLeaf) return leaf();
  const P = X[0]!.length;
  let feats = Array.from({ length: P }, (_, j) => j);
  if (o.mtry && o.mtry < P) { // partial Fisher–Yates
    for (let i = 0; i < o.mtry; i++) { const j = i + Math.floor(o.rng() * (P - i)); [feats[i], feats[j]] = [feats[j]!, feats[i]!]; }
    feats = feats.slice(0, o.mtry);
  }
  const base = sum.reduce((a, s) => a + (s * s) / n, 0);
  let best = { gain: 1e-12, f: -1, thr: 0 };
  const left = new Array<number>(K);
  for (const f of feats) {
    const order = [...idx].sort((a, b) => X[a]![f]! - X[b]![f]!);
    left.fill(0);
    for (let p = 0; p < n - 1; p++) {
      const i = order[p]!;
      for (let k = 0; k < K; k++) left[k]! += Y[i]![k]!;
      const nl = p + 1, nr = n - nl;
      if (nl < o.minLeaf || nr < o.minLeaf) continue;
      const a = X[i]![f]!, b = X[order[p + 1]!]![f]!;
      if (a === b) continue;
      let score = 0;
      for (let k = 0; k < K; k++) { const l = left[k]!, r = sum[k]! - l; score += (l * l) / nl + (r * r) / nr; }
      if (score - base > best.gain) best = { gain: score - base, f, thr: (a + b) / 2 };
    }
  }
  if (best.f < 0) return leaf();
  const li: number[] = [], ri: number[] = [];
  for (const i of idx) (X[i]![best.f]! <= best.thr ? li : ri).push(i);
  return { f: best.f, thr: best.thr, l: fitTree(X, Y, li, o, depth + 1), r: fitTree(X, Y, ri, o, depth + 1) };
}
export function predictTree(t: TreeNode, x: number[]): number[] {
  while ('f' in t) t = x[t.f]! <= t.thr ? t.l : t.r;
  return t.v;
}

export interface Predictor { predict(X: number[][]): number[][] }
export interface ForestOpts { nTrees: number; maxDepth: number; minLeaf: number; mtry: number; seed: number }
export function fitForest(X: number[][], Y: number[][], o: ForestOpts, rng: () => number): Predictor {
  const n = X.length, K = Y[0]!.length;
  const trees = Array.from({ length: o.nTrees }, () =>
    fitTree(X, Y, Array.from({ length: n }, () => Math.floor(rng() * n)), { maxDepth: o.maxDepth, minLeaf: o.minLeaf, mtry: o.mtry, rng }));
  return {
    predict: (Xn) => Xn.map((x) => {
      const s = new Array<number>(K).fill(0);
      for (const t of trees) { const v = predictTree(t, x); for (let k = 0; k < K; k++) s[k]! += v[k]!; }
      return s.map((v) => v / trees.length);
    }),
  };
}

export interface BoostOpts { rounds: number; lr: number; maxDepth: number; minLeaf: number; subsample: number }
const softmax = (z: number[]) => { const m = Math.max(...z); const e = z.map((v) => Math.exp(v - m)); const s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };
/** Gradient boosting: squared loss for one output column, multinomial deviance (K trees per round) for one-hot targets. */
export function fitBoost(X: number[][], Y: number[][], o: BoostOpts, rng: () => number, classify: boolean): Predictor {
  const n = X.length, K = Y[0]!.length;
  const init = Array.from({ length: K }, (_, k) => Y.reduce((a, y) => a + y[k]!, 0) / n).map((m) => (classify ? Math.log(Math.max(m, 1e-6)) : m));
  const F = X.map(() => [...init]);
  const rounds: TreeNode[][] = [];
  for (let r = 0; r < o.rounds; r++) {
    const idx = Array.from({ length: n }, (_, i) => i).filter(() => rng() < o.subsample);
    if (idx.length < 2 * o.minLeaf) continue;
    const resid = F.map((f, i) => { const p = classify ? softmax(f) : f; return Y[i]!.map((y, k) => y - p[k]!); });
    const trees = Array.from({ length: K }, (_, k) => fitTree(X, resid.map((v) => [v[k]!]), idx, { maxDepth: o.maxDepth, minLeaf: o.minLeaf, rng }));
    for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) F[i]![k]! += o.lr * predictTree(trees[k]!, X[i]!)[0]!;
    rounds.push(trees);
  }
  return {
    predict: (Xn) => Xn.map((x) => {
      const f = [...init];
      for (const trees of rounds) for (let k = 0; k < K; k++) f[k]! += o.lr * predictTree(trees[k]!, x)[0]!;
      return classify ? softmax(f) : f;
    }),
  };
}
