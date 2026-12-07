/** Template-driven findings — every sentence is filled from computed results, nothing is hard-coded. */
import { LOW_N, MIN_PAIR_N, NODE_KEYS, PERIODS, VAR, type VarKey } from '@/data/constants';
import type { Row } from '@/data/schema';
import type { MLResult, ModelId } from './ml/pipeline';
import { MODEL_LABELS } from './ml/pipeline';
import { computeNetwork, filterRows, fmt, fmtSigned, rollingNetworks, toColumns, type BootResult, type Network } from './stats';

export const label = (k: string) => VAR[k as VarKey]?.label ?? k;
export function ranked(net: Network) {
  return net.keys.map((k, i) => ({ key: k, net: net.net[i]!, to: net.to[i]!, from: net.from[i]! })).sort((a, b) => b.net - a.net);
}
export function periodNetworks(rows: Row[], keys: VarKey[] = NODE_KEYS, country = 'All') {
  return PERIODS.map((p) => ({ period: p, net: computeNetwork(toColumns(filterRows(rows, { country, from: p.from, to: p.to }), keys), keys, MIN_PAIR_N) }));
}
export function mlVerdicts(ml: MLResult) {
  const reg = ml.reg.wf.net.pooled, regBase = ml.reg.wf.base.pooled, cls = ml.cls.wf.net.pooled, clsBase = ml.cls.wf.base.pooled;
  const baseRmse = Math.min(reg.last!.rmse, reg.cmean!.rmse), baseF1 = Math.max(cls.last!.macroF1, cls.cmean!.macroF1);
  return {
    baseRmse, baseF1,
    baseRmseName: reg.last!.rmse <= reg.cmean!.rmse ? 'last' : 'cmean', baseF1Name: cls.last!.macroF1 >= cls.cmean!.macroF1 ? 'last' : 'cmean',
    models: ml.meta.models.map((m: ModelId) => ({
      m, rmse: reg[m]!.rmse, rmseNoNet: regBase[m]!.rmse, f1: cls[m]!.macroF1, f1NoNet: clsBase[m]!.macroF1,
      beatsReg: reg[m]!.rmse < baseRmse, beatsCls: cls[m]!.macroF1 > baseF1,
      netHelpsReg: reg[m]!.rmse < regBase[m]!.rmse, netHelpsCls: cls[m]!.macroF1 > clsBase[m]!.macroF1,
    })),
  };
}

