import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { preferenceFeedbackScript } from '../src/output/form-feedback.js';
import { load } from 'cheerio';
import { createApp } from '../src/index.js';
import { config } from '../src/config.js';
import { accountPage, type AccountPageState } from '../src/output/onboarding.js';
import { UserRegistry } from '../src/users.js';

test('settings feedback reports current saved choices in both languages without changing privacy defaults', () => {
  const registry = new UserRegistry(':memory:');
  try {
    const user = registry.createUser('settings-feedback', 'Fixture');
    assert.equal(user.dashboardPublic, false);
    assert.equal(user.matchingOptIn, false);
    for (const enabled of [false, true]) {
      registry.setDashboardPublic(user.handle, enabled);
      registry.setMatchingPreferences(user.handle, enabled, 'topics_and_channel', true);
      registry.setReferenceOptIn(user.handle, enabled);
      const current = registry.userByHandle(user.handle)!;
      for (const [updated, field, english] of [
        ['visibility', 'dashboardPublic', enabled ? 'currently public' : 'currently private'],
        ['matching', 'matchingOptIn', enabled ? 'currently on' : 'currently off'],
        ['reference', 'referenceOptIn', enabled ? 'currently contribute' : 'currently do not contribute'],
      ] as const) {
        for (const lang of ['en', 'zh'] as const) {
          const page = load(accountPage(current, { updated }, lang));
          assert.ok(page('#settings-privacy').is('[open]'));
          assert.equal(page(`#settings-privacy [name=${field}]`).is('[checked]'), enabled);
          assert.ok(page('#settings-feedback').text().includes(lang === 'en' ? english : '目前'));
          assert.equal(page('#settings-feedback').attr('role'), 'status');
          assert.equal(page('#settings-feedback').attr('tabindex'), '-1');
        }
      }
    }
    for (const updated of [undefined, '<img onerror=alert(1)>']) {
      const page = load(accountPage(user, { updated } as AccountPageState));
      assert.equal(page('#settings-feedback').length, 0);
      assert.equal(page('#settings-privacy').is('[open]'), false);
      assert.equal(page('[onerror]').length, 0);
    }
  } finally { registry.close(); }
});

test('settings writes return to the expanded section and show persisted values in both languages', async () => {
  const registry = new UserRegistry(':memory:');
  try {
    const user = registry.createUser('settings-feedback', 'Fixture');
    const cookie = `urtube_session=${registry.createSession(user)}`;
    const app = createApp(registry);
    for (const [route, key, field] of [['visibility', 'visibility', 'dashboardPublic'], ['matching', 'matching', 'matchingOptIn'], ['reference-population', 'reference', 'referenceOptIn']]) {
      for (const enabled of [true, false]) {
        const response = await app.request(`/account/${route}?lang=zh`, { method: 'POST', headers: { cookie, origin: new URL(config.publicBaseUrl).origin,
          'content-type': 'application/x-www-form-urlencoded' }, body: enabled ? `${field}=1` : '' });
        assert.equal(response.status, 302);
        assert.equal(response.headers.get('location'), `/account?updated=${key}&lang=zh#settings-privacy`);
        const page = load(await (await app.request(response.headers.get('location')!.split('#')[0], { headers: { cookie } })).text());
        assert.ok(page('#settings-privacy').is('[open]'));
        assert.equal(page(`#settings-privacy [name=${field}]`).is('[checked]'), enabled);
        assert.ok(page('#settings-feedback').text().includes('目前'));
        assert.equal(page('#settings-feedback').attr('role'), 'status');
        const english = load(await (await app.request(`/account?updated=${key}&lang=en`, { headers: { cookie } })).text());
        assert.match(english('#settings-feedback').text(), /currently/);
      }
    }
    // The URL only selects the notice; actual settings always come from storage.
    registry.setDashboardPublic(user.handle, false);
    const current = load(await (await app.request('/account?updated=visibility&lang=en', { headers: { cookie } })).text());
    assert.match(current('#settings-feedback').text(), /currently private/);
    const ordinary = await (await app.request('/account?updated=unknown', { headers: { cookie } })).text();
    assert.doesNotMatch(ordinary, /id="settings-feedback"/);
    assert.equal((await app.request('/account?updated=visibility')).status, 302);
  } finally { registry.close(); }
});

