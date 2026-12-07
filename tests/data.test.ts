import { describe, expect, it } from 'vitest';
import { COUNTRIES, ENERGY_KEYS, NODE_KEYS, REQUIRED_COLUMNS } from '../src/data/constants';
import { SchemaError, toPanel } from '../src/data/schema';
import { coverage } from '../src/lib/stats';
import { loadPanel } from './helpers';

describe('data loading', () => {
  const panel = loadPanel();
  it('is a balanced 6 × 24 panel', () => {
    expect(panel.rows).toHaveLength(144);
    expect(panel.countries).toEqual([...COUNTRIES]);
    expect(panel.years[0]).toBe(2000);
    expect(panel.years.at(-1)).toBe(2023);
  });
  it('keeps year-2000 growth rates missing (null), never zero', () => {
    for (const r of panel.rows.filter((x) => x.year === 2000)) for (const k of ENERGY_KEYS) expect(r.v[k]).toBeNull();
  });
  it('reproduces the documented gaps', () => {
    const cov = coverage(panel.rows, panel.countries, NODE_KEYS);
    const at = (c: string, k: string) => cov[panel.countries.indexOf(c)]![NODE_KEYS.indexOf(k as never)]!;
    expect(at('Indonesia', 'npi')).toBe(0);
    expect(at('Malaysia', 'wind')).toBe(0);
    expect(at('India', 'geo')).toBe(0);
    expect(at('Vietnam', 'bio')).toBe(9);
    expect(at('Vietnam', 'car')).toBe(10);
  });
  it('excludes the exchange-rate level from the network nodes', () => {
    expect(NODE_KEYS).not.toContain('fx');
    expect(NODE_KEYS).toHaveLength(11);
  });
  it('rejects a file with a different schema with a clear message', () => {
    const headers = REQUIRED_COLUMNS.filter((c) => c !== 'GDP growth');
    expect(() => toPanel([{ Country: 'X', Year: 2001 }], headers, 't')).toThrow(SchemaError);
    expect(() => toPanel([{ Country: 'X', Year: 2001 }], headers, 't')).toThrow(/GDP growth/);
  });
});
