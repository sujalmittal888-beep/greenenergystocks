```
FINDINGS REPORT (computed from the panel at runtime — pooled, all six countries, Kendall τ-b)

1. Top net transmitters / receivers per period
   Full sample 2000–2023  (total dependency 0.0256; 11 nodes; min pairwise n = 38)
      transmitters: GEGG All Renewables (Net +0.122 [90% CI +0.024, +0.233]); Capital adequacy ratio (Net +0.103 [90% CI −0.021, +0.239])
      receivers:    GEGG Solar (Net −0.050 [90% CI −0.101, −0.012]); GEGG Wind (Net −0.045 [90% CI −0.092, −0.005])
   2001–2007 · pre-GFC  (total dependency 0.0644; 7 nodes; min pairwise n = 14 ⚠ low n)
      transmitters: GEGG All Renewables (Net +0.365); Exchange rate change (Net +0.016)
      receivers:    GEGG Geothermal (Net −0.153); GEGG Bioenergy (Net −0.071)
      dropped for insufficient overlap: Capital adequacy ratio, GEGG Solar, Net portfolio investment, GEGG Wind
   2008–2014 · GFC & aftermath  (total dependency 0.0008; 11 nodes; min pairwise n = 14 ⚠ low n)
      transmitters: Capital adequacy ratio (Net +0.132); GEGG All Renewables (Net +0.091)
      receivers:    GEGG Hydropower (Net −0.088); Exchange rate change (Net −0.066)
   2015–2019 · post-Paris  (total dependency −0.0210; 11 nodes; min pairwise n = 10 ⚠ low n)
      transmitters: GEGG Hydropower (Net +0.087); GEGG Geothermal (Net +0.031)
      receivers:    GEGG All Renewables (Net −0.036); GDP growth (Net −0.035)
   2020–2023 · COVID & recovery  (total dependency 0.0684; 11 nodes; min pairwise n = 8 ⚠ low n)
      transmitters: GEGG All Renewables (Net +0.322); Capital adequacy ratio (Net +0.241)
      receivers:    GEGG Solar (Net −0.327); GEGG Geothermal (Net −0.112)

2. Total dependency around 2008 and 2020
   Sub-periods: pre-GFC → GFC & aftermath: 0.0644 → 0.0008 (Δ −0.0636); post-Paris → COVID & recovery: −0.0210 → 0.0684 (Δ +0.0894)
   Rolling 6-year windows ending 2007–2010: 2002–2007: 0.0383 (7 nodes) | 2003–2008: 0.1236 (8 nodes) | 2004–2009: 0.1155 (10 nodes) | 2005–2010: 0.0069
   Rolling 6-year windows ending 2019–2022: 2014–2019: −0.0119 | 2015–2020: 0.0021 | 2016–2021: 0.0078 | 2017–2022: 0.0234
   Rolling 8-year windows ending 2007–2010: 2001–2008: 0.1351 (8 nodes) | 2002–2009: 0.0907 (10 nodes) | 2003–2010: 0.0042
   Rolling 8-year windows ending 2019–2022: 2012–2019: 0.0019 | 2013–2020: 0.0097 | 2014–2021: 0.0053 | 2015–2022: 0.0039

3. Did network features help the ML models? (walk-forward, pooled out-of-sample, 2015–2023)
   Rows: 120 (training folds 66–114 rows); features: 74 (46 network).
   Regression baseline to beat: Naive: country mean RMSE 3.780; classification baseline: Naive: last value macro-F1 0.571.
   Ridge / L2 logistic  RMSE 4.089 with network vs 4.086 without → network features did NOT help; does NOT beat the baseline. Macro-F1 0.422 vs 0.499 → did not help; does NOT beat the baseline.
   Random Forest        RMSE 3.827 with network vs 3.987 without → network features HELPED; does NOT beat the baseline. Macro-F1 0.439 vs 0.488 → did not help; does NOT beat the baseline.
   Gradient boosting    RMSE 3.832 with network vs 3.974 without → network features HELPED; does NOT beat the baseline. Macro-F1 0.520 vs 0.477 → helped; does NOT beat the baseline.
   MLP 100→50           RMSE 4.154 with network vs 4.097 without → network features did NOT help; does NOT beat the baseline. Macro-F1 0.479 vs 0.430 → helped; does NOT beat the baseline.
   Summary: network features lowered RMSE for 2/4 models and raised macro-F1 for 2/4; 0/4 regression and 0/4 classification models beat the naive baseline.

4. Main caveats
   • Associations, not causation: arrows show asymmetric statistical dependency (partial Kendall correlation), not causal direction.
   • Small n: annual data, ≤ 23 growth observations per country; pooled full-sample pairs have n = 38–142; sub-period and per-country networks are noisy.
   • Missing data: CAR, net portfolio investment, geothermal, solar and wind are sparse; nodes are dropped rather than imputed when overlap is too thin.
   • Heavy tails: solar/wind growth from tiny bases reaches thousands of percent; rank-based τ limits but does not remove their influence.
   • Window choice: rolling results depend on the window length W; the 8-year default leaves 16 overlapping (hence autocorrelated) windows.
   • ML: ~120 rows and 9 test years (6 rows each) — treat every ML number as exploratory.
```
