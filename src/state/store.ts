/** Global state (Zustand), mirrored into the URL hash so every view is shareable: #/network?c=Vietnam&from=2015&to=2023 */
import { create } from 'zustand';
import { YEAR_MAX, YEAR_MIN } from '@/data/constants';
import type { Panel } from '@/data/schema';

export const PAGES = [
  { id: 'overview', label: 'Overview', key: '1' }, { id: 'explorer', label: 'Data Explorer', key: '2' }, { id: 'country', label: 'Country Lens', key: '3' },
  { id: 'correlation', label: 'Correlation Lab', key: '4' }, { id: 'network', label: 'Dependency Network', key: '5' }, { id: 'mst', label: 'MST & Centrality', key: '6' },
  { id: 'time', label: 'Time Machine', key: '7' }, { id: 'communities', label: 'Communities & Roles', key: '8' }, { id: 'path', label: 'Shock Path Finder', key: '9' },
  { id: 'ml', label: 'ML Forecast Lab', key: '0' }, { id: 'leadlag', label: 'Lead–Lag Lab', key: 'l' }, { id: 'methods', label: 'Methods & Papers', key: 'm' },
] as const;
export type PageId = (typeof PAGES)[number]['id'];
export type Outlier = 'raw' | 'winsor' | 'symlog';

export interface Shared {
  page: PageId; country: string; from: number; to: number; dropAgg: boolean; dropSparse: boolean; outlier: Outlier;
  W: number; top50: boolean; theme: 'dark' | 'light'; cb: boolean; lens: string; src: string; dst: string; alpha: number; beta: number; cmp: string; slide: number;
}
export const DEFAULTS: Shared = {
  page: 'overview', country: 'All', from: YEAR_MIN, to: YEAR_MAX, dropAgg: false, dropSparse: false, outlier: 'symlog',
  W: 8, top50: false, theme: 'dark', cb: false, lens: 'India', src: 'fxchg', dst: 'solar', alpha: 1, beta: 0.5, cmp: '', slide: -1,
};
const KEYS: Record<keyof Shared, string> = {
  page: '', country: 'c', from: 'from', to: 'to', dropAgg: 'agg', dropSparse: 'sparse', outlier: 'out', W: 'w', top50: 'top',
  theme: 'theme', cb: 'cb', lens: 'lens', src: 'src', dst: 'dst', alpha: 'a', beta: 'b', cmp: 'cmp', slide: 'slide',
};

export function parseHash(hash: string): Partial<Shared> {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const out: Record<string, unknown> = {};
  if (PAGES.some((p) => p.id === path)) out.page = path;
  const q = new URLSearchParams(query);
  for (const [k, short] of Object.entries(KEYS) as [keyof Shared, string][]) {
    if (!short || !q.has(short)) continue;
    const v = q.get(short)!, d = DEFAULTS[k];
    out[k] = typeof d === 'number' ? (Number.isFinite(Number(v)) ? Number(v) : d) : typeof d === 'boolean' ? v === '1' : v;
  }
  return out as Partial<Shared>;
}
export function toHash(s: Shared): string {
  const q = new URLSearchParams();
  for (const [k, short] of Object.entries(KEYS) as [keyof Shared, string][]) {
    if (!short || s[k] === DEFAULTS[k]) continue;
    q.set(short, typeof s[k] === 'boolean' ? '1' : String(s[k]));
  }
  const qs = q.toString();
  return `#/${s.page}${qs ? `?${qs}` : ''}`;
}

interface App extends Shared {
  panel: Panel | null; error: string | null; paletteOpen: boolean; helpOpen: boolean;
  set: (p: Partial<App>) => void;
}
export const useApp = create<App>((set) => ({
  ...DEFAULTS, // dark is the designed default; the light theme is one key (T) away
  ...(typeof window !== 'undefined' ? parseHash(window.location.hash) : {}),
  panel: null, error: null, paletteOpen: false, helpOpen: false,
  set: (p) => set(p),
}));

export function initUrlSync() {
  const pick = (s: App): Shared => Object.fromEntries((Object.keys(DEFAULTS) as (keyof Shared)[]).map((k) => [k, s[k]])) as unknown as Shared;
  useApp.subscribe((s) => {
    const h = toHash(pick(s));
    if (h !== window.location.hash) window.history.replaceState(null, '', h);
    document.documentElement.classList.toggle('dark', s.theme === 'dark');
  });
  window.addEventListener('hashchange', () => useApp.setState(parseHash(window.location.hash)));
  document.documentElement.classList.toggle('dark', useApp.getState().theme === 'dark');
}
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
