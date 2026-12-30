import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { load } from 'cheerio';
import { createApp } from '../src/index.js';
import { settings } from '../src/matching-v3/model.js';
import { messages, type Lang } from '../src/output/i18n.js';
import { UserRegistry } from '../src/users.js';
import { MATCHING_CANDIDATE_PAGE_SIZE as size } from '../src/youtube/candidates.js';

const navigation = { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' };
const path = (page: number) => `/matches?page=${page}`;

function directory(t: TestContext, count: number, lang: Lang = 'zh') {
  const registry = new UserRegistry(':memory:');
  t.after(() => registry.close());
  const viewer = registry.createUser('doc-viewer', 'Viewer');
  registry.setMatchingOptIn(viewer.handle, true);
  const add = (n: number) => {
    const member = registry.createUser(`doc-member-${n}`, `Member ${n}`);
    registry.setMatchingOptIn(member.handle, true);
  };
  for (let i = 0; i < count; i++) add(i);
  const unused = async () => assert.fail('no synthetic profile');
  const app = createApp(registry, {
    loadTagLists: async () => { throw new Error('offline synthetic fixture'); },
    matchingV3: { settings: settings({ MATCHING_V3_ENABLED: 'true' }), compute: { cluster: unused, compare: unused } },
  });
  const session = registry.createSession(viewer);
  const headers = { ...navigation, origin: 'http://localhost:3000', cookie: `urtube_session=${session}; urtube_lang=${lang}` };
  async function get(url: string, status = 200) {
    const response = await app.request(url, { headers });
    assert.equal(response.status, status, url);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    return response;
  }
  return { registry, viewer, get, headers, app, add };
}

for (const last of [3, 2]) for (const lang of ['zh', 'en'] as const) {
  const other = lang === 'zh' ? 'en' : 'zh';
  const count = size * (last - 1) + 1;
  test(`native ${lang} to ${other}, Back and reload stay on page ${last - 1} after ${count} → ${count - 1} → ${count}`, async t => {
    const { registry, viewer, get, headers, app, add } = directory(t, count, lang);
    const requests = t.mock.method(registry, 'createMatchRequest');
    const initial = load(await (await get(path(last))).text());
    const form = initial('#mv-directory form[action="/matches/request"]');
    const href = initial('#mv-directory .mt-person-link').attr('href');
    const actionToken = form.find('[name=actionToken]').attr('value');
    const returnTo = form.find('[name=returnTo]').attr('value');
    assert.ok(href && actionToken && returnTo);
    assert.equal(returnTo, path(last));
    const id = registry.userByHandle(href.slice(1))!.id;
    const withdraw = `#mv-directory .mt-card:has(.mt-person-link[href="${href}"]) form[action="/matches/withdraw"]`;
    registry.setMatchingOptIn('doc-member-0', false);
    const post = await app.request('/matches/request', { method: 'POST', headers, body: new URLSearchParams({ actionToken, returnTo }) });
    assert.equal(post.status, 302);
    assert.equal(post.headers.get('location'), returnTo);
    assert.equal(registry.matchingRelationshipFor(viewer, id).status, 'sent');

    const tokens = t.mock.method(registry, 'issueMatchActionToken');
    const redirect = await get(post.headers.get('location')!, 302);
    assert.equal(tokens.mock.callCount(), 0, 'no token rotation for a document that will not render');
    assert.equal(redirect.headers.get('set-cookie'), null);
    const address = redirect.headers.get('location')!;
    assert.equal(address, path(last - 1));
    const reduced = load(await (await get(address)).text());
    assert.equal(tokens.mock.callCount(), size);
    assert.equal(reduced(withdraw).find('[name=returnTo]').attr('value'), last === 2 ? '/matches' : address);
    assert.equal(reduced('html').attr('lang'), messages(lang).htmlLang);

    add(count);
    const toggle = reduced('.nav-lang').attr('href')!;
    assert.equal(toggle, address + '&lang=' + other);
    // The browser restores the final GET URL, now using the language cookie from the switch.
    for (const url of [toggle, address, address]) {
      const response = await get(url);
      const cookie = response.headers.get('set-cookie')?.split(';')[0];
      if (url === toggle) {
        assert.equal(cookie, 'urtube_lang=' + other);
        headers.cookie = headers.cookie.replace('urtube_lang=' + lang, cookie);
      } else assert.equal(cookie, undefined);
      const page = load(await response.text());
      assert.equal(page('html').attr('lang'), messages(other).htmlLang);
      assert.equal(page('#mv-directory .mt-page').text(), messages(other).matchesPage(last - 1));
      assert.equal(page(withdraw).length, 1);
      assert.equal(registry.matchingRelationshipFor(viewer, id).status, 'sent');
    }
    assert.equal(requests.mock.callCount(), 1);
    assert.equal(load(await (await get(path(last))).text())('#mv-directory .mt-card').length, 1, 'the old link works again');
  });
}

test('only bare numbered document GETs move, always to a strictly smaller live page', async t => {
  const { registry, get, app, headers } = directory(t, size + 1);
  for (const query of ['', '?page=1', '?page=2', '?page=02', '?page=03', '?page=%33', '?page=3.5',
    '?page=10000', '?page=3&page=1', '?page=3&tag=a&view=topics&topic=x%26y&tag=b&lang=en']) {
    const response = await get('/matches' + query);
    assert.equal(response.headers.get('location'), null);
    if (query.includes('lang=en')) {
      assert.match(response.headers.get('set-cookie') ?? '', /^urtube_lang=en;/);
      assert.equal(load(await response.text())('html').attr('lang'), 'en');
    }
  }
  for (const extra of [{}, { 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' }]) {
    const response = await app.request(path(3), { headers: { cookie: headers.cookie, ...extra } });
    assert.equal(response.status, 200);
    assert.equal(load(await response.text())('#mv-directory .mt-page').text(), messages('zh').matchesPage(2));
  }
  assert.equal((await app.request(path(3), { method: 'HEAD', headers })).status, 200);
  assert.equal((await get(path(9999), 302)).headers.get('location'), path(2));
  registry.setMatchingOptIn('doc-member-0', false);
  assert.equal((await get(path(2), 302)).headers.get('location'), path(1));
  await get(path(1));
});

test('no batch or no session keeps existing handling', async t => {
  const { get, app } = directory(t, 0);
  await get(path(3));
  const guest = await app.request(path(3), { headers: navigation });
  assert.equal(guest.headers.get('location'), '/auth/google?next=%2Fmatches');
});
