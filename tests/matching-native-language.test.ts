import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { load } from 'cheerio';
import { createApp } from '../src/index.js';
import { settings } from '../src/matching-v3/model.js';
import { messages, type Lang } from '../src/output/i18n.js';
import { UserRegistry } from '../src/users.js';
import { MATCHING_CANDIDATE_PAGE_SIZE as size } from '../src/youtube/candidates.js';

function directory(t: TestContext, count: number, lang: Lang = 'zh') {
  const registry = new UserRegistry(':memory:');
  t.after(() => registry.close());
  const viewer = registry.createUser('native-viewer', 'Viewer');
  registry.setMatchingOptIn(viewer.handle, true);
  const add = (i: number) => {
    const member = registry.createUser(`native-member-${i}`, `Member ${i}`);
    registry.setMatchingOptIn(member.handle, true);
  };
  for (let i = 0; i < count; i++) add(i);
  const unused = async () => assert.fail('no synthetic member has a profile');
  const app = createApp(registry, {
    loadTagLists: async () => { throw new Error('offline synthetic fixture'); },
    matchingV3: { settings: settings({ MATCHING_V3_ENABLED: 'true' }), compute: { cluster: unused, compare: unused } },
  });
  const headers = { origin: 'http://localhost:3000', cookie: `urtube_session=${registry.createSession(viewer)}; urtube_lang=${lang}` };
  const get = async (path: string) => {
    const res = await app.request(path, { headers });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') ?? '', /\bno-store\b/);
    return load(await res.text());
  };
  return { registry, add, app, headers, get };
}

for (const last of [3, 2]) for (const lang of ['zh', 'en'] as const) {
  const other = lang === 'zh' ? 'en' : 'zh';
  const count = (last - 1) * size + 1;
  test(`native ${lang} to ${other} switch keeps page ${last - 1} after ${count} → ${count - 1} → ${count} members`, async t => {
    const { registry, add, app, headers, get } = directory(t, count, lang);
    const path = `/matches?page=${last}`;
    const initial = await get(path);
    assert.equal(initial('.nav-lang').attr('href'), path + '&lang=' + other);
    const card = initial('#mv-directory .mt-card');
    assert.equal(card.length, 1);
    const target = card.find('.mt-person-link').attr('href');
    const form = card.find('form[action="/matches/request"]');
    const actionToken = form.find('[name=actionToken]').attr('value');
    const returnTo = form.find('[name=returnTo]').attr('value');
    assert.ok(target && actionToken && returnTo);
    assert.equal(returnTo, path);

    registry.setMatchingOptIn('native-member-0', false);
    const sent = await app.request(form.attr('action')!, {
      method: 'POST', headers, body: new URLSearchParams({ actionToken, returnTo }),
    });
    assert.equal(sent.status, 302);
    assert.equal(sent.headers.get('location'), path);
    const reduced = await get(sent.headers.get('location')!);
    const withdraw = `#mv-directory .mt-card:has(.mt-person-link[href="${target}"]) form[action="/matches/withdraw"]`;
    assert.equal(reduced(withdraw).length, 1);
    const displayed = last === 2 ? '/matches' : `/matches?page=${last - 1}`;
    assert.equal(reduced(withdraw).find('[name=returnTo]').attr('value'), displayed);
    assert.equal(reduced('#mv-directory .mt-card').length, size);
    assert.equal(reduced('html').attr('lang'), messages(lang).htmlLang);
    const href = reduced('.nav-lang').attr('href')!;
    add(count); // Reopen the old last page before following the link, without another POST.
    const switched = await get(href);
    assert.equal(switched('html').attr('lang'), messages(other).htmlLang);
    assert.equal(switched('#mv-directory .mt-page').text(), messages(other).matchesPage(last - 1), href);
    assert.equal(href, `/matches?page=${last - 1}&lang=${other}`);
    assert.equal(switched(withdraw).length, 1);
    assert.equal(switched('#mv-directory .mt-pagination a').last().attr('href'), path);
  });
}

test('native switch preserves an available page, its spelling and repeated query values', async t => {
  const { get } = directory(t, size + 1);
  for (const query of ['', '&page=2', '&page=02&page=3', '&page=2.5']) {
    const path = `/matches?view=topics&tag=a&topic=x%26y${query}&tag=b`;
    const page = await get(path);
    assert.equal(page('.nav-lang').attr('href'), path + '&lang=en');
  }
});

test('only the stale page changes in a ready directory', async t => {
  const { get } = directory(t, size + 1);
  const page = await get('/matches?page=10000&tag=a&view=topics&page=1&topic=x%26y&tag=b&lang=en');
  assert.equal(page('.nav-lang').attr('href'), '/matches?page=2&tag=a&view=topics&topic=x%26y&tag=b&lang=zh');
});

test('no rendered batch leaves the requested page alone', async t => {
  const { get } = directory(t, 0);
  const page = await get('/matches?page=3&view=all');
  assert.equal(page('#mv-directory .mt-card').length, 0);
  assert.equal(page('.nav-lang').attr('href'), '/matches?page=3&view=all&lang=en');
});
