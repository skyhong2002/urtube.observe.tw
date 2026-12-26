import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from 'cheerio';
import { accountPage, extensionSetupPage, guidedOnboardingPage, signupStartPage } from '../src/output/onboarding.js';
import { collectionNotice, publicContents, sharingPreview } from '../src/output/sharing-preview.js';
import { UserRegistry } from '../src/users.js';

// Search history is the more personal half of an import. Every page that can
// start one names it before the button that does.
test('every way to start an import says that searches are read too', t => {
  const registry = new UserRegistry(':memory:');
  t.after(() => registry.close());
  const user = registry.createUser('notice-owner', 'Synthetic owner');
  for (const lang of ['zh', 'en'] as const) {
    const pages: [string, string, string][] = [
      ['sign-up', signupStartPage('', lang), '.ob-card'],
      ['guided setup', guidedOnboardingPage(user, { step: 'setup', activeStep: 2, scanStatus: 'none' } as unknown as Parameters<typeof guidedOnboardingPage>[1], lang), '.go-card'],
      ['connecting the extension', extensionSetupPage(user, lang), '#es-ready'],
      ['uploading a ZIP', accountPage(user, {}, lang), '[data-takeout-form]'],
    ];
    for (const [name, markup, scope] of pages) {
      const notice = load(markup)(`${scope} .sp-collect`);
      assert.equal(notice.length, 1, `${name} (${lang})`);
      assert.match(notice.text(), lang === 'zh' ? /搜尋紀錄.*加密保存/s : /search history.*encrypted/s, `${name} (${lang})`);
    }
  }
});

// What the comparison page shows, the sharing text has to say.
test('sharing text names what a comparison reveals and claims nothing it breaks', () => {
  assert.match(publicContents('zh'), /都看過的頻道與影片.*最近一部觀看的影片/s);
  assert.match(publicContents('en'), /both watched.*most recent watch/s);
  for (const lang of ['zh', 'en'] as const) {
    const never = load(publicContents(lang))('.sp-contents > div').last().text();
    assert.doesNotMatch(never, /最近觀看|recent/i);
    assert.doesNotMatch(collectionNotice(lang), /不會公開任何|publishes nothing/);
  }
});

test('the sync summary does not deny live records or call a closed scan running', t => {
  const registry = new UserRegistry(':memory:');
  t.after(() => registry.close());
  const user = registry.createUser('sync-owner', 'Synthetic owner');
  const summary = (state: Parameters<typeof accountPage>[1]) => load(accountPage(user, state, 'en'))('#settings-sync > summary span').text();
  assert.equal(summary({ lastImportAt: null, lastScan: null, videoCount: 0 }), 'No records received yet');
  assert.equal(summary({ lastImportAt: null, lastScan: null, videoCount: 12 }), 'Receiving watch records');
  const scan = (minutes: number) => ({ completedAt: null, endReason: null, observedAt: new Date(Date.now() - minutes * 60_000).toISOString() });
  assert.equal(summary({ lastImportAt: null, lastScan: scan(2), videoCount: 12 }), 'Scanning your history now');
  assert.equal(summary({ lastImportAt: null, lastScan: scan(45), videoCount: 12 }), 'Scanning your history now', 'a full scan may take an hour');
  assert.equal(summary({ lastImportAt: null, lastScan: scan(90), videoCount: 12 }), 'Last scan did not finish');
  const stopped = load(accountPage(user, { lastImportAt: null, lastScan: scan(90), videoCount: 12 }, 'en'));
  assert.deepEqual(stopped('.st-group > summary .st-warn').toArray().map(node => stopped(node).closest('details').attr('id')), ['settings-sync'], 'only the sync group warns');
  assert.match(stopped('.st-sync.st-warn').text(), /Open the extension popup/);
});

test('the public switch explains home page contributions even without discovery', t => {
  const registry = new UserRegistry(':memory:');
  t.after(() => registry.close());
  const user = registry.createUser('public-notice', 'Synthetic member');
  for (const lang of ['zh', 'en'] as const) {
    const setup = guidedOnboardingPage(user, { step: 'consent', activeStep: 4, scanStatus: null } as Parameters<typeof guidedOnboardingPage>[1], lang);
    for (const markup of [setup, accountPage(user, {}, lang)]) {
      const $ = load(markup);
      assert.match($('[name=dashboardPublic]').closest('form').text(), lang === 'zh' ? /首頁.*顯示名稱.*帳號.*頭像.*總計.*頻道排行.*7 天.*新觀看紀錄.*公開成員比例/ : /home page.*display name.*handle.*avatar.*totals.*channel rankings.*share of public members.*new watch records.*7 days/);
    }
  }
});

test('the discovery choice says that channel pages list videos', () => {
  const user = { displayName: 'A', handle: 'a', matchingOptIn: true, dashboardPublic: false };
  assert.match(load(sharingPreview(user, 'zh'))('[data-sharing-variant="10"]').text(), /成員看過的影片.*如果只有你看過/s);
  assert.match(load(sharingPreview(user, 'en'))('[data-sharing-variant="10"]').text(), /videos members watched.*if only you watched/s);
});
