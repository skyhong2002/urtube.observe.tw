import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Repository } from '../src/data/database.js';
import type { YoutubeVideoMetadata, YoutubeWatchInput } from '../src/youtube/types.js';

const now = new Date('2026-07-12T08:00:00.000Z');

function metadata(videoId: string, channel = videoId): YoutubeVideoMetadata {
  return {
    videoId, title: 'Synthetic ' + videoId, channelId: 'channel-' + channel, channelTitle: 'Channel ' + channel,
    description: '', tags: [], thumbnailUrl: '', durationSeconds: 1_800,
    publishedAt: null, categoryId: null, availability: 'available', metadataHash: 'hash-' + videoId,
  };
}

function watch(videoId: string, watchedAt: string, seconds: number | null = 300): YoutubeWatchInput {
  return {
    eventId: videoId + watchedAt, videoId, title: videoId, url: 'https://www.youtube.com/watch?v=' + videoId,
    channelId: null, channelTitle: null, channelUrl: null, watchedAt,
    actualWatchedSeconds: seconds, activityType: 'video', precision: 'exact',
  };
}

function ingest(repo: Repository, archiveHash: string, watches: YoutubeWatchInput[]) {
  repo.ingestYoutubeArchive({ source: 'takeout', archiveHash, watches, searches: [] });
}

function classify(repo: Repository, assignments: Record<string, string>, version = 1) {
  const topics = repo.replaceYoutubeTaxonomy([...new Set(Object.values(assignments))].map(slug =>
    ({ slug, name: slug.toUpperCase(), description: '', version })));
  for (const [videoId, slug] of Object.entries(assignments)) {
    repo.saveYoutubeVideoTopics(videoId, [
      { topicId: topics.find(topic => topic.slug === slug)!.id, rank: 1, confidence: 1 },
    ], 'fixture', 'fixture', 'hash-' + videoId);
  }
}

const a = 'SYNTH000001', b = 'SYNTH000002', c = 'SYNTH000003', d = 'SYNTH000004', e = 'SYNTH000005';

test('Taipei calendar boundaries, missing months, replay totals and decay use the personal archive', (t) => {
  const repo = new Repository(':memory:');
  t.after(() => repo.close());
  ingest(repo, 'dates', [
    watch(a, '2025-12-31T15:59:59.999Z', 100),
    watch(b, '2025-12-31T16:00:00.000Z', 300),
    watch(a, '2026-07-08T06:00:00.000Z', 60),
    watch(a, '2026-07-09T06:00:00.000Z', 120),
    watch(a, '2026-07-09T10:00:00.000Z', 60),
    watch(a, now.toISOString(), 300),
    { ...watch(a, '2026-07-09T12:00:00.000Z'), activityType: 'post' },
  ]);
  repo.upsertYoutubeVideoMetadata([metadata(a), metadata(b)]);
  classify(repo, { [a]: 'music', [b]: 'gaming' });
  const { months, events } = repo.youtubeEvolution('all', now);
  assert.equal(months.length, 8);
  assert.deepEqual(months.map(m => m.watchEvents), [1, 1, 0, 0, 0, 0, 0, 3]);
  assert.equal(months[0].periodStart, '2025-12-31');
  assert.equal(months[1].periodEnd, '2026-01-31');
  assert.equal(months[0].partialPeriod, true);
  assert.equal(months[1].partialPeriod, false);
  assert.equal(months.at(-1)?.partialPeriod, true);
  const expected = 100 * 0.5 ** (1 / 90);
  const january = months[1].topics.find(topic => topic.slug === 'music')!;
  assert.equal(january.share, 0);
  assert.ok(Math.abs(january.movingAverageShare - expected / (expected + 300)) < 1e-12);
  assert.equal(months[2].classifiedWatchSeconds, 0);
  assert.equal(months[2].activeDays, 0);
  assert.deepEqual(events.map(event => [event.kind, event.month]), [['first', '2026-01'], ['first', '2025-12']]);
  const inactive = repo.youtubeEvolution('7d', now, 'gaming');
  assert.equal(inactive.topic, 'gaming');
  assert.deepEqual(inactive.events, []);
  const week = repo.youtubeEvolution('7d', now, 'music');
  assert.equal(week.months[0].periodStart, '2026-07-05');
  const music = week.months[0].topics.find(topic => topic.slug === 'music')!;
  assert.deepEqual([music.watches, music.distinctVideos, music.activeDays, music.estimatedWatchSeconds], [3, 1, 2, 240]);
  assert.equal(music.share, 1);
  assert.equal(music.movingAverageShare, months.at(-1)!.topics.find(topic => topic.slug === 'music')!.movingAverageShare);
  assert.deepEqual(week.events[0].sources.videos, [{
    videoId: a, title: 'Synthetic ' + a, channelTitle: 'Channel ' + a, watches: 3, estimatedWatchSeconds: 240,
  }]);
});

