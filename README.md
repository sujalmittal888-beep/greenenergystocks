# GEGG Observatory

An interactive, fully static dashboard that explores how **green-energy generation growth (GEGG)** in six Asian
economies (India, Indonesia, Malaysia, Philippines, Thailand, Vietnam; 2000–2023) depends on, and transmits to,
macro-financial indicators.

The core model is the partial-correlation **dependency network** of Arfaoui et al. (2023), extended with MST
centrality, rolling time-variation, Louvain communities / Guimerà–Amaral roles, a shock-path finder and a small,
honestly validated ML forecasting lab.

**The one rule:** every number, chart, label and insight is computed from the workbook at runtime. Nothing is
hard-coded or illustrative. Where a statistic rests on few observations the UI shows `n` and a warning badge; where
something cannot be computed honestly, the UI says so.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 37 unit tests (maths identities, Python parity, validation design)
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ on http://localhost:4173
npm run test:e2e   # Playwright smoke test of every page (first: npx playwright install chromium)
npm run findings   # print the computed findings report (also writes FINDINGS.md)
npm run leadlag    # country-wise lead-lag + ML analysis → public/results/leadlag.json (needs pandas, statsmodels, scikit-learn, xgboost)
```

Node 20+ is required. The build is fully static (`base: './'`), so `dist/` deploys as-is to Vercel, Netlify or
GitHub Pages. Routing lives in the URL hash, so no server rewrites are needed.

## Pages

| Page | What it shows |
| --- | --- |
| Overview | 3D network hero, live KPI tiles, three template-generated insight cards, extruded map with year playback |
| Data Explorer | Coverage heatmap, small multiples with a synced year crosshair, sortable table with CSV/XLSX export, distributions |
| Country Lens | Per-country energy growth, GDP with COVID shading, macro radar (z-scores), exchange-rate level, year scrubber with Play |
| Correlation Lab | Kendall τ heatmap in cluster order, period-difference mode, click-through scatter with τ, p and n |
| Dependency Network | Directed force graph (2D / 3D), top-50% filter, node drawer, To/From/Net table, Net bars with bootstrap CIs, period comparison with morph |
| MST & Centrality | Radial MST with edge length ∝ distance, centrality table, bump chart of ranks across sub-periods |
| Time Machine | Rolling total dependency, Net ridgeline, integration index, survival ratios; window slider recomputes live |
| Communities & Roles | Louvain-coloured network and the z–P role cartography |
| Shock Path Finder | Dijkstra on the directed network with strength/evidence weights, alternatives list |
| ML Forecast Lab | Baselines vs ridge, Random Forest, gradient boosting and an MLP; walk-forward + leave-one-country-out; ablation; importance; alert table |
| Lead–Lag Lab | Country-wise, two-way analysis of GEGG vs GDP growth (RO1), capital adequacy (RO2), external finance (RO3) and foreign portfolio investment (RO4): which series moves first (one-lag Granger test + lagged Kendall τ, both directions) and whether each series improves walk-forward ML forecasts of the other (Ridge, Random Forest, XGBoost, SVR, MLP; trained on earlier years, tested 2016–2023). Results come from `scripts/leadlag.py` → `public/results/leadlag.json` |
| Methods & Papers | Every formula (KaTeX) with a plain-English reading, caveats, limitations, references |

Global controls (country, period preset or custom range, variable-set toggles, outlier mode, window length, theme …)
are mirrored into the URL, e.g. `#/network?c=Vietnam&from=2015&to=2023`, so every view is shareable.

Extras: `⌘K` command palette (try *show network for Vietnam 2015–2023*), keyboard shortcuts (`?` lists them),
PNG/SVG export on every chart (hover the chart), JSON/GraphML export of the network, presentation mode (`P`) with
speaker notes generated from the computed results, light/dark themes, a colour-blind-safe palette, and
`prefers-reduced-motion` support (all motion off, same information).

## Data dictionary

File: `public/data/Green_Finance_analysis_panel.xlsx`, sheet `panel`, 144 rows × 14 columns (6 countries × 24 years).

| Column | Meaning / unit | Notes |
| --- | --- | --- |
| Country, Year | Panel keys | 2000–2023 |
| GDP growth | Real GDP growth, % y/y | |
| Broad money to reserves | M2 / total reserves, ratio | External-liquidity vulnerability |
| Capital adequacy ratio | Regulatory capital / risk-weighted assets, % | Sparse: 10–19 of 24 years per country |
| Exchange rate | Local currency per USD, level | **Not comparable across countries** — per-country charts only; never a network node |
| Net portfolio investment | Net portfolio flows (scaled, likely % of GDP) | Missing entirely for Indonesia |
| GEGG All Renewables | Generation growth, all renewables, % y/y | Aggregate of the others; can be dropped with a toggle |
| GEGG Bioenergy / Geothermal / Hydropower / Solar / Wind | Same, by source | Geothermal: only Indonesia, Philippines, Thailand. Solar/wind: extreme outliers from tiny bases. Malaysia: no wind |
| Exchange rate change | % change in the exchange rate, y/y | Used in all cross-country analysis |

`GEGG` is displayed as "Green Energy Generation Growth". That expansion is **assumed, not confirmed**; change it in
one place: `src/data/constants.ts` (`GEGG_EXPANSION`).

Rules the app enforces:

- Missing = `null`, never zero. Year 2000 has no growth rates (growth needs a prior year).
- Correlations use pairwise-complete observations; the pairwise `n` is in every tooltip.
- The pooled panel is the default; a single country is an "advanced / low-n" view with a warning banner.
- A node is dropped from a network (and named on screen) when any of its pairs has fewer than 6 complete observations
  or an undefined τ. Statistics on fewer than 15 observations carry a low-n badge.

