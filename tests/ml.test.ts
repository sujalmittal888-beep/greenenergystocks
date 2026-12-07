import { describe, expect, it } from 'vitest';
import { MIN_PAIR_N } from '../src/data/constants';
import { buildFeatures, fitPrep } from '../src/lib/ml/features';
import { fitRidge } from '../src/lib/ml/linear';
import { alertTable, aucOvR, clsMetrics, regMetrics } from '../src/lib/ml/metrics';
import { makeFolds, runML, tercileClass } from '../src/lib/ml/pipeline';
import { fitBoost, fitForest } from '../src/lib/ml/tree';
import { mulberry32, quantile } from '../src/lib/stats';
import { loadPanel } from './helpers';

const panel = loadPanel();
const fs = buildFeatures(panel.rows, panel.countries, 8, MIN_PAIR_N);

describe('feature table', () => {
  it('has ~120 rows with target = next-year GDP growth', () => {
    expect(fs.rows).toHaveLength(120);
    const r = fs.rows.find((x) => x.country === 'India' && x.t === 2019)!;
    expect(r.y).toBe(panel.rows.find((x) => x.country === 'India' && x.year === 2020)!.v.gdp);
    expect(r.gdpNow).toBe(panel.rows.find((x) => x.country === 'India' && x.year === 2019)!.v.gdp);
  });
  it('network features only use data up to year t', () => {
    const cut = buildFeatures(panel.rows.filter((r) => r.year <= 2012), panel.countries, 8, MIN_PAIR_N);
    const a = fs.rows.find((x) => x.country === 'Thailand' && x.t === 2010)!, b = cut.rows.find((x) => x.country === 'Thailand' && x.t === 2010)!;
    expect(a.x).toEqual(b.x);
  });
});

describe('validation is time-ordered (no random splits)', () => {
  it('walk-forward: every training target precedes the test year', () => {
    const folds = makeFolds(fs, 'wf', panel.countries);
    expect(folds.map((f) => f.id)).toEqual(['2015', '2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023']);
    for (const f of folds) {
      expect(Math.max(...f.train.map((r) => r.t + 1))).toBeLessThan(Number(f.id));
      expect(f.test.every((r) => r.t + 1 === Number(f.id))).toBe(true);
      expect(f.test).toHaveLength(6);
    }
  });
  it('LOCO: the held-out country never appears in training', () => {
    for (const f of makeFolds(fs, 'loco', panel.countries)) expect(f.train.some((r) => r.country === f.id)).toBe(false);
  });
  it('preprocessing is fitted on training rows only and never yields NaN', () => {
    const f = makeFolds(fs, 'wf', panel.countries)[0]!;
    const cols = fs.names.map((_, j) => j);
    const X = fitPrep(f.train, fs, cols, quantile).transform(f.test);
    expect(X.flat().every(Number.isFinite)).toBe(true);
  });
});

describe('models and metrics', () => {
  const rng = mulberry32(3);
  const X = Array.from({ length: 200 }, () => [rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1]);
  it('ridge recovers a linear signal', () => {
    const m = fitRidge(X, X.map((x) => [1 + 2 * x[0]! - 3 * x[1]!]), 1e-6);
    expect(m.coef[0]![0]).toBeCloseTo(2, 3); expect(m.coef[1]![0]).toBeCloseTo(-3, 3); expect(m.intercept[0]).toBeCloseTo(1, 3);
  });
  it('forest and boosting learn a step function', () => {
    const Y = X.map((x) => [x[0]! > 0 ? 1 : 0, x[0]! > 0 ? 0 : 1]);
    const rf = fitForest(X, Y, { nTrees: 30, maxDepth: 4, minLeaf: 2, mtry: 2, seed: 1 }, mulberry32(1));
    const gb = fitBoost(X, Y, { rounds: 60, lr: 0.1, maxDepth: 2, minLeaf: 3, subsample: 0.8 }, mulberry32(1), true);
    for (const m of [rf, gb]) {
      expect(m.predict([[0.7, 0, 0]])[0]![0]).toBeGreaterThan(0.8);
      expect(m.predict([[-0.7, 0, 0]])[0]![0]).toBeLessThan(0.2);
    }
  });
  it('metrics: RMSE/MAE, AUC, confusion, terciles, alert table', () => {
    expect(regMetrics([1, 2, 3], [1, 2, 5])).toEqual({ n: 3, rmse: Math.sqrt(4 / 3), mae: 2 / 3 });
    expect(aucOvR([0, 0, 1, 1], [[0.9, 0.1], [0.8, 0.2], [0.3, 0.7], [0.2, 0.8]], 0)).toBe(1);
    const c = clsMetrics([0, 1, 2, 0], [[1, 0, 0], [0, 1, 0], [0, 1, 0], [1, 0, 0]]);
    expect(c.accuracy).toBe(0.75); expect(c.confusion[2]).toEqual([0, 1, 0]);
    expect([1, 5, 9].map((y) => tercileClass(y, [3, 6]))).toEqual([0, 1, 2]);
    const a = alertTable([0.9, 0.6, 0.2, 0.8], [true, false, true, true], [0.7])[0]!;
    expect(a).toMatchObject({ alerts: 2, hits: 2, misses: 1, precision: 1, recall: 2 / 3 });
  });
});

describe('pipeline end to end (ridge + RF + GBM; the MLP is exercised in the browser and by `npm run findings`)', () => {
  it('runs walk-forward and LOCO for both targets with baselines beside every model', async () => {
    const r = await runML(panel.rows, panel.countries, { W: 8, minN: MIN_PAIR_N, models: ['ridge', 'rf', 'gbm'] });
    expect(r.meta.nRows).toBe(120);
    for (const task of ['reg', 'cls'] as const) {
      expect(r[task].wf.net.folds).toHaveLength(9);
      expect(r[task].loco.net.folds).toHaveLength(6);
      expect(r[task].wf.net.preds).toHaveLength(54);
      expect(r[task].loco.base.preds).toHaveLength(120);
      for (const id of ['last', 'cmean', 'ridge', 'rf', 'gbm']) expect(r[task].wf.net.pooled[id]).toBeDefined();
      expect(r[task].pd).toHaveLength(3);
      expect(r[task].importance[r[task].best]!.length).toBe(r.meta.nFeatures);
    }
    expect(Number.isFinite(r.reg.wf.net.pooled.rf!.rmse)).toBe(true);
    r.cls.wf.net.preds.forEach((p) => expect(p.proba.gbm!.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6));
    // fixed seeds → identical reruns
    const again = await runML(panel.rows, panel.countries, { W: 8, minN: MIN_PAIR_N, models: ['rf'] });
    expect(again.reg.wf.net.pooled.rf!.rmse).toBe(r.reg.wf.net.pooled.rf!.rmse);
  });
});
