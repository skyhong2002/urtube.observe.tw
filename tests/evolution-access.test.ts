import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { load } from 'cheerio';
import { strFromU8, unzipSync } from 'fflate';
import { clearReadCaches } from '../src/data/read-cache.js';
import { pauseReadPoolForTests, readPoolIdle, readPoolState } from '../src/read-pool.js';
import { UserRegistry } from '../src/users.js';
import { createApp } from './browser-app.js';
import { seedEvolution } from './evolution-fixture.js';

const path = '/evo-owner/insights/evolution';
const privateMarkers = /data-evolution|insights\/evolution|興趣演化史|evolutionEvents|"evolution"|"followUp"/;

function fixture(database = ':memory:') {
  const registry = new UserRegistry(database);
  const owner = registry.createUser('evo-owner', 'Synthetic owner');
  const friend = registry.createUser('evo-friend', 'Synthetic friend');
  const visitor = registry.createUser('evo-other', 'Synthetic visitor');
  for (const user of [owner, friend]) registry.setMatchingPreferences(user.handle, true, 'topics_and_channel');
  registry.createMatchRequest(friend, registry.issueMatchActionToken(friend, owner.id, ['Music']));
  registry.respondToMatchRequest(owner, registry.matchingInboxFor(owner).incoming[0].requestToken, 'accept');
  const repository = registry.repositoryFor(owner);
  seedEvolution(repository);
  const headers = (user: typeof owner) => ({ cookie: `urtube_session=${registry.createSession(user)}` });
  const app = createApp(registry, { loadTagLists: async () => { throw new Error('offline synthetic fixture'); } });
  return { app, registry, repository, owner, headers, self: headers(owner), friend: headers(friend), other: headers(visitor) };
}

function checkPrivate(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
}

test('only the owner session sees the Insights entry and timeline, including on public accounts', async t => {
  const f = fixture();
  t.after(() => f.registry.close());
  const read = t.mock.method(f.repository, 'youtubeEvolution');
  const key = f.owner.dashboardToken;
  const token = { cookie: `urtube_dash_id_${f.owner.id}=${key}` };
  for (const visible of [false, true]) {
    f.registry.setDashboardPublic(f.owner.handle, visible);
    const ownerInsights = await f.app.request('/evo-owner/insights?range=90d&lang=zh', { headers: f.self });
    const $ = load(await ownerInsights.text());
    assert.ok($('[data-trend-smoothing]').length, 'existing topic trend still present');
    assert.equal($('[data-evolution-entry] a').first().attr('href'), path + '?range=90d&lang=zh');
    assert.equal($('[data-evolution-entry] a').last().attr('href'), path + '?range=all&lang=zh');
    const ownerResponse = await f.app.request(path + '?range=all&topic=music&lang=zh&key=' + key, { headers: f.self });
    checkPrivate(ownerResponse, 200);
    const markup = await ownerResponse.text();
    assert.ok(!markup.includes(key));
    const page = load(markup);
    assert.deepEqual(page('[data-evolution-event]').toArray().map(element => [
      page(element).attr('data-evolution-event'), page(element).find('time').attr('datetime'),
    ]), [['return', '2020-10'], ['quiet', '2020-08'], ['peak', '2020-06'], ['rise', '2020-04'], ['first', '2020-01']]);
    assert.match(page('[data-evolution-event="peak"]').text(), /Synthetic concert/);
    assert.match(page('a.nav-lang').attr('href')!, /topic=music/);
    const calls = read.mock.callCount();
    for (const headers of [undefined, f.friend, f.other, token, { authorization: 'Bearer ' + key }]) {
      for (const method of ['GET', 'HEAD']) {
        const response = await f.app.request(path + '?range=all&key=' + key, { headers, method });
        checkPrivate(response, 404);
        assert.equal(response.headers.has('X-Archive-Revision'), false);
        const body = await response.text();
        assert.ok(!body.includes(key));
        assert.doesNotMatch(body, /Synthetic concert|data-evolution/);
      }
      const insights = await f.app.request('/evo-owner/insights?range=all', { headers });
      if (visible || headers === f.friend || headers === token) assert.equal(insights.status, 200);
      assert.doesNotMatch(await insights.text(), privateMarkers);
    }
    assert.equal(read.mock.callCount(), calls, 'denials never query the archive');
  }
});

