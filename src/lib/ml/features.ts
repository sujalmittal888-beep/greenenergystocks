/**
 * Feature table for the ML Forecast Lab. One row per country-year t; target = GDP growth at t+1.
 * Features at t: current macro/GEGG values, their lag-1 values, country one-hot, and network features
 * from the pooled rolling window ending at t (so walk-forward folds never see the future).
 * Missing values stay NaN here; imputation (training median) happens inside each fold.
 */
import type { Row } from '@/data/schema';
import { NODE_KEYS, VAR, isEnergy, type VarKey } from '@/data/constants';
import { windowNetwork } from '../stats/rolling';

export interface MLRow { country: string; t: number; x: number[]; gdpNow: number; y: number }
export interface FeatureSet { names: string[]; labels: string[]; network: boolean[]; winsor: boolean[]; rows: MLRow[]; W: number; firstT: number; lastT: number }
/** First feature year: the network window 2001…t needs at least three years of growth data. */
export const FIRST_T = 2003;

export function buildFeatures(rows: Row[], countries: string[], W: number, minN: number): FeatureSet {
  const names: string[] = [], labels: string[] = [], network: boolean[] = [], winsor: boolean[] = [];
  const add = (n: string, l: string, net = false, win = false) => { names.push(n); labels.push(l); network.push(net); winsor.push(win); };
  for (const k of NODE_KEYS) add(k, VAR[k].label, false, isEnergy(k));
  for (const k of NODE_KEYS) add(`lag1:${k}`, `${VAR[k].label} (lag 1)`, false, isEnergy(k));
  for (const c of countries) add(`country:${c}`, `Country = ${c}`);
  for (const [stat, lab] of [['net', 'Net'], ['to', 'To'], ['from', 'From'], ['degree', 'MST degree']] as const)
    for (const k of NODE_KEYS) add(`net:${stat}:${k}`, `Network ${lab} · ${VAR[k].short}`, true);
  add('net:integration', 'Network integration index', true);
  add('net:total', 'Network total dependency', true);

  const lastYear = Math.max(...rows.map((r) => r.year));
  const byKey = new Map(rows.map((r) => [`${r.country}|${r.year}`, r]));
  const nan = (v: number | null | undefined) => (v === null || v === undefined ? NaN : v);
  const out: MLRow[] = [];
  for (let t = FIRST_T; t < lastYear; t++) {
    const w = windowNetwork(rows, NODE_KEYS, Math.max(2001, t - W + 1), t, minN);
    const netF: number[] = [];
    for (const stat of ['net', 'to', 'from', 'degree'] as const) for (const k of NODE_KEYS) netF.push(nan(w[stat][k]));
    netF.push(w.integration, w.total);
    for (const c of countries) {
      const now = byKey.get(`${c}|${t}`), prev = byKey.get(`${c}|${t - 1}`), next = byKey.get(`${c}|${t + 1}`);
      if (!now || !next || next.v.gdp === null || now.v.gdp === null) continue;
      const x = [
        ...NODE_KEYS.map((k: VarKey) => nan(now.v[k])),
        ...NODE_KEYS.map((k: VarKey) => nan(prev?.v[k])),
        ...countries.map((cc) => (cc === c ? 1 : 0)),
        ...netF,
      ];
      out.push({ country: c, t, x, gdpNow: now.v.gdp, y: next.v.gdp });
    }
  }
  out.sort((a, b) => a.t - b.t || a.country.localeCompare(b.country));
  return { names, labels, network, winsor, rows: out, W, firstT: FIRST_T, lastT: lastYear - 1 };
}

export interface Prep { cols: number[]; transform(rows: MLRow[]): number[][]; toStd(j: number, raw: number): number; rawRange(j: number): [number, number]; rawValues(j: number): number[] }
/** Fit winsor bounds (p5/p95, GEGG features only), medians and z-score parameters on TRAINING rows only. */
export function fitPrep(train: MLRow[], fs: FeatureSet, cols: number[], q: (a: number[], p: number) => number): Prep {
  const par = cols.map((j) => {
    const raw = train.map((r) => r.x[j]!).filter((v) => Number.isFinite(v));
    const lo = fs.winsor[j] && raw.length ? q(raw, 0.05) : -Infinity, hi = fs.winsor[j] && raw.length ? q(raw, 0.95) : Infinity;
    const w = raw.map((v) => Math.min(hi, Math.max(lo, v)));
    const med = w.length ? q(w, 0.5) : 0;
    const full = train.map((r) => (Number.isFinite(r.x[j]!) ? Math.min(hi, Math.max(lo, r.x[j]!)) : med));
    const m = full.reduce((a, b) => a + b, 0) / full.length;
    const s = Math.sqrt(full.reduce((a, b) => a + (b - m) ** 2, 0) / full.length);
    return { lo, hi, med, m, s, raw: w };
  });
  const std = (i: number, v: number) => {
    const p = par[i]!;
    const c = Number.isFinite(v) ? Math.min(p.hi, Math.max(p.lo, v)) : p.med;
    return p.s > 1e-12 ? (c - p.m) / p.s : 0; // feature with no training variation carries no information
  };
  return {
    cols,
    transform: (rows) => rows.map((r) => cols.map((j, i) => std(i, r.x[j]!))),
    toStd: (i, raw) => std(i, raw),
    rawRange: (i) => [q(par[i]!.raw, 0.05), q(par[i]!.raw, 0.95)],
    rawValues: (i) => par[i]!.raw,
  };
}
