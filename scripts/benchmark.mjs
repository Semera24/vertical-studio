// Q23 benchmark: serves src/app/benchmark with Vite, runs three 30 s exports in
// the installed browser (headless, via Playwright) and writes docs/performance.md.
// Usage: npm run benchmark   (BENCH_LABEL="HP ZBook ..." to name the machine,
// BROWSER_CHANNEL=chrome|msedge to pick the browser, BENCH_RUNS=3).
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { performanceMarkdown } from '../src/bench/report.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const channel = process.env.BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
const runs = Number(process.env.BENCH_RUNS ?? 3);
const port = 5194;

const server = await createServer({ root: `${root}src/app/benchmark`, configFile: `${root}vite.config.ts`, server: { port, strictPort: true }, logLevel: 'warn' });
await server.listen();
const browser = await chromium.launch({ channel, headless: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => 'benchmark' in window);
  console.log(`Running ${runs} exports in ${channel} ${browser.version()}…`);
  const r = await page.evaluate((n) => window.benchmark.run(n, 30), runs);
  const cpus = os.cpus();
  const machine = {
    date: new Date().toLocaleDateString('en-CA'), // local date, YYYY-MM-DD
    label: process.env.BENCH_LABEL ?? `${os.hostname()} (set BENCH_LABEL to describe the machine)`,
    cpu: cpus[0]?.model.trim() ?? 'unknown',
    cores: cpus.length,
    ramGB: Math.round(os.totalmem() / 2 ** 30),
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    browser: `${channel} ${browser.version()}${r.brands ? ` [${r.brands}]` : ''}`,
    gpu: r.gpu,
  };
  const md = performanceMarkdown(machine, r.durationS, r.runs, r.runs.map((x) => x.log));
  writeFileSync(`${root}docs/performance.md`, md, 'utf8');
  for (const x of r.runs) console.log(`run ${x.run}: ${x.exportS.toFixed(2)} s, ${(x.bytes / 1e6).toFixed(2)} MB, peak heap ${x.peakHeapMB?.toFixed(0) ?? 'n/a'} MB`);
  console.log('Wrote docs/performance.md');
} finally {
  await browser.close();
  await server.close();
}
