/**
 * ML Forecast Lab pipeline — Paper 2's benchmark workflow with time-series-safe validation.
 *   Target A: GDP growth at t+1 (regression).  Target B: its tercile regime (terciles from TRAINING rows only).
 *   Validation: expanding-window walk-forward (train targets < Y → test target year Y, Y = 2015…2023)
 *               and leave-one-country-out. No random splits anywhere.
 */
import type { Row } from '@/data/schema';
import { mulberry32, quantile } from '../stats/util';
import { buildFeatures, fitPrep, type FeatureSet, type MLRow, type Prep } from './features';
import { fitRidge, fitSoftmax } from './linear';
import { alertTable, argmax, clsMetrics, logLoss, regMetrics, rocCurve, type ClsMetrics, type RegMetrics } from './metrics';
import { fitBoost, fitForest } from './tree';

export type Task = 'reg' | 'cls';
export type Scheme = 'wf' | 'loco';
export type FSet = 'net' | 'base';
export const MODELS = ['ridge', 'rf', 'gbm', 'mlp'] as const;
export type ModelId = (typeof MODELS)[number];
export const BASELINES = ['last', 'cmean'] as const;
export const MODEL_LABELS: Record<string, string> = {
  last: 'Naive: last value', cmean: 'Naive: country mean', ridge: 'Ridge / L2 logistic', rf: 'Random Forest', gbm: 'Gradient boosting', mlp: 'MLP 100→50',
};
export const WF_FIRST_TEST = 2015;

export interface PredRow { country: string; t: number; target: number; fold: string; y: number; cls: number; pred: Record<string, number>; proba: Record<string, number[]> }
export interface FoldSummary<M> { id: string; nTrain: number; nTest: number; metrics: Record<string, M>; terciles?: [number, number] }
export interface SchemeResult<M> { folds: FoldSummary<M>[]; preds: PredRow[]; pooled: Record<string, M> }
export interface Importance { name: string; label: string; network: boolean; imp: number }
export interface PDCurve { name: string; label: string; x: number[]; y: number[] }
export interface TaskResult<M> {
  wf: Record<FSet, SchemeResult<M>>; loco: Record<FSet, SchemeResult<M>>;
  importance: Partial<Record<ModelId, Importance[]>>; best: ModelId; pd: PDCurve[];
}
export interface MLResult {
  meta: { nRows: number; nFeatures: number; nNetwork: number; W: number; firstT: number; lastT: number; seconds: number; models: ModelId[]; seed: number; minTrain: number; maxTrain: number };
  reg: TaskResult<RegMetrics>; cls: TaskResult<ClsMetrics>;
}
export interface MLOptions { W: number; minN: number; seed?: number; models?: ModelId[]; onProgress?: (frac: number, label: string) => void }

interface Fitted { predict(X: number[][]): Promise<number[][]>; dispose(): void }
const wrap = (p: { predict(X: number[][]): number[][] }): Fitted => ({ predict: async (X) => p.predict(X), dispose: () => undefined });
const LAMBDAS = [1, 10, 100, 1000];

async function train(model: ModelId, X: number[][], Y: number[][], task: Task, seed: number): Promise<Fitted> {
  const p = X[0]!.length, rng = mulberry32(seed);
  if (model === 'ridge') {
    // λ chosen on a time-ordered inner split (last 20% of training rows), then refit on all training rows.
    const cut = Math.max(1, Math.floor(X.length * 0.8));
    const [Xa, Ya, Xb, Yb] = [X.slice(0, cut), Y.slice(0, cut), X.slice(cut), Y.slice(cut)];
    const fit = (l: number, Xs: number[][], Ys: number[][]) => (task === 'reg' ? fitRidge(Xs, Ys, l) : fitSoftmax(Xs, Ys, l));
    let best = LAMBDAS[1]!, bestLoss = Infinity;
    if (Xb.length >= 3)
      for (const l of LAMBDAS) {
        const pr = fit(l, Xa, Ya).predict(Xb);
        const loss = task === 'reg' ? pr.reduce((a, v, i) => a + (v[0]! - Yb[i]![0]!) ** 2, 0) : logLoss(Yb.map(argmax), pr);
        if (loss < bestLoss) { bestLoss = loss; best = l; }
      }
    return wrap(fit(best, X, Y));
  }
  if (model === 'rf') return wrap(fitForest(X, Y, { nTrees: 150, maxDepth: 6, minLeaf: 3, mtry: Math.ceil(task === 'reg' ? p / 3 : Math.sqrt(p)), seed }, rng));
  if (model === 'gbm') return wrap(fitBoost(X, Y, { rounds: 150, lr: 0.05, maxDepth: 2, minLeaf: 4, subsample: 0.8 }, rng, task === 'cls'));
  const { fitMLP } = await import('./mlp');
  return fitMLP(X, Y, task === 'cls', seed);
}

