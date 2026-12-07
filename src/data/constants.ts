/**
 * Single source of truth for labels, colours, periods and events.
 * NOTE: the expansion of "GEGG" is an assumption (not confirmed by the data provider).
 * Change it here and every label in the app follows.
 */
export const GEGG_EXPANSION = 'Green Energy Generation Growth';
export const GEGG_ACRONYM = 'GEGG';
export const DATA_URL = './data/Green_Finance_analysis_panel.xlsx';
export const SHEET_NAME = 'panel';

export const COUNTRIES = ['India', 'Indonesia', 'Malaysia', 'Philippines', 'Thailand', 'Vietnam'] as const;
export type Country = (typeof COUNTRIES)[number];
/** ISO 3166-1 numeric ids used by the Natural Earth TopoJSON. */
export const COUNTRY_ISO: Record<Country, string> = {
  India: '356', Indonesia: '360', Malaysia: '458', Philippines: '608', Thailand: '764', Vietnam: '704',
};
export const COUNTRY_CCY: Record<Country, string> = {
  India: 'INR', Indonesia: 'IDR', Malaysia: 'MYR', Philippines: 'PHP', Thailand: 'THB', Vietnam: 'VND',
};
export const COUNTRY_COLORS: Record<Country, string> = {
  India: '#F59E0B', Indonesia: '#EF4444', Malaysia: '#10B981', Philippines: '#3B82F6', Thailand: '#A855F7', Vietnam: '#EC4899',
};

export type VarKey = 'gdp' | 'bm' | 'car' | 'fx' | 'npi' | 'all' | 'bio' | 'geo' | 'hydro' | 'solar' | 'wind' | 'fxchg';
export type Family = 'macro' | 'solar' | 'wind' | 'hydro' | 'bio' | 'geo' | 'all';

export interface VarDef {
  key: VarKey;
  /** Exact Excel header. */
  col: string;
  label: string;
  short: string;
  unit: string;
  family: Family;
  color: string;
  /** Colour-blind-safe alternative (Okabe–Ito based). */
  cbColor: string;
  /** Used as a node in the dependency network (the exchange-rate LEVEL is excluded). */
  node: boolean;
  /** Sparse series the user can drop. */
  sparse?: boolean;
  /** Aggregate of other nodes the user can drop. */
  aggregate?: boolean;
  /** Heavy-tailed growth rate → outlier handling applies in raw-value charts. */
  heavy?: boolean;
  note?: string;
}

