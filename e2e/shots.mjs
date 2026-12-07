// Dev helper: node e2e/shots.mjs <outDir> [page ...] — screenshots pages of the running preview server.
import { chromium } from '@playwright/test';
const [out, ...pages] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: Number(process.env.W ?? 1440), height: Number(process.env.H ?? 900) } });
for (const spec of pages) {
  const [id, wait = '2500', scroll = '0', name] = spec.split('@');
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(`[${id}] pageerror`, String(e).slice(0, 600)));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${id}] ${m.type()}`, m.text().slice(0, 400)); });
  await p.goto(`http://localhost:4173/#/${id}`);
  await p.waitForTimeout(Number(wait));
  if (Number(scroll)) { await p.evaluate((y) => document.getElementById('scroller')?.scrollTo(0, y), Number(scroll)); await p.waitForTimeout(900); }
  await p.screenshot({ path: `${out}/${name ?? id.replace(/[^a-z0-9]+/gi, '_')}.png` });
  await p.close();
}
await b.close();
