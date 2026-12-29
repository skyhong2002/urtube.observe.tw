import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { load } from 'cheerio';
import test from 'node:test';
import { createApp } from '../src/index.js';
import { UserRegistry } from '../src/users.js';
import { matchingActionPath } from '../src/matching-v3/paths.js';
import { settings } from '../src/matching-v3/model.js';
import type { Compute } from '../src/matching-v3/compute.js';
import { MATCHING_CANDIDATE_PAGE_SIZE } from '../src/youtube/candidates.js';

// More synthetic members than one directory page holds.
function directory() {
  const registry = new UserRegistry(':memory:');
  const viewer = registry.createUser('page-viewer', 'Viewer');
  registry.setMatchingOptIn(viewer.handle, true);
  for (let i = 0; i < MATCHING_CANDIDATE_PAGE_SIZE + 5; i++) {
    const member = registry.createUser(`page-member-${String(i).padStart(2, '0')}`, `Member ${i}`);
    registry.setMatchingOptIn(member.handle, true);
  }
  // No member has a profile yet, so the directory never compares.
  const compute: Compute = { cluster: async () => { throw new Error('unused'); }, compare: async () => { throw new Error('unused'); } };
  const app = createApp(registry, {
    loadTagLists: async () => { throw new Error('offline synthetic fixture'); },
    matchingV3: { settings: settings({ MATCHING_V3_ENABLED: 'true' }), compute },
  });
  const headers = { cookie: `urtube_session=${registry.createSession(viewer)}`, origin: 'http://localhost:3000' };
  const form = { ...headers, 'content-type': 'application/x-www-form-urlencoded' };
  return { registry, app, headers, form };
}

test('all friendship actions require a session and keep invalid submissions private', async () => {
  const { registry, app, form } = directory();
  try {
    for (const action of ['request', 'respond', 'withdraw']) {
      const path = `/matches/${action}?lang=en`;
      const body = new URLSearchParams({ response: 'invalid' });
      const guest = await app.request(path, { method: 'POST', headers: { origin: form.origin }, body });
      assert.equal(guest.status, 302);
      assert.equal(guest.headers.get('location'), '/auth/google?next=%2Fmatches');
      const invalid = await app.request(path, { method: 'POST', headers: form, body });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.headers.get('cache-control'), 'private, no-store');
      assert.equal(invalid.headers.get('x-robots-tag'), 'noindex');
      assert.match(await invalid.text(), /That friend request action did not go through/);
    }
  } finally {
    registry.close();
  }
});

test('friendship actions on directory page 2 return to page 2 with the updated card', async () => {
  const { registry, app, headers, form } = directory();
  try {
    const page = load(await (await app.request('/matches?page=2&lang=zh', { headers })).text());
    const card = page('#mv-directory .mt-card').first();
    const href = card.find('.mt-person-link').attr('href');
    assert.ok(href);
    assert.equal(card.find('[name=returnTo]').attr('value'), '/matches?page=2', 'no-JS forms keep the page too');
    const sent = await app.request('/matches/request', { method: 'POST', headers: form,
      body: new URLSearchParams({ actionToken: card.find('[name=actionToken]').attr('value')!, returnTo: '/matches?page=2' }) });
    assert.equal(sent.status, 302);
    assert.equal(sent.headers.get('location'), '/matches?page=2');
    const after = load(await (await app.request(sent.headers.get('location')!, { headers })).text());
    const updated = after(`#mv-directory .mt-card:has(.mt-person-link[href="${href}"])`);
    assert.equal(updated.length, 1);
    assert.equal(updated.find('form').attr('action'), '/matches/withdraw');
    const withdrawn = await app.request('/matches/withdraw', { method: 'POST', headers: form,
      body: new URLSearchParams({ requestToken: updated.find('[name=requestToken]').attr('value')!,
        actionToken: updated.find('[name=actionToken]').attr('value')!, returnTo: '//evil.example/matches?page=2' }) });
    assert.equal(withdrawn.status, 302);
    assert.equal(withdrawn.headers.get('location'), '/matches', 'withdrawal invalidates the comparison token');
  } finally { registry.close(); }
});