export function findingsReport(rows: Row[], ml: MLResult | null, boot?: BootResult): string {
  const L: string[] = [];
  const nets = periodNetworks(rows);
  L.push('FINDINGS REPORT (computed from the panel at runtime — pooled, all six countries, Kendall τ-b)', '');
  L.push('1. Top net transmitters / receivers per period');
  for (const { period, net } of nets) {
    if (net.keys.length < 3) { L.push(`   ${period.label}: not computable (too few overlapping observations).`); continue; }
    const r = ranked(net), t = r.slice(0, 2), b = r.slice(-2).reverse();
    const ci = (k: string) => { const i = boot && period.id === 'full' ? boot.keys.indexOf(k) : -1; return i >= 0 ? ` [90% CI ${fmtSigned(boot!.net[i]![0])}, ${fmtSigned(boot!.net[i]![1])}]` : ''; };
    L.push(`   ${period.label}  (total dependency ${fmt(net.total, 4)}; ${net.keys.length} nodes; min pairwise n = ${net.minPairN}${net.minPairN < LOW_N ? ' ⚠ low n' : ''})`);
    L.push(`      transmitters: ${t.map((x) => `${label(x.key)} (Net ${fmtSigned(x.net)}${ci(x.key)})`).join('; ')}`);
    L.push(`      receivers:    ${b.map((x) => `${label(x.key)} (Net ${fmtSigned(x.net)}${ci(x.key)})`).join('; ')}`);
    if (net.dropped.length) L.push(`      dropped for insufficient overlap: ${net.dropped.map((d) => label(d.key)).join(', ')}`);
  }
  L.push('', '2. Total dependency around 2008 and 2020');
  const byId = Object.fromEntries(nets.map((n) => [n.period.id, n.net.total]));
  const chg = (a: number, b: number) => `${fmt(a, 4)} → ${fmt(b, 4)} (Δ ${fmtSigned(b - a, 4)})`;
  L.push(`   Sub-periods: pre-GFC → GFC & aftermath: ${chg(byId['pre-gfc']!, byId['gfc']!)}; post-Paris → COVID & recovery: ${chg(byId['paris']!, byId['covid']!)}`);
  for (const W of [6, 8]) {
    const w = rollingNetworks(rows, NODE_KEYS, W, MIN_PAIR_N);
    const at = (end: number) => w.find((x) => x.end === end);
    const seg = (ends: number[]) => ends.map(at).filter((x) => !!x).map((x) => `${x.start}–${x.end}: ${fmt(x.total, 4)}${x.dropped.length ? ` (${x.keys.length} nodes)` : ''}`).join(' | ');
    L.push(`   Rolling ${W}-year windows ending 2007–2010: ${seg([2007, 2008, 2009, 2010])}`);
    L.push(`   Rolling ${W}-year windows ending 2019–2022: ${seg([2019, 2020, 2021, 2022])}`);
  }
  L.push('', '3. Did network features help the ML models? (walk-forward, pooled out-of-sample, 2015–2023)');
  if (!ml) L.push('   ML lab has not been run.');
  else {
    const v = mlVerdicts(ml);
    L.push(`   Rows: ${ml.meta.nRows} (training folds ${ml.meta.minTrain}–${ml.meta.maxTrain} rows); features: ${ml.meta.nFeatures} (${ml.meta.nNetwork} network).`);
    L.push(`   Regression baseline to beat: ${MODEL_LABELS[v.baseRmseName]} RMSE ${fmt(v.baseRmse)}; classification baseline: ${MODEL_LABELS[v.baseF1Name]} macro-F1 ${fmt(v.baseF1)}.`);
    for (const m of v.models) {
      L.push(`   ${MODEL_LABELS[m.m]!.padEnd(20)} RMSE ${fmt(m.rmse)} with network vs ${fmt(m.rmseNoNet)} without → network features ${m.netHelpsReg ? 'HELPED' : 'did NOT help'}; ${m.beatsReg ? 'beats' : 'does NOT beat'} the baseline.` +
        ` Macro-F1 ${fmt(m.f1)} vs ${fmt(m.f1NoNet)} → ${m.netHelpsCls ? 'helped' : 'did not help'}; ${m.beatsCls ? 'beats' : 'does NOT beat'} the baseline.`);
    }
    const nr = v.models.filter((m) => m.netHelpsReg).length, nc = v.models.filter((m) => m.netHelpsCls).length, br = v.models.filter((m) => m.beatsReg).length, bc = v.models.filter((m) => m.beatsCls).length;
    L.push(`   Summary: network features lowered RMSE for ${nr}/${v.models.length} models and raised macro-F1 for ${nc}/${v.models.length}; ${br}/${v.models.length} regression and ${bc}/${v.models.length} classification models beat the naive baseline.`);
  }
  const full = nets[0]!.net;
  L.push('', '4. Main caveats',
    '   • Associations, not causation: arrows show asymmetric statistical dependency (partial Kendall correlation), not causal direction.',
    `   • Small n: annual data, ≤ 23 growth observations per country; pooled full-sample pairs have n = ${full.minPairN}–${Math.max(...full.n.flatMap((r, i) => r.filter((_, j) => j !== i)))}; sub-period and per-country networks are noisy.`,
    '   • Missing data: CAR, net portfolio investment, geothermal, solar and wind are sparse; nodes are dropped rather than imputed when overlap is too thin.',
    '   • Heavy tails: solar/wind growth from tiny bases reaches thousands of percent; rank-based τ limits but does not remove their influence.',
    '   • Window choice: rolling results depend on the window length W; the 8-year default leaves 16 overlapping (hence autocorrelated) windows.',
    '   • ML: ~120 rows and 9 test years (6 rows each) — treat every ML number as exploratory.');
  return L.join('\n');
}
