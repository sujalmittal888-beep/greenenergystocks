import * as XLSX from 'xlsx';
import { SHEET_NAME, VARS } from './constants';
import { SchemaError, toPanel, type Panel } from './schema';

/** Parse an .xlsx ArrayBuffer into a validated panel. */
export function parseWorkbook(buf: ArrayBuffer | Uint8Array, source: string): Panel {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: 'array' });
  } catch {
    throw new SchemaError('Could not read the file as an Excel workbook (.xlsx).');
  }
  const name = wb.SheetNames.includes(SHEET_NAME) ? SHEET_NAME : wb.SheetNames[0];
  const ws = name ? wb.Sheets[name] : undefined;
  if (!ws) throw new SchemaError('The workbook has no sheets.');
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, blankrows: false });
  const headers = (grid[0] ?? []).map((h) => String(h ?? '').trim());
  const raw = grid.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? null])));
  return toPanel(raw, headers, source);
}

export async function fetchPanel(url: string): Promise<Panel> {
  const res = await fetch(url);
  if (!res.ok) throw new SchemaError(`Could not load ${url} (HTTP ${res.status}).`);
  return parseWorkbook(await res.arrayBuffer(), url.split('/').pop() ?? url);
}

export function panelToSheetRows(panel: Panel): Record<string, string | number | null>[] {
  return panel.rows.map((r) => {
    const o: Record<string, string | number | null> = { Country: r.country, Year: r.year };
    for (const d of VARS) o[d.col] = r.v[d.key];
    return o;
  });
}

export function exportRows(rows: Record<string, string | number | null>[], filename: string, kind: 'csv' | 'xlsx') {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'panel');
  XLSX.writeFile(wb, `${filename}.${kind}`, { bookType: kind });
}
