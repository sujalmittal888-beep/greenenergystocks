import type { Row } from '@/data/schema';
import { NODE_KEYS, VAR, type VarKey } from '@/data/constants';
import type { Columns } from './dependency';

export interface Filter { country: string; from: number; to: number }
export const filterRows = (rows: Row[], f: Filter) =>
  rows.filter((r) => (f.country === 'All' || r.country === f.country) && r.year >= f.from && r.year <= f.to);
export function toColumns(rows: Row[], keys: VarKey[]): Columns {
  const c: Columns = {};
  for (const k of keys) c[k] = rows.map((r) => r.v[k]);
  return c;
}
export function nodeKeys(dropAgg: boolean, dropSparse: boolean): VarKey[] {
  return NODE_KEYS.filter((k) => !(dropAgg && VAR[k].aggregate) && !(dropSparse && VAR[k].sparse));
}
/** country × variable → number of non-missing years. */
export function coverage(rows: Row[], countries: string[], keys: VarKey[]) {
  return countries.map((c) => keys.map((k) => rows.filter((r) => r.country === c && r.v[k] !== null).length));
}
