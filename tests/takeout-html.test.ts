import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { parseYoutubeArchive } from '../src/youtube/takeout.js';

const parse = (html: string) => parseYoutubeArchive(zipSync({ 'Takeout/history/watch-history.html': strToU8(html) }), 's'.repeat(32)).watches;
const card = (title: string, more = '', cellClass = 'content-cell') => `<div class="mdl-grid outer-cell"><div class="${cellClass}">Watched&nbsp;<a href="https://www.youtube.com/watch?v=AAAAAAAAAAA&amp;t=3">${title}</a><br>${more}Sep 4, 2026, 9:45:27 PM CST<br>YouTube watch history</div></div>`;
const channel = '<a href="https://www.youtube.com/@name">Channel</a><br>';

test('an uploaded activity page nested deeper than the call stack is still read', () => {
  const depth = 20_000;
  const [watch] = parse(card(`${'<i>'.repeat(depth)}Deep title${'</i>'.repeat(depth)}`, channel));
  assert.equal(watch?.title, 'Deep title');
  assert.equal(watch?.channelUrl, 'https://www.youtube.com/@name');
});

test('activity pages keep browser parsing rules for markup, entities and unclosed tags', () => {
  const [watch] = parse(card('<b>Bold</b> &amp;\n  <span>\u{1F600} &lt;tag&gt;</span><!-- note -->', channel));
  assert.equal(watch?.title, 'Bold & \u{1F600} <tag>');
  assert.equal(watch?.videoId, 'AAAAAAAAAAA');
  assert.equal(watch?.channelTitle, 'Channel');
  // The class is one word among others, and is case-sensitive.
  assert.equal(parse(card('Extra', '', 'mdl-cell\n content-cell wide')).length, 1);
  assert.throws(() => parse(card('Other', '', 'CONTENT-CELL')), /no recognized activity records/);
  assert.throws(() => parse(card('Other', '', 'my-content-cell')), /no recognized activity records/);
  // Links inside a template are not part of the page.
  assert.equal(parse(card('Inert', `<template>${channel}</template>`))[0]?.channelUrl, null);
  assert.equal(parse(`${card('First').replace('</div></div>', '')}${card('Second')}`).length, 2);
});

test('code that ships only imports packages that are installed in production', () => {
  const { dependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
  const allowed = new Set([...Object.keys(dependencies), ...builtinModules]);
  const root = new URL('../src/', import.meta.url);
  const missing = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts')).flatMap((file) =>
    [...readFileSync(new URL(file, root), 'utf8').matchAll(/^(?:import|export)\s[^;]*?from '([^'.][^']*)'|^import '([^'.][^']*)'|\bimport\('([^'.][^']*)'\)/gm)]
      .map((match) => match[1] ?? match[2] ?? match[3]!).filter((name) => !name.startsWith('node:'))
      .map((name) => name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/')).filter((name) => !allowed.has(name)).map((name) => `${file}: ${name}`));
  assert.deepEqual(missing, []);
});
