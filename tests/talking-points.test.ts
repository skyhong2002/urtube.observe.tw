import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from 'cheerio';
import { friendshipShares, matchesPage } from '../src/output/matches.js';

test('accepting a request states what friends can and cannot see', () => {
  assert.match(friendshipShares('zh'), /總覽、洞察.*合拍分析.*共同影片.*最近一部觀看的影片.*看不到歷史頁與回顧/);
  assert.match(friendshipShares('en'), /Overview, Insights.*comparison.*shared videos.*most recent watch.*not History or Recap/);
});

test('the closest match is the highest score on the page, even while a request waits', () => {
  const card = (handle: string, score: number, status: 'none' | 'incoming') => ({ handle, displayName: handle, candidateUserId: score, matchPercent: score, topicPercent: score, channelPercent: null, method: 'topics', disclosure: { topics: [] },
    viewerInterests: [], interests: [], sharedInterests: [], targetPublic: true, actionToken: 'x'.repeat(32), relationship: status === 'none' ? { status } : { status, requestToken: 'y'.repeat(32) } });
  const cards = [card('first', 91, 'none'), card('waiting', 93, 'incoming'), card('third', 70, 'none')];
  const markup = matchesPage({ handle: 'me', displayName: 'Me' } as never, '/me', { kind: 'ready', batch: { cards, page: 1, hasPrevious: false, hasNext: false } } as never, 'en');
  assert.match(markup, /data-closest[^>]*data-compatibility="93"/);
  assert.equal((markup.match(/data-closest /g) ?? []).length, 1);
});

const person = (handle: string, score: number | null, options: { status?: 'none' | 'incoming'; provisional?: boolean } = {}) => ({ handle, displayName: handle, candidateUserId: handle.length, matchPercent: 0, topicPercent: null, channelPercent: null, method: 'topics', disclosure: { topics: [] },
  viewerInterests: [], interests: [], sharedInterests: [], targetPublic: true, actionToken: 'x'.repeat(32), relationship: options.status === 'incoming' ? { status: 'incoming', requestToken: 'y'.repeat(32) } : { status: 'none' },
  topicMatch: { score, provisional: options.provisional ?? false, reasons: [], detailsVisible: false } });
const closestIn = (cards: unknown[]) => load(matchesPage({ handle: 'me', displayName: 'Me' } as never, '/me', { kind: 'ready', batch: { cards, page: 1, hasPrevious: false, hasNext: false } } as never, 'en'))('[data-closest] h2').text();

test('only a finished score above zero can be called the closest match', () => {
  assert.equal(closestIn([person('waiting', null, { status: 'incoming', provisional: true })]), '', 'a request without a score');
  assert.equal(closestIn([person('steady', 0.64), person('guess', 0.81, { status: 'incoming', provisional: true })]), 'steady', 'finished before provisional');
  assert.equal(closestIn([person('nobody', 0)]), '', 'zero is not a match');
});
