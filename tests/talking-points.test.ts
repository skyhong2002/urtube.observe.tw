import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { friendshipShares, matchesPage } from '../src/output/matches.js';

// "Mori watches more" once came from shares of each person's own total and
// contradicted the hours listed under it.
test('talking points compare hours, and nothing is recommended from channels both already watch', () => {
  const source = readFileSync(new URL('../src/output/matches.ts', import.meta.url), 'utf8');
  assert.match(source, /const gap = \(item: CommonChannel\) => item\.seconds\.value\.b - item\.seconds\.value\.a;/);
  assert.doesNotMatch(source, /可以推薦給|Recommend to/);
});

test('accepting a request states what friends can and cannot see', () => {
  assert.match(friendshipShares('zh'), /總覽與洞察.*看不到歷史與回顧/);
  assert.match(friendshipShares('en'), /Overview and Insights.*not History or Recap/);
});

test('the closest match is the highest score on the page, even while a request waits', () => {
  const card = (handle: string, score: number, status: 'none' | 'incoming') => ({ handle, displayName: handle, candidateUserId: score, matchPercent: score, topicPercent: score, channelPercent: null, method: 'topics', disclosure: { topics: [] },
    viewerInterests: [], interests: [], sharedInterests: [], targetPublic: true, actionToken: 'x'.repeat(32), relationship: status === 'none' ? { status } : { status, requestToken: 'y'.repeat(32) } });
  const cards = [card('first', 91, 'none'), card('waiting', 93, 'incoming'), card('third', 70, 'none')];
  const markup = matchesPage({ handle: 'me', displayName: 'Me' } as never, '/me', { kind: 'ready', batch: { cards, page: 1, hasPrevious: false, hasNext: false } } as never, 'en');
  assert.match(markup, /data-closest[^>]*data-compatibility="93"/);
  assert.equal((markup.match(/data-closest /g) ?? []).length, 1);
});
