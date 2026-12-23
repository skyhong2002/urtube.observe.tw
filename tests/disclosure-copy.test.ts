import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from 'cheerio';
import { accountPage, extensionSetupPage, guidedOnboardingPage, signupStartPage } from '../src/output/onboarding.js';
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