## Methods (implemented in `src/lib/stats`, unit-tested in `tests/`)

- **Kendall τ-b** — hand-written, tie-corrected, with the asymptotic p-value (matches `scipy.stats.kendalltau`).
- **Dependency network** — `PC(i,j|k)`, `d(i,j|k) = C − PC`, `D(i,k)`, `E(i,k) = D(k,i) − D(i,k)`, To / From / Net /
  Total. Tested identities: τ symmetric with unit diagonal, Σ To = Σ From, Σ Net ≈ 0, `E(i,k) = −E(k,i)`, PC guarded
  when |C| → 1.
- **Uncertainty** — 500 bootstrap resamples of whole country-year rows in a Web Worker → 90% CIs for every Net value
  and edge; intervals that include 0 render faded / dashed / hatched.
- **MST** — metric distance `√(2(1−τ))`, Kruskal, degree / closeness / betweenness, normalised tree length `L`,
  integration index `1/L`, k-step survival ratios.
- **Time variation** — W-year rolling windows (6–12, default 8) pooled across countries, plus four preset sub-periods.
- **Communities and roles** — Louvain (graphology) on |τ| or |E|; within-module z-score and participation coefficient
  with the seven Guimerà–Amaral regions. With 11 nodes z ≥ 2.5 is rarely attainable; the page reports the actual max z.
- **Shock path** — `cost = α(1 − |E|/max|E|) + β / (n/max n)`, Dijkstra plus enumerated alternatives. An association
  path, not a causal one.
- **ML lab** (`src/lib/ml`) — targets: GDP growth at t+1 and its tercile regime (terciles from training rows only).
  Features: current values, lag-1, country one-hot and 46 network features from the rolling window ending at t.
  Models: naive baselines, ridge / L2 multinomial logistic, Random Forest, gradient boosting (both on a small
  hand-written CART), and a TensorFlow.js MLP (100 → 50, ReLU, Adam 0.001, early stopping). Validation: expanding
  walk-forward (test years 2015–2023) and leave-one-country-out — **no random splits**. Fixed seeds; results are
  cached in the browser.

### Cross-check against Python

`scripts/precompute.py` (pandas, scipy, networkx; python-louvain if installed) recomputes the full-sample pooled
network independently and writes `public/results/network_full.json` and `tests/fixtures/python_network.json`.
`npm test` asserts that the TypeScript numbers match it to 3 decimals (τ, p, D, E, To/From/Net, total, MST edges,
integration index, betweenness).

## Swapping in new data

Drop an updated `.xlsx` anywhere on the page (or use the upload button, top right). The file must have the same
columns; it is validated with Zod and a clear error is shown if the columns differ — the previous data stays in use.
To change the bundled default, replace `public/data/Green_Finance_analysis_panel.xlsx` and re-run
`python3 scripts/precompute.py` so the parity fixture matches.

## Architecture

```
src/data        loader (SheetJS), schema (Zod), constants (labels, colours, periods, events, GEGG label)
src/lib/stats   kendall, dependency, mst, rolling, bootstrap, roles, path, cluster
src/lib/ml      features, tree (CART / forest / boosting), linear (ridge, softmax), mlp (TF.js), metrics, pipeline
src/workers     compute.worker.ts — bootstrap, rolling windows and ML via Comlink
src/state       Zustand store synced to the URL hash, data hooks
src/components  shell, command palette, presentation mode, charts (ECharts, D3/SVG, force graph, react-three-fiber)
src/pages       the eleven views
scripts         precompute.py (Python parity), findings.ts (computed findings report)
tests, e2e      Vitest unit tests, Playwright smoke tests
```

Stack: Vite, React 18, TypeScript (strict), Tailwind CSS with Radix primitives in the shadcn/ui style, Zustand,
ECharts, D3, react-force-graph, three.js / react-three-fiber / drei / postprocessing, Framer Motion, GSAP
ScrollTrigger, graphology, TensorFlow.js, KaTeX, cmdk.

## Known deviations and limits

- The brief counts 12 network nodes; the list it gives contains 11 (the exchange-rate level is excluded). The app uses those 11.
- "Energy-mix growth stream chart": growth rates are not additive, so a stacked stream would misrepresent them; the
  Country Lens draws one line per source instead.
- Random Forest and gradient boosting use a small tested in-repo CART rather than ml.js, for seeded reproducibility
  and class probabilities.
- UI primitives are Radix + Tailwind written in the shadcn/ui style, not generated by the shadcn CLI.
- The map uses d3-geo with a pseudo-3D extrusion (not deck.gl). The 2D force graph exports PNG / JSON / GraphML, not SVG; the 3D view has no export.
- Leave-one-country-out is not time-ordered and its pooled network features include the held-out country; the page flags this.
- Arrows are asymmetric statistical dependencies, **not causal effects**. See the Limitations section in the app.

## References

1. Arfaoui, Naeem, Boubaker, Mirza & Karim (2023). Interdependence of clean energy and green markets with cryptocurrencies. *Energy Economics*, 120, 106584. https://doi.org/10.1016/j.eneco.2023.106584
2. Naresh & Dullam (2026). Data-driven road safety enhancement… *European Transport Research Review*, 18:59. https://doi.org/10.1186/s12544-026-00824-2
3. Maria, Ballini & Souza (2023). Evolution of Green Finance: A Bibliometric Analysis through Complex Networks and Machine Learning. *Sustainability*, 15(2), 967. https://doi.org/10.3390/su15020967
