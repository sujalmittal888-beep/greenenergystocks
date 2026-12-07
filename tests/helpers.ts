import fs from 'node:fs';
import path from 'node:path';
import { parseWorkbook } from '../src/data/loader';

export const DATA_PATH = path.resolve(__dirname, '../public/data/Green_Finance_analysis_panel.xlsx');
export const loadPanel = () => parseWorkbook(new Uint8Array(fs.readFileSync(DATA_PATH)), 'panel.xlsx');
