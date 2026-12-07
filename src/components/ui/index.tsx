import * as RSlider from '@radix-ui/react-slider';
import * as RSwitch from '@radix-ui/react-switch';
import { clsx } from 'clsx';
import { animate } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { LOW_N } from '@/data/constants';
import { reducedMotion } from '@/state/store';

export const cn = clsx;

export function Panel({ title, subtitle, right, children, className, id }: { title?: ReactNode; subtitle?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn('glass rounded-2xl p-4 md:p-5 min-w-0', className)}>
      {(title || right) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="font-display text-[15px] font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-mute">{subtitle}</p>}
          </div>
          {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
export function Badge({ children, tone = 'mute', title }: { children: ReactNode; tone?: 'mute' | 'warn' | 'accent' | 'warm' | 'cool'; title?: string }) {
  const tones = { mute: 'border-line/15 text-mute', warn: 'border-warn/50 text-warn bg-warn/10', accent: 'border-accent/40 text-accent bg-accent/10', warm: 'border-warm/40 text-warm bg-warm/10', cool: 'border-cool/40 text-cool bg-cool/10' };
  return <span title={title} className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', tones[tone])}>{children}</span>;
}
/** Warning badge shown wherever a statistic rests on fewer than LOW_N observations. */
export function LowN({ n, label = 'n' }: { n: number; label?: string }) {
  if (!(n < LOW_N)) return <Badge title="Pairwise-complete observations">{label} = {n}</Badge>;
  return <Badge tone="warn" title={`Fewer than ${LOW_N} observations — treat as indicative only`}><AlertTriangle size={11} aria-hidden /> low n · {label} = {n}</Badge>;
}
export function Toggle({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-mute">
      <RSwitch.Root id={id} checked={checked} onCheckedChange={onChange} aria-label={label}
        className="relative h-[18px] w-8 shrink-0 rounded-full border border-line/20 bg-line/10 transition-colors data-[state=checked]:bg-accent/70">
        <RSwitch.Thumb className="block h-3.5 w-3.5 translate-x-[1px] rounded-full bg-ink transition-transform data-[state=checked]:translate-x-[15px]" />
      </RSwitch.Root>
      <span>{label}</span>
    </label>
  );
}
export function Slider({ value, min, max, step = 1, onChange, label, fmt = (v: number) => String(v) }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; fmt?: (v: number) => string }) {
  return (
    <label className="flex min-w-[170px] items-center gap-2 text-xs text-mute">
      <span className="whitespace-nowrap">{label}</span>
      <RSlider.Root value={[value]} min={min} max={max} step={step} onValueChange={(v) => onChange(v[0]!)} className="relative flex h-5 flex-1 touch-none items-center" aria-label={label}>
        <RSlider.Track className="relative h-1 flex-1 rounded-full bg-line/15"><RSlider.Range className="absolute h-full rounded-full bg-accent" /></RSlider.Track>
        <RSlider.Thumb aria-label={label} className="block h-3.5 w-3.5 rounded-full border border-accent bg-bg2 shadow" />
      </RSlider.Root>
      <span className="num w-9 text-right text-ink">{fmt(value)}</span>
    </label>
  );
}
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line/15 bg-bg/40 p-0.5 text-xs">
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={cn('rounded-md px-2.5 py-1 transition-colors', o.value === value ? 'bg-accent/20 text-ink' : 'text-mute hover:text-ink')}>{o.label}</button>
      ))}
    </div>
  );
}
export function Btn({ children, onClick, title, active, disabled, className }: { children: ReactNode; onClick?: () => void; title?: string; active?: boolean; disabled?: boolean; className?: string }) {
  return (
    <button onClick={onClick} title={title} aria-label={typeof children === 'string' || Array.isArray(children) ? undefined : title} disabled={disabled}
      className={cn('inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-40', active ? 'border-accent/50 bg-accent/15 text-ink' : 'border-line/15 text-mute hover:border-line/30 hover:text-ink', className)}>
      {children}
    </button>
  );
}
export function Counter({ value, decimals = 0, prefix = '' }: { value: number; decimals?: number; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const f = (v: number) => prefix + (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  useEffect(() => {
    if (!ref.current) return;
    if (reducedMotion() || !Number.isFinite(value)) { ref.current.textContent = Number.isFinite(value) ? f(value) : '—'; return; }
    const c = animate(0, value, { duration: 1.1, ease: 'easeOut', onUpdate: (v) => { if (ref.current) ref.current.textContent = f(v); } });
    return () => c.stop();
  }, [value, decimals]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className="num">{Number.isFinite(value) ? f(value) : '—'}</span>;
}
export function Stat({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="glass lift rounded-2xl p-4">
      <div className="text-[11px] uppercase tracking-[0.12em] text-mute">{label}</div>
      <div className="num mt-1 text-2xl font-semibold leading-tight md:text-[28px]">{children}</div>
      {sub && <div className="mt-1 text-xs text-mute">{sub}</div>}
    </div>
  );
}
export function Note({ children, tone = 'mute' }: { children: ReactNode; tone?: 'mute' | 'warn' }) {
  return <p className={cn('rounded-xl border px-3 py-2 text-xs leading-relaxed', tone === 'warn' ? 'border-warn/40 bg-warn/10 text-warn' : 'border-line/10 text-mute')}>{children}</p>;
}
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4">
      <h1 className="font-display text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
      {children && <p className="mt-1 max-w-3xl text-sm leading-relaxed text-mute">{children}</p>}
    </div>
  );
}
