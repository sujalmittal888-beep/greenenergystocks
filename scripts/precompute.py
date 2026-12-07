#!/usr/bin/env python3
"""Optional, independent re-computation of the full-sample pooled dependency network.

Writes public/results/network_full.json and tests/fixtures/python_network.json.
`npm test` asserts that the in-browser TypeScript maths match these numbers to 3 decimals.

Requires: pandas, openpyxl, scipy, networkx  (python-louvain is used if installed, else networkx's Louvain).
Usage:    python3 scripts/precompute.py [path/to/panel.xlsx]
"""
import json, math, sys
from pathlib import Path
import numpy as np, pandas as pd, networkx as nx
from scipy.stats import kendalltau

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "public/data/Green_Finance_analysis_panel.xlsx"
NODES = {  # key -> Excel header (exchange-rate LEVEL deliberately excluded)
    "gdp": "GDP growth", "bm": "Broad money to reserves", "car": "Capital adequacy ratio",
    "npi": "Net portfolio investment", "fxchg": "Exchange rate change", "all": "GEGG All Renewables",
    "bio": "GEGG Bioenergy", "geo": "GEGG Geothermal Energy", "hydro": "GEGG Hydropower",
    "solar": "GEGG Solar Energy", "wind": "GEGG Wind Energy",
}
df = pd.read_excel(SRC, sheet_name="panel").sort_values(["Country", "Year"])
keys = list(NODES); N = len(keys)
C = np.eye(N); n = np.zeros((N, N), int); p = np.zeros((N, N))
for i in range(N):
    n[i, i] = df[NODES[keys[i]]].notna().sum()
    for j in range(i + 1, N):
        d = df[[NODES[keys[i]], NODES[keys[j]]]].dropna()
        r = kendalltau(d.iloc[:, 0], d.iloc[:, 1], variant="b", method="asymptotic")
        C[i, j] = C[j, i] = r.statistic; p[i, j] = p[j, i] = r.pvalue; n[i, j] = n[j, i] = len(d)

def pc(cij, cik, cjk):
    den = math.sqrt((1 - cik ** 2) * (1 - cjk ** 2))
    return None if not den > 1e-9 else max(-1.0, min(1.0, (cij - cik * cjk) / den))

D = np.zeros((N, N))
for i in range(N):
    for k in range(N):
        if i == k: continue
        s = 0.0
        for j in range(N):
            if j in (i, k): continue
            v = pc(C[i, j], C[i, k], C[j, k])
            if v is not None: s += C[i, j] - v
        D[i, k] = s / (N - 2)
E = D.T - D                       # E(i,k) = D(k,i) − D(i,k)
frm, to = D.sum(axis=1), D.sum(axis=0)
G = nx.Graph()
for i in range(N):
    for j in range(i + 1, N):
        G.add_edge(keys[i], keys[j], weight=math.sqrt(2 * (1 - C[i, j])), tau=abs(C[i, j]))
T = nx.minimum_spanning_tree(G, weight="weight")
L = sum(d["weight"] for *_, d in T.edges(data=True)) / (N - 1)
try:
    import community as community_louvain
    part = community_louvain.best_partition(G, weight="tau", random_state=7)
except ImportError:
    part = {k: c for c, s in enumerate(nx.community.louvain_communities(G, weight="tau", seed=7)) for k in s}
out = {
    "keys": keys, "C": C.tolist(), "n": n.tolist(), "p": p.tolist(), "D": D.tolist(), "E": E.tolist(),
    "from": frm.tolist(), "to": to.tolist(), "net": (to - frm).tolist(), "total": float(frm.mean()),
    "mst": sorted("|".join(sorted(e)) for e in T.edges()), "L": L, "integration": 1 / L,
    "betweenness": [nx.betweenness_centrality(T, normalized=True)[k] for k in keys],
    "louvain": part,
}
for path in (ROOT / "public/results/network_full.json", ROOT / "tests/fixtures/python_network.json"):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, indent=1))
print(f"total dependency = {out['total']:.4f}; integration index = {out['integration']:.4f}")
print("net:", {k: round(v, 4) for k, v in zip(keys, out["net"])})
