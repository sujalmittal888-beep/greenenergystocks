#!/usr/bin/env python3
"""Country-wise lead-lag ("which moves first") and walk-forward ML analysis of
GEGG (green energy generation growth) and four macro-financial indicators.

Research objectives (Prof. Daitri Tiwary, LOP PHY F366):
  RO1  GEGG  <->  GDP growth
  RO2  GEGG  <->  capital adequacy            (Capital adequacy ratio, yearly change)
  RO3  GEGG  <->  external finance            (Broad money to reserves, yearly change;
                                                exchange-rate change shown as a supplementary check)
  RO4  GEGG  <->  foreign portfolio investment (Net portfolio investment)

For every country (India, Indonesia, Malaysia, Philippines, Thailand, Vietnam; 2000-2023),
every GEGG source and every objective, the script runs two independent checks:

  A. Lead-lag statistics (which series moves first?)
     1. Lagged Kendall rank correlation tau between X(t) and Y(t+k), k = -2..+2.
     2. Granger-style test with one lag, in both directions:
          Y(t) = a + b*Y(t-1) + c*X(t-1)   ->  p-value of c  ("X moves first")
     A small p-value (< 0.10, because each country has at most 23 years) means the
     past of one series helps explain the other beyond that series' own past.

  B. Machine learning, trained on earlier years and tested on later years
     Walk-forward: to forecast year T (2016..2023) every model is trained only on years < T
     (all six countries pooled, with country dummies), then tested on year T.
     For each direction two versions are compared:
          own past only   : Y(t-1), Y(t-2)
          own past + other: Y(t-1), Y(t-2), X(t-1), X(t-2)
     If adding the other series lowers the forecast error (RMSE) for a country, that series
     carries useful information about the future of the first one.
     Models: Ridge (linear benchmark), Random Forest, XGBoost, Support Vector Regression, Neural network (MLP).

Outputs (default to ./out_leadlag/, the website copy goes to public/results/leadlag.json):
  leadlag.json, leadlag_stats.csv, leadlag_ml.csv, leadlag_ml_predictions.csv

Requires: pandas, numpy, scipy, statsmodels, scikit-learn, xgboost, openpyxl
Usage:    python3 scripts/leadlag.py [path/to/panel.xlsx] [output_dir]
"""
import json, sys, warnings, time
from pathlib import Path
import numpy as np, pandas as pd
from scipy.stats import kendalltau
import statsmodels.api as sm
from sklearn.linear_model import Ridge
from sklearn.ensemble import RandomForestRegressor
from sklearn.svm import SVR
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.impute import SimpleImputer
from xgboost import XGBRegressor

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "public/data/Green_Finance_analysis_panel.xlsx"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "out_leadlag"
OUT.mkdir(parents=True, exist_ok=True)

COUNTRIES = ["India", "Indonesia", "Malaysia", "Philippines", "Thailand", "Vietnam"]
GEGG = {"all": "GEGG All Renewables", "solar": "GEGG Solar Energy", "wind": "GEGG Wind Energy",
        "hydro": "GEGG Hydropower", "bio": "GEGG Bioenergy", "geo": "GEGG Geothermal Energy"}
# indicator key -> (Excel column, transformation, objective, label)
IND = {
    "gdp":   ("GDP growth", "level", "RO1", "GDP growth"),
    "car":   ("Capital adequacy ratio", "diff", "RO2", "Capital adequacy (yearly change)"),
    "bm":    ("Broad money to reserves", "diff", "RO3", "External finance: money-to-reserves (yearly change)"),
    "npi":   ("Net portfolio investment", "level", "RO4", "Foreign portfolio investment (net)"),
    "fxchg": ("Exchange rate change", "level", "RO3*", "Exchange-rate change (supplementary)"),
}
ALPHA = 0.10            # significance level used for country-level verdicts (small samples)
MIN_N = 10              # minimum complete observations for a country-level test
TEST_YEARS = list(range(2016, 2024))
SEED = 2023

df = pd.read_excel(SRC, sheet_name="panel").sort_values(["Country", "Year"]).reset_index(drop=True)

