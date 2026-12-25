// Lays full-page captures out as readable boards, cutting tall pages into
// columns: npx tsx tests/ux/boards.ts <captures> <output> [area ...]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [captures, out, ...areas] = process.argv.slice(2);
if (!captures || !out) throw new Error('usage: boards.ts <captures> <output> [area ...]');
interface Shot { id: string; area: string; label: string; view: string; path: string; status: number; width: number; height: number }
const shots = (JSON.parse(readFileSync(`${captures}/manifest.json`, 'utf8')) as Shot[]).filter(shot => !areas.length || areas.includes(shot.area));
mkdirSync(out, { recursive: true });
const COLUMN = 1900, CAPTION = 30;
const layout: Record<string, { width: number; columns: number }> = { desktop: { width: 960, columns: 2 }, mobile: { width: 390, columns: 5 }, popup: { width: 366, columns: 5 } };
interface Piece { shot: Shot; offset: number; height: number; part: string }
const index: { board: string; shots: string[] }[] = [];
const browser = await chromium.launch({ executablePath: process.env.UX_CHROMIUM || undefined });
for (const key of [...new Set(shots.map(shot => `${shot.area}.${shot.view}`))]) {
  const [, view] = key.split('.') as [string, string];
  const { width, columns } = layout[view]!;
  const groups: Piece[][] = [[]];
  let used = 0;
  for (const shot of shots.filter(shot => `${shot.area}.${shot.view}` === key)) {
    const total = Math.round(shot.height * width / shot.width);
    if (used && used + CAPTION + total > COLUMN) { groups.push([]); used = 0; }
    const parts = Math.ceil(total / (COLUMN - CAPTION));
    for (let part = 0; part < parts; part++) {
      if (part) { groups.push([]); used = 0; }
      const offset = part * (COLUMN - CAPTION), height = Math.min(COLUMN - CAPTION, total - offset);
      groups.at(-1)!.push({ shot, offset, height, part: parts > 1 ? ` (${part + 1}/${parts})` : '' });
      used += height + CAPTION;
    }
  }
  for (let board = 0; board * columns < groups.length; board++) {
    const slice = groups.slice(board * columns, (board + 1) * columns);
    const page = await browser.newPage({ viewport: { width: slice.length * (width + 12) + 12, height: COLUMN + 24 } });
    const used = new Set(slice.flat().map(piece => piece.shot));
    const sources = [...used].map(shot => `.i-${shot.id}{background-image:url(data:image/png;base64,${readFileSync(`${captures}/${shot.id}.${shot.view}.full.png`).toString('base64')})}`).join('');
    await page.setContent(`<style>body{margin:12px;background:#6d6d6d;display:flex;gap:12px;align-items:flex-start;font:600 13px/24px sans-serif}div>p{background:#fff;color:#111;height:24px;margin:0 0 0;overflow:hidden;padding:0 6px;white-space:nowrap}div>i{display:block;background-size:${width}px auto;margin-bottom:6px}${sources}</style>${slice.map(column => `<div style="width:${width}px">${column.map(piece => `<p>${piece.shot.id} · ${piece.shot.label}${piece.part}</p><i class="i-${piece.shot.id}" style="height:${piece.height}px;background-position:0 -${piece.offset}px"></i>`).join('')}</div>`).join('')}`, { waitUntil: 'load' });
    const name = `${key}.${String(board + 1).padStart(2, '0')}`;
    await page.screenshot({ path: `${out}/${name}.png` });
    index.push({ board: `${name}.png`, shots: [...used].map(shot => shot.id) });
    await page.close();
  }
}
await browser.close();
writeFileSync(`${out}/boards.json`, JSON.stringify(index, null, 1));
console.log(`${index.length} boards`);
