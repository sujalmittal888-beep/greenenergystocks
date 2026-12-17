import * as RSlider from '@radix-ui/react-slider';
import { Activity, ArrowLeftRight, Binary, BookOpen, Database, Eye, Flag, GitBranch, Globe2, Grid3x3, Moon, Network, Presentation, Route, Search, Share2, Sun, Timer, Upload, Waypoints } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { GEGG_EXPANSION, PERIODS, YEAR_MAX, YEAR_MIN } from '@/data/constants';
import { parseWorkbook } from '@/data/loader';
import { PAGES, useApp, type Outlier, type PageId } from '@/state/store';
import { Btn, Seg, Toggle, cn } from './ui';

const ICONS: Record<PageId, typeof Activity> = {
  overview: Globe2, explorer: Database, country: Flag, correlation: Grid3x3, network: Network, mst: GitBranch, time: Timer, communities: Waypoints, path: Route, ml: Binary, leadlag: ArrowLeftRight, methods: BookOpen,
};

export async function loadFile(file: File) {
  try { useApp.setState({ panel: parseWorkbook(await file.arrayBuffer(), file.name), error: null }); }
  catch (e) { useApp.setState({ error: e instanceof Error ? e.message : String(e) }); }
}

export function Shell({ children }: { children: ReactNode }) {
  const s = useApp(), file = useRef<HTMLInputElement>(null);
  const period = PERIODS.find((p) => p.from === s.from && p.to === s.to)?.id ?? 'custom';
  return (
    <div className="backdrop relative flex h-full">
      <nav aria-label="Pages" className="relative z-20 hidden w-[212px] shrink-0 flex-col border-r border-line/10 bg-bg/60 p-3 backdrop-blur md:flex">
        <a href="#/overview" className="mb-4 block px-2">
          <div className="font-display text-lg font-semibold leading-tight tracking-tight">GEGG <span className="text-accent">Observatory</span></div>
          <div className="text-[10.5px] leading-snug text-mute">{GEGG_EXPANSION} × macro-finance · six Asian economies</div>
        </a>
        <ul className="flex-1 space-y-0.5 overflow-y-auto">
          {PAGES.map((p) => { const I = ICONS[p.id]; return (
            <li key={p.id}>
              <a href={`#/${p.id}`} onClick={(e) => { e.preventDefault(); s.set({ page: p.id }); }} aria-current={s.page === p.id ? 'page' : undefined}
                className={cn('flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors', s.page === p.id ? 'bg-accent/15 text-ink' : 'text-mute hover:bg-line/5 hover:text-ink')}>
                <I size={15} aria-hidden /> <span className="flex-1">{p.label}</span><kbd className="mono text-[10px] opacity-50">{p.key}</kbd>
              </a>
            </li>); })}
        </ul>
        <div className="space-y-2 border-t border-line/10 pt-3">
          <Toggle checked={s.cb} onChange={(cb) => s.set({ cb })} label="Colour-blind-safe palette" />
          <div className="flex gap-1.5">
            <Btn title="Toggle light / dark theme (T)" onClick={() => s.set({ theme: s.theme === 'dark' ? 'light' : 'dark' })}>{s.theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}</Btn>
            <Btn title="Presentation mode (P)" onClick={() => s.set({ slide: 0 })}><Presentation size={13} /> Present</Btn>
            <Btn title="Copy shareable link to this exact view" onClick={() => void navigator.clipboard?.writeText(window.location.href)}><Share2 size={13} /></Btn>
          </div>
          <p className="text-[10.5px] leading-snug text-mute">Data: {s.panel?.source} · {s.panel?.rows.length} rows. Drop an updated .xlsx anywhere to swap it.</p>
        </div>
      </nav>
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/10 bg-bg/70 px-3 py-2 backdrop-blur md:px-5">
          <select className="md:hidden" aria-label="Page" value={s.page} onChange={(e) => s.set({ page: e.target.value as PageId })}>{PAGES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          <button onClick={() => s.set({ paletteOpen: true })} className="flex items-center gap-2 rounded-lg border border-line/15 px-2.5 py-1.5 text-xs text-mute hover:text-ink" aria-label="Open command palette">
            <Search size={13} /> <span className="hidden lg:inline">Jump to…</span> <kbd className="mono rounded bg-line/10 px-1 text-[10px]">⌘K</kbd>
          </button>
          <label className="flex items-center gap-1.5 text-xs text-mute">Country
            <select value={s.country} onChange={(e) => s.set({ country: e.target.value })}>
              <option value="All">All · pooled</option>
              {s.panel?.countries.map((c) => <option key={c} value={c}>{c} · low n</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-mute">Period
            <select value={period} onChange={(e) => { const p = PERIODS.find((x) => x.id === e.target.value); if (p) s.set({ from: p.from, to: p.to }); }}>
              {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              {period === 'custom' && <option value="custom">Custom {s.from}–{s.to}</option>}
            </select>
          </label>
          <div className="flex items-center gap-2 text-xs text-mute" title="Custom range brush">
            <span className="num text-ink">{s.from}</span>
            <RSlider.Root value={[s.from, s.to]} min={YEAR_MIN} max={YEAR_MAX} step={1} minStepsBetweenThumbs={2} onValueChange={([a, b]) => s.set({ from: a!, to: b! })} className="relative flex h-5 w-28 touch-none items-center lg:w-36" aria-label="Custom year range">
              <RSlider.Track className="relative h-1 flex-1 rounded-full bg-line/15"><RSlider.Range className="absolute h-full rounded-full bg-accent" /></RSlider.Track>
              <RSlider.Thumb className="block h-3.5 w-3.5 rounded-full border border-accent bg-bg2" aria-label="From year" />
              <RSlider.Thumb className="block h-3.5 w-3.5 rounded-full border border-accent bg-bg2" aria-label="To year" />
            </RSlider.Root>
            <span className="num text-ink">{s.to}</span>
          </div>
          <Toggle checked={s.dropAgg} onChange={(dropAgg) => s.set({ dropAgg })} label="Drop All-RE aggregate" />
          <Toggle checked={s.dropSparse} onChange={(dropSparse) => s.set({ dropSparse })} label="Drop sparse nodes" />
          <Seg<Outlier> label="Outlier mode for raw-value charts" value={s.outlier} onChange={(outlier) => s.set({ outlier })} options={[{ value: 'raw', label: 'Raw' }, { value: 'winsor', label: 'Clipped p95' }, { value: 'symlog', label: 'Symlog' }]} />
          <div className="ml-auto flex items-center gap-1.5">
            <input ref={file} type="file" accept=".xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadFile(f); e.target.value = ''; }} />
            <Btn title="Load an updated workbook with the same schema" onClick={() => file.current?.click()}><Upload size={13} /></Btn>
            <span className="md:hidden"><Btn title="Toggle theme" onClick={() => s.set({ theme: s.theme === 'dark' ? 'light' : 'dark' })}><Eye size={13} /></Btn></span>
          </div>
        </header>
        {s.country !== 'All' && (
          <div className="border-b border-warn/30 bg-warn/10 px-5 py-1.5 text-xs text-warn" role="status">
            ⚠ Advanced / low-n view: {s.country} alone has at most 23 annual observations per variable. Networks here are noisy — the pooled panel is the default for a reason.
          </div>
        )}
        <main id="scroller" className="relative flex-1 overflow-y-auto overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}