def slog(x):
    """Signed log: keeps the sign, compresses huge growth rates (e.g. +4,864%) so one year cannot dominate."""
    return np.sign(x) * np.log1p(np.abs(x))

def series(country, key):
    g = df[df.Country == country].set_index("Year")
    if key in GEGG:
        return slog(g[GEGG[key]].astype(float))
    col, tr, *_ = IND[key]
    s = g[col].astype(float)
    return s.diff() if tr == "diff" else s

# ---------------------------------------------------------------- A. lead-lag statistics
def lag_tau(x, y, k):
    """Kendall tau between x(t) and y(t+k)."""
    d = pd.DataFrame({"x": x, "y": y.shift(-k)}).dropna()
    if len(d) < 6 or d.x.nunique() < 2 or d.y.nunique() < 2:
        return None, None, len(d)
    r = kendalltau(d.x, d.y)
    return float(r.statistic), float(r.pvalue), len(d)

def granger(cause, effect):
    """effect(t) = a + b*effect(t-1) + c*cause(t-1); returns (c, p-value of c, n)."""
    d = pd.DataFrame({"y": effect, "ylag": effect.shift(1), "xlag": cause.shift(1)}).dropna()
    if len(d) < MIN_N or d.xlag.std() == 0:
        return None, None, len(d)
    m = sm.OLS(d.y, sm.add_constant(d[["ylag", "xlag"]])).fit()
    return float(m.params["xlag"]), float(m.pvalues["xlag"]), len(d)

def granger_pooled(src, ind, cause_is_gegg):
    """Pooled six-country version with country dummies (context row)."""
    parts = []
    for c in COUNTRIES:
        x, y = series(c, src), series(c, ind)
        cause, effect = (x, y) if cause_is_gegg else (y, x)
        d = pd.DataFrame({"y": effect, "ylag": effect.shift(1), "xlag": cause.shift(1)}).dropna()
        d["country"] = c
        parts.append(d)
    d = pd.concat(parts)
    if len(d) < MIN_N or d.country.nunique() < 2:
        return None, None, len(d)
    X = pd.concat([d[["ylag", "xlag"]], pd.get_dummies(d.country, drop_first=True, dtype=float)], axis=1)
    m = sm.OLS(d.y, sm.add_constant(X)).fit()
    return float(m.params["xlag"]), float(m.pvalues["xlag"]), len(d)

def verdict(p_xy, p_yx, taus):
    """Plain-language answer to 'which series moves first?'."""
    g = p_xy is not None and p_xy < ALPHA
    h = p_yx is not None and p_yx < ALPHA
    if p_xy is None and p_yx is None:
        return "insufficient", "Too few years to test"
    if g and h: return "both", "Two-way: each moves the other"
    if g: return "gegg_first", "GEGG moves first"
    if h: return "ind_first", "Indicator moves first"
    lead = taus.get(1) or (None, None); lag = taus.get(-1) or (None, None)
    lead_sig = lead[1] is not None and lead[1] < ALPHA
    lag_sig = lag[1] is not None and lag[1] < ALPHA
    if lead_sig and not lag_sig: return "weak_gegg", "Weak sign GEGG moves first"
    if lag_sig and not lead_sig: return "weak_ind", "Weak sign indicator moves first"
    t0 = taus.get(0) or (None, None)
    if t0[1] is not None and t0[1] < ALPHA: return "same_year", "Move together in the same year"
    return "none", "No clear link"

