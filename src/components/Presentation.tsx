import { ChevronLeft, ChevronRight, Maximize, StickyNote, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { label, mlVerdicts, ranked } from '@/lib/findings';
import { MODEL_LABELS } from '@/lib/ml/pipeline';
import { fmt, fmtSigned, mst } from '@/lib/stats';
import { useML, useNetwork, usePanel } from '@/state/hooks';
import { scopeLabel } from '@/state/misc';
import { useApp, type PageId } from '@/state/store';
import { Btn } from './ui';

export const SLIDES: { page: PageId; title: string }[] = [
  { page: 'overview', title: 'The question' }, { page: 'explorer', title: 'The data and its gaps' }, { page: 'network', title: 'The dependency network' },
  { page: 'mst', title: 'Backbone: MST & centrality' }, { page: 'time', title: 'How it changed over time' }, { page: 'communities', title: 'Communities & roles' },
  { page: 'path', title: 'Tracing a shock' }, { page: 'ml', title: 'Can it forecast? An honest test' },
];

/** Speaker notes are filled from computed results, like every other number in the app. */
export function PresentationBar() {
  const s = useApp(), panel = usePanel(), { net } = useNetwork(), ml = useML((m) => m.result);
  const [notes, setNotes] = useState(true);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'n' && !(e.target as HTMLElement).closest('input, select, textarea')) setNotes((n) => !n); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const i = s.slide, slide = SLIDES[i];
  if (!slide) return null;
  const r = net.keys.length >= 3 ? ranked(net) : [], scope = scopeLabel(s.country, s.from, s.to), v = ml ? mlVerdicts(ml) : null;
  const text: Record<PageId, string[]> = {
    overview: [`${panel.countries.length} economies, ${panel.years[0]}–${panel.years.at(-1)}, ${panel.rows.length} country-years. Question: does green-energy growth depend on, or transmit to, macro-finance?`, `Everything on screen is computed live from the workbook. Scope now: ${scope}.`, r.length ? `Headline: ${label(r[0].key)} is the top net transmitter (Net ${fmtSigned(r[0].net)}), ${label(r.at(-1)!.key)} the top receiver (Net ${fmtSigned(r.at(-1)!.net)}).` : 'No network is computable for this selection.'],
    explorer: ['Start with the coverage heatmap: capital adequacy, portfolio flows, geothermal, solar and wind are sparse; Indonesia has no portfolio data; Malaysia no wind.', 'Missing stays missing — never zero. All correlations are pairwise-complete and show their n.', 'Solar and wind growth is heavy-tailed, hence Kendall τ and symlog axes.'],
    network: [`Arrow i → k: k depends on i more than the reverse. Total system dependency = ${fmt(net.total, 4)} over ${net.keys.length} nodes; thinnest pair n = ${net.minPairN}.`, 'Dashed, faded edges have a bootstrap interval that includes zero — say so out loud.', 'Use “Compare with” to morph between periods; the To/From/Net table mirrors Paper 1, Table 2.'],
    mst: [net.keys.length >= 3 ? `The MST keeps the ${net.keys.length - 1} shortest links; integration index 1/L = ${fmt(mst(net.C).integration, 3)}.` : 'MST not computable here.', 'Dashed warm edges bridge the energy and macro-financial clusters. The bump chart shows how central each variable is across sub-periods.'],
    time: [`Rolling ${s.W}-year windows pooled across countries (the annual analogue of Paper 1's 260-day window).`, 'Hollow markers are low-n windows. Adjacent windows share most of their years, so smoothness is partly mechanical.', 'Read levels around 2008, 2015, 2020 and 2022 from the annotations rather than from memory.'],
    communities: ['Louvain communities on the variable network; Guimerà–Amaral z–P roles.', 'With this few nodes z ≥ 2.5 is rarely attainable — the page reports the actual maximum instead of forcing a “hub”.'],
    path: ['Paper 2’s risk-weighted routing, repurposed: cheapest directed chain where cost falls with dependency strength and with evidence.', 'It is a statistical association path — not a causal claim.'],
    ml: v ? [`Walk-forward, 2015–2023, ${ml!.meta.nRows} rows. Best naive RMSE ${fmt(v.baseRmse)}; best model ${MODEL_LABELS[ml!.reg.best]} at ${fmt(ml!.reg.wf.net.pooled[ml!.reg.best].rmse)}.`, `${v.models.filter((m) => m.beatsReg).length} of ${v.models.length} models beat the baseline on regression, ${v.models.filter((m) => m.beatsCls).length} on classification. Network features helped RMSE for ${v.models.filter((m) => m.netHelpsReg).length} of ${v.models.length}.`, 'The value here is the validation design, not a forecasting claim.'] : ['The ML lab trains in the browser (one to three minutes); results appear when it finishes.', 'No random splits: walk-forward and leave-one-country-out only.'],
    country: [], correlation: [], methods: [], leadlag: [],
  };
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-3">
      {notes && <aside aria-label="Speaker notes" className="glass pointer-events-auto w-[min(880px,96vw)] rounded-2xl p-4"><div className="mb-1 text-[11px] uppercase tracking-widest text-mute">Speaker notes · {slide.title}</div><ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">{text[slide.page].map((t) => <li key={t}>{t}</li>)}</ul></aside>}
      <div className="glass pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1.5">
        <Btn title="Previous slide (←)" disabled={i === 0} onClick={() => s.set({ slide: i - 1 })}><ChevronLeft size={14} /></Btn>
        <span className="num px-2 text-sm">{i + 1} / {SLIDES.length} · {slide.title}</span>
        <Btn title="Next slide (→)" disabled={i === SLIDES.length - 1} onClick={() => s.set({ slide: i + 1 })}><ChevronRight size={14} /></Btn>
        <Btn title="Toggle speaker notes (N)" active={notes} onClick={() => setNotes((n) => !n)}><StickyNote size={14} /></Btn>
        <Btn title="Full screen" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}><Maximize size={14} /></Btn>
        <Btn title="Exit presentation (Esc)" onClick={() => s.set({ slide: -1 })}><X size={14} /></Btn>
      </div>
    </div>
  );
}
