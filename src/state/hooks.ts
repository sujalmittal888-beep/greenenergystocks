import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { COUNTRY_COLORS, MIN_PAIR_N, RECEIVE, RECEIVE_CB, TRANSMIT, TRANSMIT_CB, VAR, type Country, type VarKey } from '@/data/constants';
import type { MLResult } from '@/lib/ml/pipeline';
import { computeNetwork, filterRows, nodeKeys, toColumns, type BootResult, type Network, type WindowResult } from '@/lib/stats';
import { compute, proxy } from '@/workers/client';
import { useApp } from './store';

export function usePanel() { return useApp((s) => s.panel)!; }
export function useKeys(): VarKey[] {
  const a = useApp((s) => s.dropAgg), b = useApp((s) => s.dropSparse);
  return useMemo(() => nodeKeys(a, b), [a, b]);
}
export function useRows(over?: { country?: string; from?: number; to?: number }) {
  const panel = usePanel(), country = useApp((s) => s.country), from = useApp((s) => s.from), to = useApp((s) => s.to);
  const f = { country: over?.country ?? country, from: over?.from ?? from, to: over?.to ?? to };
  return useMemo(() => filterRows(panel.rows, f), [panel, f.country, f.from, f.to]); // eslint-disable-line react-hooks/exhaustive-deps
}
export function useNetwork(over?: { country?: string; from?: number; to?: number }): { net: Network; cols: ReturnType<typeof toColumns> } {
  const rows = useRows(over), keys = useKeys();
  return useMemo(() => { const cols = toColumns(rows, keys); return { net: computeNetwork(cols, keys, MIN_PAIR_N), cols }; }, [rows, keys]);
}

const bootCache = new Map<string, BootResult>();
/** 500-resample bootstrap in the Web Worker; cached per (filters, node set). */
export function useBootstrap(net: Network, cols: ReturnType<typeof toColumns>, id: string, B = 500) {
  const key = `${id}|${net.keys.join(',')}|${B}`;
  const [state, setState] = useState<{ key: string; boot: BootResult | null; progress: number }>({ key, boot: bootCache.get(key) ?? null, progress: 0 });
  useEffect(() => {
    if (bootCache.has(key)) { setState({ key, boot: bootCache.get(key)!, progress: 1 }); return; }
    setState({ key, boot: null, progress: 0 });
    if (net.keys.length < 3) return;
    let live = true;
    const sub = Object.fromEntries(net.keys.map((k) => [k, cols[k]!]));
    compute().bootstrap(sub, net.keys, B, 20231, proxy((f: number) => { if (live) setState((s) => (s.key === key ? { ...s, progress: f } : s)); }))
      .then((boot) => { bootCache.set(key, boot); if (live) setState({ key, boot, progress: 1 }); })
      .catch((e) => console.warn('bootstrap failed', e));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? state : { key, boot: bootCache.get(key) ?? null, progress: 0 };
}

const rollCache = new Map<string, WindowResult[]>();
export function useRolling(W: number, country?: string): WindowResult[] | null {
  const panel = usePanel(), c0 = useApp((s) => s.country), keys = useKeys();
  const c = country ?? c0, key = `${panel.source}|${panel.rows.length}|${c}|${W}|${keys.join(',')}`;
  const [, bump] = useState(0);
  useEffect(() => {
    if (rollCache.has(key)) return;
    let live = true;
    compute().rolling(filterRows(panel.rows, { country: c, from: 0, to: 9999 }), keys, W, MIN_PAIR_N).then((w) => { rollCache.set(key, w); if (live) bump((x) => x + 1); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return rollCache.get(key) ?? null;
}

interface MLState { status: 'idle' | 'running' | 'done' | 'error'; progress: number; label: string; result: MLResult | null; error: string | null; fromCache: boolean; run: (force?: boolean) => void }
const ML_VERSION = 'v1';
export const useML = create<MLState>((set, get) => ({
  status: 'idle', progress: 0, label: '', result: null, error: null, fromCache: false,
  run: (force = false) => {
    if (get().status === 'running') return;
    const panel = useApp.getState().panel;
    if (!panel) return;
    const W = 8, sig = `${ML_VERSION}|${W}|${panel.rows.length}|${panel.rows.reduce((a, r) => a + (r.v.gdp ?? 0) + (r.v.all ?? 0), 0).toFixed(6)}`;
    const ck = 'gegg-ml-cache';
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(ck) ?? 'null') as { sig: string; result: MLResult } | null;
        if (c?.sig === sig) { set({ status: 'done', result: c.result, progress: 1, fromCache: true }); return; }
      } catch { /* cache unavailable — recompute */ }
    }
    set({ status: 'running', progress: 0, label: 'Starting worker…', error: null, fromCache: false });
    compute().ml(panel.rows, panel.countries, { W, minN: MIN_PAIR_N, seed: 42 }, proxy((progress: number, label: string) => set({ progress, label })))
      .then((result) => { set({ status: 'done', result, progress: 1 }); try { localStorage.setItem(ck, JSON.stringify({ sig, result })); } catch { /* quota */ } })
      .catch((e: unknown) => set({ status: 'error', error: e instanceof Error ? e.message : String(e) }));
  },
}));

/** Colour helpers that respect the colour-blind-safe palette toggle and the theme. */
export function useColors() {
  const cb = useApp((s) => s.cb), theme = useApp((s) => s.theme);
  return useMemo(() => {
    const dark = theme === 'dark';
    return {
      dark, cb,
      v: (k: string) => (cb ? VAR[k as VarKey]?.cbColor : VAR[k as VarKey]?.color) ?? '#888',
      country: (c: string) => COUNTRY_COLORS[c as Country] ?? '#888',
      transmit: cb ? TRANSMIT_CB : TRANSMIT, receive: cb ? RECEIVE_CB : RECEIVE,
      ink: dark ? '#E5E7EB' : '#0F172A', mute: dark ? '#94A3B8' : '#475569', line: dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.12)',
      panel: dark ? '#0D1424' : '#FFFFFF', bg: dark ? '#070B14' : '#F6F8FC',
      /** diverging colour for a value in [−1, 1]: receive ← 0 → transmit */
      div: (t: number) => {
        const a = Math.min(1, Math.abs(t)), c = t >= 0 ? (cb ? [230, 97, 0] : [251, 146, 60]) : cb ? [93, 58, 155] : [45, 212, 191];
        return `rgba(${c[0]},${c[1]},${c[2]},${(0.08 + 0.85 * a).toFixed(3)})`;
      },
      seq: (t: number) => `rgba(${cb ? '86,180,233' : '34,211,238'},${(0.06 + 0.9 * Math.min(1, Math.max(0, t))).toFixed(3)})`,
    };
  }, [cb, theme]);
}
export type Colors = ReturnType<typeof useColors>;
