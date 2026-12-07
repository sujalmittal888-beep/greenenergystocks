import * as Comlink from 'comlink';
import type { ComputeApi } from './compute.worker';

let remote: Comlink.Remote<ComputeApi> | null = null;
export function compute() {
  remote ??= Comlink.wrap<ComputeApi>(new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module' }));
  return remote;
}
export const proxy = Comlink.proxy;
