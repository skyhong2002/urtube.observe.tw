// Joins captures into contact sheets: npx tsx tests/ux/sheet.ts <captures> <output> <fold|full> <columns> <cell width> [area ...]
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [captures, out, kind, columns, cell, ...areas] = process.argv.slice(2);
if (!captures || !out || !kind || !columns || !cell) throw new Error('usage: sheet.ts <captures> <output> <fold|full> <columns> <cell width> [area ...]');
interface Shot { id: string; area: string; label: string; view: string }
const shots = (JSON.parse(readFileSync(`${captures}/manifest.json`, 'utf8')) as Shot[]).filter(shot => !areas.length || areas.includes(shot.area));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.UX_CHROMIUM || undefined });
const groups = new Map<string, Shot[]>();
for (const shot of shots) groups.set(`${shot.area}.${shot.view}`, [...groups.get(`${shot.area}.${shot.view}`) ?? [], shot]);
for (const [name, group] of groups) {
  const page = await browser.newPage({ viewport: { width: Number(columns) * (Number(cell) + 16) + 16, height: 800 } });
  const images = group.map(shot => `<figure><figcaption>${shot.id} · ${shot.label}</figcaption><img src="data:image/png;base64,${readFileSync(`${captures}/${shot.id}.${shot.view}.${kind}.png`).toString('base64')}"></figure>`).join('');
  await page.setContent(`<style>body{margin:16px;background:#777;display:grid;grid-template-columns:repeat(${columns},${cell}px);gap:16px;align-items:start;font:13px sans-serif}figure{margin:0}figcaption{background:#fff;padding:4px 6px}img{width:100%;display:block}</style>${images}`);
  await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
  await page.screenshot({ path: `${out}/${name}.${kind}.png`, fullPage: true });
  await page.close();
}
await browser.close();
