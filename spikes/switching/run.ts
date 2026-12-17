/**
 * Spike A, desktop half: drives the test page in installed Google Chrome and
 * prints a results table. `node spikes/switching/run.ts [strategy ...]`
 */
import { chromium } from 'playwright-core';
import { start } from './server.ts';

const PORT = 4173;
const N = Number(process.env.N ?? 20);
const HEADLESS = process.env.HEADED !== '1';
const PROFILES = [
  { name: 'Local, unthrottled', latencyMs: 0, kbps: 0 },
  { name: 'Home broadband (40 ms, 20 Mbps)', latencyMs: 40, kbps: 20_000 },
  { name: 'Constrained (100 ms, 6 Mbps)', latencyMs: 100, kbps: 6_000 },
].filter((p) => !process.env.PROFILE || p.name.toLowerCase().startsWith(process.env.PROFILE.toLowerCase()));
const STRATEGIES = process.argv.slice(2).length ? process.argv.slice(2) : ['boundary', 'boundary05', 'seek', 'standby', 'previews', 'reload'];

const pct = (xs: number[], p: number) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : NaN;
};
const f = (x: number) => (Number.isFinite(x) ? x.toFixed(0) : 'n/a');

const server = await start(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: HEADLESS, args: ['--autoplay-policy=no-user-gesture-required'] });
console.log(`Chrome ${browser.version()}, ${HEADLESS ? 'headless' : 'headed'}, ${N} switches per cell.\n`);
console.log('| Network | Strategy | Latency median (ms) | Latency p95 (ms) | Over 1 s | Failed | Audio gap median (ms) | Switches with a gap | Sync p95 after switch (ms) | Notes |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');

for (const profile of PROFILES) {
  for (const strategy of STRATEGIES) {
    await fetch(`http://127.0.0.1:${PORT}/__profile?lat=${profile.latencyMs}&kbps=${profile.kbps}`);
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${PORT}/?strategy=${strategy}&n=${N}&seed=${7 + PROFILES.indexOf(profile)}`);
    try {
      await page.waitForFunction('window.__results || window.__error', undefined, { timeout: N * 12_000 + 30_000 });
    } catch { /* fall through and report what exists */ }
    const results: any[] = (await page.evaluate('window.__results')) ?? [];
    const error = await page.evaluate('window.__error');
    await page.close();
    if (process.env.DEBUG) console.error(JSON.stringify(results.map((r) => ({ ...r, steadySync: undefined }))));
    if (!results.length) {
      console.log(`| ${profile.name} | ${strategy} | did not complete | | | | | | | ${String(error ?? errors[0] ?? 'timeout').split('\n')[0]} |`);
      continue;
    }
    const lat = results.map((r) => r.latencyMs ?? NaN);
    const failed = lat.filter((x) => !Number.isFinite(x)).length;
    const gaps = results.map((r) => r.audioGapMs ?? 0);
    const sync = results.flatMap((r) => (r.steadySync ?? []).map((e: number) => Math.abs(e)));
    const notes: string[] = [];
    if (strategy === 'previews') notes.push(`full quality median ${f(pct(results.map((r) => r.fullQualityMs ?? NaN), 0.5))}, p95 ${f(pct(results.map((r) => r.fullQualityMs ?? NaN), 0.95))} ms`);
    if (strategy.startsWith('boundary')) notes.push(`${results.filter((r) => r.landedOnBoundary).length}/${results.length} landed on the planned boundary`);
    const first = results.map((r) => Math.abs(r.firstFrameSyncMs ?? NaN));
    if (first.some(Number.isFinite)) notes.push(`first-frame sync p95 ${f(pct(first, 0.95))} ms`);
    console.log(
      `| ${profile.name} | ${strategy} | ${f(pct(lat, 0.5))} | ${f(pct(lat, 0.95))} | ${lat.filter((x) => x > 1000).length}/${results.length} | ${failed} | ${f(pct(gaps, 0.5))} | ${gaps.filter((g) => g > 0).length}/${results.length} | ${sync.length ? f(pct(sync, 0.95)) : 'same element'} | ${notes.join('; ')} |`,
    );
  }
}
await browser.close();
server.close();
