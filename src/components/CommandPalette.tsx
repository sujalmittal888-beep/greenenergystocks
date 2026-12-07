import { Command } from 'cmdk';
import { useMemo, useState } from 'react';
import { PERIODS, VARS, YEAR_MAX, YEAR_MIN } from '@/data/constants';
import { useML } from '@/state/hooks';
import { PAGES, useApp, type PageId } from '@/state/store';

/** Parse free text such as "show network for Vietnam 2015–2023" into a navigable view. */
export function parseQuery(q: string, countries: string[]): { page: PageId; country?: string; from?: number; to?: number; text: string } | null {
  const lower = q.toLowerCase();
  const country = countries.find((c) => lower.includes(c.toLowerCase()));
  const years = [...q.matchAll(/\b(20[0-2]\d)\b/g)].map((m) => Number(m[1])).filter((y) => y >= YEAR_MIN && y <= YEAR_MAX);
  const page = PAGES.find((p) => lower.includes(p.label.toLowerCase().split(' ')[0]!))?.id ?? (/(mst|tree|centrality)/.test(lower) ? 'mst' : /(corr|heatmap)/.test(lower) ? 'correlation' : /(roll|time)/.test(lower) ? 'time' : /(ml|forecast)/.test(lower) ? 'ml' : /(path|shock)/.test(lower) ? 'path' : 'network');
  if (!country && years.length < 2) return null;
  const [from, to] = years.length >= 2 ? [Math.min(years[0]!, years[1]!), Math.max(years[0]!, years[1]!)] : [undefined, undefined];
  return { page, country, from, to, text: `Show ${PAGES.find((p) => p.id === page)!.label}${country ? ` for ${country}` : ''}${from ? ` ${from}–${to}` : ''}` };
}

export function CommandPalette() {
  const s = useApp(), [q, setQ] = useState('');
  const countries = s.panel?.countries ?? [];
  const parsed = useMemo(() => parseQuery(q, countries), [q, countries]);
  const go = (p: Partial<ReturnType<typeof useApp.getState>>) => { s.set({ ...p, paletteOpen: false }); setQ(''); };
  const item = 'flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm text-ink aria-selected:bg-accent/20';
  const head = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-mute';
  return (
    <Command.Dialog open={s.paletteOpen} onOpenChange={(paletteOpen) => s.set({ paletteOpen })} label="Command palette" shouldFilter={!parsed}
      className="glass fixed left-1/2 top-[14%] z-[70] w-[min(620px,92vw)] -translate-x-1/2 overflow-hidden rounded-2xl" overlayClassName="fixed inset-0 z-[60] bg-black/50">
      <Command.Input value={q} onValueChange={setQ} placeholder='Jump to a page, country or variable — or try "show network for Vietnam 2015–2023"' className="w-full !rounded-none !border-0 !border-b !border-line/10 !bg-transparent !px-4 !py-3 !text-sm outline-none" />
      <Command.List className="max-h-[52vh] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-sm text-mute">No match.</Command.Empty>
        {parsed && <Command.Group heading="Interpreted" className={head}><Command.Item className={item} value={q} onSelect={() => go({ page: parsed.page, ...(parsed.country ? { country: parsed.country } : {}), ...(parsed.from ? { from: parsed.from, to: parsed.to } : {}) })}>{parsed.text}<span className="text-xs text-mute">↵</span></Command.Item></Command.Group>}
        <Command.Group heading="Pages" className={head}>{PAGES.map((p) => <Command.Item key={p.id} className={item} value={`page ${p.label}`} onSelect={() => go({ page: p.id })}>{p.label}<kbd className="mono text-[10px] text-mute">{p.key}</kbd></Command.Item>)}</Command.Group>
        <Command.Group heading="Countries" className={head}>
          <Command.Item className={item} value="country all pooled" onSelect={() => go({ country: 'All' })}>All countries · pooled</Command.Item>
          {countries.map((c) => <Command.Item key={c} className={item} value={`country ${c}`} onSelect={() => go({ page: 'country', lens: c })}>{c}<span className="text-xs text-mute">Country Lens</span></Command.Item>)}
        </Command.Group>
        <Command.Group heading="Variables" className={head}>{VARS.filter((v) => v.node).map((v) => <Command.Item key={v.key} className={item} value={`variable ${v.label}`} onSelect={() => go({ page: 'path', src: v.key })}>{v.label}<span className="text-xs text-mute">trace shocks from here</span></Command.Item>)}</Command.Group>
        <Command.Group heading="Periods" className={head}>{PERIODS.map((p) => <Command.Item key={p.id} className={item} value={`period ${p.label}`} onSelect={() => go({ from: p.from, to: p.to })}>{p.label}</Command.Item>)}</Command.Group>
        <Command.Group heading="Actions" className={head}>
          <Command.Item className={item} value="action presentation mode slides" onSelect={() => go({ slide: 0 })}>Start presentation mode</Command.Item>
          <Command.Item className={item} value="action toggle theme light dark" onSelect={() => go({ theme: s.theme === 'dark' ? 'light' : 'dark' })}>Toggle light / dark theme</Command.Item>
          <Command.Item className={item} value="action colour blind palette" onSelect={() => go({ cb: !s.cb })}>Toggle colour-blind-safe palette</Command.Item>
          <Command.Item className={item} value="action run ml forecast lab" onSelect={() => { useML.getState().run(); go({ page: 'ml' }); }}>Run the ML Forecast Lab</Command.Item>
          <Command.Item className={item} value="action keyboard shortcuts help" onSelect={() => go({ helpOpen: true })}>Show keyboard shortcuts</Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