const g = (s: string) => `${GEGG_ACRONYM} ${s}`;
export const VARS: VarDef[] = [
  { key: 'gdp', col: 'GDP growth', label: 'GDP growth', short: 'GDP', unit: '% y/y', family: 'macro', color: '#A78BFA', cbColor: '#CC79A7', node: true },
  { key: 'bm', col: 'Broad money to reserves', label: 'Broad money to reserves', short: 'M2/Res', unit: 'ratio', family: 'macro', color: '#C084FC', cbColor: '#F0E442', node: true, note: 'External-liquidity vulnerability' },
  { key: 'car', col: 'Capital adequacy ratio', label: 'Capital adequacy ratio', short: 'CAR', unit: '%', family: 'macro', color: '#818CF8', cbColor: '#BBBBBB', node: true, sparse: true, note: 'Sparse: 10–19 of 24 years per country' },
  { key: 'npi', col: 'Net portfolio investment', label: 'Net portfolio investment', short: 'NPI', unit: 'scaled (likely % of GDP)', family: 'macro', color: '#F0ABFC', cbColor: '#882255', node: true, sparse: true, note: 'Missing entirely for Indonesia' },
  { key: 'fxchg', col: 'Exchange rate change', label: 'Exchange rate change', short: 'FXΔ', unit: '% y/y', family: 'macro', color: '#93C5FD', cbColor: '#888888', node: true },
  { key: 'all', col: 'GEGG All Renewables', label: g('All Renewables'), short: 'All RE', unit: '% y/y', family: 'all', color: '#E5E7EB', cbColor: '#FFFFFF', node: true, aggregate: true, heavy: true, note: 'Aggregate of the other energy series' },
  { key: 'bio', col: 'GEGG Bioenergy', label: g('Bioenergy'), short: 'Bio', unit: '% y/y', family: 'bio', color: '#22C55E', cbColor: '#009E73', node: true, heavy: true },
  { key: 'geo', col: 'GEGG Geothermal Energy', label: g('Geothermal'), short: 'Geo', unit: '% y/y', family: 'geo', color: '#F43F5E', cbColor: '#D55E00', node: true, sparse: true, heavy: true, note: 'Only Indonesia, Philippines, Thailand' },
  { key: 'hydro', col: 'GEGG Hydropower', label: g('Hydropower'), short: 'Hydro', unit: '% y/y', family: 'hydro', color: '#3B82F6', cbColor: '#0072B2', node: true, heavy: true },
  { key: 'solar', col: 'GEGG Solar Energy', label: g('Solar'), short: 'Solar', unit: '% y/y', family: 'solar', color: '#FFB020', cbColor: '#E69F00', node: true, heavy: true, note: 'Extreme outliers from tiny bases' },
  { key: 'wind', col: 'GEGG Wind Energy', label: g('Wind'), short: 'Wind', unit: '% y/y', family: 'wind', color: '#22D3EE', cbColor: '#56B4E9', node: true, heavy: true, note: 'Extreme outliers; no Malaysia data' },
  { key: 'fx', col: 'Exchange rate', label: 'Exchange rate (level)', short: 'FX lvl', unit: 'LCU per USD', family: 'macro', color: '#93C5FD', cbColor: '#888888', node: false, note: 'Not comparable across countries — per-country charts only' },
];
export const VAR: Record<VarKey, VarDef> = Object.fromEntries(VARS.map((v) => [v.key, v])) as Record<VarKey, VarDef>;
export const NODE_KEYS: VarKey[] = VARS.filter((v) => v.node).map((v) => v.key);
export const ENERGY_KEYS: VarKey[] = ['all', 'bio', 'geo', 'hydro', 'solar', 'wind'];
export const MACRO_KEYS: VarKey[] = ['gdp', 'bm', 'car', 'npi', 'fxchg'];
export const REQUIRED_COLUMNS = ['Country', 'Year', ...VARS.map((v) => v.col)];
export const isEnergy = (k: VarKey) => VAR[k].family !== 'macro';

export const YEAR_MIN = 2000;
export const YEAR_MAX = 2023;
export interface Period { id: string; label: string; from: number; to: number }
export const PERIODS: Period[] = [
  { id: 'full', label: 'Full sample 2000–2023', from: 2000, to: 2023 },
  { id: 'pre-gfc', label: '2001–2007 · pre-GFC', from: 2001, to: 2007 },
  { id: 'gfc', label: '2008–2014 · GFC & aftermath', from: 2008, to: 2014 },
  { id: 'paris', label: '2015–2019 · post-Paris', from: 2015, to: 2019 },
  { id: 'covid', label: '2020–2023 · COVID & recovery', from: 2020, to: 2023 },
];
export const SUBPERIODS = PERIODS.slice(1);
export const EVENTS = [
  { year: 2008, label: 'GFC' },
  { year: 2015, label: 'Paris Agreement' },
  { year: 2020, label: 'COVID-19' },
  { year: 2022, label: 'Energy-price shock' },
];

/** Statistics computed on fewer pairwise observations than this get a warning badge. */
export const LOW_N = 15;
/** A node is dropped from a network when any of its pairs has fewer complete observations than this. */
export const MIN_PAIR_N = 6;

export const TRANSMIT = '#FB923C';
export const RECEIVE = '#2DD4BF';
export const TRANSMIT_CB = '#E66100';
export const RECEIVE_CB = '#5D3A9B';

export const REFERENCES = [
  { id: 'p1', authors: 'Arfaoui, Naeem, Boubaker, Mirza & Karim', year: 2023, title: 'Interdependence of clean energy and green markets with cryptocurrencies', venue: 'Energy Economics, 120, 106584', doi: '10.1016/j.eneco.2023.106584' },
  { id: 'p2', authors: 'Naresh & Dullam', year: 2026, title: 'Data-driven road safety enhancement…', venue: 'European Transport Research Review, 18:59', doi: '10.1186/s12544-026-00824-2' },
  { id: 'p3', authors: 'Maria, Ballini & Souza', year: 2023, title: 'Evolution of Green Finance: A Bibliometric Analysis through Complex Networks and Machine Learning', venue: 'Sustainability, 15(2), 967', doi: '10.3390/su15020967' },
];