test('existing public JSON, Blend, exports and other accounts never receive this projection', async t => {
  const f = fixture();
  t.after(() => f.registry.close());
  f.registry.setDashboardPublic(f.owner.handle, true);
  await f.app.request(path, { headers: f.self });
  const read = t.mock.method(f.repository, 'youtubeEvolution');
  for (const url of ['/u/evo-owner/summary.json?range=all', '/u/evo-owner/crystal.json',
    '/evo-owner?range=all', '/evo-other/compare/evo-owner?range=all', '/evo-other/insights/evolution']) {
    const response = await f.app.request(url, { headers: f.other });
    assert.equal(response.status, 200, url);
    const content = await response.text();
    if (url.endsWith('/evolution')) assert.doesNotMatch(content, /Synthetic concert|data-evolution-event/);
    else assert.doesNotMatch(content, privateMarkers);
  }
  for (const url of ['/api/youtube/evolution.json', '/u/evo-owner/evolution.json']) {
    assert.equal((await f.app.request(url, { headers: f.other })).status, 404);
  }
  for (const headers of [f.other, f.friend, f.self]) {
    const response = await f.app.request('/account/export', {
      method: 'POST', headers, body: new URLSearchParams({ confirmExport: '1' }),
    });
    assert.equal(response.status, 200);
    for (const [name, content] of Object.entries(unzipSync(new Uint8Array(await response.arrayBuffer())))) {
      assert.doesNotMatch(name, /evolution/);
      assert.doesNotMatch(strFromU8(content), privateMarkers);
      if (headers !== f.self) assert.doesNotMatch(strFromU8(content), /Synthetic concert/);
    }
  }
  assert.equal(read.mock.callCount(), 0);
});

test('revocation during a read and logout invalidate the response, including the tab check', async t => {
  const f = fixture();
  t.after(() => f.registry.close());
  const read = f.repository.youtubeEvolution.bind(f.repository);
  t.mock.method(f.repository, 'youtubeEvolution', (...args: Parameters<typeof read>) => {
    const data = read(...args);
    f.registry.deleteSession(f.self.cookie.split('=')[1]);
    return data;
  });
  const denied = await f.app.request(path, { headers: f.self });
  checkPrivate(denied, 404);
  assert.doesNotMatch(await denied.text(), /Synthetic concert|data-evolution/);
  const headers = f.headers(f.owner);
  const head = () => f.app.request(path, { headers, method: 'HEAD' });
  assert.ok((await head()).headers.get('X-Archive-Revision'));
  assert.equal((await f.app.request('/logout', { method: 'POST', headers })).status, 302);
  checkPrivate(await head(), 404);
  checkPrivate(await f.app.request(path, { headers }), 404);
});

test('pooled SQLite reads reflect imports, then forget a deleted account even after handle reuse', async t => {
  const root = mkdtempSync(join(tmpdir(), 'urtube-evolution-'));
  const f = fixture(join(root, 'registry.sqlite'));
  t.after(() => { f.registry.close(); rmSync(root, { recursive: true, force: true }); });
  const first = async () => {
    const response = await f.app.request(path + '?topic=music', { headers: f.self });
    checkPrivate(response, 200);
    return load(await response.text())('[data-evolution-event="first"] time').attr('datetime');
  };
  const revision = async () => (await f.app.request(path, { method: 'HEAD', headers: f.self })).headers.get('X-Archive-Revision');
  const initial = await revision();
  assert.equal(await first(), '2020-01');
  backfill(f.repository);
  assert.notEqual(await revision(), initial);
  assert.equal(await first(), '2019-01');
  clearReadCaches();
  assert.equal(await first(), '2019-01');
  const deleted = await f.app.request('/account/delete', { method: 'POST', headers: f.self,
    body: new URLSearchParams({ confirmVideos: String(f.repository.youtubeCounts().videos) }) });
  assert.equal(deleted.status, 302);
  checkPrivate(await f.app.request(path, { headers: f.self }), 404);
  const next = f.registry.createUser('evo-owner', 'Replacement');
  const fresh = await f.app.request(path, { headers: f.headers(next) });
  checkPrivate(fresh, 200);
  assert.doesNotMatch(await fresh.text(), /Synthetic concert|data-evolution-event/);
});

