import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from 'cheerio';
import { renderEvolution } from '../src/output/evolution.js';
import { type Lang, messages } from '../src/output/i18n.js';
import { analyzeEvolution } from '../src/youtube/evolution-analysis.js';
import type { EvolutionModel, EvolutionMonth } from '../src/youtube/evolution-types.js';

function model(...shares: number[]): EvolutionModel {
  const months: EvolutionMonth[] = shares.map((share, index) => ({
    month: new Date(Date.UTC(2023, 10 + index)).toISOString().slice(0, 7),
    partialPeriod: false, activeDays: 18, watchEvents: 100, classifiableWatchEvents: 100,
    processedWatchEvents: 100, classifiedWatchEvents: 100, unknownWatchEvents: 0,
    classificationCoverage: 1, processedCoverage: 1, unknownShare: 0,
    classifiedWatchSeconds: 10_000,
    topics: [{
      slug: 'music', name: 'Music', activeDays: share ? 3 : 0, distinctVideos: share ? 2 : 0, concentration: 0.5,
      watches: share, estimatedWatchSeconds: share * 100, share: share / 100, movingAverageShare: 0.15,
    }],
  }));
  const events = analyzeEvolution(months).reverse().map(event => ({
    ...event,
    sources: {
      channels: [{ channelId: 'UCsynthetic', channelTitle: 'A & B', watches: 3, estimatedWatchSeconds: 360 }],
      videos: [{ videoId: 'demo-video1', title: 'Song', channelTitle: 'A & B', watches: 3, estimatedWatchSeconds: 360 }],
    },
  }));
  return {
    months, events, range: 'all', topic: '', page: 1, totalPages: 1, totalEvents: events.length, truncated: false,
    path: '/example/insights/evolution', insightsPath: '/example/insights',
  };
}

function page(data: EvolutionModel, lang: Lang = 'zh') {
  return load(renderEvolution(data, messages(lang), lang));
}

test('interest history shows the chronological evidence, qualification rules and estimated time in both languages', () => {
  const data = model(5, 10, 15, 40, 5, 0, 0, 10);
  const $ = page(data);
  assert.equal($('h1').text(), '興趣演化史');
  assert.equal($('details[data-evolution-event] > summary').length, 5);
  assert.match($('.ev-overview').text(), /音樂 · 連續 5 個月/);
  assert.match($('.ev-overview').text(), /2023年11月 – 2024年3月/);
  assert.match($('.ev-overview').text(), /依實測秒數、播放進度與影片長度估算/);
  assert.match($('[data-evolution-event=first]').text(), /實際開始觀看的時間可能更早/);
  assert.match($('[data-evolution-event=rise] summary').text(), /11月 5% → 12月 10% → 1月 15%/);
  const peak = $('[data-evolution-event=peak]');
  assert.match(peak.find('summary').text(), /1月 15% → 2月 40% → 3月 5%/);
  assert.equal(peak.find('.ev-month').length, 3);
  assert.match(peak.text(), /平滑占比 15.0%/);
  assert.match($('[data-evolution-event=quiet] .ev-sources').text(), /沉寂前的代表 · 2024年3月/);
  assert.match($('[data-evolution-event=return] .ev-sources').text(), /當期代表 · 2024年6月/);
  const en = page(data, 'en');
  assert.match(en('h1').text(), /Interest history/);
  assert.match(en('.ev-overview').text(), /Music · 5 months in a row/);
  assert.match(en('[data-evolution-event=quiet]').text(), /95%/);
  assert.match(en('[data-evolution-event=peak]').text(), /15 percentage points/);
  assert.match(en('[data-evolution-event=return]').text(), /Comeback/);
  assert.doesNotMatch(en('.ev').text(), /[\u4e00-\u9fff]/);
});

test('range, topic and language survive paging while changing filters restarts at page one', () => {
  const data = model(12, 14, 15);
  Object.assign(data, { page: 2, totalPages: 3, totalEvents: 27, range: '365d', topic: 'music', truncated: true });
  const $ = page(data, 'en');
  assert.equal($('form').attr('action'), data.path);
  assert.equal($('form').attr('method'), 'get');
  assert.equal($('input[name=lang]').val(), 'en');
  assert.equal($('select[name=range]').val(), '365d');
  assert.equal($('select[name=topic]').val(), 'music');
  assert.equal($('form [name=page]').length, 0);
  assert.equal($('.ev-top a').attr('href'), '/example/insights?range=365d&lang=en');
  assert.match($('.ev-alert').text(), /300 months/);
  for (const [rel, target] of [['prev', '1'], ['next', '3']]) {
    const url = new URL($(`a[rel=${rel}]`).attr('href')!, 'https://example.test');
    assert.equal(url.pathname, data.path);
    assert.deepEqual(Object.fromEntries(url.searchParams), { range: '365d', lang: 'en', page: target, topic: 'music' });
  }
});