stat_rows = []
for src in GEGG:
    for ind in IND:
        for c in COUNTRIES + ["Pooled"]:
            if c == "Pooled":
                b1, p1, n1 = granger_pooled(src, ind, True)
                b2, p2, n2 = granger_pooled(src, ind, False)
                taus = {}
                xs = pd.concat([series(cc, src).rename(cc) for cc in COUNTRIES], axis=1)
                ys = pd.concat([series(cc, ind).rename(cc) for cc in COUNTRIES], axis=1)
                for k in (-2, -1, 0, 1, 2):
                    xx = xs.stack(); yy = ys.shift(-k).stack()
                    d = pd.concat([xx.rename("x"), yy.rename("y")], axis=1).dropna()
                    taus[k] = (float(kendalltau(d.x, d.y).statistic), float(kendalltau(d.x, d.y).pvalue), len(d)) if len(d) >= 6 else (None, None, len(d))
            else:
                x, y = series(c, src), series(c, ind)
                b1, p1, n1 = granger(x, y)
                b2, p2, n2 = granger(y, x)
                taus = {k: lag_tau(x, y, k) for k in (-2, -1, 0, 1, 2)}
            v, vtext = verdict(p1, p2, taus)
            row = dict(gegg=src, indicator=ind, objective=IND[ind][2], country=c,
                       granger_gegg_to_ind_coef=b1, granger_gegg_to_ind_p=p1, n_gegg_to_ind=n1,
                       granger_ind_to_gegg_coef=b2, granger_ind_to_gegg_p=p2, n_ind_to_gegg=n2,
                       verdict=v, verdict_text=vtext)
            for k, (t, p, n) in taus.items():
                row[f"tau_lag{k:+d}"] = t; row[f"tau_lag{k:+d}_p"] = p; row[f"tau_lag{k:+d}_n"] = n
            stat_rows.append(row)
stats = pd.DataFrame(stat_rows)
stats.to_csv(OUT / "leadlag_stats.csv", index=False)
print("lead-lag statistics:", len(stats), "rows")

# ---------------------------------------------------------------- B. walk-forward machine learning
def models():
    imp = lambda: SimpleImputer(strategy="median", add_indicator=True)
    return {
        "Ridge": make_pipeline(imp(), StandardScaler(), Ridge(alpha=10.0)),
        "Random forest": make_pipeline(imp(), RandomForestRegressor(n_estimators=200, min_samples_leaf=3, random_state=SEED, n_jobs=2)),
        "XGBoost": make_pipeline(imp(), XGBRegressor(n_estimators=200, max_depth=2, learning_rate=0.05, subsample=0.8, colsample_bytree=0.9, random_state=SEED, n_jobs=2, verbosity=0)),
        "SVR": make_pipeline(imp(), StandardScaler(), SVR(kernel="rbf", C=1.0, epsilon=0.1)),
        "Neural net (MLP)": make_pipeline(imp(), StandardScaler(), MLPRegressor(hidden_layer_sizes=(32, 16), alpha=1.0, learning_rate_init=0.005, max_iter=3000, random_state=SEED)),
    }
ADV = ["Random forest", "XGBoost", "SVR", "Neural net (MLP)"]

def frame(target, other):
    rows = []
    for c in COUNTRIES:
        y, x = series(c, target), series(c, other)
        d = pd.DataFrame({"y": y, "y1": y.shift(1), "y2": y.shift(2), "x1": x.shift(1), "x2": x.shift(2)})
        d["country"] = c; d["year"] = d.index
        rows.append(d)
    d = pd.concat(rows, ignore_index=True)
    d = d[d.y.notna() & d.y1.notna()]          # need the target and at least its last value
    for c in COUNTRIES[1:]:
        d["c_" + c] = (d.country == c).astype(float)
    return d

def walk_forward(target, other):
    d = frame(target, other)
    dummies = ["c_" + c for c in COUNTRIES[1:]]
    sets = {"own": ["y1", "y2"] + dummies, "full": ["y1", "y2", "x1", "x2"] + dummies}
    preds = []
    for T in TEST_YEARS:
        tr, te = d[d.year < T], d[d.year == T]
        if len(te) == 0 or len(tr) < 20: continue
        for fs, cols in sets.items():
            if fs == "full" and tr[["x1"]].notna().sum().iloc[0] < 10: continue
            for name, m in models().items():
                m.fit(tr[cols], tr.y)
                p = m.predict(te[cols])
                for (_, r), pv in zip(te.iterrows(), p):
                    preds.append(dict(country=r.country, year=int(r.year), actual=float(r.y), pred=float(pv), model=name, features=fs,
                                      other_available=bool(pd.notna(r.x1))))
    return pd.DataFrame(preds)