function backfill(repository: ReturnType<typeof fixture>['repository']) {
  repository.ingestYoutubeArchive({ archiveHash: 'synthetic-backfill', source: 'takeout', searches: [], watches: [{
    eventId: 'earlier', videoId: 'EVO00000000', title: 'Synthetic concert 0', channelId: null,
    channelTitle: 'Synthetic channel', channelUrl: null, url: 'https://www.youtube.com/watch?v=EVO00000000',
    actualWatchedSeconds: 60, watchedAt: '2018-12-31T16:00:00.000Z', activityType: 'video',
  }] });
}

test('a backfill racing the read replaces the initial snapshot before rendering', async t => {
  const f = fixture();
  t.after(() => f.registry.close());
  const read = f.repository.youtubeEvolution.bind(f.repository);
  let calls = 0;
  t.mock.method(f.repository, 'youtubeEvolution', (...args: Parameters<typeof read>) => {
    const data = read(...args);
    if (++calls === 1) backfill(f.repository);
    return data;
  });
  const response = await f.app.request(path + '?topic=music', { headers: f.self });
  checkPrivate(response, 200);
  assert.equal(calls, 2);
  assert.equal(load(await response.text())('[data-evolution-event="first"] time').attr('datetime'), '2019-01');
});

test('concurrent tabs share only the pending query and recheck each session separately', async t => {
  const root = mkdtempSync(join(tmpdir(), 'urtube-evolution-concurrent-'));
  const f = fixture(join(root, 'registry.sqlite'));
  t.after(async () => {
    pauseReadPoolForTests(false);
    await readPoolIdle();
    f.registry.close();
    rmSync(root, { recursive: true, force: true });
  });
  const otherSession = f.headers(f.owner);
  await readPoolIdle();
  pauseReadPoolForTests(true);
  const tab = (cookie: string, query: string) => f.app.request(path + query, { headers: { cookie } });
  const first = tab(f.self.cookie, '?lang=en');
  const duplicate = tab(otherSession.cookie, '?lang=zh');
  const filtered = tab(f.self.cookie, '?topic=music');
  await new Promise(resolve => setImmediate(resolve));
  const queued = readPoolState().queued;
  f.registry.deleteSession(otherSession.cookie.split('=')[1]);
  pauseReadPoolForTests(false);
  const running = readPoolState().running;
  const responses = await Promise.all([first, duplicate, filtered]);
  assert.equal(queued, 2, 'only distinct queries are queued');
  assert.equal(running, 1, 'the other reader remains available to other pages');
  assert.deepEqual(responses.map(response => response.status), [200, 404, 200]);
  assert.doesNotMatch(await responses[1].text(), /Synthetic concert|data-evolution/);
  pauseReadPoolForTests(true);
  const later = tab(f.self.cookie, '?lang=en');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(readPoolState().queued, 1, 'settled results are never retained');
  pauseReadPoolForTests(false);
  checkPrivate(await later, 200);
});

test('ordinary archive writes change the data stamp without invalidating the tab', async t => {
  const f = fixture();
  t.after(() => f.registry.close());
  const stamps = async () => {
    const response = await f.app.request(path, { method: 'HEAD', headers: f.self });
    return [response.headers.get('X-Archive-Revision'), response.headers.get('X-Evolution-Data')];
  };
  const initial = await stamps();
  f.repository.setYoutubeSyncState('timeline-test', 'changed');
  const written = await stamps();
  assert.equal(initial[0], written[0]);
  assert.notEqual(initial[1], written[1]);
  backfill(f.repository);
  assert.notEqual(written[0], (await stamps())[0]);
});
