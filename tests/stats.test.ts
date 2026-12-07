import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIN_PAIR_N, NODE_KEYS } from '../src/data/constants';
import {
  allPaths, bootstrapNetwork, clusterOrder, computeNetwork, computeRoles, dependencyFromC, dijkstra, edgeCosts, edgesOf, kendallTauB,
  metricDistance, mst, partialCorr, rollingNetworks, survival, tauMatrix, toColumns, topHalf, treeCentrality, filterRows,
} from '../src/lib/stats';
import { loadPanel } from './helpers';

const panel = loadPanel();
const cols = toColumns(panel.rows, NODE_KEYS);
const net = computeNetwork(cols, NODE_KEYS, MIN_PAIR_N);

describe('Kendall τ-b', () => {
  it('matches scipy reference values (with ties)', () => {
    const r = kendallTauB([12, 2, 1, 12, 2], [1, 4, 7, 1, 0]);
    expect(r.tau).toBeCloseTo(-0.4714045, 6); // scipy.stats.kendalltau
    expect(r.p).toBeCloseTo(0.2827454, 4);
  });
  it('is ±1 for monotone data and symmetric in its arguments', () => {
    expect(kendallTauB([1, 2, 3, 4], [10, 20, 30, 40]).tau).toBe(1);
    expect(kendallTauB([1, 2, 3, 4], [9, 7, 5, 1]).tau).toBe(-1);
    const x = [3, 1, 4, 1, 5, 9, 2, 6], y = [2, 7, 1, 8, 2, 8, 1, 8];
    expect(kendallTauB(x, y).tau).toBeCloseTo(kendallTauB(y, x).tau, 12);
  });
  it('is undefined (NaN) when one series is constant', () => {
    expect(kendallTauB([1, 1, 1], [1, 2, 3]).tau).toBeNaN();
  });
});

describe('dependency network identities (§3.1)', () => {
  it('uses all 11 nodes on the pooled full sample', () => {
    expect(net.keys).toEqual(NODE_KEYS);
    expect(net.dropped).toHaveLength(0);
  });
  it('τ matrix is symmetric with a unit diagonal and pairwise n', () => {
    net.C.forEach((r, i) => { expect(r[i]).toBe(1); r.forEach((c, j) => { expect(c).toBe(net.C[j]![i]); expect(Math.abs(c)).toBeLessThanOrEqual(1); }); });
    const i = NODE_KEYS.indexOf('gdp'), j = NODE_KEYS.indexOf('hydro');
    expect(net.n[i]![j]).toBe(138);
  });
  it('Σ To = Σ From and Σ Net ≈ 0', () => {
    const s = (a: number[]) => a.reduce((x, y) => x + y, 0);
    expect(s(net.to)).toBeCloseTo(s(net.from), 12);
    expect(s(net.net)).toBeCloseTo(0, 12);
    expect(net.total).toBeCloseTo(s(net.from) / net.keys.length, 12);
  });
  it('E(i,k) = −E(k,i), zero diagonals, Net_i = Σ_k E(i,k)', () => {
    net.E.forEach((r, i) => {
      expect(r[i]).toBe(0); expect(net.D[i]![i]).toBe(0);
      r.forEach((e, k) => expect(e).toBeCloseTo(-net.E[k]![i]!, 12));
      expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(net.net[i]!, 12);
    });
  });
  it('guards the partial correlation when |C| → 1', () => {
    expect(partialCorr(0.5, 1, 0.5)).toBeNull();
    expect(partialCorr(0.5, 0.3, 1 - 1e-20)).toBeNull();
    const d = dependencyFromC([[1, 1, 0.4], [1, 1, 0.4], [0.4, 0.4, 1]]);
    expect(d.guarded).toBeGreaterThan(0);
    d.D.flat().forEach((v) => expect(Number.isFinite(v)).toBe(true));
  });
  it('partial correlation matches the textbook formula and stays within [−1, 1]', () => {
    expect(partialCorr(0.6, 0.5, 0.4)).toBeCloseTo((0.6 - 0.2) / Math.sqrt(0.75 * 0.84), 12);
    expect(partialCorr(0.9, -0.9, 0.9)).toBe(1);
  });
  it('top-50% filter keeps the strongest half of the edges', () => {
    const e = edgesOf(net), h = topHalf(e);
    expect(e).toHaveLength(55);
    expect(h).toHaveLength(28);
    expect(Math.min(...h.map((x) => x.e))).toBeGreaterThanOrEqual(Math.max(...e.slice(28).map((x) => x.e)));
  });
  it('drops (never imputes) nodes without enough overlap', () => {
    const indo = computeNetwork(toColumns(filterRows(panel.rows, { country: 'Indonesia', from: 2000, to: 2023 }), NODE_KEYS), NODE_KEYS, MIN_PAIR_N);
    expect(indo.keys).not.toContain('npi');
    expect(indo.dropped.map((d) => d.key)).toContain('npi');
  });
});