ML_SOURCES = ["all", "solar", "wind", "hydro"]   # bio/geo too sparse for a fair walk-forward test
ml_rows, pred_rows = [], []
t0 = time.time()
for src in ML_SOURCES:
    for ind in IND:
        for direction, (target, other) in {"gegg_to_ind": (ind, src), "ind_to_gegg": (src, ind)}.items():
            P = walk_forward(target, other)
            if P.empty: continue
            # compare like with like: only forecasts where the other series was available
            P = P[P.other_available]
            P["err2"] = (P.actual - P.pred) ** 2
            for c in COUNTRIES + ["Pooled"]:
                Q = P if c == "Pooled" else P[P.country == c]
                if Q.empty: continue
                rec = dict(gegg=src, indicator=ind, objective=IND[ind][2], direction=direction, country=c)
                gains = []
                for name in models():
                    o = Q[(Q.model == name) & (Q.features == "own")]; f = Q[(Q.model == name) & (Q.features == "full")]
                    k = o.merge(f, on=["country", "year"], suffixes=("_o", "_f"))
                    n = len(k)
                    if n < 4:
                        rec[f"{name}|rmse_own"] = rec[f"{name}|rmse_full"] = rec[f"{name}|gain"] = None
                        continue
                    ro, rf = float(np.sqrt(k.err2_o.mean())), float(np.sqrt(k.err2_f.mean()))
                    g = 1 - rf / ro if ro > 0 else 0.0
                    rec[f"{name}|rmse_own"], rec[f"{name}|rmse_full"], rec[f"{name}|gain"] = ro, rf, g
                    if name in ADV: gains.append(g)
                    rec["n_test"] = n
                if gains:
                    rec["median_gain_adv"] = float(np.median(gains))
                    rec["n_models_improved"] = int(sum(g > 0 for g in gains))
                    rec["helps"] = bool(np.median(gains) > 0.05 and sum(g > 0 for g in gains) >= 3)
                ml_rows.append(rec)
            if src == "all":
                pred_rows.append(P.assign(gegg=src, indicator=ind, direction=direction).drop(columns=["err2"]))
    print(f"  ML done for {src} ({time.time() - t0:.0f}s)", flush=True)

ml = pd.DataFrame(ml_rows)
ml.to_csv(OUT / "leadlag_ml.csv", index=False)
preds = pd.concat(pred_rows, ignore_index=True)
preds.to_csv(OUT / "leadlag_ml_predictions.csv", index=False)

# ML verdict per country x objective x source
def ml_verdict(a, b):
    if a is None and b is None: return "insufficient"
    a, b = bool(a), bool(b)
    return "both" if a and b else "gegg_first" if a else "ind_first" if b else "none"

def clean(v):
    if isinstance(v, (float, np.floating)):
        return None if not np.isfinite(v) else round(float(v), 4)
    if isinstance(v, (np.integer,)): return int(v)
    if isinstance(v, (np.bool_,)): return bool(v)
    return v

out = {
    "meta": {"source": SRC.name, "rows": int(len(df)), "alpha": ALPHA, "min_n": MIN_N, "test_years": TEST_YEARS,
             "countries": COUNTRIES, "gegg": GEGG, "indicators": {k: {"col": v[0], "transform": v[1], "objective": v[2], "label": v[3]} for k, v in IND.items()},
             "ml_sources": ML_SOURCES, "models": list(models()), "advanced_models": ADV,
             "generated_by": "scripts/leadlag.py"},
    "stats": [{k: clean(v) for k, v in r.items()} for r in stats.to_dict("records")],
    "ml": [{k: clean(v) for k, v in r.items()} for r in ml.to_dict("records")],
    "pred": [{k: clean(v) for k, v in r.items()} for r in preds[(preds.model.isin(["XGBoost", "Random forest"]))].to_dict("records")],
}
mlv = {}
for r in out["ml"]:
    mlv.setdefault((r["gegg"], r["indicator"], r["country"]), {})[r["direction"]] = r.get("helps")
out["ml_verdict"] = [{"gegg": g, "indicator": i, "country": c, "verdict": ml_verdict(d.get("gegg_to_ind"), d.get("ind_to_gegg"))} for (g, i, c), d in mlv.items()]
(OUT / "leadlag.json").write_text(json.dumps(out, separators=(",", ":")))
site = ROOT / "public/results"
if site.exists():
    (site / "leadlag.json").write_text(json.dumps(out, separators=(",", ":")))
print("done:", OUT)
