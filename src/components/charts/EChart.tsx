import * as echarts from 'echarts';
import { Download } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { EVENTS } from '@/data/constants';
import { download } from '@/lib/export';
import { useColors, type Colors } from '@/state/hooks';
import { reducedMotion } from '@/state/store';

export type Opt = echarts.EChartsOption;

/** Shared, honest defaults: labelled axes with units, readable tooltips, no decorative chrome. */
export function base(c: Colors): Opt {
  return {
    backgroundColor: 'transparent', animation: !reducedMotion(), animationDuration: 500,
    textStyle: { color: c.ink, fontFamily: 'Inter Variable, system-ui, sans-serif' },
    grid: { left: 56, right: 18, top: 28, bottom: 44, containLabel: false },
    tooltip: { trigger: 'axis', backgroundColor: c.panel, borderColor: c.line, textStyle: { color: c.ink, fontSize: 12 }, confine: true, axisPointer: { type: 'line', lineStyle: { color: c.mute, type: 'dashed' } } },
    legend: { textStyle: { color: c.mute, fontSize: 11 }, top: 0, type: 'scroll', icon: 'roundRect', itemWidth: 10, itemHeight: 10 },
  };
}
export function axis(c: Colors, name: string, extra: Record<string, unknown> = {}) {
  return {
    name, nameLocation: 'middle' as const, nameGap: 34, nameTextStyle: { color: c.mute, fontSize: 11 },
    axisLine: { lineStyle: { color: c.line } }, axisTick: { lineStyle: { color: c.line } },
    axisLabel: { color: c.mute, fontSize: 11 }, splitLine: { lineStyle: { color: c.line, type: 'dashed' as const } }, ...extra,
  };
}
/** Event annotations (2008 GFC, 2015 Paris, 2020 COVID-19, 2022 energy-price shock) for a category axis of year labels. */
export function eventLines(c: Colors, cats: (string | number)[]) {
  const set = new Set(cats.map(String));
  return {
    symbol: 'none', silent: true, animation: false,
    lineStyle: { color: c.mute, type: 'dotted' as const, width: 1 },
    label: { color: c.mute, fontSize: 10, formatter: '{b}', position: 'insideEndTop' as const, rotate: 90, distance: 4 },
    data: EVENTS.filter((e) => set.has(String(e.year))).map((e) => ({ xAxis: String(e.year), name: `${e.year} ${e.label}` })),
  };
}

interface Props { option: Opt; height?: number | string; name?: string; onClick?: (p: echarts.ECElementEvent) => void; className?: string; exportable?: boolean }
export function EChart({ option, height = 300, name = 'chart', onClick, className, exportable = true }: Props) {
  const el = useRef<HTMLDivElement>(null), chart = useRef<echarts.ECharts | null>(null), click = useRef(onClick);
  const c = useColors();
  click.current = onClick;
  useEffect(() => {
    const inst = echarts.init(el.current!, undefined, { renderer: 'canvas' });
    chart.current = inst;
    inst.on('click', (p) => click.current?.(p));
    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); inst.dispose(); };
  }, []);
  useEffect(() => { chart.current?.setOption(option, { notMerge: true }); }, [option]);
  const save = (kind: 'png' | 'svg') => {
    const inst = chart.current;
    if (!inst) return;
    if (kind === 'png') return download(`${name}.png`, inst.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: c.bg }));
    const tmp = echarts.init(null, undefined, { renderer: 'svg', ssr: true, width: inst.getWidth(), height: inst.getHeight() });
    tmp.setOption({ ...option, animation: false, backgroundColor: c.bg });
    download(`${name}.svg`, tmp.renderToSVGString(), 'image/svg+xml');
    tmp.dispose();
  };
  return (
    <div className={`group relative ${className ?? ''}`}>
      <div ref={el} style={{ height, width: '100%' }} role="img" aria-label={name.replace(/-/g, ' ')} />
      {exportable && <ExportButtons onPng={() => save('png')} onSvg={() => save('svg')} />}
    </div>
  );
}
export function ExportButtons({ onPng, onSvg, extra }: { onPng?: () => void; onSvg?: () => void; extra?: { label: string; run: () => void }[] }) {
  const cls = 'rounded border border-line/15 bg-bg2/80 px-1.5 py-0.5 text-[10px] text-mute hover:text-ink';
  return (
    <div className="absolute right-1 top-0 z-10 flex items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
      <Download size={11} className="text-mute" aria-hidden />
      {onPng && <button className={cls} onClick={onPng} aria-label="Export chart as PNG">PNG</button>}
      {onSvg && <button className={cls} onClick={onSvg} aria-label="Export chart as SVG">SVG</button>}
      {extra?.map((x) => <button key={x.label} className={cls} onClick={x.run} aria-label={`Export ${x.label}`}>{x.label}</button>)}
    </div>
  );
}
