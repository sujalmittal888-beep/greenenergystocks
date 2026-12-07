/** Ridge regression (closed form) and L2-penalised multinomial logistic regression (gradient descent). */
import type { Predictor } from './tree';

function solve(A: number[][], B: number[][]): number[][] {
  const n = A.length, m = B[0]!.length;
  const M = A.map((r, i) => [...r, ...B[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    const d = M[c]![c]! || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const f = M[r]![c]! / d;
      if (f !== 0) for (let k = c; k < n + m; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  const Xs = Array.from({ length: n }, () => new Array<number>(m).fill(0));
  for (let j = 0; j < m; j++)
    for (let r = n - 1; r >= 0; r--) {
      let s = M[r]![n + j]!;
      for (let k = r + 1; k < n; k++) s -= M[r]![k]! * Xs[k]![j]!;
      Xs[r]![j] = s / (M[r]![r]! || 1e-12);
    }
  return Xs;
}
/** min ‖Y − b0 − XB‖² + λ‖B‖²  (intercept unpenalised; features are standardised upstream). */
export function fitRidge(X: number[][], Y: number[][], lambda: number): Predictor & { coef: number[][]; intercept: number[] } {
  const n = X.length, p = X[0]!.length, K = Y[0]!.length;
  const mx = Array.from({ length: p }, (_, j) => X.reduce((a, r) => a + r[j]!, 0) / n);
  const my = Array.from({ length: K }, (_, k) => Y.reduce((a, r) => a + r[k]!, 0) / n);
  const A = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => (i === j ? lambda : 0)));
  const B = Array.from({ length: p }, () => new Array<number>(K).fill(0));
  for (const [r, row] of X.entries()) {
    for (let i = 0; i < p; i++) {
      const xi = row[i]! - mx[i]!;
      if (xi === 0) continue;
      for (let j = i; j < p; j++) A[i]![j]! += xi * (row[j]! - mx[j]!);
      for (let k = 0; k < K; k++) B[i]![k]! += xi * (Y[r]![k]! - my[k]!);
    }
  }
  for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) A[i]![j] = A[j]![i]!;
  const coef = solve(A, B);
  const intercept = my.map((m, k) => m - coef.reduce((a, c, j) => a + c[k]! * mx[j]!, 0));
  return { coef, intercept, predict: (Xn) => Xn.map((x) => intercept.map((b, k) => b + x.reduce((a, v, j) => a + v * coef[j]![k]!, 0))) };
}
export function fitSoftmax(X: number[][], Y: number[][], lambda: number, iters = 400, lr = 0.2): Predictor {
  const n = X.length, p = X[0]!.length, K = Y[0]!.length;
  const W = Array.from({ length: p }, () => new Array<number>(K).fill(0)), b = new Array<number>(K).fill(0);
  const proba = (x: number[]) => {
    const z = b.map((bk, k) => bk + x.reduce((a, v, j) => a + v * W[j]![k]!, 0));
    const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), s = e.reduce((a, c) => a + c, 0);
    return e.map((v) => v / s);
  };
  for (let it = 0; it < iters; it++) {
    const gW = Array.from({ length: p }, () => new Array<number>(K).fill(0)), gb = new Array<number>(K).fill(0);
    for (let i = 0; i < n; i++) {
      const pr = proba(X[i]!);
      for (let k = 0; k < K; k++) { const d = (pr[k]! - Y[i]![k]!) / n; gb[k]! += d; for (let j = 0; j < p; j++) gW[j]![k]! += d * X[i]![j]!; }
    }
    for (let k = 0; k < K; k++) { b[k]! -= lr * gb[k]!; for (let j = 0; j < p; j++) W[j]![k]! -= lr * (gW[j]![k]! + (lambda / n) * W[j]![k]!); }
  }
  return { predict: (Xn) => Xn.map(proba) };
}
