import { z } from 'zod';
import { REQUIRED_COLUMNS, VARS, type VarKey } from './constants';

export interface Row { country: string; year: number; v: Record<VarKey, number | null> }
export interface Panel { rows: Row[]; countries: string[]; years: number[]; source: string }

const num = z.preprocess(
  (x) => (x === '' || x === undefined || x === null || (typeof x === 'number' && !Number.isFinite(x)) ? null : x),
  z.number().nullable(),
);
const rowShape: Record<string, z.ZodTypeAny> = { Country: z.string().min(1), Year: z.number().int().min(1900).max(2100) };
for (const v of VARS) rowShape[v.col] = num;
export const RawRow = z.object(rowShape);

export class SchemaError extends Error {}

/** Validate raw sheet rows (objects keyed by header) and convert to the typed panel. Missing stays null — never zero. */
export function toPanel(raw: Record<string, unknown>[], headers: string[], source: string): Panel {
  const missing = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  const extra = headers.filter((c) => !REQUIRED_COLUMNS.includes(c));
  if (missing.length) {
    throw new SchemaError(
      `The file does not match the expected schema. Missing column(s): ${missing.join(', ')}.` +
        (extra.length ? ` Unexpected column(s): ${extra.join(', ')}.` : ''),
    );
  }
  if (!raw.length) throw new SchemaError('The sheet has no data rows.');
  const rows: Row[] = raw.map((r, i) => {
    const p = RawRow.safeParse(r);
    if (!p.success) {
      const issue = p.error.issues[0];
      throw new SchemaError(`Row ${i + 2}: column "${String(issue?.path[0])}" — ${issue?.message}`);
    }
    const d = p.data as Record<string, unknown>;
    const v = {} as Record<VarKey, number | null>;
    for (const def of VARS) v[def.key] = d[def.col] as number | null;
    return { country: String(d.Country).trim(), year: d.Year as number, v };
  });
  const seen = new Set<string>();
  for (const r of rows) {
    const k = `${r.country}|${r.year}`;
    if (seen.has(k)) throw new SchemaError(`Duplicate panel key: ${r.country} ${r.year}.`);
    seen.add(k);
  }
  rows.sort((a, b) => a.country.localeCompare(b.country) || a.year - b.year);
  return {
    rows,
    countries: [...new Set(rows.map((r) => r.country))].sort(),
    years: [...new Set(rows.map((r) => r.year))].sort((a, b) => a - b),
    source,
  };
}
