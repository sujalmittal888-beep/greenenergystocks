import { geoMercator, geoPath } from 'd3';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-110m.json';
import { COUNTRIES, COUNTRY_ISO, VAR, type Country, type VarKey } from '@/data/constants';
import type { Row } from '@/data/schema';
import { fmt } from '@/lib/stats';
import { useColors } from '@/state/hooks';
import { SvgFrame } from './SvgFrame';

/* eslint-disable @typescript-eslint/no-explicit-any */
const all = (feature(world as any, (world as any).objects.countries) as any).features as any[];
const six = all.filter((f) => Object.values(COUNTRY_ISO).includes(String(f.id)));
const isoToCountry = Object.fromEntries(Object.entries(COUNTRY_ISO).map(([c, i]) => [i, c])) as Record<string, Country>;

/**
 * Stylised map (Natural Earth 1:110m via d3-geo). The six panel countries are extruded (pseudo-3D) and shaded by the
 * selected metric for the selected year; the scale is fixed across years so the play animation is comparable.
 */
export function AsiaMap({ rows, metric, year, selected, onSelect, height = 380 }: { rows: Row[]; metric: VarKey; year: number; selected?: string; onSelect?: (c: string) => void; height?: number }) {
  const c = useColors();
  const vals = rows.map((r) => r.v[metric]).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.05)] ?? 0, hi = vals[Math.floor(vals.length * 0.95)] ?? 1;
  const at = (country: string) => rows.find((r) => r.country === country && r.year === year)?.v[metric] ?? null;
  const t = (v: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)));
  return (
    <SvgFrame clip height={height} name={`map-${metric}-${year}`} label={`Map of ${VAR[metric].label} in ${year} for the six panel countries`}>
      {(w) => {
        const proj = geoMercator().fitExtent([[16, 30], [w - 16, height - 16]], { type: 'FeatureCollection', features: six } as any), path = geoPath(proj);
        return (
          <g>
            {all.filter((f) => !isoToCountry[String(f.id)]).map((f, i) => <path key={i} d={path(f) ?? ''} fill={c.ink} fillOpacity={0.045} stroke={c.line} strokeWidth={0.5} />)}
            {six.map((f) => {
              const country = isoToCountry[String(f.id)]!, v = at(country), h = v === null ? 0 : 3 + 20 * t(v), d = path(f) ?? '', [cx, cy] = path.centroid(f);
              return (
                <g key={country} onClick={() => onSelect?.(country)} style={{ cursor: onSelect ? 'pointer' : 'default' }} tabIndex={0} role="button" aria-label={`${country}: ${VAR[metric].label} ${v === null ? 'missing' : fmt(v, 2)} in ${year}`}
                  onKeyDown={(e) => { if (e.key === 'Enter') onSelect?.(country); }}>
                  {Array.from({ length: Math.ceil(h / 2) }, (_, i) => <path key={i} d={d} transform={`translate(0,${-i * 2})`} fill={c.dark ? '#0B1220' : '#CBD5E1'} stroke={c.seq(v === null ? 0 : t(v) * 0.6)} strokeWidth={0.6} />)}
                  <path d={d} transform={`translate(0,${-h})`} style={{ transition: 'transform 0.45s ease, fill 0.45s ease' }} fill={v === null ? 'transparent' : c.seq(0.15 + 0.85 * t(v))} stroke={country === selected ? c.ink : c.seq(1)} strokeWidth={country === selected ? 2 : 0.9} strokeDasharray={v === null ? '4 3' : undefined} />
                  <text x={cx} y={cy - h - 4} textAnchor="middle" fontSize={11} fontWeight={600} fill={c.ink} style={{ paintOrder: 'stroke', stroke: c.bg, strokeWidth: 3 }}>{country}</text>
                  <text x={cx} y={cy - h + 10} textAnchor="middle" fontSize={10.5} fill={c.ink} className="mono" style={{ paintOrder: 'stroke', stroke: c.bg, strokeWidth: 3 }}>{v === null ? 'missing' : fmt(v, 1)}</text>
                  <title>{`${country} ${year}: ${VAR[metric].label} = ${v === null ? 'missing' : `${fmt(v, 3)} ${VAR[metric].unit}`}`}</title>
                </g>
              );
            })}
            <text x={16} y={16} fontSize={11} fill={c.mute}>{VAR[metric].label} ({VAR[metric].unit}) · {year} · height and shade scaled between p5 {fmt(lo, 1)} and p95 {fmt(hi, 1)} of all years · {COUNTRIES.length} countries</text>
          </g>
        );
      }}
    </SvgFrame>
  );
}
