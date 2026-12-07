import type { ReactNode } from 'react';
import { useColors } from '@/state/hooks';
import { SvgFrame } from './SvgFrame';

interface Props {
  rows: string[]; cols: string[]; value: (r: number, c: number) => number | null; fill: (v: number) => string; text?: (v: number) => string;
  tip: (r: number, c: number) => string; onCell?: (r: number, c: number) => void; mark?: (r: number, c: number) => boolean; active?: [number, number] | null;
  name: string; label: string; cell?: number; left?: number; legend?: ReactNode;
}
/** Generic labelled matrix heatmap (D3-style SVG). `mark` draws a ⚠ corner on low-n cells. */
export function MatrixHeatmap({ rows, cols, value, fill, text, tip, onCell, mark, active, name, label, cell = 34, left = 150 }: Props) {
  const c = useColors(), top = 78;
  return (
    <SvgFrame height={top + rows.length * cell + 6} name={name} label={label}>
      {(w) => {
        const cw = Math.max(18, Math.min(64, (w - left - 4) / cols.length));
        return (
          <g>
            {cols.map((cl, j) => (
              <text key={cl} transform={`translate(${left + j * cw + cw / 2},${top - 8}) rotate(-38)`} fontSize={11} fill={c.mute} textAnchor="start">{cl}</text>
            ))}
            {rows.map((rl, i) => (
              <g key={rl}>
                <text x={left - 8} y={top + i * cell + cell / 2 + 4} textAnchor="end" fontSize={11.5} fill={c.ink}>{rl}</text>
                {cols.map((_, j) => {
                  const v = value(i, j), on = active && active[0] === i && active[1] === j;
                  return (
                    <g key={j} onClick={() => onCell?.(i, j)} style={{ cursor: onCell ? 'pointer' : 'default' }}>
                      <rect x={left + j * cw + 1} y={top + i * cell + 1} width={cw - 2} height={cell - 2} rx={4} fill={v === null ? 'transparent' : fill(v)} stroke={on ? c.ink : c.line} strokeWidth={on ? 2 : 1} strokeDasharray={v === null ? '3 3' : undefined} />
                      {v !== null && text && cw >= 30 && <text x={left + j * cw + cw / 2} y={top + i * cell + cell / 2 + 4} textAnchor="middle" fontSize={10.5} fill={c.ink} className="mono" pointerEvents="none">{text(v)}</text>}
                      {v === null && <text x={left + j * cw + cw / 2} y={top + i * cell + cell / 2 + 4} textAnchor="middle" fontSize={10} fill={c.mute} pointerEvents="none">–</text>}
                      {mark?.(i, j) && <path d={`M${left + (j + 1) * cw - 9},${top + i * cell + 2} h7 v7 z`} fill="#FBBF24" pointerEvents="none" />}
                      <title>{tip(i, j)}</title>
                    </g>
                  );
                })}
              </g>
            ))}
          </g>
        );
      }}
    </SvgFrame>
  );
}
