import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from 'cheerio';
import { comparisonStyles } from '../src/output/matches.js';
import { UserRegistry } from '../src/users.js';
import { createApp } from './browser-app.js';

// Through the route: the page once had this chapter while the request never
// loaded the topic trend it is written from.
test('the recap page names the topic that grew and the one that faded', async t => {
  const registry = new UserRegistry(':memory:');
  t.after(() => registry.close());
  const owner = registry.createUser('recap-owner', 'Synthetic owner');
  const repository = registry.repositoryFor(owner);
  const day = 86400_000;
  const videos = Array.from({ length: 80 }, (_, index) => ({
    videoId: 'RCP' + String(index).padStart(8, '0'), channelId: 'UC' + 'r'.repeat(22), title: `Synthetic ${index}`,
    channelTitle: 'Synthetic channel', description: '', tags: [], thumbnailUrl: '', durationSeconds: 600,
    publishedAt: null, categoryId: null, availability: 'available' as const, metadataHash: `recap-${index}`,
  }));
  repository.ingestYoutubeArchive({ source: 'takeout', archiveHash: 'recap-synthetic', searches: [], watches: videos.map((video, index) => ({
    eventId: `recap-${index}`, videoId: video.videoId, title: video.title, channelId: video.channelId, channelTitle: video.channelTitle, channelUrl: null,
    url: `https://www.youtube.com/watch?v=${video.videoId}`, activityType: 'video' as const,
    watchedAt: new Date(Date.now() - (80 - index) * day).toISOString(), actualWatchedSeconds: 600,
  })) });
  repository.upsertYoutubeVideoMetadata(videos);
  const [music, learning] = repository.replaceYoutubeTaxonomy(['music', 'learning'].map(slug => ({ version: 1, slug, name: slug, description: 'Synthetic' })));
  videos.forEach((video, index) => repository.saveYoutubeVideoTopics(video.videoId, [{ topicId: (index < 40 ? music! : learning!).id, rank: 1, confidence: 1 }], 'test', 'test', video.metadataHash));
  const app = createApp(registry, { loadTagLists: async () => { throw new Error('offline synthetic fixture'); } });
  const headers = { cookie: `urtube_session=${registry.createSession(owner)}` };
  const page = load(await (await app.request('/recap-owner/recap?range=90d&lang=en', { headers })).text());
  const chapters = page('.yt-recap-chapter.is-half').toArray().map(element => page(element).text().replace(/\s+/g, ' '));
  assert.ok(chapters.length >= 2);
  assert.match(chapters[0]!, /More in the second half/);
  assert.match(chapters[1]!, /Less in the second half ?Music/);
});

test('comparison bars keep their own column, so a long label cannot shorten one', () => {
  for (const cell of ['mt-cell', 'mt-bar']) assert.match(comparisonStyles, new RegExp(`\\.${cell}\\{[^}]*display:grid[^}]*grid-template-columns:minmax\\(0,1fr\\) \\d+px`));
});
