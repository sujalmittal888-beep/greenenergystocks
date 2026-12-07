export interface RegMetrics { n: number; rmse: number; mae: number }
export interface ClsMetrics {
  n: number; accuracy: number; macroF1: number; precision: number[]; recall: number[]; f1: number[];
  auc: (number | null)[]; macroAuc: number | null; confusion: number[][]; support: number[];
}
export const CLASS_NAMES = ['low', 'mid', 'high'];

export function regMetrics(y: number[], p: number[]): RegMetrics {
  const n = y.length;
  if (!n) return { n, rmse: NaN, mae: NaN };
  return { n, rmse: Math.sqrt(y.reduce((a, v, i) => a + (v - p[i]!) ** 2, 0) / n), mae: y.reduce((a, v, i) => a + Math.abs(v - p[i]!), 0) / n };
}
export const argmax = (a: number[]) => a.reduce((b, v, i) => (v > a[b]! ? i : b), 0);
/** One-vs-rest AUC via the Mann–Whitney statistic (ties count ½). null when a class is absent or universal. */
export function aucOvR(y: number[], proba: number[][], k: number): number | null {
  const pos = proba.filter((_, i) => y[i] === k).map((p) => p[k]!), neg = proba.filter((_, i) => y[i] !== k).map((p) => p[k]!);
  if (!pos.length || !neg.length) return null;
  let s = 0;
  for (const a of pos) for (const b of neg) s += a > b ? 1 : a === b ? 0.5 : 0;
  return s / (pos.length * neg.length);
}
export function rocCurve(y: number[], proba: number[][], k: number): [number, number][] {
  const P = y.filter((c) => c === k).length, N = y.length - P;
  if (!P || !N) return [];
  const thr = [...new Set(proba.map((p) => p[k]!))].sort((a, b) => b - a);
  const pts: [number, number][] = [[0, 0]];
  for (const t of thr) {
    let tp = 0, fp = 0;
    proba.forEach((p, i) => { if (p[k]! >= t) { if (y[i] === k) tp++; else fp++; } });
    pts.push([fp / N, tp / P]);
  }
  return pts;
}
export function clsMetrics(y: number[], proba: number[][], K = 3): ClsMetrics {
  const n = y.length, pred = proba.map(argmax);
  const confusion = Array.from({ length: K }, () => new Array<number>(K).fill(0));
  y.forEach((c, i) => confusion[c]![pred[i]!]!++);
  const support = confusion.map((r) => r.reduce((a, b) => a + b, 0));
  const precision: number[] = [], recall: number[] = [], f1: number[] = [];
  for (let k = 0; k < K; k++) {
    const tp = confusion[k]![k]!, pp = confusion.reduce((a, r) => a + r[k]!, 0);
    const pr = pp ? tp / pp : 0, rc = support[k] ? tp / support[k]! : 0;
    precision.push(pr); recall.push(rc); f1.push(pr + rc ? (2 * pr * rc) / (pr + rc) : 0);
  }
  const present = f1.filter((_, k) => support[k]! > 0);
  const auc = Array.from({ length: K }, (_, k) => aucOvR(y, proba, k));
  const defined = auc.filter((a): a is number => a !== null);
  return {
    n, accuracy: n ? y.filter((c, i) => c === pred[i]).length / n : NaN,
    macroF1: present.length ? present.reduce((a, b) => a + b, 0) / present.length : NaN,
    precision, recall, f1, auc, macroAuc: defined.length ? defined.reduce((a, b) => a + b, 0) / defined.length : null, confusion, support,
  };
}
export const logLoss = (y: number[], proba: number[][]) => y.reduce((a, c, i) => a - Math.log(Math.max(proba[i]![c]!, 1e-9)), 0);

export interface AlertRow { threshold: number; alerts: number; hits: number; misses: number; precision: number | null; recall: number | null }
/** Paper 2, Table 10 shape: threshold → alerts raised / hits / misses / precision / recall. */
export function alertTable(signal: number[], event: boolean[], thresholds: number[]): AlertRow[] {
  const events = event.filter(Boolean).length;
  return thresholds.map((threshold) => {
    let alerts = 0, hits = 0;
    signal.forEach((s, i) => { if (s >= threshold) { alerts++; if (event[i]) hits++; } });
    return { threshold, alerts, hits, misses: events - hits, precision: alerts ? hits / alerts : null, recall: events ? hits / events : null };
  });
}
