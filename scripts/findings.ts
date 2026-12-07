/** `npm run findings` — prints the computed findings report (same code paths as the app, run in Node). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIN_PAIR_N, NODE_KEYS } from '../src/data/constants';
import { parseWorkbook } from '../src/data/loader';
import { findingsReport } from '../src/lib/findings';
import { runML } from '../src/lib/ml/pipeline';
import { bootstrapNetwork, toColumns } from '../src/lib/stats';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ?? path.resolve(here, '../public/data/Green_Finance_analysis_panel.xlsx');
const panel = parseWorkbook(new Uint8Array(fs.readFileSync(file)), path.basename(file));
const boot = bootstrapNetwork(toColumns(panel.rows, NODE_KEYS), NODE_KEYS, 500);
const skipMl = process.argv.includes('--no-ml');
let last = '';
const ml = skipMl ? null : await runML(panel.rows, panel.countries, {
  W: 8, minN: MIN_PAIR_N,
  onProgress: (f, l) => { const s = `${Math.round(f * 100)}%`; if (s !== last && process.stderr.isTTY) process.stderr.write(`\rML ${s} ${l.slice(0, 70).padEnd(70)}`); last = s; },
});
const report = findingsReport(panel.rows, ml, boot);
console.log('\n' + report + (ml ? `\n\n(ML run time ${ml.meta.seconds.toFixed(0)} s, seed ${ml.meta.seed})` : ''));
fs.writeFileSync(path.resolve(here, '../FINDINGS.md'), '```\n' + report + '\n```\n');
