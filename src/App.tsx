import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { Component, Suspense, lazy, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { PresentationBar, SLIDES } from './components/Presentation';
import { Shell, loadFile } from './components/Shell';
import { Btn } from './components/ui';
import { DATA_URL, REQUIRED_COLUMNS } from './data/constants';
import { fetchPanel } from './data/loader';
import { PAGES, reducedMotion, useApp, type PageId } from './state/store';

const ROUTES: Record<PageId, React.LazyExoticComponent<ComponentType>> = {
  overview: lazy(() => import('./pages/Overview')), explorer: lazy(() => import('./pages/Explorer')), country: lazy(() => import('./pages/CountryLens')),
  correlation: lazy(() => import('./pages/Correlation')), network: lazy(() => import('./pages/NetworkPage')), mst: lazy(() => import('./pages/MstPage')),
  time: lazy(() => import('./pages/TimeMachine')), communities: lazy(() => import('./pages/Communities')), path: lazy(() => import('./pages/ShockPath')),
  ml: lazy(() => import('./pages/MLLab')), leadlag: lazy(() => import('./pages/LeadLag')), methods: lazy(() => import('./pages/Methods')),
};
/** A failed view says so instead of leaving a blank screen. */
class ViewBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  render() {
    return this.state.error
      ? <div className="p-8"><div className="glass max-w-xl rounded-2xl p-5 text-sm"><b className="text-warn">This view could not be rendered.</b><p className="mt-2 text-mute">{this.state.error}</p><p className="mt-2 text-mute">Nothing is shown rather than showing something wrong. Try another period or reload.</p></div></div>
      : this.props.children;
  }
}
const SHORTCUTS: [string, string][] = [['⌘K / Ctrl K or /', 'Command palette'], ['1 … 9, 0, M', 'Jump to a page'], ['T', 'Toggle light / dark'], ['C', 'Colour-blind-safe palette'], ['P', 'Presentation mode'], ['← → / Space', 'Previous / next slide'], ['N', 'Speaker notes (in presentation)'], ['Esc', 'Exit presentation'], ['?', 'This help']];

export default function App() {
  const s = useApp(), [drag, setDrag] = useState(false);
  useEffect(() => { fetchPanel(DATA_URL).then((panel) => useApp.setState({ panel })).catch((e: Error) => useApp.setState({ error: e.message })); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const st = useApp.getState(), el = e.target as HTMLElement;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); st.set({ paletteOpen: !st.paletteOpen }); return; }
      if (el.closest('input, textarea, select, [role="slider"], [cmdk-root]') || e.metaKey || e.ctrlKey || e.altKey || st.paletteOpen) return;
      if (st.slide >= 0) {
        if (e.key === 'Escape') st.set({ slide: -1 });
        else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); st.set({ slide: Math.min(SLIDES.length - 1, st.slide + 1) }); }
        else if (e.key === 'ArrowLeft') st.set({ slide: Math.max(0, st.slide - 1) });
        return;
      }
      const page = PAGES.find((p) => p.key === e.key.toLowerCase());
      if (page) st.set({ page: page.id });
      else if (e.key === 't') st.set({ theme: st.theme === 'dark' ? 'light' : 'dark' });
      else if (e.key === 'c') st.set({ cb: !st.cb });
      else if (e.key === 'p') st.set({ slide: 0 });
      else if (e.key === '/') { e.preventDefault(); st.set({ paletteOpen: true }); }
      else if (e.key === '?') st.set({ helpOpen: true });
    };
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setDrag(true); } };
    const drop = (e: DragEvent) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer?.files[0]; if (f) void loadFile(f); };
    const leave = () => setDrag(false);
    window.addEventListener('keydown', key); window.addEventListener('dragover', over); window.addEventListener('drop', drop); window.addEventListener('dragleave', leave);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); window.removeEventListener('dragleave', leave); };
  }, []);

  const presenting = s.slide >= 0, pageId = presenting ? SLIDES[Math.min(s.slide, SLIDES.length - 1)].page : s.page, Page = ROUTES[pageId];
  const body = !s.panel ? null : (
    <AnimatePresence mode="wait">
      <motion.div key={pageId} initial={reducedMotion() ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion() ? undefined : { opacity: 0 }} transition={{ duration: 0.22 }} className={presenting ? 'pb-40' : ''}>
        <ViewBoundary key={pageId}><Suspense fallback={<div className="grid h-[60vh] place-items-center text-sm text-mute">Loading view…</div>}><Page /></Suspense></ViewBoundary>
      </motion.div>
    </AnimatePresence>
  );
  return (
    <>
      {!s.panel ? (
        <div className="backdrop grid h-full place-items-center p-6">
          <div className="glass relative z-10 max-w-lg rounded-2xl p-6 text-center">
            <h1 className="font-display text-2xl font-semibold">GEGG Observatory</h1>
            {s.error ? <><p className="mt-3 text-sm text-warn">{s.error}</p><p className="mt-3 text-xs text-mute">Drop an .xlsx file here with these columns: {REQUIRED_COLUMNS.join(', ')}.</p></> : <p className="mt-3 text-sm text-mute">Reading the workbook…</p>}
          </div>
        </div>
      ) : presenting ? (<div className="backdrop relative h-full overflow-y-auto" id="scroller"><div className="relative z-10">{body}</div><PresentationBar /></div>) : <Shell>{body}</Shell>}
      {s.panel && s.error && (
        <div role="alert" className="fixed bottom-4 right-4 z-[80] max-w-md rounded-xl border border-warn/50 bg-bg2 p-4 text-sm shadow-xl">
          <div className="font-semibold text-warn">That file was not loaded</div><p className="mt-1 text-mute">{s.error}</p><p className="mt-1 text-xs text-mute">The previous data is still in use.</p>
          <div className="mt-2 text-right"><Btn onClick={() => s.set({ error: null })}>Dismiss</Btn></div>
        </div>
      )}
      {drag && <div className="pointer-events-none fixed inset-0 z-[90] grid place-items-center border-4 border-dashed border-accent bg-bg/80 text-lg font-semibold">Drop the .xlsx to replace the data</div>}
      <CommandPalette />
      <Dialog.Root open={s.helpOpen} onOpenChange={(helpOpen) => s.set({ helpOpen })}>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
          <Dialog.Content className="glass fixed left-1/2 top-1/2 z-[70] w-[min(440px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-5">
            <Dialog.Title className="font-display text-lg font-semibold">Keyboard shortcuts</Dialog.Title>
            <Dialog.Description className="sr-only">List of keyboard shortcuts</Dialog.Description>
            <table className="data mt-3"><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td><kbd className="mono">{k}</kbd></td><td className="!text-left text-mute">{d}</td></tr>)}</tbody></table>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
