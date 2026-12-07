/**
 * Louvain communities + Guimerà–Amaral role cartography (Maria et al. 2023 apply this to a citation network;
 * here it is applied to the variable network).
 *   z_i = (κ_i − κ̄_s) / σ_κs     κ_i = within-module strength of i, s = module of i
 *   P_i = 1 − Σ_s (κ_is / k_i)²   k_i = total strength of i
 */
import Graph from 'graphology';
import louvain from 'graphology-communities-louvain';
import { mean, mulberry32, sd } from './util';

export interface RoleNode { key: string; community: number; z: number; P: number; role: number; strength: number }
export interface Roles { nodes: RoleNode[]; nCommunities: number; modularity: number; maxZ: number; hubs: string[] }
export const ROLE_NAMES = ['', 'R1 ultra-peripheral', 'R2 peripheral', 'R3 non-hub connector', 'R4 non-hub kinless', 'R5 provincial hub', 'R6 connector hub', 'R7 kinless hub'];
export const HUB_Z = 2.5;
export function roleOf(z: number, P: number): number {
  if (z < HUB_Z) return P <= 0.05 ? 1 : P <= 0.62 ? 2 : P <= 0.8 ? 3 : 4;
  return P <= 0.3 ? 5 : P <= 0.75 ? 6 : 7;
}
/** `W` = symmetric non-negative weight matrix (|τ| or |E|), zero diagonal ignored. */
export function computeRoles(keys: string[], W: number[][], seed = 7): Roles {
  const N = keys.length;
  if (N < 3) return { nodes: [], nCommunities: 0, modularity: NaN, maxZ: NaN, hubs: [] };
  const g = new Graph({ type: 'undirected' });
  keys.forEach((k) => g.addNode(k));
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { const w = Math.abs(W[i]![j]!); if (w > 0) g.addEdge(keys[i]!, keys[j]!, { weight: w }); }
  const res = louvain.detailed(g, { rng: mulberry32(seed), getEdgeWeight: 'weight', randomWalk: false });
  const comm = keys.map((k) => res.communities[k]!);
  const ids = [...new Set(comm)].sort((a, b) => a - b);
  const kis = keys.map((_, i) => ids.map((s) => keys.reduce((a, _k, j) => (j !== i && comm[j] === s ? a + Math.abs(W[i]![j]!) : a), 0)));
  const k = kis.map((r) => r.reduce((a, b) => a + b, 0));
  const kappa = keys.map((_, i) => kis[i]![ids.indexOf(comm[i]!)]!);
  const nodes: RoleNode[] = keys.map((key, i) => {
    const peers = keys.map((_, j) => j).filter((j) => comm[j] === comm[i]).map((j) => kappa[j]!);
    const s = sd(peers);
    const z = s > 1e-12 ? (kappa[i]! - mean(peers)) / s : 0;
    const P = k[i]! > 0 ? 1 - kis[i]!.reduce((a, x) => a + (x / k[i]!) ** 2, 0) : 0;
    return { key, community: ids.indexOf(comm[i]!), z, P, role: roleOf(z, P), strength: k[i]! };
  });
  return { nodes, nCommunities: ids.length, modularity: res.modularity, maxZ: Math.max(...nodes.map((n) => n.z)), hubs: nodes.filter((n) => n.z >= HUB_Z).map((n) => n.key) };
}
