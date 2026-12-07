/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './', // relative base → works on GitHub Pages sub-paths, Netlify and Vercel alike
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (/node_modules\/(three|@react-three|postprocessing|three-stdlib|troika)/.test(id)) return 'three';
          if (/node_modules\/(echarts|zrender)/.test(id)) return 'echarts';
          if (/node_modules\/xlsx/.test(id)) return 'xlsx';
          if (/node_modules\/@tensorflow/.test(id)) return 'tf';
          return undefined;
        },
      },
    },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 120000 },
});