test('closed settings show persisted state and each preference unlocks only its own Save button', () => {
  const registry = new UserRegistry(':memory:');
  try {
    const user = registry.createUser('saved-summary', 'Fixture');
    const page = load(accountPage({ ...user, matchingOptIn: true }, { videoCount: 42 }, 'zh'));
    assert.match(page('#settings-privacy>summary').text(), /好友探索 開啟.*個人頁面 未公開.*匿名統計 關閉/);
    assert.match(page('#settings-data>summary').text(), /42 部影片/);
    assert.equal(page('.st-group>summary span').length, 5);
    assert.equal(page('[data-save-all][hidden]').length, 1, 'the shared save bar waits for scripts and a change');
    assert.equal(page('#settings-privacy form button[type=submit]:not([disabled]):not([hidden])').length, 3, 'without scripts the forms still submit');
    const forms = [true, false, false].map(initial => {
      const save = { disabled: false };
      let change = () => {};
      const field = { checked: initial, defaultChecked: initial };
      return { save, addEventListener(_: string, fn: () => void) { change = fn; }, toggle() { field.checked = !field.checked; change(); },
        querySelector: (selector: string) => selector.startsWith('input') ? field : save };
    });
    runInNewContext(preferenceFeedbackScript, { document: { querySelector: () => ({ querySelectorAll: () => forms, querySelector: () => null }) }, addEventListener() {} });
    assert.ok(forms.every(form => form.save.disabled));
    forms[0].toggle();
    assert.deepEqual(forms.map(form => form.save.disabled), [false, true, true]);
    forms[0].toggle();
    assert.ok(forms.every(form => form.save.disabled));
  } finally { registry.close(); }
});

const barText = { unsaved: 'STILL {saved}', sending: 'SENDING {sent}', sendingEdited: 'SENDING {sent} THEN {now}', unsure: 'UNSURE', saved: 'SAVED {saved}', unknown: '?' };
type Answer = { ok: boolean; url: string } | Error;
function saveBar(checked: boolean[], search = '') {
  const requests: { action: string; body: string; answer(result: Answer): Promise<void> }[] = [];
  const navigations: string[] = [];
  const forms = ['matching', 'visibility', 'reference-population'].map((route, index) => {
    const field = { name: route, checked: checked[index]!, defaultChecked: false }, submit = { disabled: false, hidden: false }, state = { textContent: '' };
    let change = () => {};
    return { action: `/account/${route}`, dataset: { on: 'on', off: 'off' }, field, submit, state, addEventListener(_: string, fn: () => void) { change = fn; },
      set(value: boolean) { field.checked = value; change(); },
      querySelector: (selector: string) => selector.startsWith('input') ? field : selector === '[data-state]' ? state : submit };
  });
  const note = { textContent: 'IDLE' };
  let click = async () => {};
  const button = { disabled: false, textContent: 'Save', dataset: { failed: 'FAILED', edited: 'EDITED', saving: 'SAVING' }, addEventListener(_: string, fn: () => Promise<void>) { click = fn; } };
  const bar = { hidden: true, dataset: { text: JSON.stringify(barText) }, querySelector: (selector: string) => selector === 'button' ? button : note };
  const summaries: Record<string, { textContent: string }> = { visibility: { textContent: 'off' } };
  const section = { inert: false, querySelectorAll: () => forms, querySelector: (selector: string) => selector === '[data-save-all]' ? bar : summaries[selector.slice('[data-saved='.length, -1)] ?? null };
  runInNewContext(preferenceFeedbackScript, {
    document: { querySelector: () => section }, addEventListener() {}, URL, URLSearchParams,
    FormData: class { constructor(private form: typeof forms[number]) {} *[Symbol.iterator]() { if (this.form.field.checked) yield [this.form.field.name, '1']; } },
    location: { pathname: '/account', search, assign(url: string) { navigations.push(`assign ${new URL(url).search}`); }, reload() { navigations.push('reload'); } },
    fetch: (action: string, init: { body: URLSearchParams }) => new Promise((resolve, reject) => requests.push({ action, body: String(init.body),
      async answer(result) { if (result instanceof Error) reject(result); else resolve(result); await new Promise(done => setImmediate(done)); } })),
  });
  return { forms, bar, button, note, section, summaries, requests, navigations, click: () => { void click(); } };
}
const accepted = (updated: string) => ({ ok: true, url: `https://urtube.test/account?updated=${updated}` });

