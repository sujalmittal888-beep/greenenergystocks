/**
 * Hand-written Kendall's τ-b (tie-corrected), O(n²) — n ≤ 144 here so this is instant.
 * p-value: two-sided normal approximation with the full tie-corrected variance
 * (identical to scipy.stats.kendalltau(method="asymptotic")).
 */
export interface Tau { tau: number; p: number; n: number }

function erfc(x: number): number {
  // Abramowitz & Stegun 7.1.26, |error| < 1.5e-7
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
  return x >= 0 ? y : 2 - y;
}

function tieSums(v: ArrayLike<number>) {
  const s = Array.from(v).sort((a, b) => a - b);
  let t1 = 0, t2 = 0, t3 = 0;
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j < s.length && s[j] === s[i]) j++;
    const t = j - i;
    if (t > 1) { t1 += t * (t - 1); t2 += t * (t - 1) * (t - 2); t3 += t * (t - 1) * (2 * t + 5); }
    i = j;
  }
  return { t1, t2, t3 };
}

export function kendallTauB(x: ArrayLike<number>, y: ArrayLike<number>, withP = true): Tau {
  const n = x.length;
  if (n !== y.length) throw new Error('kendallTauB: length mismatch');
  if (n < 2) return { tau: NaN, p: NaN, n };
  let conc = 0, disc = 0, tx = 0, ty = 0;
  for (let i = 0; i < n - 1; i++) {
    const xi = x[i]!, yi = y[i]!;
    for (let j = i + 1; j < n; j++) {
      const dx = xi - x[j]!, dy = yi - y[j]!;
      if (dx === 0) { if (dy !== 0) tx++; }
      else if (dy === 0) ty++;
      else if ((dx > 0) === (dy > 0)) conc++;
      else disc++;
    }
  }
  const den = Math.sqrt((conc + disc + tx) * (conc + disc + ty));
  if (den === 0) return { tau: NaN, p: NaN, n }; // one variable is constant → τ undefined
  const tau = Math.max(-1, Math.min(1, (conc - disc) / den));
  if (!withP) return { tau, p: NaN, n };
  const a = tieSums(x), b = tieSums(y);
  const v0 = n * (n - 1) * (2 * n + 5);
  let variance = (v0 - a.t3 - b.t3) / 18 + (a.t1 * b.t1) / (2 * n * (n - 1));
  if (n > 2) variance += (a.t2 * b.t2) / (9 * n * (n - 1) * (n - 2));
  const p = variance > 0 ? erfc(Math.abs(conc - disc) / Math.sqrt(variance) / Math.SQRT2) : NaN;
  return { tau, p, n };
}

/** Keep only observations where both series are present (pairwise-complete). */
export function completePairs(a: (number | null)[], b: (number | null)[]): [number[], number[]] {
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < a.length; i++) {
    const u = a[i], v = b[i];
    if (u !== null && v !== null && u !== undefined && v !== undefined) { x.push(u); y.push(v); }
  }
  return [x, y];
}
export function kendallPairwise(a: (number | null)[], b: (number | null)[], withP = true): Tau {
  const [x, y] = completePairs(a, b);
  return kendallTauB(x, y, withP);
}