// The browser keeps only a valid page number. The server accepts canonical
// destinations verbatim and rejects extra query parameters or foreign paths.
const destinations = [
  ['/matches', '/matches'],
  ['/matches?page=1', '/matches?page=1'],
  ['/matches?page=2', '/matches?page=2'],
  ['/matches?page=9999', '/matches?page=9999'],
  ['/matches?page=0', '/matches'],
  ['/matches?page=02', '/matches'],
  ['/matches?page=10000', '/matches'],
  ['/matches?page=2&view=all', '/matches?page=2'],
  ['//evil.example/matches?page=2', '/matches?page=2'],
] as const;

test('friendship redirects accept browser destinations but reject unnormalized returns', async () => {
  const { registry, app, headers, form } = directory();
  try {
    const page = load(await (await app.request('/matches', { headers })).text());
    const cards = page('#mv-directory .mt-card');
    let index = 0;
    const submit = async (destination: string, allowed: boolean) => {
      const card = cards.eq(index++);
      const href = card.find('.mt-person-link').attr('href');
      const actionToken = card.find('[name=actionToken]').attr('value');
      assert.ok(href && actionToken);
      const returnTo = destination === 'recipient' ? href : destination;
      const sent = await app.request('/matches/request', { method: 'POST', headers: form,
        body: new URLSearchParams({ actionToken, returnTo }) });
      assert.equal(sent.status, 302, returnTo);
      assert.equal(sent.headers.get('location'), allowed ? returnTo : '/page-viewer/compare' + href, returnTo);
    };
    for (const [raw, normalized] of destinations) {
      await submit(normalized, true);
      if (raw !== normalized) await submit(raw, false);
    }
    await submit('recipient', true);
    await submit('/page-viewer', false);
  } finally { registry.close(); }
});

