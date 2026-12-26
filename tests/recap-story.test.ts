import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from 'cheerio';
import { comparisonStyles } from '../src/output/matches.js';
import { UserRegistry } from '../src/users.js';
import { createApp } from './browser-app.js';

test('Recap stays on its lightweight projection and points to an available import form', async t => {
  const registry = new UserRegistry(':memory:');
  t.after(() => registry.close());
  const owner = registry.createUser('recap-owner', 'Synthetic owner');
  registry.completeOnboarding(owner.handle, false, 'topics_and_channel', false);
  const repository = registry.repositoryFor(owner);
  const dashboard = t.mock.method(repository, 'youtubeDashboard');
  repository.ingestYoutubeArchive({ source: 'takeout', archiveHash: 'recap-synthetic', searches: [], watches: [{
    eventId: 'recap-1', videoId: 'RCP00000001', title: 'Synthetic', channelId: null, channelTitle: null, channelUrl: null,
    url: 'https://www.youtube.com/watch?v=RCP00000001', activityType: 'video',
    watchedAt: new Date(Date.now() - 60 * 86400_000).toISOString(), actualWatchedSeconds: 600,
  }] });
  const app = createApp(registry);
  const headers = { cookie: `urtube_session=${registry.createSession(owner)}` };
  const page = load(await (await app.request('/recap-owner/recap?range=28d&lang=en', { headers })).text());
  assert.equal(page('.yt-private-note a.btn-primary').attr('href'), '/account#account-takeout');
  const all = load(await (await app.request('/recap-owner/recap?range=all&lang=en', { headers })).text());
  assert.ok(all('.yt-recap-chapter').length);
  assert.deepEqual(dashboard.mock.calls.map(call => call.arguments[2]), [false, false]);
});

test('comparison bars keep their own column, so a long label cannot shorten one', () => {
  for (const cell of ['mt-cell', 'mt-bar']) assert.match(comparisonStyles, new RegExp(`\\.${cell}\\{[^}]*display:grid[^}]*grid-template-columns:minmax\\(0,1fr\\) \\d+px`));
});