test('active taxonomy, pending/unknown decisions, absent IDs and metadata changes never reuse retired evidence', (t) => {
  const repo = new Repository(':memory:');
  t.after(() => repo.close());
  ingest(repo, 'classification', [
    ...[a, b, c].map((id, i) => watch(id, '2026-05-0' + (i + 1) + 'T06:00:00.000Z')),
    { ...watch(d, '2026-05-04T06:00:00.000Z'), videoId: null },
  ]);
  repo.upsertYoutubeVideoMetadata([metadata(a), metadata(b), metadata(c)]);
  classify(repo, { [a]: 'old', [b]: 'old', [c]: 'old' });
  assert.equal(repo.youtubeEvolution('all', now).events[0].slug, 'old');
  classify(repo, { [a]: 'music', [b]: 'unknown' }, 2);
  const fresh = repo.youtubeEvolution('all', now, 'old');
  assert.equal(fresh.topic, '');
  assert.deepEqual(fresh.events.map(event => event.slug), ['music']);
  const month = fresh.months[0];
  assert.deepEqual([month.watchEvents, month.classifiableWatchEvents, month.processedWatchEvents,
    month.classifiedWatchEvents, month.unknownWatchEvents], [4, 3, 2, 1, 1]);
  assert.equal(month.classificationCoverage, 1 / 3);
  assert.equal(month.processedCoverage, 2 / 3);
  assert.equal(month.unknownShare, 0.5);
  repo.upsertYoutubeVideoMetadata([{ ...metadata(a), metadataHash: 'changed' }]);
  const pending = repo.youtubeEvolution('all', now);
  assert.deepEqual(pending.events, []);
  assert.equal(pending.months[0].classifiedWatchSeconds, 0);
});

test('read-only snapshots reflect older imports and exact replacements with unchanged counts and measured totals', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'urtube-evolution-'));
  const path = join(directory, 'synthetic.sqlite');
  const writer = new Repository(path);
  const reader = new Repository(path, { readOnly: true });
  t.after(() => { reader.close(); writer.close(); rmSync(directory, { recursive: true, force: true }); });
  ingest(writer, 'recent', [watch(a, '2026-04-09T06:00:00.000Z')]);
  writer.upsertYoutubeVideoMetadata([metadata(a)]);
  classify(writer, { [a]: 'music' });
  assert.equal(reader.youtubeEvolution('all', now).events[0].month, '2026-04');
  ingest(writer, 'backfill', [{ ...watch(a, '2017-01-06T04:00:00.000Z', null), precision: 'day' }]);
  const first = reader.youtubeEvolution('all', now).events[0];
  assert.equal(first.month, '2017-01');
  assert.equal(first.sources.videos[0].estimatedWatchSeconds, 600);
  ingest(writer, 'exact', [watch(a, '2017-01-06T06:00:00.000Z', 0)]);
  reader.youtubeTopicTrend('all', now);
  const updated = reader.youtubeEvolution('all', now).events[0];
  assert.equal(updated.sources.videos[0].watches, 1);
  assert.equal(updated.sources.videos[0].estimatedWatchSeconds, 0);
});

