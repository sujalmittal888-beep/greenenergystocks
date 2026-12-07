/** Heavy jobs run off the main thread: bootstrap, rolling windows and the ML lab (Comlink RPC). */
import * as Comlink from 'comlink';
import type { VarKey } from '@/data/constants';
import type { Row } from '@/data/schema';
import { runML, type MLOptions } from '@/lib/ml/pipeline';
import { bootstrapNetwork, rollingNetworks, type Columns } from '@/lib/stats';

const api = {
  bootstrap: (cols: Columns, keys: string[], B: number, seed: number, onProgress?: (f: number) => void) => bootstrapNetwork(cols, keys, B, seed, onProgress),
  rolling: (rows: Row[], keys: VarKey[], W: number, minN: number) => rollingNetworks(rows, keys, W, minN),
  ml: (rows: Row[], countries: string[], opts: Omit<MLOptions, 'onProgress'>, onProgress?: (f: number, l: string) => void) => runML(rows, countries, { ...opts, onProgress }),
};
export type ComputeApi = typeof api;
Comlink.expose(api);
