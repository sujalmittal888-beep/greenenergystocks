import { useEffect, useRef, useState } from 'react';
import { PERIODS, YEAR_MAX, YEAR_MIN } from '@/data/constants';
import { useApp } from './store';

export function useFilterId() {
  const s = useApp();
  return `${s.panel?.source}|${s.panel?.rows.length}|${s.country}|${s.from}|${s.to}`;
}
export function periodLabel(from: number, to: number) {
  const p = PERIODS.find((x) => x.from === from && x.to === to);
  return p ? p.label.replace(/ ·.*/, '').replace('Full sample ', '') : `${from}–${to}`;
}
export function scopeLabel(country: string, from: number, to: number) {
  return `${country === 'All' ? 'all six countries pooled' : country}, ${periodLabel(from, to)}`;
}
/** Year scrubber with ▶ Play (2000 → 2023). */
export function usePlay(initial = YEAR_MAX, ms = 650) {
  const [year, setYear] = useState(initial), [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval>>();
  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => setYear((y) => { if (y >= YEAR_MAX) { setPlaying(false); return y; } return y + 1; }), ms);
    return () => clearInterval(timer.current);
  }, [playing, ms]);
  const toggle = () => { if (!playing && year >= YEAR_MAX) setYear(YEAR_MIN); setPlaying((p) => !p); };
  return { year, setYear, playing, toggle };
}