test('the detail view excludes data gaps from streaks and distinguishes missing, zero and unclassified months', () => {
  const data = model(10, 10, 0, 10, 10, 10, 10, 0);
  data.topic = 'music';
  Object.assign(data.months[2], { watchEvents: 0, classifiedWatchEvents: 0, classifiedWatchSeconds: 0, classifiableWatchEvents: 0 });
  data.months[5].topics[0].distinctVideos = 1;
  data.months[6].partialPeriod = true;
  Object.assign(data.months[7], { classificationCoverage: 0, classifiedWatchEvents: 0, classifiedWatchSeconds: 0 });
  const $ = page(data);
  assert.match($('.ev-overview h2').text(), /連續 2 個月/);
  const rows = $('.ev-overview .ev-month');
  assert.match(rows.eq(2).text(), /無觀看紀錄/);
  assert.doesNotMatch(rows.eq(2).text(), /0\.0%|0 次觀看/);
  assert.match(rows.eq(6).text(), new RegExp(messages('zh').topicTrendPartial));
  assert.match(rows.eq(7).text(), /暫定/);
  assert.match(rows.eq(7).text(), /原始占比 —/);
  const quiet = page(model(10, 0, 0));
  assert.match(quiet('[data-evolution-event=quiet] summary').text(), /11月 10% → 12月 0% → 1月 0%/);
});

test('empty ranges, classification delays and filtered-out topics offer distinct guidance', () => {
  assert.match(page(model(), 'en')('#evolution-timeline').text(), /No watch records in this date range/);
  const data = model(0);
  assert.match(page(data, 'en')('#evolution-timeline').text(), /No topics identified/);
  data.topic = 'music';
  assert.match(page(data, 'en')('#evolution-timeline').text(), /No confirmed watches of this topic/);
});

test('source links use fixed hosts and suppress referrers, with archive text escaped and unsafe IDs inert', () => {
  const data = model(12);
  const { channels, videos } = data.events[0].sources;
  videos.push({ ...videos[0], videoId: 'bad" onclick="alert(1)', title: '<script>alert(1)</script>' });
  channels.push({ ...channels[0], channelId: 'https://other.invalid', channelTitle: '<img src=x>' });
  const $ = page(data);
  const links = $('.ev-sources a');
  assert.equal(links.length, 2);
  assert.equal(links.eq(0).attr('href'), 'https://www.youtube.com/channel/UCsynthetic');
  assert.equal(links.eq(1).attr('href'), 'https://www.youtube.com/watch?v=demo-video1');
  for (const link of links) {
    assert.equal($(link).attr('referrerpolicy'), 'no-referrer');
    assert.equal($(link).attr('rel'), 'noopener noreferrer');
  }
  assert.equal($('script,img,[onclick]').length, 0);
  assert.match($('.ev-sources').text(), /<script>alert\(1\)<\/script>/);
  assert.match($('.ev-sources').text(), /A & B/);
});

test('filtering a topic surfaces its earliest month across pages and the full gap before each comeback', () => {
  const data = model(0, 10, 0, 0, 0, 0, 15);
  data.topic = 'music';
  data.totalPages = 3;
  const $ = page(data);
  assert.match($('.ev-first').text(), /所選期間最早紀錄 · 2023年12月/);
  assert.equal($('.ev-first a').attr('href'), '/example/insights/evolution?range=all&lang=zh&page=3&topic=music#evolution-first');
  assert.match($('[data-evolution-event=return]').text(), /上次出現在 2023年12月，之後連續 4 個月/);
  data.page = 3;
  const en = page(data, 'en');
  assert.equal(en('.ev-first a').length, 0);
  assert.equal(en('#evolution-first').attr('data-evolution-event'), 'first');
  assert.match(en('[data-evolution-event=return]').text(), /Last seen in Dec 2023, followed by 4 consecutive months/);
});

test('classification without an estimate keeps the observation but leaves raw share unknown', () => {
  const data = model(0);
  Object.assign(data.months[0], { classifiedWatchSeconds: 0 });
  Object.assign(data.months[0].topics[0], { watches: 1, distinctVideos: 1, activeDays: 1 });
  data.events = analyzeEvolution(data.months).map(event => ({ ...event, sources: { channels: [], videos: [] } }));
  const $ = page(data, 'en');
  const details = $('[data-evolution-event=first]');
  assert.match(details.text(), /No watch-time estimate available/);
  assert.match(details.text(), /Raw share —/);
  assert.match(details.text(), /1 video · 1 watch · —/);
});

test('quiet months describe confirmed classifications even when some watches are unknown', () => {
  const data = model(20, 0, 0, 20);
  Object.assign(data.months[1], { classifiedWatchEvents: 96, unknownWatchEvents: 4, classificationCoverage: .96 });
  const zh = page(data);
  const en = page(data, 'en');
  for (const kind of ['quiet', 'return']) {
    assert.match(zh(`[data-evolution-event=${kind}]`).text(), /沒有已確認屬於這個主題的觀看紀錄/);
    assert.match(en(`[data-evolution-event=${kind}]`).text(), /no confirmed watches of this topic/);
  }
});
