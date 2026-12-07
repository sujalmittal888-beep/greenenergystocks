import type { Outlier } from '@/state/store';
import { quantile, symexp, symlog } from './stats';

export interface Transform { f: (v: number) => number; inv: (v: number) => number; note: string; active: boolean }
/** Outlier handling for charts of raw growth rates (never used in the dependency maths, which is rank-based). */
export function makeTransform(mode: Outlier, values: number[], heavy: boolean): Transform {
  const id = (v: number) => v;
  if (!heavy || mode === 'raw' || !values.length) return { f: id, inv: id, note: heavy && mode === 'raw' ? 'raw values (outliers shown)' : '', active: false };
  if (mode === 'winsor') {
    const lo = quantile(values, 0.05), hi = quantile(values, 0.95);
    return { f: (v) => Math.min(hi, Math.max(lo, v)), inv: id, note: `outliers clipped at p5 / p95 (${lo.toFixed(1)} / ${hi.toFixed(1)}) — switch to Raw to see them`, active: true };
  }
  return { f: (v) => symlog(v), inv: (v) => symexp(v), note: 'symlog axis (linear near 0, log beyond ±10)', active: true };
}
export const tickFmt = (t: Transform) => (v: number) => { const x = t.inv(v); return Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)}k` : Math.abs(x) >= 10 ? x.toFixed(0) : x.toFixed(1); };
