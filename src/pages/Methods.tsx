import katex from 'katex';
import type { ReactNode } from 'react';
import { Note, PageHead, Panel } from '@/components/ui';
import { GEGG_ACRONYM, GEGG_EXPANSION, LOW_N, MIN_PAIR_N, NODE_KEYS, REFERENCES, VAR } from '@/data/constants';
import { usePanel } from '@/state/hooks';

function Tex({ children }: { children: string }) {
  return <div className="my-2 overflow-x-auto rounded-lg border border-line/10 bg-bg/40 px-3 py-2.5" dangerouslySetInnerHTML={{ __html: katex.renderToString(children, { displayMode: true, throwOnError: false }) }} />;
}
function Eq({ tex, children }: { tex: string; children: ReactNode }) {
  return <div className="grid items-center gap-x-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"><Tex>{tex}</Tex><p className="text-sm leading-relaxed text-mute">{children}</p></div>;
}

export default function Methods() {
  const panel = usePanel();
  return (
    <div className="space-y-5 p-4 md:p-6">
      <PageHead title="Methods & Papers">Every formula the app computes, next to what it means in plain English — followed by the caveats that should travel with every chart.</PageHead>
      <Panel title="Data and how gaps are handled">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-mute">
          <li>Balanced annual panel: {panel.countries.length} countries × {panel.years.length} years ({panel.years[0]}–{panel.years.at(-1)}), {panel.rows.length} rows, read at runtime from <span className="mono">{panel.source}</span>.</li>
          <li>“{GEGG_ACRONYM}” is shown as “{GEGG_EXPANSION}”. That expansion is an assumption; it is defined once in <span className="mono">src/data/constants.ts</span>.</li>
          <li>Missing values are <b>null, never zero</b>. Growth rates for 2000 do not exist (no prior year). Correlations use pairwise-complete observations and report the pairwise n.</li>
          <li>The exchange-rate <i>level</i> is not comparable across currencies, so it appears only in per-country charts; all cross-country maths uses the % change.</li>
          <li>Network nodes ({NODE_KEYS.length}): {NODE_KEYS.map((k) => VAR[k].label).join(', ')}. (The project brief counts 12, but the list it gives contains these {NODE_KEYS.length}.)</li>
          <li>A node is dropped from a network — and named on screen — when any of its pairs has fewer than {MIN_PAIR_N} complete observations or an undefined τ. Any statistic resting on fewer than {LOW_N} observations carries a low-n badge.</li>
          <li>Solar and wind growth is extremely heavy-tailed (tiny bases), which is why all dependency maths is rank-based (Kendall) and raw-value charts offer clipped and symlog axes.</li>
        </ul>
      </Panel>
      <Panel title="1 · Dependency network (Arfaoui et al. 2023, eqs. 1–4)">
        <Eq tex={String.raw`C(i,j)=\tau_b(x_i,x_j)=\frac{n_c-n_d}{\sqrt{(n_0-n_1)(n_0-n_2)}}`}>Kendall's τ-b between variables i and j: concordant minus discordant pairs of observations, corrected for ties. It only uses ranks, so one +4,864% solar year counts as “the largest”, not as 4,864.</Eq>
        <Eq tex={String.raw`PC(i,j\mid k)=\frac{C(i,j)-C(i,k)\,C(j,k)}{\sqrt{\left(1-C(i,k)^2\right)\left(1-C(j,k)^2\right)}}`}>Partial correlation: how much i and j still move together once the part explained by a third variable k is removed. Guarded when |C| → 1 (denominator ≈ 0) and clamped to [−1, 1], because pairwise-complete τ matrices need not be positive-definite.</Eq>
        <Eq tex={String.raw`d(i,j\mid k)=C(i,j)-PC(i,j\mid k)`}>The influence of k on the i–j link: large when removing k makes the i–j correlation collapse.</Eq>
        <Eq tex={String.raw`D(i,k)=\frac{1}{N-2}\sum_{j\neq i,k} d(i,j\mid k)`}>Total dependency of i on k: the average influence of k on all of i's links.</Eq>
        <Eq tex={String.raw`E(i,k)=D(k,i)-D(i,k),\qquad i\to k \iff E(i,k)>0`}>Net dependency. If k depends on i more than i depends on k, the arrow points from i to k (“i drives k”). By construction E(i,k) = −E(k,i).</Eq>
        <Eq tex={String.raw`\text{From}_i=\sum_k D(i,k),\quad \text{To}_k=\sum_i D(i,k),\quad \text{Net}=\text{To}-\text{From},\quad \text{Total}=\overline{\text{From}}`}>Row sums say how much a variable depends on the system; column sums how much it shapes it. Positive Net = net transmitter, negative = net receiver. Σ To = Σ From and Σ Net = 0 are unit-tested.</Eq>
        <Note>Uncertainty: 500 bootstrap resamples of whole country-year rows (so each observation keeps its cross-variable structure), run in a Web Worker. Net values and edges whose 90% percentile interval includes 0 are drawn faded / dashed / hatched.</Note>
      </Panel>
      <Panel title="2 · Minimum spanning tree and centrality (eqs. 5–10)">
        <Eq tex={String.raw`md(i,j)=\sqrt{2\,\bigl(1-C(i,j)\bigr)}`}>Turns a correlation into a proper distance: 0 for perfectly aligned variables, 2 for perfectly opposed ones. Kruskal's algorithm keeps the N − 1 shortest edges that connect everything.</Eq>
        <Eq tex={String.raw`L=\frac{1}{N-1}\sum_{e\in MST} md_e,\qquad \text{integration}=\frac{1}{L}`}>Normalised tree length. A shorter tree means the system is more tightly coupled, so its inverse is used as the integration index.</Eq>
        <Eq tex={String.raw`\sigma(t,k)=\frac{\lvert E(t)\cap E(t-1)\cap\dots\cap E(t-k)\rvert}{N-1}`}>k-step survival ratio: the share of this window's MST edges that also existed in each of the previous k windows — a measure of how stable the backbone is.</Eq>
        <p className="mt-2 text-sm leading-relaxed text-mute">Degree = number of MST neighbours; closeness = (N − 1) / Σ shortest-path distances on the tree; betweenness = share of node pairs whose (unique) tree path passes through the node.</p>
      </Panel>
      <Panel title="3 · Time variation">
        <p className="text-sm leading-relaxed text-mute">Paper 1 rolls a 260-trading-day window. With annual data the analogue is a window of W years (slider, 6–12, default 8) pooled across countries and stepped one year at a time; each window yields total dependency, Net per node, the MST, the integration index and survival ratios (k = 1, 2, 4). Preset sub-periods: 2001–2007, 2008–2014, 2015–2019, 2020–2023. Every time axis annotates 2008 (GFC), 2015 (Paris Agreement), 2020 (COVID-19) and 2022 (energy-price shock).</p>
      </Panel>
      <Panel title="4 · Communities and roles (Maria et al. 2023)">
        <Eq tex={String.raw`z_i=\frac{\kappa_i-\bar\kappa_{s_i}}{\sigma_{\kappa_{s_i}}}`}>Within-module degree: is node i better connected inside its own Louvain community than its peers? Hubs are conventionally z ≥ 2.5 — which {NODE_KEYS.length} nodes can rarely reach, and the app says so.</Eq>
        <Eq tex={String.raw`P_i=1-\sum_{s}\left(\frac{\kappa_{is}}{k_i}\right)^{2}`}>Participation coefficient: 0 if all of i's link weight stays inside its own community, approaching 1 if it is spread evenly over all communities.</Eq>
      </Panel>
      <Panel title="5 · Shock-path finder (Naresh & Dullam 2026, routing idea)">
        <Eq tex={String.raw`\min_{\text{path}}\sum_{e}\Bigl[\alpha\Bigl(1-\frac{|E_e|}{\max|E|}\Bigr)+\beta\,\frac{1}{n_e/\max n}\Bigr]`}>Paper 2's risk-weighted routing min Σ(α·dₑ + β·rₑ), with “distance” = weakness of the dependency and “risk” = thin evidence. Dijkstra finds the cheapest directed chain. It is an association path, not a causal one.</Eq>
      </Panel>
      <Panel title="6 · ML Forecast Lab">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-mute">
          <li>Targets: GDP growth at t + 1 (regression) and its tercile regime (classification; terciles from training rows only).</li>
          <li>Validation: expanding-window walk-forward (train on target years before Y, test on Y = 2015 … 2023) and leave-one-country-out. Paper 2's random 80:20 split is deliberately <b>not</b> used — it would leak the future into training.</li>
          <li>Metrics: RMSE / MAE; accuracy, macro-F1, per-class precision and recall, one-vs-rest ROC-AUC — per fold and pooled, always beside the naive baselines; plus an ablation with and without network features.</li>
          <li>Explainability: permutation importance on the test folds and partial dependence for the top three features.</li>
          <li>Early warning: Paper 2's threshold analysis (alerts raised vs detection rate), applied to predicted P(low-growth regime) or to rolling total dependency.</li>
        </ul>
      </Panel>
      <Panel title="Limitations">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-mute">
          <li><b>Correlation is not causation.</b> Arrows encode asymmetric partial correlation, not a causal mechanism; omitted common drivers (global cycles, commodity prices) could produce the same pattern.</li>
          <li><b>Annual, small-n data.</b> At most 23 growth observations per country. Pooling adds observations but assumes the six economies share one dependency structure.</li>
          <li><b>Window choice.</b> Rolling results depend on W; overlapping windows are strongly autocorrelated, so “trends” are smoother than the information in them.</li>
          <li><b>Missing data.</b> Capital adequacy, net portfolio investment, geothermal, solar and wind are sparse; pairwise-complete τ is computed on different sub-samples for different pairs.</li>
          <li><b>Aggregate node.</b> All-renewables growth is built from the other energy series and can dominate — use the toggle to drop it.</li>
          <li><b>ML.</b> Roughly 120 rows, dozens of features, six test rows per fold: results are exploratory by construction.</li>
        </ul>
      </Panel>
      <Panel title="What each paper contributes">
        <div className="grid gap-4 md:grid-cols-3">
          <div><h3 className="text-sm font-semibold">Arfaoui et al. (2023) — the core model</h3><p className="mt-1 text-sm leading-relaxed text-mute">Partial-correlation dependency network with a To/From/Net table, directed network with a top-50% filter, MST with metric distance, degree/closeness/betweenness, rolling total and net dependency, a system integration index and multi-step edge survival ratios, plus a sub-period comparison.</p></div>
          <div><h3 className="text-sm font-semibold">Naresh & Dullam (2026) — method template only</h3><p className="mt-1 text-sm leading-relaxed text-mute">Borrowed: an MLP benchmarked against Random Forest and gradient boosting with precision / recall / F1 / ROC; a threshold-based alert with a sensitivity table; and risk-weighted graph routing, re-imagined as the shock-path finder. Not borrowed: the road-safety domain or the random train/test split.</p></div>
          <div><h3 className="text-sm font-semibold">Maria, Ballini & Souza (2023) — roles and context</h3><p className="mt-1 text-sm leading-relaxed text-mute">Louvain community detection and Guimerà–Amaral role cartography, applied here to variables rather than papers. The paper reports green-finance publications growing about 22% a year against 5.5% for science overall, organised in three literature clusters — the field this project sits in.</p></div>
        </div>
      </Panel>
      <Panel title="References">
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          {REFERENCES.map((r) => <li key={r.id}>{r.authors} ({r.year}). {r.title}. <i>{r.venue}</i>. <a className="text-accent underline" href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer">https://doi.org/{r.doi}</a></li>)}
        </ol>
      </Panel>
    </div>
  );
}