describe('matches the independent Python/scipy computation to 3 decimals', () => {
  const py = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/python_network.json'), 'utf8'));
  it('τ, D, E, To/From/Net, total', () => {
    expect(py.keys).toEqual(net.keys);
    for (const m of ['C', 'D', 'E'] as const) net[m].forEach((r, i) => r.forEach((v, j) => expect(v).toBeCloseTo(py[m][i][j], 3)));
    net.p.forEach((r, i) => r.forEach((v, j) => { if (i !== j) expect(v).toBeCloseTo(py.p[i][j], 3); }));
    for (const m of ['from', 'to', 'net'] as const) net[m].forEach((v, i) => expect(v).toBeCloseTo(py[m][i], 3));
    expect(net.total).toBeCloseTo(py.total, 3);
    expect(net.n).toEqual(py.n);
  });
  it('MST edges, integration index and betweenness', () => {
    const t = mst(net.C);
    const ids = t.edges.map((e) => [net.keys[e.a], net.keys[e.b]].sort().join('|')).sort();
    expect(ids).toEqual(py.mst);
    expect(t.integration).toBeCloseTo(py.integration, 3);
    treeCentrality(net.keys.length, t.edges).betweenness.forEach((b, i) => expect(b).toBeCloseTo(py.betweenness[i], 6));
  });
});

describe('MST and centrality (§3.2)', () => {
  it('has N−1 edges and spans every node', () => {
    const t = mst(net.C);
    expect(t.edges).toHaveLength(net.keys.length - 1);
    expect(new Set(t.edges.flatMap((e) => [e.a, e.b])).size).toBe(net.keys.length);
    expect(t.L).toBeCloseTo(t.edges.reduce((a, e) => a + e.d, 0) / (net.keys.length - 1), 12);
    expect(metricDistance(1)).toBe(0);
    expect(metricDistance(-1)).toBe(2);
  });
  it('gives known centralities on a 4-node path', () => {
    const c = treeCentrality(4, [{ a: 0, b: 1, d: 1 }, { a: 1, b: 2, d: 1 }, { a: 2, b: 3, d: 1 }]);
    expect(c.degree).toEqual([1, 2, 2, 1]);
    expect(c.betweenness).toEqual([0, 2 / 3, 2 / 3, 0]);
    expect(c.closeness[0]).toBeCloseTo(3 / 6, 12);
    expect(c.closeness[1]).toBeCloseTo(3 / 4, 12);
  });
});

describe('rolling windows (§3.3)', () => {
  const w = rollingNetworks(panel.rows, NODE_KEYS, 8, MIN_PAIR_N);
  it('steps one year from 2001–2008 to 2016–2023', () => {
    expect(w).toHaveLength(16);
    expect([w[0]!.start, w[0]!.end]).toEqual([2001, 2008]);
    expect([w.at(-1)!.start, w.at(-1)!.end]).toEqual([2016, 2023]);
  });
  it('survival ratios lie in [0, 1], are null before k windows exist and decrease with k', () => {
    const s1 = survival(w, 1), s4 = survival(w, 4);
    expect(s1[0]).toBeNull();
    expect(s4[3]).toBeNull();
    s1.forEach((v, i) => { if (v !== null) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); if (s4[i] !== null) expect(s4[i]!).toBeLessThanOrEqual(v); } });
  });
  it('each window satisfies Σ Net ≈ 0', () => {
    for (const x of w) expect(Object.values(x.net).reduce((a, b) => a + b, 0)).toBeCloseTo(0, 10);
  });
});

describe('bootstrap, roles, paths, clustering', () => {
  it('bootstrap is reproducible and brackets most point estimates', () => {
    const a = bootstrapNetwork(cols, net.keys, 60, 1), b = bootstrapNetwork(cols, net.keys, 60, 1);
    expect(a.net).toEqual(b.net);
    a.net.forEach(([lo, hi]) => expect(lo).toBeLessThanOrEqual(hi));
    expect(a.valid).toBeGreaterThan(50);
  });
  it('role cartography: P ∈ [0,1], every node assigned, max z reported', () => {
    const r = computeRoles(net.keys, net.C.map((row, i) => row.map((c, j) => (i === j ? 0 : Math.abs(c)))));
    expect(r.nodes).toHaveLength(net.keys.length);
    expect(r.nCommunities).toBeGreaterThanOrEqual(1);
    r.nodes.forEach((n) => { expect(n.P).toBeGreaterThanOrEqual(0); expect(n.P).toBeLessThanOrEqual(1); expect(n.role).toBeGreaterThanOrEqual(1); });
    expect(Number.isFinite(r.maxZ)).toBe(true);
  });
  it('Dijkstra returns the cheapest of all enumerated paths and follows arrow direction', () => {
    const ec = edgeCosts(edgesOf(net), 1, 0.2);
    for (const [s, t] of [['fxchg', 'solar'], ['all', 'gdp'], ['car', 'wind']] as const) {
      const d = dijkstra(ec, s, t), all = allPaths(ec, s, t, 10, 500);
      if (!d) { expect(all).toHaveLength(0); continue; }
      expect(d.cost).toBeCloseTo(all[0]!.cost, 12);
      d.edges.forEach((e, i) => { expect(e.source).toBe(d.nodes[i]); expect(e.target).toBe(d.nodes[i + 1]); });
    }
  });
  it('cluster order is a permutation', () => {
    expect([...clusterOrder(net.C)].sort((a, b) => a - b)).toEqual(net.keys.map((_, i) => i));
  });
  it('tauMatrix agrees with computeNetwork', () => {
    expect(tauMatrix(cols, NODE_KEYS).C).toEqual(net.C);
  });
});
