import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EChart, axis, base } from '@/components/charts/EChart';
import { Badge, Btn, Note, PageHead, Panel, Seg, Slider } from '@/components/ui';
import { mlVerdicts } from '@/lib/findings';
import { CLASS_NAMES, alertTable, argmax, rocCurve, type ClsMetrics, type RegMetrics } from '@/lib/ml/metrics';
import { BASELINES, MODEL_LABELS, foldMean, type FSet, type ModelId, type Scheme, type SchemeResult, type Task } from '@/lib/ml/pipeline';
import { fmt, fmtSigned } from '@/lib/stats';
import { useColors, useML, usePanel, useRolling } from '@/state/hooks';

const MCOL: Record<string, string> = { last: '#94A3B8', cmean: '#64748B', ridge: '#A78BFA', rf: '#22C55E', gbm: '#FFB020', mlp: '#22D3EE' };
const MSYM: Record<string, string> = { last: 'emptyCircle', cmean: 'emptyRect', ridge: 'circle', rf: 'rect', gbm: 'triangle', mlp: 'diamond' };

export default function MLLab() {
  const ml = useML(), c = useColors(), panel = usePanel(), rolling = useRolling(8, 'All');
  const [task, setTask] = useState<Task>('reg'), [scheme, setScheme] = useState<Scheme>('wf'), [fset, setFset] = useState<FSet>('net'), [model, setModel] = useState<ModelId>('rf');
  const [country, setCountry] = useState(panel.countries[0]), [signal, setSignal] = useState<'p' | 'td'>('p'), [thr, setThr] = useState(0.5);
  useEffect(() => { if (ml.status === 'idle') ml.run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const r = ml.result, ids = r ? [...BASELINES, ...r.meta.models] : [];
  const sr = r ? (r[task][scheme][fset] as SchemeResult<RegMetrics & ClsMetrics>) : null;
  const v = useMemo(() => (r ? mlVerdicts(r) : null), [r]);
  const key = task === 'reg' ? 'rmse' : 'macroF1', better = (a: number, b: number) => (task === 'reg' ? a < b : a > b);
  const baseVal = sr ? (task === 'reg' ? Math.min(sr.pooled.last.rmse, sr.pooled.cmean.rmse) : Math.max(sr.pooled.last.macroF1, sr.pooled.cmean.macroF1)) : NaN;

  const charts = useMemo(() => {
    if (!r || !sr) return null;
    const folds = sr.folds.map((f) => f.id);
    const foldOpt = {
      ...base(c),
      xAxis: { type: 'category', data: folds, ...axis(c, scheme === 'wf' ? 'Test year (trained on all earlier target years)' : 'Held-out country'), splitLine: { show: false } },
      yAxis: { type: 'value', ...axis(c, task === 'reg' ? 'RMSE (pp of GDP growth) — lower is better' : 'Accuracy — higher is better', { nameGap: 40 }), ...(task === 'cls' ? { min: 0, max: 1 } : {}) },
      series: ids.map((id) => ({ name: MODEL_LABELS[id], type: 'line', data: sr.folds.map((f) => +(task === 'reg' ? f.metrics[id].rmse : f.metrics[id].accuracy).toFixed(4)), symbol: MSYM[id], symbolSize: 8, lineStyle: { color: MCOL[id], width: BASELINES.includes(id as never) ? 1.5 : 2, type: BASELINES.includes(id as never) ? 'dashed' : 'solid' }, itemStyle: { color: MCOL[id] } })),
    };
    const A = r[task][scheme].net as SchemeResult<RegMetrics & ClsMetrics>, B = r[task][scheme].base as SchemeResult<RegMetrics & ClsMetrics>;
    const ablOpt = {
      ...base(c), tooltip: { ...base(c).tooltip, axisPointer: { type: 'shadow' } },
      xAxis: { type: 'category', data: r.meta.models.map((m) => MODEL_LABELS[m]), ...axis(c, ''), splitLine: { show: false }, axisLabel: { color: c.mute, fontSize: 10.5, interval: 0 } },
      yAxis: { type: 'value', ...axis(c, task === 'reg' ? 'Pooled out-of-sample RMSE (zero baseline)' : 'Pooled out-of-sample macro-F1 (zero baseline)', { nameGap: 40 }) },
      series: [
        { name: 'With network features', type: 'bar', data: r.meta.models.map((m) => +A.pooled[m][key].toFixed(4)), itemStyle: { color: c.transmit, borderRadius: 3 },
          markLine: { silent: true, symbol: 'none', lineStyle: { color: c.ink, type: 'dashed' }, label: { formatter: `best naive baseline ${fmt(baseVal)}`, color: c.mute, fontSize: 10, position: 'insideEndTop' }, data: [{ yAxis: baseVal }] } },
        { name: 'Without network features', type: 'bar', data: r.meta.models.map((m) => +B.pooled[m][key].toFixed(4)), itemStyle: { color: c.receive, borderRadius: 3, decal: { symbol: 'rect', dashArrayX: [1, 0], dashArrayY: [4, 3], rotation: Math.PI / 4, color: 'rgba(0,0,0,0.3)' } } },
      ],
    };
    const imp = (r[task].importance[model] ?? []).slice(0, 12).reverse();
    const impOpt = {
      ...base(c), legend: { show: false }, grid: { left: 210, right: 24, top: 8, bottom: 44 },
      tooltip: { ...base(c).tooltip, trigger: 'item', formatter: (p: { name: string; value: number }) => `${p.name}<br/>${task === 'reg' ? 'RMSE increase' : 'log-loss increase'} when shuffled: <b>${fmtSigned(p.value, 4)}</b>` },
      xAxis: { type: 'value', ...axis(c, task === 'reg' ? 'Increase in pooled test RMSE when the feature is shuffled' : 'Increase in mean test log-loss when the feature is shuffled') },
      yAxis: { type: 'category', data: imp.map((f) => (f.network ? '◆ ' : '') + f.label), ...axis(c, ''), splitLine: { show: false }, axisLabel: { color: c.ink, fontSize: 10.5 } },
      series: [{ type: 'bar', data: imp.map((f) => ({ value: +f.imp.toFixed(5), itemStyle: { color: f.network ? c.transmit : c.v('gdp'), borderRadius: 3 } })) }],
    };
    const preds = sr.preds.filter((p) => p.country === country).sort((a, b) => a.target - b.target);
    const pvaOpt = task !== 'reg' ? null : {
      ...base(c),
      xAxis: { type: 'category', data: preds.map((p) => String(p.target)), ...axis(c, 'Target year (t + 1)'), splitLine: { show: false } },
      yAxis: { type: 'value', ...axis(c, 'GDP growth (% y/y)', { nameGap: 38 }) },
      series: [{ name: 'Actual', type: 'line', data: preds.map((p) => p.y), lineStyle: { color: c.ink, width: 3 }, itemStyle: { color: c.ink }, symbolSize: 8 },
        ...ids.map((id) => ({ name: MODEL_LABELS[id], type: 'line', data: preds.map((p) => +p.pred[id].toFixed(3)), symbol: MSYM[id], symbolSize: 7, lineStyle: { color: MCOL[id], width: 1.6, type: BASELINES.includes(id as never) ? 'dashed' : 'solid' }, itemStyle: { color: MCOL[id] } }))],
    };
    const y = sr.preds.map((p) => p.cls), P = sr.preds.map((p) => p.proba[model]);
    const rocOpt = task !== 'cls' ? null : {
      ...base(c), tooltip: { ...base(c).tooltip, trigger: 'item' },
      xAxis: { type: 'value', min: 0, max: 1, ...axis(c, 'False-positive rate') }, yAxis: { type: 'value', min: 0, max: 1, ...axis(c, 'True-positive rate', { nameGap: 36 }) },
      series: [...CLASS_NAMES.map((n, k) => ({ name: `${n} vs rest (AUC ${fmt((sr.pooled[model] as ClsMetrics).auc?.[k] ?? null, 3)})`, type: 'line', step: 'end', showSymbol: false, data: rocCurve(y, P, k), lineStyle: { width: 2, type: (['solid', 'dashed', 'dotted'] as const)[k] } })),
        { name: 'chance', type: 'line', data: [[0, 0], [1, 1]], showSymbol: false, lineStyle: { color: c.mute, type: 'dashed', width: 1 } }],
      color: [c.receive, c.v('gdp'), c.transmit, c.mute],
    };
    const pdOpts = r[task].pd.map((pd) => ({
      ...base(c), legend: { show: false }, grid: { left: 52, right: 12, top: 12, bottom: 40 },
      xAxis: { type: 'value', scale: true, ...axis(c, pd.label, { nameGap: 26 }) }, yAxis: { type: 'value', scale: true, ...axis(c, task === 'reg' ? 'Predicted GDP growth (%)' : 'Predicted P(low regime)', { nameGap: 38 }) },
      series: [{ type: 'line', data: pd.x.map((x, i) => [+x.toFixed(4), +pd.y[i].toFixed(4)]), lineStyle: { color: c.transmit, width: 2.2 }, itemStyle: { color: c.transmit }, symbolSize: 5 }],
    }));
    return { foldOpt, ablOpt, impOpt, pvaOpt, rocOpt, pdOpts };
  }, [r, sr, c, task, scheme, model, country, ids.join(), baseVal]); // eslint-disable-line react-hooks/exhaustive-deps

  const alerts = useMemo(() => {
    if (!r) return null;
    const rows = r.cls.wf.net.preds, event = rows.map((p) => p.cls === 0);
    const td = (t: number) => rolling?.find((w) => w.end === t)?.total ?? NaN;
    const sig = signal === 'p' ? rows.map((p) => p.proba[model][0]) : rows.map((p) => td(p.t));
    if (sig.some((x) => !Number.isFinite(x))) return null;
    const lo = signal === 'p' ? 0.1 : Math.min(...sig), hi = signal === 'p' ? 0.9 : Math.max(...sig), grid = Array.from({ length: 9 }, (_, i) => lo + ((hi - lo) * i) / 8);
    return { lo, hi, table: alertTable(sig, event, grid), live: alertTable(sig, event, [thr])[0], events: event.filter(Boolean).length, n: rows.length };
  }, [r, signal, model, thr, rolling]);
  useEffect(() => { if (alerts && (thr < alerts.lo || thr > alerts.hi)) setThr((alerts.lo + alerts.hi) / 2); }, [signal, alerts?.lo, alerts?.hi]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="ML Forecast Lab">Can this year's macro-financial, energy and network features forecast next year's GDP growth? Paper 2's benchmark workflow (MLP vs Random Forest vs gradient boosting) — but validated the way time series must be: no random splits.</PageHead>
      <div role="alert" className="flex items-start gap-3 rounded-2xl border-2 border-warn/60 bg-warn/10 p-4 text-warn">
        <AlertTriangle className="mt-0.5 shrink-0" size={22} />
        <div><div className="font-display text-lg font-semibold">~{r?.meta.nRows ?? 120} training rows. Treat results as exploratory.</div>
          <p className="text-sm leading-relaxed">Six countries × twenty feature years, {r ? `${r.meta.nFeatures} features (${r.meta.nNetwork} from the network)` : 'dozens of features'}, and each walk-forward test fold holds just six observations. Nothing here supports a forecasting claim; it shows how such a claim would be tested.</p></div>
      </div>
      {ml.status === 'running' && (
        <Panel title="Training in a Web Worker…" subtitle={ml.label}>
          <div className="h-2.5 overflow-hidden rounded-full bg-line/10" role="progressbar" aria-valuenow={Math.round(ml.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${ml.progress * 100}%` }} /></div>
          <p className="mt-2 text-xs text-mute">{Math.round(ml.progress * 100)}% · fixed seeds; results are cached in this browser afterwards. Typically one to three minutes.</p>
        </Panel>
      )}
      {ml.status === 'error' && <Note tone="warn">The ML run failed: {ml.error}</Note>}
      {r && sr && v && charts && <>
        <Panel title="Verdict" right={<><Badge>{ml.fromCache ? 'cached result' : `trained in ${r.meta.seconds.toFixed(0)} s`} · seed {r.meta.seed}</Badge><Btn onClick={() => ml.run(true)} title="Retrain from scratch"><RefreshCw size={12} /> Retrain</Btn></>}>
          <ul className="space-y-1.5 text-sm leading-relaxed">
            <li>{v.models.filter((m) => m.beatsReg).length === 0 ? <b className="text-warn">No model beats the naive baseline on regression.</b> : <b>{v.models.filter((m) => m.beatsReg).map((m) => MODEL_LABELS[m.m]).join(', ')} beat{v.models.filter((m) => m.beatsReg).length === 1 ? 's' : ''} the naive baseline on regression.</b>} Best naive: {MODEL_LABELS[v.baseRmseName]} (RMSE {fmt(v.baseRmse)}); best model: {MODEL_LABELS[r.reg.best]} (RMSE {fmt(r.reg.wf.net.pooled[r.reg.best].rmse)}).</li>
            <li>{v.models.filter((m) => m.beatsCls).length === 0 ? <b className="text-warn">No model beats the naive baseline on regime classification.</b> : <b>{v.models.filter((m) => m.beatsCls).map((m) => MODEL_LABELS[m.m]).join(', ')} beat{v.models.filter((m) => m.beatsCls).length === 1 ? 's' : ''} the naive baseline on classification.</b>} Best naive: {MODEL_LABELS[v.baseF1Name]} (macro-F1 {fmt(v.baseF1)}); best model: {MODEL_LABELS[r.cls.best]} (macro-F1 {fmt(r.cls.wf.net.pooled[r.cls.best].macroF1)}).</li>
            <li>Network features lowered walk-forward RMSE for {v.models.filter((m) => m.netHelpsReg).length} of {v.models.length} models and raised macro-F1 for {v.models.filter((m) => m.netHelpsCls).length} of {v.models.length}. With ~{r.meta.nRows} rows these differences are within noise.</li>
          </ul>
        </Panel>
        <div className="glass sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-2xl px-4 py-2.5">
          <Seg value={task} onChange={setTask} options={[{ value: 'reg', label: 'A · GDP growth t+1' }, { value: 'cls', label: 'B · Growth regime t+1' }]} />
          <Seg value={scheme} onChange={setScheme} options={[{ value: 'wf', label: 'Walk-forward' }, { value: 'loco', label: 'Leave-one-country-out' }]} />
          <Seg value={fset} onChange={setFset} options={[{ value: 'net', label: 'With network features' }, { value: 'base', label: 'Without' }]} />
          <label className="text-xs text-mute">Detail model <select value={model} onChange={(e) => setModel(e.target.value as ModelId)}>{r.meta.models.map((m) => <option key={m} value={m}>{MODEL_LABELS[m]}</option>)}</select></label>
        </div>
        {scheme === 'loco' && <Note tone="warn">Leave-one-country-out tests transfer to an unseen country, but it is not time-ordered (other countries' later years are in training) and the pooled network features include the held-out country. Read it as a robustness check, not a forecast test.</Note>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {ids.map((id) => { const m = sr.pooled[id], isBase = BASELINES.includes(id as never), beats = better(m[key], baseVal); return (
            <button key={id} onClick={() => !isBase && setModel(id as ModelId)} className={`glass lift rounded-2xl p-3.5 text-left ${model === id ? 'ring-1 ring-accent' : ''}`}>
              <div className="flex items-center gap-1.5 text-xs font-medium"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: MCOL[id] }} />{MODEL_LABELS[id]}</div>
              {task === 'reg' ? <><div className="num mt-1.5 text-2xl font-semibold">{fmt(m.rmse)}</div><div className="text-[11px] text-mute">RMSE · MAE {fmt(m.mae)}</div></>
                : <><div className="num mt-1.5 text-2xl font-semibold">{fmt(m.macroF1)}</div><div className="text-[11px] text-mute">macro-F1 · acc {fmt(m.accuracy)} · AUC {fmt(m.macroAuc, 2)}</div></>}
              <div className="mt-1 text-[11px] text-mute">fold mean {fmt(foldMean(sr, id, (x) => (task === 'reg' ? x.rmse : x.macroF1)))}</div>
              <div className="mt-2">{isBase ? <Badge>baseline</Badge> : beats ? <Badge tone="cool">✓ beats baseline</Badge> : <Badge tone="warn">✗ does not beat baseline</Badge>}</div>
            </button>); })}
        </div>
        <div className="grid gap-5 xl:grid-cols-2">
          <Panel title="Fold-by-fold results" subtitle={`${sr.folds.length} folds; training size ${sr.folds[0].nTrain} → ${sr.folds.at(-1)!.nTrain} rows, ${sr.folds[0].nTest} test rows per fold. Dashed lines = naive baselines.`}><EChart option={charts.foldOpt as never} height={320} name={`ml-folds-${task}-${scheme}`} /></Panel>
          <Panel title="Ablation · with vs without network features" subtitle="Same folds, same seeds; only the 46 network features are removed. Hatched bars = without."><EChart option={charts.ablOpt as never} height={320} name={`ml-ablation-${task}`} /></Panel>
          {task === 'reg' ? (
            <Panel title="Predicted vs actual" subtitle="Out-of-sample predictions only." right={<select aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)}>{panel.countries.map((cn) => <option key={cn}>{cn}</option>)}</select>}><EChart option={charts.pvaOpt as never} height={320} name={`ml-pred-vs-actual-${country}`} /></Panel>
          ) : <>
            <Panel title={`Confusion matrix & per-class scores · ${MODEL_LABELS[model]}`} subtitle="Pooled out-of-sample predictions. Regimes are terciles of GDP growth computed on each fold's training rows only.">
              <table className="data"><thead><tr><th>actual ↓ / predicted →</th>{CLASS_NAMES.map((n) => <th key={n}>{n}</th>)}<th>support</th><th>precision</th><th>recall</th><th>F1</th><th>AUC (OvR)</th></tr></thead><tbody>
                {CLASS_NAMES.map((n, i) => { const m = sr.pooled[model] as ClsMetrics, mx = Math.max(...m.confusion.flat(), 1); return (
                  <tr key={n}><td className="font-medium">{n}</td>{m.confusion[i].map((x, j) => <td key={j} className="mono" style={{ background: i === j ? c.seq(x / mx) : c.div(-x / mx / 1.5) }}>{x}</td>)}<td className="mono">{m.support[i]}</td><td className="mono">{fmt(m.precision[i], 2)}</td><td className="mono">{fmt(m.recall[i], 2)}</td><td className="mono">{fmt(m.f1[i], 2)}</td><td className="mono">{fmt(m.auc[i], 2)}</td></tr>); })}
              </tbody></table>
              <div className="mt-3 overflow-x-auto"><table className="data"><thead><tr><th>Predicted regime by year</th>{[...new Set(sr.preds.map((p) => p.target))].sort().map((y) => <th key={y}>{y}</th>)}</tr></thead><tbody>
                {panel.countries.map((cn) => <tr key={cn}><td>{cn}</td>{[...new Set(sr.preds.map((p) => p.target))].sort().map((y) => { const p = sr.preds.find((q) => q.country === cn && q.target === y); if (!p) return <td key={y}>·</td>; const k = argmax(p.proba[model]); return <td key={y} title={`actual ${CLASS_NAMES[p.cls]}, predicted ${CLASS_NAMES[k]}`} className={k === p.cls ? 'text-cool' : 'text-warn'}>{CLASS_NAMES[k][0].toUpperCase()}{k === p.cls ? '✓' : '✗'}</td>; })}</tr>)}
              </tbody></table></div>
            </Panel>
            <Panel title={`ROC curves, one-vs-rest · ${MODEL_LABELS[model]}`} subtitle="Pooled out-of-sample probabilities; line style differs per class."><EChart option={charts.rocOpt as never} height={320} name={`ml-roc-${model}`} /></Panel>
          </>}
          <Panel title={`Permutation importance · ${MODEL_LABELS[model]}`} subtitle="Computed on walk-forward TEST folds (3 seeded shuffles per feature), with network features. ◆ = network feature. Negative = shuffling helped, i.e. the feature is noise.">
            <EChart option={charts.impOpt as never} height={task === 'reg' ? 320 : 360} name={`ml-importance-${task}-${model}`} />
          </Panel>
        </div>
        <Panel title={`Partial dependence · top 3 features of ${MODEL_LABELS[r[task].best]} (best ${task === 'reg' ? 'regression' : 'classification'} model)`} subtitle="Average prediction over the last fold's training rows as one feature sweeps its p5–p95 range. Describes the fitted model, not the economy.">
          <div className="grid gap-3 md:grid-cols-3">{charts.pdOpts.map((o, i) => <EChart key={i} option={o as never} height={230} name={`ml-pd-${task}-${i}`} />)}</div>
        </Panel>
        <Panel title="Early-warning threshold analysis" subtitle={`Paper 2 picks an alert threshold by trading the number of alerts against the detection rate. Event = next-year GDP growth falls in the low tercile (${alerts?.events ?? '—'} of ${alerts?.n ?? '—'} walk-forward test rows).`}
          right={<><Seg value={signal} onChange={setSignal} options={[{ value: 'p', label: `P(low) · ${MODEL_LABELS[model]}` }, { value: 'td', label: 'Rolling total dependency' }]} />{alerts && <div className="w-56"><Slider label="Threshold" value={thr} min={alerts.lo} max={alerts.hi} step={(alerts.hi - alerts.lo) / 100} onChange={setThr} fmt={(x) => x.toFixed(signal === 'p' ? 2 : 3)} /></div>}</>}>
          {!alerts ? <Note>Signal not available yet.</Note> : (
            <table className="data"><thead><tr><th>Threshold (alert if signal ≥)</th><th>Alerts raised</th><th>Hits</th><th>Misses</th><th>Precision</th><th>Recall (detection rate)</th></tr></thead><tbody>
              <tr className="bg-accent/15 font-semibold"><td>▶ {thr.toFixed(signal === 'p' ? 2 : 4)} (slider)</td><td className="mono">{alerts.live.alerts}</td><td className="mono">{alerts.live.hits}</td><td className="mono">{alerts.live.misses}</td><td className="mono">{fmt(alerts.live.precision, 2)}</td><td className="mono">{fmt(alerts.live.recall, 2)}</td></tr>
              {alerts.table.map((a) => <tr key={a.threshold}><td className="mono">{a.threshold.toFixed(signal === 'p' ? 2 : 4)}</td><td className="mono">{a.alerts}</td><td className="mono">{a.hits}</td><td className="mono">{a.misses}</td><td className="mono">{fmt(a.precision, 2)}</td><td className="mono">{fmt(a.recall, 2)}</td></tr>)}
            </tbody></table>)}
          <div className="mt-2"><Note>{signal === 'td' ? 'The total-dependency signal is one number per year shared by all six countries, so alerts fire for whole years at a time.' : 'Probabilities are out-of-sample walk-forward predictions with network features.'} “—” = undefined (no alerts raised).</Note></div>
        </Panel>
        <Note>Models: naive baselines (last value; country mean) · ridge regression / L2 multinomial logistic (λ picked on a time-ordered inner split) · Random Forest (150 trees, depth 6) · gradient boosting (150 rounds, depth 2, lr 0.05) · MLP (100 → 50, ReLU, Adam lr 0.001, early stopping on the last 15% of training rows; TensorFlow.js). Features: {r.meta.nFeatures} = current values + lag-1 + country one-hot + {r.meta.nNetwork} network features from the rolling window ending at t. GEGG features are winsorised at p5/p95 and missing values take the training median — both fitted on training rows only.</Note>
      </>}
    </div>
  );
}