test('representative channels and videos aggregate independently and only for the selected event', (t) => {
  const repo = new Repository(':memory:');
  t.after(() => repo.close());
  ingest(repo, 'sources', [
    ...[a, b, c, d, e].map((id, i) => watch(id, '2026-03-0' + (i + 1) + 'T01:00:00.000Z', [100, 180, 230, 20, 30][i])),
    watch(a, '2026-03-02T05:00:00.000Z', 90), watch(d, '2026-04-01T06:00:00.000Z', 1000),
  ]);
  repo.upsertYoutubeVideoMetadata([metadata(a, 'duo'), metadata(b, 'duo'), metadata(c), metadata(d), metadata(e)]);
  classify(repo, { [a]: 'music', [b]: 'music', [c]: 'music', [d]: 'music', [e]: 'music' });
  const { channels, videos } = repo.youtubeEvolution('all', now).events[0].sources;
  assert.deepEqual(videos.map(video => [video.videoId, video.watches, video.estimatedWatchSeconds]),
    [[c, 1, 230], [a, 2, 190], [b, 1, 180]]);
  assert.deepEqual(channels.map(channel => [channel.channelId, channel.watches, channel.estimatedWatchSeconds]),
    [['channel-duo', 3, 370], ['channel-' + c, 1, 230], ['channel-' + e, 1, 30]]);
});

test('interrupted scans break comparisons only at the known cutoff until a complete scan', (t) => {
  const repo = new Repository(':memory:');
  t.after(() => repo.close());
  const watches = [watch(c, '2025-12-16T04:00:00.000Z')];
  for (const month of [1, 2, 3, 4]) {
    for (let i = 0; i < 12; i++) {
      const videoId = (month === 1 || month === 4) && i < 4 ? [a, b][i % 2] : c;
      watches.push(watch(videoId, new Date(Date.UTC(2026, month - 1, i + 1, 4)).toISOString()));
    }
  }
  ingest(repo, 'interrupted', watches);
  repo.upsertYoutubeVideoMetadata([metadata(a), metadata(b), metadata(c)]);
  classify(repo, { [a]: 'music', [b]: 'music', [c]: 'gaming' });
  const events = () => repo.youtubeEvolution('all', now, 'music').events;
  assert.deepEqual(events().map(item => item.kind), ['return', 'quiet', 'first']);
  assert.equal(events()[1].sources.videos.length, 2);
  const scan = {
    scanId: 'interrupted', observedAt: '2026-05-02T12:00:00Z', complete: true, items: [],
    summary: { mode: 'full' as const, videos: 12, passes: 1, endReason: 'time-limit' as const,
      oldestWatchedAt: '2026-02-14T12:00:00Z', newestWatchedAt: '2026-04-10T12:00:00Z', error: null, landedUrl: null },
  };
  repo.ingestYoutubeProgress(scan);
  assert.deepEqual(repo.youtubeEvolution('all', now).months.filter(m => m.partialPeriod).map(m => m.month),
    ['2025-12', '2026-02', '2026-07']);
  assert.deepEqual(events().map(item => item.kind), ['first']);
  repo.ingestYoutubeProgress({ ...scan, scanId: 'complete', observedAt: '2026-05-03T12:00:00Z',
    summary: { ...scan.summary, oldestWatchedAt: '2025-12-16T04:00:00Z', endReason: 'history-start' } });
  assert.deepEqual(events().map(item => item.kind), ['return', 'quiet', 'first']);
});

