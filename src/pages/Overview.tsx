import { motion } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Pause, Play } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { AsiaMap } from '@/components/charts/AsiaMap';
import { ForceNetwork } from '@/components/charts/ForceNetwork';
import { Badge, Btn, Counter, LowN, Panel, Slider, Stat } from '@/components/ui';
import { GEGG_ACRONYM, GEGG_EXPANSION, NODE_KEYS, VAR, YEAR_MAX, YEAR_MIN, type VarKey } from '@/data/constants';
import { label, ranked } from '@/lib/findings';
import { graphFrom } from '@/lib/graphModel';
import { crossesZero, fmt, fmtSigned, mst } from '@/lib/stats';
import { useBootstrap, useNetwork, usePanel } from '@/state/hooks';
import { periodLabel, scopeLabel, useFilterId, usePlay } from '@/state/misc';
import { reducedMotion, useApp } from '@/state/store';

const Network3D = lazy(() => import('@/components/charts/Network3D'));
gsap.registerPlugin(ScrollTrigger);

export default function Overview() {
  const panel = usePanel(), s = useApp(), id = useFilterId();
  const { net, cols } = useNetwork(), { boot, progress } = useBootstrap(net, cols, id);
  const graph = useMemo(() => graphFrom(net, boot), [net, boot]);
  const root = useRef<HTMLDivElement>(null);
  const [metric, setMetric] = useState<VarKey>('all');
  const play = usePlay();
  const ok = net.keys.length >= 3;
  const r = ok ? ranked(net) : [], top = r[0], bottom = r.at(-1);
  const tree = ok ? mst(net.C) : null;
  const values = panel.rows.reduce((a, row) => a + NODE_KEYS.filter((k) => row.v[k] !== null).length, 0);
  const ci = (k?: string) => { const i = boot && k ? boot.keys.indexOf(k) : -1; return i >= 0 ? boot!.net[i]! : null; };
  const scope = scopeLabel(s.country, s.from, s.to);
  const strongest = graph.links[0];

  useEffect(() => {
    if (reducedMotion()) return;
    const scroller = document.getElementById('scroller'); // selectors inside gsap.context are scoped to `root`, so pass the element
    if (!scroller) return;
    const ctx = gsap.context(() => {
      const st = { trigger: '.hero', scroller, start: 'top top', end: 'bottom top', scrub: true };
      gsap.to('.hero-canvas', { scale: 0.88, opacity: 0.2, yPercent: -6, ease: 'none', scrollTrigger: st });
      gsap.to('.hero-copy', { yPercent: -40, opacity: 0, ease: 'none', scrollTrigger: { ...st, end: '55% top' } });
    }, root);
    return () => ctx.revert();
  }, []);

  const insights = !ok ? [] : [
    { tone: 'warm' as const, tag: 'Top transmitter', k: top!.key, text: `${label(top!.key)} is the strongest net transmitter in ${periodLabel(s.from, s.to)} (Net = ${fmtSigned(top!.net)}${ci(top!.key) ? `, 90% CI ${fmtSigned(ci(top!.key)![0])} – ${fmtSigned(ci(top!.key)![1])}` : ', CI computing…'}).`, weak: ci(top!.key) ? crossesZero(ci(top!.key)!) : false },
    { tone: 'cool' as const, tag: 'Top receiver', k: bottom!.key, text: `${label(bottom!.key)} is the strongest net receiver (Net = ${fmtSigned(bottom!.net)}${ci(bottom!.key) ? `, 90% CI ${fmtSigned(ci(bottom!.key)![0])} – ${fmtSigned(ci(bottom!.key)![1])}` : ', CI computing…'}): it depends on the system more than the system depends on it.`, weak: ci(bottom!.key) ? crossesZero(ci(bottom!.key)!) : false },
    ...(strongest ? [{ tone: 'accent' as const, tag: 'Strongest link', k: strongest.source, text: `${label(strongest.source)} → ${label(strongest.target)} is the largest net dependency (|E| = ${fmt(strongest.e, 4)}; τ = ${fmtSigned(strongest.tau)}, pairwise n = ${strongest.n}). ${graph.links.filter((l) => !l.faded).length} of ${graph.links.length} edges have a bootstrap CI that excludes 0${boot ? '' : ' (pending)'}.`, weak: strongest.faded }] : []),
  ];

  return (
    <div ref={root}>
      <section className="hero relative h-[min(86vh,760px)] overflow-hidden">
        <div className="hero-canvas absolute inset-y-0 right-0 w-full md:w-[68%]" style={{ WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 30%, black 100%), linear-gradient(to bottom, black 80%, transparent 100%)', WebkitMaskComposite: 'source-in', maskImage: 'linear-gradient(to right, transparent 0%, black 30%, black 100%), linear-gradient(to bottom, black 80%, transparent 100%)', maskComposite: 'intersect' }}>
          <Suspense fallback={<div className="grid h-full place-items-center text-sm text-mute">Assembling the network…</div>}>
            <Network3D data={graph} hero height="100%" fallback={<ForceNetwork data={graph} height={560} />} />
          </Suspense>
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-bg via-bg/70 to-transparent md:via-bg/20" />
        <div className="hero-copy pointer-events-none absolute inset-y-0 left-0 flex max-w-[640px] flex-col justify-center px-6 md:px-12">
          <motion.div initial={reducedMotion() ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }}>
            <div className="mb-3 flex flex-wrap gap-2"><Badge tone="accent">Mission control for the energy transition</Badge><Badge>Every number computed live from the panel</Badge></div>
            <h1 className="font-display text-4xl font-semibold leading-[1.05] tracking-tight md:text-6xl">Who drives whom when <span className="text-accent">green energy</span> grows?</h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-mute">
              A directed dependency network of {GEGG_EXPANSION} ({GEGG_ACRONYM}) and macro-financial indicators across {panel.countries.length} Asian economies, {panel.years[0]}–{panel.years.at(-1)} — with MST centrality, rolling time-variation, community roles and an honestly validated forecasting lab.
            </p>
            <div className="pointer-events-auto mt-6 flex flex-wrap gap-2">
              <Btn active onClick={() => s.set({ page: 'network' })}>Open the dependency network →</Btn>
              <Btn onClick={() => s.set({ slide: 0 })}>Presentation mode</Btn>
              <Btn onClick={() => s.set({ page: 'methods' })}>Methods</Btn>
            </div>
            <p className="mt-5 text-xs text-mute">Showing: {scope}. ▲ warm = net transmitter · ▼ cool = net receiver · ring = variable family · cube = macro-financial, sphere = energy. Scroll ↓</p>
          </motion.div>
        </div>
      </section>

      <div className="space-y-5 p-4 md:p-6">
        <motion.div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7" initial="hide" whileInView="show" viewport={{ once: true, root: undefined }} variants={{ show: { transition: { staggerChildren: reducedMotion() ? 0 : 0.07 } } }}>
          {[
            <Stat key="c" label="Countries" sub={panel.countries.join(' · ')}><Counter value={panel.countries.length} /></Stat>,
            <Stat key="y" label="Years" sub={`${panel.years[0]}–${panel.years.at(-1)} · annual`}><Counter value={panel.years.length} /></Stat>,
            <Stat key="o" label="Observations" sub={`${values.toLocaleString()} non-missing node values`}><Counter value={panel.rows.length} /></Stat>,
            <Stat key="t" label="Total system dependency" sub={boot ? `90% CI ${fmt(boot.total[0], 3)} – ${fmt(boot.total[1], 3)}` : `bootstrap ${Math.round(progress * 100)}%`}>{ok ? <Counter value={net.total} decimals={4} /> : '—'}</Stat>,
            <Stat key="tr" label="Top transmitter" sub={top ? `Net ${fmtSigned(top.net)}` : 'not computable'}><span className="text-warm text-[19px] leading-snug">{top ? `▲ ${VAR[top.key as VarKey].short}` : '—'}</span></Stat>,
            <Stat key="re" label="Top receiver" sub={bottom ? `Net ${fmtSigned(bottom.net)}` : 'not computable'}><span className="text-cool text-[19px] leading-snug">{bottom ? `▼ ${VAR[bottom.key as VarKey].short}` : '—'}</span></Stat>,
            <Stat key="i" label="Integration index" sub="1 / normalised MST length">{tree ? <Counter value={tree.integration} decimals={3} /> : '—'}</Stat>,
          ].map((el) => <motion.div key={el.key} variants={{ hide: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0 } }}>{el}</motion.div>)}
        </motion.div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-mute">
          Scope: {scope} · {net.keys.length} nodes · <LowN n={net.minPairN} label="min pairwise n" />
          {net.dropped.length > 0 && <Badge tone="warn">dropped for thin overlap: {net.dropped.map((d) => VAR[d.key as VarKey].short).join(', ')}</Badge>}
        </div>

        <div className="story grid gap-3 md:grid-cols-3">
          {insights.map((x, i) => (
            <motion.article key={x.tag} className="glass rounded-2xl p-5" initial={reducedMotion() ? false : { opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ duration: 0.5, delay: i * 0.14 }}>
              <div className="mb-2 flex items-center justify-between"><Badge tone={x.tone}>{x.tag}</Badge><span className="h-2.5 w-2.5 rounded-full" style={{ background: VAR[x.k as VarKey].color }} /></div>
              <p className="text-[15px] leading-relaxed">{x.text}</p>
              {x.weak && <p className="mt-2 text-xs text-warn">⚠ The interval includes 0 — the sign of this effect is not statistically established.</p>}
              <p className="mt-2 text-[11px] text-mute">Auto-generated from computed results · association, not causation.</p>
            </motion.article>
          ))}
          {!ok && <Panel className="md:col-span-3"><p className="text-sm text-warn">Not enough overlapping observations to compute a network for this selection — widen the period or switch to the pooled panel.</p></Panel>}
        </div>

        <Panel title="Where it happens" subtitle="Pick a metric and scrub or play the years. Countries rise and brighten with the value; dashed outlines mean the value is missing (never treated as zero)."
          right={<>
            <select aria-label="Map metric" value={metric} onChange={(e) => setMetric(e.target.value as VarKey)}>{NODE_KEYS.map((k) => <option key={k} value={k}>{VAR[k].label}</option>)}</select>
            <Btn onClick={play.toggle} title="Play 2000 → 2023">{play.playing ? <Pause size={13} /> : <Play size={13} />} {play.playing ? 'Pause' : 'Play'}</Btn>
            <Slider label="Year" value={play.year} min={YEAR_MIN} max={YEAR_MAX} onChange={play.setYear} />
          </>}>
          <AsiaMap rows={panel.rows} metric={metric} year={play.year} onSelect={(lens) => s.set({ page: 'country', lens })} />
        </Panel>
      </div>
    </div>
  );
}