test('the AJAX friendship handler asks for the page being viewed and updates the list in place', async t => {
  const { registry, app, headers } = directory();
  t.after(() => registry.close());
  const script = await app.request('/matching-v3/client.js?lang=zh', { headers });
  assert.equal(script.status, 200);
  assert.match(script.headers.get('cache-control') ?? '', /no-store/);
  const source = await script.text();
  const handlerSource = source.slice(0, source.indexOf('const $ ='))
    + source.slice(source.indexOf('let pendingMatch'), source.indexOf('function renderMatches'))
    + source.slice(source.indexOf('let friendshipPending'));
  const order: string[] = [];
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const node = (attrs: Record<string, string> = {}, children: Record<string, any> = {}): any => ({
    attrs, children, childNodes: [], replacedWith: null as any, disabled: false, focused: false, textContent: '',
    getAttribute(name: string) { return this.attrs[name] ?? null; },
    setAttribute(name: string, value: string) { this.attrs[name] = value; },
    querySelector(selector: string) { return this.children[selector] ?? null; },
    querySelectorAll(selector: string) { return this.children[selector] ?? []; },
    closest(selector: string) { return this.children[`closest:${selector}`] ?? null; },
    replaceChildren(...next: any[]) { this.replacedWith = next; order.push('refresh'); }, prepend() {}, focus() { this.focused = true; },
  });
  const card = (href: string, state: string) => node({ state }, { '.mt-person-link': node({ href }) });
  const current = card('/page-member-21', 'none');
  const fresh = card('/page-member-21', 'sent');
  const html = '<returned page 2>';
  let listener: ((event: any) => Promise<void>) | undefined;
  const requests: { path: string; body: URLSearchParams }[] = [];
  class HTMLFormElement {}
  const form = Object.assign(new HTMLFormElement(), {
    action: 'http://localhost:3000/matches/request',
    closest: (selector: string) => selector === '.mv-workspace' ? {} : selector === '.mt-card' ? current : null,
  });
  const nodes: Record<string, any> = {
    'mv-directory': node({}, { '.mt-card': [current] }), 'mv-invitations': node(), 'mv-invites': node(), 'mv-count': node(),
  };
  const control = node(), feedback = node();
  const context: any = {
    pending, HTMLFormElement, URL, URLSearchParams, requestNumber: 0, t: (zh: string) => zh, lang: 'zh', $: (id: string) => nodes[id],
    location: { href: 'http://localhost:3000/matches?page=2&view=all' },
    window: {},
    FormData: class { constructor(public form: unknown) {} *[Symbol.iterator]() { yield ['actionToken', 'opaque']; yield ['returnTo', '/matches']; } },
    element: () => node(),
    api: async () => { order.push('topic'); return {}; },
    renderMatches: () => {},
    fetch: async (path: string, init: { body: URLSearchParams }) => {
      context.queueMatch({ genres: ['Music'] }, {});
      requests.push({ path, body: init.body });
      return { ok: true, url: `http://localhost:3000${init.body.get('returnTo')}`, text: async () => html };
    },
    DOMParser: class { parseFromString(text: string) {
      assert.equal(text, html);
      return { getElementById: (id: string) => id === 'mv-directory' ? Object.assign(node({}, { '.mt-card': [fresh] }), { childNodes: [fresh] }) : id === 'mv-invitations' ? node({}, { '.mt-card': [card('/another-member', 'incoming')] }) : null };
    } },
    document: {
      addEventListener: (_: string, fn: (event: any) => Promise<void>) => { listener = fn; },
      querySelector: (selector: string) => selector === '.mt-friend-feedback' ? feedback : null,
      querySelectorAll: () => [control],
      importNode: (value: any) => value,
    },
  };
  runInNewContext(handlerSource + '\nmatching = true; matchDone = pending.then(() => { matching = false; });', context);
  const sent = listener!({ target: form, submitter: null, preventDefault() {} });
  assert.equal(control.disabled, true);
  assert.match(feedback.textContent, /正在更新/);
  assert.equal(order.length, 0);
  release();
  await sent;
  assert.equal(control.disabled, false);
  assert.deepEqual(order, ['refresh', 'refresh', 'topic'], 'topic tokens are issued after both lists refresh');
  assert.equal(requests[0].path, '/matches/request');
  assert.equal(requests[0].body.get('returnTo'), '/matches?page=2');
  assert.deepEqual(nodes['mv-directory'].replacedWith, [fresh], 'groups and cards come from the same response');
  assert.equal(nodes['mv-count'].textContent, 1);
  assert.equal(nodes['mv-invites'].focused, true);

  // Only the browser decodes the first page parameter. The server validates
  // the complete return path, never a decoded or partial match.
  const me = { handle: 'viewer' }, other = { handle: 'recipient' };
  for (const [raw, normalized] of [
    ...destinations,
    ['/matches?page=%32', '/matches?page=2'],
    ['/matches?page=2&page=3&lang=zh', '/matches?page=2'],
    ['/matches?page=01&page=3', '/matches'],
    ['/matches?page=2%26sort%3Dwatches', '/matches'],
    ['/matches?page=2#fragment', '/matches?page=2'],
    ['/matches?page=2%0A', '/matches'],
  ] as const) {
    assert.equal(matchingActionPath(me, other, normalized), normalized, raw);
    assert.equal(matchingActionPath(me, other, raw), raw === normalized ? raw : '/viewer/compare/recipient', raw);
    context.location.href = new URL(raw, 'http://localhost:3000').href;
    const before = requests.length;
    await listener!({ target: form, submitter: null, preventDefault() {} });
    assert.equal(requests.length, before + 1, raw);
    assert.equal(requests[before].body.get('returnTo'), normalized, raw);
  }
});