test('month limit, pagination and invalid filters stay bounded with legacy topic definitions', (t) => {
  const repo = new Repository(':memory:');
  t.after(() => repo.close());
  assert.equal(repo.youtubeEvolution('all', now).totalPages, 1);
  const ids = Array.from({ length: 14 }, (_, i) => 'SYNTH' + String(i).padStart(6, '0'));
  ingest(repo, 'pages', [watch(a, '1998-01-01T01:00:00.000Z'),
    ...ids.map(id => watch(id, '2026-01-01T00:00:00.000Z'))]);
  repo.upsertYoutubeVideoMetadata(ids.map(id => metadata(id)));
  classify(repo, Object.fromEntries(ids.map(id => [id, 'topic-' + id])));
  const first = repo.youtubeEvolution('all', now, "x' OR 1=1", -5);
  assert.equal(first.truncated, true);
  assert.equal(first.months.length, 300);
  assert.equal(first.topic, '');
  assert.equal(first.page, 1);
  assert.equal(first.totalPages, 2);
  assert.equal(first.totalEvents, 14);
  assert.equal(first.events.length, 12);
  const last = repo.youtubeEvolution('all', now, '', 999);
  assert.equal(last.page, 2);
  assert.equal(last.events.length, 2);
  assert.equal(new Set([...first.events, ...last.events].map(item => item.slug)).size, 14);
  assert.equal(repo.youtubeEvolution('all', now, 'topic-' + a, 999).events.length, 1);
});

test('permanently unavailable videos remain in activity coverage while pending metadata blocks comparisons', (t) => {
  const repo = new Repository(':memory:');
  t.after(() => repo.close());
  const watches = [watch(c, '2025-12-31T03:00:00.000Z')];
  for (const month of [1, 2, 3]) {
    for (let i = 0; i < 12; i++) {
      const videoId = month === 2 && i < 6 ? [a, b][i % 2] : c;
      watches.push(watch(videoId, new Date(Date.UTC(2026, month - 1, i + 1, 4)).toISOString()));
    }
  }
  watches.push(watch(d, '2026-02-20T01:00:00.000Z'));
  ingest(repo, 'unavailable', watches);
  repo.upsertYoutubeVideoMetadata([metadata(a), metadata(b), metadata(c)]);
  classify(repo, { [a]: 'music', [b]: 'music', [c]: 'gaming' });
  const music = () => repo.youtubeEvolution('all', now, 'music');
  const pending = music();
  assert.equal(pending.months[2].classifiableWatchEvents, 13);
  assert.equal(pending.months[2].processedWatchEvents, 12);
  assert.deepEqual(pending.events.map(item => item.kind), ['first']);
  repo.upsertYoutubeVideoMetadata([{ ...metadata(d), availability: 'unavailable' }]);
  const settled = music();
  assert.equal(settled.months[2].watchEvents, 13);
  assert.equal(settled.months[2].classifiableWatchEvents, 12);
  assert.equal(settled.months[2].processedWatchEvents, 12);
  assert.deepEqual(settled.events.map(item => item.kind), ['peak', 'first']);
  ingest(repo, 'insufficient', [21, 22, 23].map(day => watch(d, '2026-02-' + day + 'T01:00:00.000Z')));
  assert.deepEqual(music().events.map(item => item.kind), ['first']);
});

for (const concentrated of ['day', 'video'] as const) {
  test(`a binge concentrated in one ${concentrated} plus incidental watches cannot establish a peak`, t => {
    const repo = new Repository(':memory:');
    t.after(() => repo.close());
    const watches = [watch(c, '2025-12-31T03:00:00.000Z')];
    for (const month of [1, 2, 3]) {
      for (let day = 1; day <= 12; day++) {
        watches.push(watch(c, new Date(Date.UTC(2026, month - 1, day, 4)).toISOString()));
      }
    }
    for (let i = 0; i < 10; i++) {
      const day = concentrated === 'day' ? 1 : 1 + i;
      watches.push(watch(concentrated === 'video' ? a : i % 2 ? a : b,
        new Date(Date.UTC(2026, 1, day, 5, i * 5)).toISOString()));
    }
    watches.push(watch(b, '2026-02-20T01:00:00.000Z', 45));
    ingest(repo, 'binge', watches);
    repo.upsertYoutubeVideoMetadata([metadata(a), metadata(b), metadata(c)]);
    classify(repo, { [a]: 'music', [b]: 'music', [c]: 'gaming' });
    const data = repo.youtubeEvolution('all', now, 'music');
    assert.deepEqual(data.events.map(event => event.kind), ['first']);
  });
}