test('the shared save bar posts only changed preferences, loads the result once and never claims a failed save', async () => {
  const saved = saveBar([false, true, false]);
  assert.ok(saved.forms.every(form => form.submit.hidden), 'one button replaces three');
  assert.equal(saved.bar.hidden, false);
  saved.click(); saved.click();
  assert.deepEqual(saved.requests.map(request => [request.action, request.body]), [['/account/visibility', 'visibility=1']], 'a second press sends nothing');
  await saved.requests[0]!.answer(accepted('visibility'));
  assert.deepEqual(saved.navigations, ['assign ?updated=visibility']);
  assert.equal(saved.section.inert, true, 'nothing is editable while the fresh page loads');
  const again = saveBar([false, true, false], '?updated=visibility');
  again.click(); await again.requests[0]!.answer(accepted('visibility'));
  assert.deepEqual(again.navigations, ['reload'], 'the same address loads once');
  const expired = saveBar([false, true, false]);
  expired.click(); await expired.requests[0]!.answer({ ok: true, url: 'https://urtube.test/signup' });
  assert.deepEqual([expired.note.textContent, expired.navigations, expired.button.disabled, expired.bar.hidden], ['FAILED', [], false, false], 'an expired session is not a save');
});

test('turning a page private while its public save is in flight is never shown as done, and the retry sends it', async () => {
  const page = saveBar([false, true, true]);
  const [, visibility, reference] = page.forms;
  page.click();
  visibility!.set(false);
  assert.equal(visibility!.state.textContent, 'SENDING on THEN off');
  await page.requests[0]!.answer(accepted('visibility'));
  await page.requests[1]!.answer({ ok: false, url: 'https://urtube.test/account/reference-population' });
  assert.equal(visibility!.field.defaultChecked, true, 'the saved value is the one that was sent');
  assert.equal(visibility!.state.textContent, 'STILL on');
  assert.equal(page.summaries.visibility!.textContent, 'on');
  assert.equal(reference!.state.textContent, 'UNSURE');
  assert.deepEqual([page.note.textContent, page.bar.hidden, page.navigations], ['FAILED', false, []]);
  page.click();
  await page.requests[2]!.answer(accepted('visibility'));
  assert.deepEqual([page.requests[2]!.action, page.requests[2]!.body], ['/account/visibility', '']);
  await page.requests[3]!.answer(accepted('reference'));
  assert.deepEqual([page.requests[3]!.action, page.requests[3]!.body], ['/account/reference-population', 'reference-population=1']);
  assert.deepEqual(page.navigations, ['assign ?updated=reference']);
});

test('a later edit after a full success stays unsaved instead of being lost to the reload', async () => {
  const page = saveBar([false, true, false]);
  page.click(); page.forms[1]!.set(false);
  await page.requests[0]!.answer(accepted('visibility'));
  assert.deepEqual([page.navigations, page.note.textContent, page.bar.hidden, page.forms[1]!.state.textContent], [[], 'EDITED', false, 'STILL on']);
});

test('a save without an answer is sent again even when the switch is put back', async () => {
  const page = saveBar([false, true, false]);
  page.click();
  await page.requests[0]!.answer(new Error('connection lost'));
  page.forms[1]!.set(false);
  assert.equal(page.bar.hidden, false, 'the server may have stored the public choice');
  assert.deepEqual([page.forms[1]!.state.textContent, page.summaries.visibility!.textContent], ['UNSURE', '?']);
  page.click();
  assert.deepEqual([page.requests[1]!.action, page.requests[1]!.body], ['/account/visibility', '']);
  await page.requests[1]!.answer(accepted('visibility'));
  assert.deepEqual(page.navigations, ['assign ?updated=visibility']);
});

test('the cost of leaving discovery is stated beside the switch, before anything is changed', () => {
  const registry = new UserRegistry(':memory:');
  try {
    const user = registry.createUser('leaving', 'Fixture');
    for (const [lang, cost] of [['zh', /所有好友關係與邀請都會取消.*不會恢復/], ['en', /ends every friendship and request.*does not bring them back/]] as const) {
      const on = load(accountPage({ ...user, matchingOptIn: true }, {}, lang));
      assert.match(on('form[action="/account/matching"] .st-revoke').text(), cost);
      assert.equal(on('details details .st-revoke, .st-revoke[hidden]').length, 0, 'no second disclosure hides it');
      assert.equal(load(accountPage(user, {}, lang))('.st-revoke').length, 0);
    }
  } finally { registry.close(); }
});