export const tercileClass = (y: number, q: [number, number]) => (y <= q[0] ? 0 : y <= q[1] ? 1 : 2);
const oneHot = (c: number) => [0, 1, 2].map((k) => (k === c ? 1 : 0));

export function makeFolds(fs: FeatureSet, scheme: Scheme, countries: string[]) {
  if (scheme === 'wf') {
    const last = fs.lastT + 1;
    return Array.from({ length: last - WF_FIRST_TEST + 1 }, (_, i) => WF_FIRST_TEST + i).map((Y) => ({
      id: String(Y), train: fs.rows.filter((r) => r.t + 1 < Y), test: fs.rows.filter((r) => r.t + 1 === Y),
    }));
  }
  return countries.map((c) => ({ id: c, train: fs.rows.filter((r) => r.country !== c), test: fs.rows.filter((r) => r.country === c) }));
}

interface ImpAcc { base: number; perm: number[]; n: number }
interface Kept { fitted: Fitted; prep: Prep; train: MLRow[]; mu: number; sigma: number }

export async function runML(rows: Row[], countries: string[], o: MLOptions): Promise<MLResult> {
  const t0 = Date.now(), seed = o.seed ?? 42, models = o.models ?? [...MODELS];
  const fs = buildFeatures(rows, countries, o.W, o.minN);
  const colsOf = (f: FSet) => fs.names.map((_, j) => j).filter((j) => f === 'net' || !fs.network[j]);
  const plan: [Task, Scheme, FSet][] = [];
  for (const task of ['reg', 'cls'] as Task[]) for (const scheme of ['wf', 'loco'] as Scheme[]) for (const f of ['net', 'base'] as FSet[]) plan.push([task, scheme, f]);
  const totalSteps = plan.reduce((a, [, s]) => a + makeFolds(fs, s, countries).length * models.length, 0);
  let step = 0, minTrain = Infinity, maxTrain = 0;
  const result = { reg: { wf: {}, loco: {}, importance: {}, pd: [] }, cls: { wf: {}, loco: {}, importance: {}, pd: [] } } as unknown as Pick<MLResult, 'reg' | 'cls'>;
  const impAcc: Record<Task, Partial<Record<ModelId, ImpAcc>>> = { reg: {}, cls: {} };
  const kept: Record<Task, Partial<Record<ModelId, Kept>>> = { reg: {}, cls: {} };

  for (const [task, scheme, fset] of plan) {
    const cols = colsOf(fset), folds = makeFolds(fs, scheme, countries);
    const preds: PredRow[] = [], summaries: FoldSummary<RegMetrics | ClsMetrics>[] = [];
    for (const [fi, fold] of folds.entries()) {
      const { train: tr, test: te } = fold;
      minTrain = Math.min(minTrain, tr.length); maxTrain = Math.max(maxTrain, tr.length);
      const prep = fitPrep(tr, fs, cols, quantile);
      const Xtr = prep.transform(tr), Xte = prep.transform(te);
      const ytr = tr.map((r) => r.y);
      const q: [number, number] = [quantile(ytr, 1 / 3), quantile(ytr, 2 / 3)]; // terciles from training rows only
      const mu = ytr.reduce((a, b) => a + b, 0) / ytr.length, sigma = Math.sqrt(ytr.reduce((a, b) => a + (b - mu) ** 2, 0) / ytr.length) || 1;
      const Ytr = task === 'reg' ? ytr.map((y) => [(y - mu) / sigma]) : ytr.map((y) => oneHot(tercileClass(y, q)));
      const cmean = (c: string) => { const v = tr.filter((r) => r.country === c).map((r) => r.y); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : mu; };
      const rowsOut: PredRow[] = te.map((r) => ({
        country: r.country, t: r.t, target: r.t + 1, fold: fold.id, y: r.y, cls: tercileClass(r.y, q),
        pred: { last: r.gdpNow, cmean: cmean(r.country) },
        proba: { last: oneHot(tercileClass(r.gdpNow, q)), cmean: oneHot(tercileClass(cmean(r.country), q)) },
      }));
      for (const m of models) {
        o.onProgress?.(step++ / totalSteps, `${task === 'reg' ? 'Regression' : 'Classification'} · ${scheme === 'wf' ? 'walk-forward' : 'LOCO'} ${fold.id} · ${fset === 'net' ? 'with' : 'without'} network features · ${MODEL_LABELS[m]}`);
        const fitted = await train(m, Xtr, Ytr, task, seed + fi);
        const out = await fitted.predict(Xte);
        rowsOut.forEach((r, i) => { if (task === 'reg') r.pred[m] = out[i]![0]! * sigma + mu; else r.proba[m] = out[i]!; });
        if (scheme === 'wf' && fset === 'net') {
          // Permutation importance on the TEST fold: 3 seeded shuffles per feature, one batched prediction.
          const R = 3, rng = mulberry32(seed + 1000 + fi), big: number[][] = [];
          for (let j = 0; j < cols.length; j++) for (let r = 0; r < R; r++) {
            const perm = te.map((_, i) => i);
            for (let i = perm.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [perm[i], perm[k]] = [perm[k]!, perm[i]!]; }
            Xte.forEach((x, i) => { const c = [...x]; c[j] = Xte[perm[i]!]![j]!; big.push(c); });
          }
          const pb = await fitted.predict(big);
          const loss = (p: number[], r: PredRow) => (task === 'reg' ? (p[0]! * sigma + mu - r.y) ** 2 : -Math.log(Math.max(p[r.cls]!, 1e-9)));
          const acc = (impAcc[task][m] ??= { base: 0, perm: new Array<number>(cols.length).fill(0), n: 0 });
          rowsOut.forEach((r, i) => { acc.base += loss(out[i]!, r); acc.n++; });
          for (let j = 0; j < cols.length; j++) for (let r = 0; r < R; r++) rowsOut.forEach((row, i) => { acc.perm[j]! += loss(pb[(j * R + r) * te.length + i]!, row) / R; });
          if (fi === folds.length - 1) { kept[task][m]?.fitted.dispose(); kept[task][m] = { fitted, prep, train: tr, mu, sigma }; } else fitted.dispose();
        } else fitted.dispose();
        await new Promise((r) => setTimeout(r, 0)); // let the worker post progress
      }
      const ids = [...BASELINES, ...models];
      const metrics = Object.fromEntries(ids.map((id) => [id, task === 'reg'
        ? regMetrics(rowsOut.map((r) => r.y), rowsOut.map((r) => r.pred[id]!))
        : clsMetrics(rowsOut.map((r) => r.cls), rowsOut.map((r) => r.proba[id]!))]));
      summaries.push({ id: fold.id, nTrain: tr.length, nTest: te.length, metrics, terciles: q });
      preds.push(...rowsOut);
    }
    const ids = [...BASELINES, ...models];
    const pooled = Object.fromEntries(ids.map((id) => [id, task === 'reg'
      ? regMetrics(preds.map((r) => r.y), preds.map((r) => r.pred[id]!))
      : clsMetrics(preds.map((r) => r.cls), preds.map((r) => r.proba[id]!))]));
    (result[task][scheme] as Record<FSet, unknown>)[fset] = { folds: summaries, preds, pooled };
  }

  for (const task of ['reg', 'cls'] as Task[]) {
    const cols = colsOf('net');
    for (const m of models) {
      const a = impAcc[task][m];
      if (!a) continue;
      const f = (v: number) => (task === 'reg' ? Math.sqrt(v / a.n) : v / a.n);
      result[task].importance[m] = cols.map((j, i) => ({ name: fs.names[j]!, label: fs.labels[j]!, network: fs.network[j]!, imp: f(a.perm[i]!) - f(a.base) })).sort((x, y) => y.imp - x.imp);
    }
    const pooled = result[task].wf.net.pooled as Record<string, RegMetrics & ClsMetrics>;
    const best = [...models].sort((a, b) => (task === 'reg' ? pooled[a]!.rmse - pooled[b]!.rmse : pooled[b]!.macroF1 - pooled[a]!.macroF1))[0]!;
    result[task].best = best;
    const k = kept[task][best], imp = result[task].importance[best];
    if (k && imp) {
      const Xtr = k.prep.transform(k.train);
      for (const top of imp.slice(0, 3)) {
        const i = cols.indexOf(fs.names.indexOf(top.name));
        const uniq = [...new Set(k.prep.rawValues(i))].sort((a, b) => a - b);
        const [lo, hi] = k.prep.rawRange(i);
        const grid = uniq.length <= 2 ? uniq : Array.from({ length: 12 }, (_, g) => lo + ((hi - lo) * g) / 11);
        const ys: number[] = [];
        for (const g of grid) {
          const s = k.prep.toStd(i, g);
          const out = await k.fitted.predict(Xtr.map((x) => { const c = [...x]; c[i] = s; return c; }));
          ys.push(out.reduce((a, v) => a + (task === 'reg' ? v[0]! * k.sigma + k.mu : v[0]!), 0) / out.length);
        }
        result[task].pd.push({ name: top.name, label: top.label, x: grid, y: ys });
      }
    }
    for (const m of models) kept[task][m]?.fitted.dispose();
  }
  o.onProgress?.(1, 'Done');
  return {
    meta: { nRows: fs.rows.length, nFeatures: fs.names.length, nNetwork: fs.network.filter(Boolean).length, W: o.W, firstT: fs.firstT, lastT: fs.lastT, seconds: (Date.now() - t0) / 1000, models, seed, minTrain, maxTrain },
    ...result,
  };
}

/** Mean of a per-fold metric (folds where it is undefined are skipped). */
export function foldMean<M>(s: SchemeResult<M>, id: string, pick: (m: M) => number | null): number {
  const v = s.folds.map((f) => pick(f.metrics[id]!)).filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
}
export { alertTable, rocCurve };
