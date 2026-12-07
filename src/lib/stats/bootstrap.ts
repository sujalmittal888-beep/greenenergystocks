/**
 * Bootstrap by country-year: each resample draws whole country-year rows with replacement, so the
 * cross-variable structure of every observation is preserved. 90% percentile CIs for Net, E and Total.
 */
import { dependencyFromC, tauMatrix, type Columns } from './dependency';
import { mulberry32, quantile } from './util';

export interface BootResult {
  keys: string[]; B: number; valid: number;
  net: [number, number][]; e: [number, number][][]; total: [number, number];
}
export function bootstrapNetwork(cols: Columns, keys: string[], B = 500, seed = 20231, onProgress?: (f: number) => void): BootResult {
  const N = keys.length, R = N ? cols[keys[0]!]!.length : 0;
  const rng = mulberry32(seed);
  const nets: number[][] = keys.map(() => []);
  const es: number[][][] = keys.map(() => keys.map(() => []));
  const totals: number[] = [];
  let valid = 0;
  for (let b = 0; b < B; b++) {
    const idx = Array.from({ length: R }, () => Math.floor(rng() * R));
    const rc: Columns = {};
    for (const k of keys) { const src = cols[k]!; rc[k] = idx.map((i) => src[i]!); }
    const tm = tauMatrix(rc, keys, false);
    if (tm.C.some((r) => r.some((c) => !Number.isFinite(c)))) continue; // degenerate resample (a pair had no usable overlap)
    const d = dependencyFromC(tm.C);
    valid++;
    totals.push(d.total);
    for (let i = 0; i < N; i++) { nets[i]!.push(d.net[i]!); for (let k = 0; k < N; k++) es[i]![k]!.push(d.E[i]![k]!); }
    if (onProgress && b % 10 === 9) onProgress((b + 1) / B);
  }
  const ci = (a: number[]): [number, number] => [quantile(a, 0.05), quantile(a, 0.95)];
  return { keys, B, valid, net: nets.map(ci), e: es.map((r) => r.map(ci)), total: ci(totals) };
}
export const crossesZero = (ci: [number, number] | undefined) => !ci || !(ci[0] > 0 || ci[1] < 0);
