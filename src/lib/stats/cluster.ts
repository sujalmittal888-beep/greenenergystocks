/** Average-linkage agglomerative clustering on 1 − |τ|; returns the leaf order for heatmaps. */
export function clusterOrder(C: number[][]): number[] {
  const N = C.length;
  let clusters: number[][] = Array.from({ length: N }, (_, i) => [i]);
  const dist = (a: number[], b: number[]) => {
    let s = 0;
    for (const i of a) for (const j of b) s += 1 - Math.abs(C[i]![j]!);
    return s / (a.length * b.length);
  };
  while (clusters.length > 1) {
    let bi = 0, bj = 1, best = Infinity;
    for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) { const d = dist(clusters[i]!, clusters[j]!); if (d < best) { best = d; bi = i; bj = j; } }
    const merged = [...clusters[bi]!, ...clusters[bj]!];
    clusters = clusters.filter((_, i) => i !== bi && i !== bj);
    clusters.push(merged);
  }
  return clusters[0] ?? [];
}
