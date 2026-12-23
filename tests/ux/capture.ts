// Captures every scenario at the same clock, data and viewport:
//   npx tsx tests/ux/capture.ts <output directory> [scenario id prefix ...]
// Writes <id>.<view>.fold.png, <id>.<view>.full.png and manifest.json.
import { NOW, ORIGIN } from './env.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type BrowserContextOptions } from 'playwright-core';
import { LONELY_ORIGIN, start } from './server.js';
import { fixtureImage } from './synthetic.js';
import { scenarios } from './scenarios.js';

const [out, ...filters] = process.argv.slice(2);
if (!out) throw new Error('usage: capture.ts <output directory> [id prefix ...]');
mkdirSync(out, { recursive: true });
const { busy, lonely, stop } = await start();
const browser = await chromium.launch({ executablePath: process.env.UX_CHROMIUM || undefined });
const views: Record<'desktop' | 'mobile' | 'popup', BrowserContextOptions> = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  popup: { viewport: { width: 366, height: 560 }, deviceScaleFactor: 2 },
};
interface Shot { id: string; area: string; label: string; view: string; path: string; status: number; width: number; height: number; overflow: number; errors: string[]; external: string[] }
const manifest: Shot[] = [];
const jobs = scenarios.filter(scenario => !filters.length || filters.some(prefix => scenario.id.startsWith(prefix)))
  .flatMap(scenario => (scenario.only ? [scenario.only] : ['desktop', 'mobile'] as const).map(view => ({ scenario, view })));
const order = new Map(jobs.map((job, index) => [`${job.scenario.id}.${job.view}`, index]));
type Job = typeof jobs[number];
const failed: string[] = [];
async function worker(): Promise<void> {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    try { await capture(job); } catch (error) { failed.push(`${job.scenario.id}.${job.view}`); console.log('FAILED', job.scenario.id, job.view, error instanceof Error ? error.message.split('\n')[0] : error); }
  }
}
async function capture({ scenario, view }: Job): Promise<void> {
    const world = scenario.lonely ? lonely : busy, origin = scenario.lonely ? LONELY_ORIGIN : ORIGIN;
    const context = await browser.newContext({ ...views[view], locale: scenario.lang === 'en' ? 'en-US' : 'zh-TW', timezoneId: 'Asia/Taipei', reducedMotion: 'reduce', colorScheme: 'dark' });
    await context.addInitScript('globalThis.__name = fn => fn;');
    if (scenario.storage) await context.addInitScript(storage => {
      Object.assign(globalThis, { chrome: {
        storage: { local: { get: async (keys: string | string[]) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => key in storage).map(key => [key, storage[key]])), set: async () => {} }, onChanged: { addListener() {} } },
        runtime: { getManifest: () => ({ version: '2.1.2' }), sendMessage: async () => ({ ok: true }), openOptionsPage() {} }, tabs: { create() {} },
        i18n: { getUILanguage: () => 'zh-TW' },
      } });
    }, scenario.storage);
    const external = new Set<string>(), errors: string[] = [];
    await context.route(url => url.origin !== origin && url.origin !== ORIGIN, route => {
      const url = new URL(route.request().url());
      const picture = fixtureImage(url);
      if (picture) return route.fulfill({ contentType: 'image/svg+xml', body: picture });
      external.add(url.host); return route.abort();
    });
    await context.addCookies([
      ...(scenario.session ? [{ name: 'urtube_session', value: world.sessions[scenario.session].token, url: origin }] : []),
      ...(scenario.signup ? [{ name: 'urtube_signup', value: world.pendingSignup, url: origin }] : []),
      { name: 'urtube_lang', value: scenario.lang ?? 'zh', url: origin },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(NOW);
    let status = 0;
    page.on('response', response => { if (response.request().isNavigationRequest() && response.request().frame() === page.mainFrame()) status = response.status(); });
    try {
      await page.goto(origin + scenario.path, { waitUntil: 'load' });
      await scenario.act?.(page);
    } catch (error) { errors.push(`capture: ${error instanceof Error ? error.message.split('\n')[0] : error}`); }
    if (status !== (scenario.status ?? 200)) errors.push(`status ${status}`);
    // Pictures are published: replace the operator's contact address.
    await page.evaluate(() => { const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let node = walk.nextNode(); node; node = walk.nextNode()) if (/[\w.]+@skyhong\.tw/.test(node.textContent ?? '')) node.textContent = node.textContent!.replace(/[\w.]+@skyhong\.tw/g, 'contact@example.com'); });
    await page.screenshot({ path: `${out}/${scenario.id}.${view}.fold.png` });
    // Bring lazy pictures in before the full-page capture.
    await page.evaluate(async () => { for (const image of document.images) image.loading = 'eager'; await Promise.all([...document.images].map(image => image.decode().catch(() => {}))); });
    // Phones widen the layout viewport to fit an overflow, so compare with the
    // device width instead of innerWidth.
    const screenWidth = views[view].viewport!.width;
    const size = await page.evaluate(screenWidth => ({ width: innerWidth, height: document.documentElement.scrollHeight, overflow: Math.max(0, document.documentElement.scrollWidth - screenWidth) }), screenWidth);
    // The fixed bar belongs at the end of a full-page picture, not in its
    // middle. (Resizing to the full height exceeds the browser's surface limit.)
    await page.addStyleTag({ content: 'body{position:relative}.site-tabs{position:absolute!important}.skip-link:not(:focus){display:none!important}' });
    await page.screenshot({ path: `${out}/${scenario.id}.${view}.full.png`, fullPage: true });
    manifest.push({ id: scenario.id, area: scenario.area, label: scenario.label, view, path: scenario.path, status, ...size, errors, external: [...external] });
    if (errors.length || size.overflow || external.size) console.log(scenario.id, view, { errors, overflow: size.overflow, external: [...external] });
    await context.close();
}
await Promise.all(Array.from({ length: Number(process.env.UX_WORKERS ?? 1) }, worker));
manifest.sort((a, b) => order.get(`${a.id}.${a.view}`)! - order.get(`${b.id}.${b.view}`)!);
await browser.close();
stop();
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 1));
console.log(`${manifest.length} captures of ${new Set(manifest.map(shot => shot.id)).size} scenarios`);
process.exit(failed.length ? 1 : 0);
