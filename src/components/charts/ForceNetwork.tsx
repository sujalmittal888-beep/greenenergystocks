/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { VAR, type VarKey } from '@/data/constants';
import { download } from '@/lib/export';
import { linkId, type GraphData } from '@/lib/graphModel';
import { fmtSigned } from '@/lib/stats';
import { useColors } from '@/state/hooks';
import { reducedMotion } from '@/state/store';
import { ExportButtons } from './EChart';

interface Props {
  data: GraphData; height?: number; selected?: string | null; onSelect?: (id: string | null) => void;
  highlight?: { nodes: string[]; links: string[] } | null; fill?: (id: string) => string | undefined; name?: string;
  extraExports?: { label: string; run: () => void }[];
}
/**
 * Directed force graph. Node size = |Net|; fill = transmitter (warm, ▲) / receiver (cool, ▼); ring = variable family;
 * shape = circle (energy) / square (macro-financial). Edge width = |E|; particles flow along arrows at speed ∝ |E|;
 * dashed + faded edges have a bootstrap CI that crosses zero. Under 640 px it falls back to a ranked list.
 */
export function ForceNetwork({ data, height = 520, selected, onSelect, highlight, fill, name = 'dependency-network', extraExports }: Props) {
  const wrap = useRef<HTMLDivElement>(null), fg = useRef<any>(null), store = useRef(new Map<string, any>());
  const [w, setW] = useState(0);
  const c = useColors(), still = reducedMotion();
  useEffect(() => {
    const ro = new ResizeObserver((e) => setW(Math.floor(e[0]!.contentRect.width)));
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);
  const maxNet = Math.max(...data.nodes.map((n) => Math.abs(n.net)), 1e-9), maxE = Math.max(...data.links.map((l) => l.e), 1e-9);
  const graph = useMemo(() => {
    const nodes = data.nodes.map((n) => { const o = store.current.get(n.id) ?? { id: n.id }; Object.assign(o, n); store.current.set(n.id, o); return o; });
    return { nodes, links: data.links.map((l) => ({ ...l, id: linkId(l) })) };
  }, [data]);
  useEffect(() => {
    const g = fg.current;
    if (!g) return;
    g.d3Force('charge')?.strength(-420);
    g.d3Force('link')?.distance(110).strength(0.25);
    const t = setTimeout(() => g.zoomToFit(still ? 0 : 500, 50), still ? 50 : 900);
    return () => clearTimeout(t);
  }, [w, graph.nodes.length, still]);
  const hlN = highlight ? new Set(highlight.nodes) : null, hlL = highlight ? new Set(highlight.links) : null;
  const radius = (n: any) => 7 + 15 * Math.sqrt(Math.abs(n.net) / maxNet);

  if (w > 0 && typeof window !== 'undefined' && window.innerWidth < 640) {
    return (
      <div ref={wrap} className="space-y-1 text-sm">
        <p className="text-xs text-mute">Small screen: the network is shown as a ranked list (largest net transmitter first).</p>
        {[...data.nodes].sort((a, b) => b.net - a.net).map((n) => (
          <button key={n.id} onClick={() => onSelect?.(n.id)} className="flex w-full items-center justify-between rounded-lg border border-line/10 px-3 py-2 text-left">
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.v(n.id) }} />{VAR[n.id as VarKey].label}</span>
            <span className="num" style={{ color: n.net >= 0 ? c.transmit : c.receive }}>{n.net >= 0 ? '▲' : '▼'} {fmtSigned(n.net)}</span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <div ref={wrap} className="group relative w-full" style={{ height }}>
      {w > 0 && (
        <ForceGraph2D
          ref={fg} width={w} height={height} graphData={graph} backgroundColor="rgba(0,0,0,0)"
          cooldownTicks={still ? 0 : 140} warmupTicks={still ? 200 : 30} d3AlphaDecay={0.035} d3VelocityDecay={0.35}
          nodeRelSize={1} nodeVal={(n: any) => radius(n) ** 2}
          nodeLabel={(n: any) => `${VAR[n.id as VarKey].label} — Net ${fmtSigned(n.net)} · To ${n.to.toFixed(3)} · From ${n.from.toFixed(3)} (${n.net >= 0 ? 'net transmitter' : 'net receiver'})`}
          onNodeClick={(n: any) => onSelect?.(n.id === selected ? null : n.id)} onBackgroundClick={() => onSelect?.(null)}
          nodeCanvasObject={(n: any, ctx: CanvasRenderingContext2D, scale: number) => {
            const r = radius(n), dim = hlN && !hlN.has(n.id), macro = VAR[n.id as VarKey].family === 'macro';
            ctx.globalAlpha = dim ? 0.25 : 1;
            ctx.beginPath();
            if (macro) ctx.roundRect(n.x - r, n.y - r, 2 * r, 2 * r, r * 0.3); else ctx.arc(n.x, n.y, r, 0, 2 * Math.PI);
            ctx.fillStyle = fill?.(n.id) ?? (n.net >= 0 ? c.transmit : c.receive);
            ctx.shadowColor = ctx.fillStyle as string; ctx.shadowBlur = c.dark ? 18 : 0;
            ctx.fill(); ctx.shadowBlur = 0;
            ctx.lineWidth = Math.max(2.2, r * 0.22); ctx.strokeStyle = c.v(n.id); ctx.stroke();
            if (n.id === selected) { ctx.lineWidth = 1.5; ctx.strokeStyle = c.ink; ctx.beginPath(); ctx.arc(n.x, n.y, r * (macro ? 1.6 : 1.3) + 3, 0, 2 * Math.PI); ctx.stroke(); }
            ctx.fillStyle = c.dark ? '#0B1220' : '#FFFFFF'; ctx.font = `700 ${Math.max(8, r * 0.8)}px Inter Variable, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(n.net >= 0 ? '▲' : '▼', n.x, n.y + (n.net >= 0 ? -0.5 : 0.5));
            const fs = Math.max(10 / scale, 4);
            ctx.font = `600 ${fs}px Inter Variable, sans-serif`; ctx.fillStyle = c.ink; ctx.textBaseline = 'top';
            ctx.fillText(VAR[n.id as VarKey].short, n.x, n.y + r + 3 / scale + 2);
            ctx.globalAlpha = 1;
          }}
          nodePointerAreaPaint={(n: any, color: string, ctx: CanvasRenderingContext2D) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(n.x, n.y, radius(n) + 3, 0, 2 * Math.PI); ctx.fill(); }}
          linkCurvature={0.14}
          linkWidth={(l: any) => (hlL?.has(l.id) ? 2 : 0) + 0.5 + 4.5 * (l.e / maxE)}
          linkColor={(l: any) => {
            if (hlL) return hlL.has(l.id) ? c.transmit : c.dark ? 'rgba(148,163,184,0.10)' : 'rgba(71,85,105,0.12)';
            const a = (l.faded ? 0.16 : 0.3) + (l.faded ? 0.15 : 0.55) * (l.e / maxE);
            return c.dark ? `rgba(203,213,225,${a.toFixed(3)})` : `rgba(51,65,85,${a.toFixed(3)})`;
          }}
          linkLineDash={(l: any) => (l.faded ? [3, 3] : null)}
          linkDirectionalArrowLength={(l: any) => 4 + 4 * (l.e / maxE)} linkDirectionalArrowRelPos={0.92}
          linkDirectionalParticles={(l: any) => (still || (hlL && !hlL.has(l.id)) ? 0 : hlL ? 5 : l.faded ? 1 : 2)}
          linkDirectionalParticleSpeed={(l: any) => 0.0015 + 0.011 * (l.e / maxE)}
          linkDirectionalParticleWidth={(l: any) => (hlL?.has(l.id) ? 4 : 1.6 + 2 * (l.e / maxE))}
          linkDirectionalParticleColor={() => (c.dark ? '#FDE68A' : '#B45309')}
          linkLabel={(l: any) => `${VAR[(l.source.id ?? l.source) as VarKey].label} → ${VAR[(l.target.id ?? l.target) as VarKey].label}: |E| = ${l.e.toFixed(4)}, τ = ${l.tau.toFixed(3)}, n = ${l.n}${l.faded ? ' — 90% CI crosses 0' : ''}`}
        />
      )}
      <ExportButtons onPng={() => { const cv = wrap.current?.querySelector('canvas'); if (cv) download(`${name}.png`, cv.toDataURL('image/png')); }} extra={extraExports} />
    </div>
  );
}
