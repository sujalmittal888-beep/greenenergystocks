import { useEffect, useRef, useState, type ReactNode } from 'react';
import { download, svgString, svgToPng } from '@/lib/export';
import { useColors } from '@/state/hooks';
import { ExportButtons } from './EChart';

/** Responsive SVG container for the custom D3 charts, with PNG/SVG export. */
export function SvgFrame({ height, name, children, label, clip }: { height: number; name: string; label: string; clip?: boolean; children: (w: number) => ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(0);
  const c = useColors();
  useEffect(() => {
    const ro = new ResizeObserver((e) => setW(Math.floor(e[0]!.contentRect.width)));
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);
  const text = () => svgString(svg.current!, c.bg);
  return (
    <div ref={wrap} className="group relative w-full">
      <svg ref={svg} width={w} height={height} role="img" aria-label={label} style={{ display: 'block', overflow: clip ? 'hidden' : 'visible' }}>{w > 0 && children(w)}</svg>
      <ExportButtons onSvg={() => download(`${name}.svg`, text(), 'image/svg+xml')} onPng={() => svgToPng(text(), w, height, (u) => download(`${name}.png`, u))} />
    </div>
  );
}
export function Sparkline({ values, color, w = 84, h = 22 }: { values: (number | null)[]; color: string; w?: number; h?: number }) {
  const v = values.filter((x): x is number => x !== null && Number.isFinite(x));
  if (v.length < 2) return <span className="text-mute">—</span>;
  const lo = Math.min(...v, 0), hi = Math.max(...v, 0), sy = (x: number) => h - 2 - ((x - lo) / (hi - lo || 1)) * (h - 4);
  let d = '', pen = false;
  values.forEach((x, i) => {
    if (x === null || !Number.isFinite(x)) { pen = false; return; }
    d += `${pen ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)},${sy(x).toFixed(1)}`; pen = true;
  });
  return (
    <svg width={w} height={h} aria-hidden style={{ display: 'inline-block', verticalAlign: 'middle' }}>
      <line x1={0} x2={w} y1={sy(0)} y2={sy(0)} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="2 2" />
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} />
    </svg>
  );
}
