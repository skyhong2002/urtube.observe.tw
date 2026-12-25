import type { Page } from 'playwright-core';
import type { Session } from './synthetic.js';

export interface Scenario {
  id: string;
  area: 'public' | 'onboarding' | 'profile' | 'channels' | 'matches' | 'settings' | 'admin' | 'extension';
  label: string;
  path: string;
  session?: Session;
  signup?: boolean;
  lonely?: boolean;
  lang?: 'zh' | 'en';
  only?: 'desktop' | 'mobile' | 'popup';
  status?: number;
  // Data for the extension pages, which run without a real browser extension.
  storage?: Record<string, unknown>;
  act?: (page: Page) => Promise<void>;
}

const open = (selector: string) => async (page: Page) => {
  await page.locator(selector).evaluate(element => { (element as HTMLDetailsElement).open = true; element.scrollIntoView({ block: 'start' }); });
};
const settle = (page: Page) => page.waitForTimeout(250);
const me = '/demo-member';
const token = 'synthetic-connection-code-with-32-characters';
const connected = { captureSettings: { enabled: true, autoSync: true, token, endpoint: 'https://urtube.observe.tw/api/ingest/youtube/capture' }, latestExtensionVersion: '2.1.2' };

export const scenarios: Scenario[] = [
  { id: 'landing', area: 'public', label: '首頁，未登入', path: '/' },
  { id: 'landing-en', area: 'public', label: '首頁，英文', path: '/', lang: 'en' },
  { id: 'landing-member', area: 'public', label: '首頁，已登入', path: '/', session: 'member' },
  { id: 'landing-quiet', area: 'public', label: '首頁，沒有公開成員', path: '/', lonely: true },
  { id: 'signup', area: 'public', label: '註冊與登入', path: '/signup' },
  { id: 'signup-en', area: 'public', label: '註冊與登入，英文', path: '/signup', lang: 'en' },
  { id: 'signup-name', area: 'public', label: '選擇 ID 與名稱', path: '/signup', signup: true, act: settle },
  { id: 'signup-taken', area: 'public', label: '選擇 ID，已被使用', path: '/signup', signup: true, status: 409, act: async page => {
    await page.locator('#handle').fill('demo-mori'); await page.locator('#displayName').fill('新成員');
    await Promise.all([page.waitForNavigation(), page.locator('form button[type=submit]').first().click()]); await settle(page);
  } },
  { id: 'signin-failed', area: 'public', label: 'Google 登入未完成', path: '/auth/google/callback', status: 400 },
  { id: 'privacy', area: 'public', label: '隱私說明', path: '/privacy' },
  { id: 'not-found', area: 'public', label: '找不到頁面', path: '/no-such-page/here', status: 404 },
  { id: 'private-profile', area: 'public', label: '私人檔案，訪客視角', path: '/demo-private', status: 404 },
  { id: 'public-overview', area: 'public', label: '公開檔案總覽，訪客視角', path: '/sample-public' },
  { id: 'public-insights', area: 'public', label: '公開檔案洞察，訪客視角', path: '/sample-public/insights' },

  { id: 'onboarding-setup', area: 'onboarding', label: '開始匯入', path: '/onboarding', session: 'fresh' },
  { id: 'onboarding-scanning', area: 'onboarding', label: '匯入掃描中', path: '/onboarding', session: 'scanning' },
  { id: 'onboarding-reading', area: 'onboarding', label: '掃描中，已收到部分紀錄', path: '/onboarding', session: 'reading', act: settle },
  { id: 'onboarding-updating', area: 'onboarding', label: '已匯入，正在更新', path: '/onboarding', session: 'updating', act: settle },
  { id: 'onboarding-paused', area: 'onboarding', label: 'YouTube 紀錄已暫停', path: '/onboarding', session: 'paused' },
  { id: 'onboarding-signedout', area: 'onboarding', label: 'YouTube 未登入', path: '/onboarding', session: 'signedout' },
  { id: 'onboarding-retry', area: 'onboarding', label: '掃描中斷，需要重試', path: '/onboarding', session: 'retry' },
  { id: 'onboarding-processing', area: 'onboarding', label: '分析處理中', path: '/onboarding', session: 'processing', act: settle },
  { id: 'onboarding-consent', area: 'onboarding', label: '選擇分享範圍', path: '/onboarding', session: 'consent' },
  { id: 'onboarding-consent-en', area: 'onboarding', label: '選擇分享範圍，英文', path: '/onboarding', session: 'consent', lang: 'en' },
  { id: 'onboarding-complete', area: 'onboarding', label: '設定完成', path: '/onboarding', session: 'member' },
  { id: 'extension-setup', area: 'onboarding', label: '連結擴充功能，等待安裝', path: '/extension-setup', session: 'fresh' },
  { id: 'extension-ready', area: 'onboarding', label: '連結擴充功能，可以授權', path: '/extension-setup', session: 'fresh', act: async page => {
    await page.evaluate(() => { (document.querySelector('[data-urtube-provision]') as HTMLElement).dataset.extensionReady = '1'; dispatchEvent(new Event('urtube-extension-ready')); }); await settle(page);
  } },
  { id: 'extension-error', area: 'onboarding', label: '連結擴充功能失敗', path: '/extension-setup', session: 'fresh', act: async page => {
    await page.evaluate(() => { (document.querySelector('[data-urtube-provision]') as HTMLElement).dataset.extensionReady = '1'; dispatchEvent(new Event('urtube-extension-ready')); dispatchEvent(new Event('urtube-provision-error')); }); await settle(page);
  } },
  { id: 'extension-done', area: 'onboarding', label: '擴充功能已連結', path: '/extension-setup', session: 'fresh', act: async page => {
    await page.evaluate(() => { (document.querySelector('[data-urtube-provision]') as HTMLElement).dataset.provisioned = '1'; dispatchEvent(new Event('urtube-provision-done')); }); await settle(page);
  } },

  { id: 'overview', area: 'profile', label: '個人總覽', path: me, session: 'member' },
  { id: 'overview-en', area: 'profile', label: '個人總覽，英文', path: me, session: 'member', lang: 'en' },
  { id: 'overview-empty', area: 'profile', label: '個人總覽，尚未匯入', path: '/demo-empty', session: 'empty' },
  { id: 'overview-pending', area: 'profile', label: '個人總覽，分析中', path: '/demo-pending', session: 'pending', act: settle },
  { id: 'overview-week', area: 'profile', label: '個人總覽，近 7 天', path: `${me}?range=7d`, session: 'member' },
  { id: 'insights', area: 'profile', label: '洞察', path: `${me}/insights`, session: 'member' },
  { id: 'insights-interests', area: 'profile', label: '洞察，興趣', path: `${me}/insights#interests`, session: 'member', act: async page => { await settle(page); await page.evaluate(() => scrollTo(0, 0)); } },
  { id: 'insights-sources', area: 'profile', label: '洞察，頻道', path: `${me}/insights#sources`, session: 'member', act: async page => { await settle(page); await page.evaluate(() => scrollTo(0, 0)); } },
  { id: 'insights-dateonly', area: 'profile', label: '洞察，缺少觀看時間', path: '/demo-dateonly/insights', session: 'dateonly' },
  { id: 'evolution', area: 'profile', label: '興趣演化史', path: '/demo-evolution/insights/evolution?range=all', session: 'evolution', act: settle },
  { id: 'evolution-empty', area: 'profile', label: '興趣演化史，沒有資料', path: '/demo-empty/insights/evolution?range=all', session: 'empty', act: settle },
  { id: 'history', area: 'profile', label: '觀看紀錄', path: `${me}/history`, session: 'member' },
  { id: 'history-search', area: 'profile', label: '觀看紀錄，搜尋結果', path: `${me}/history?range=all&q=${encodeURIComponent('合成器')}`, session: 'member' },
  { id: 'history-month', area: 'profile', label: '觀看紀錄，單一月份', path: `${me}/history?range=all&from=2026-10-01&to=2026-10-31`, session: 'member' },
  { id: 'history-none', area: 'profile', label: '觀看紀錄，沒有結果', path: `${me}/history?range=all&q=${encodeURIComponent('不存在的片名')}`, session: 'member' },
  { id: 'history-invalid', area: 'profile', label: '觀看紀錄，日期錯誤', path: `${me}/history?from=2026-12-20&to=2026-12-01`, session: 'member', status: 400 },
  { id: 'recap', area: 'profile', label: '回顧', path: `${me}/recap`, session: 'member' },
  { id: 'recap-empty', area: 'profile', label: '回顧，沒有資料', path: '/demo-empty/recap', session: 'empty' },
  { id: 'friend-overview', area: 'profile', label: '好友檔案，已登入', path: '/demo-mori', session: 'member' },

  { id: 'channels', area: 'channels', label: '頻道目錄', path: '/channel/', session: 'member' },
  { id: 'channels-none', area: 'channels', label: '頻道目錄，搜尋沒有結果', path: `/channel/?q=${encodeURIComponent('沒有這個頻道')}`, session: 'member' },
  { id: 'channels-solo', area: 'channels', label: '頻道目錄，未開啟探索', path: '/channel/', session: 'optedout' },
  { id: 'channel', area: 'channels', label: '單一頻道', path: '/channel/UCsynthetic0000000000001', session: 'member' },
  { id: 'channel-unwatched', area: 'channels', label: '單一頻道，未開啟探索', path: '/channel/UCsynthetic0000000000011?range=28d', session: 'optedout' },

  { id: 'matches', area: 'matches', label: '配對，所有成員', path: '/matches', session: 'member', act: settle },
  { id: 'matches-en', area: 'matches', label: '配對，英文', path: '/matches', session: 'member', lang: 'en', act: settle },
  { id: 'matches-scope', area: 'matches', label: '配對，切換比較範圍', path: '/matches', session: 'member', act: async page => { await settle(page); const tools = page.locator('details#topic-tools > summary'); if (await tools.count()) await tools.click(); await settle(page); } },
  { id: 'matches-invites', area: 'matches', label: '配對，好友邀請', path: '/matches?view=invites', session: 'member', act: settle },
  { id: 'matches-topic', area: 'matches', label: '配對，主題結果', path: '/matches?view=topics', session: 'member', act: async page => { await page.locator('#detail .mt-card').first().waitFor(); } },
  { id: 'matches-interests', area: 'matches', label: '配對，選擇興趣', path: '/matches', session: 'member', act: async page => { await settle(page); await page.locator('#interests').click(); await page.locator('#editor[open]').waitFor(); await settle(page); } },
  { id: 'matches-failed', area: 'matches', label: '配對服務暫停', path: '/matches?view=topics', session: 'member', act: async page => {
    await page.route('**/api/matching-v3/match*', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"matching_unavailable"}' }));
    await page.reload(); await page.waitForTimeout(500);
  } },
  { id: 'matches-off', area: 'matches', label: '配對，未開啟探索', path: '/matches', session: 'optedout', lonely: true, act: settle },
  { id: 'matches-empty', area: 'matches', label: '配對，還沒有其他人', path: '/matches', session: 'pending', lonely: true, act: settle },
  { id: 'compare', area: 'matches', label: '合拍比較', path: `${me}/compare/demo-mori`, session: 'member' },
  { id: 'request-expired', area: 'matches', label: '好友操作已失效', path: '/matches', session: 'member', status: 400, act: async page => {
    await settle(page);
    await page.evaluate(() => { const form = document.createElement('form'); form.method = 'post'; form.action = '/matches/request'; form.innerHTML = '<input name="actionToken" value="expired">'; document.body.append(form); });
    await Promise.all([page.waitForURL('**/matches/request'), page.evaluate(() => { HTMLFormElement.prototype.submit.call(document.body.lastElementChild as HTMLFormElement); })]);
  } },
  { id: 'crystal-compare', area: 'matches', label: '公開檔案比較，舊連結', path: '/compare?a=sample-public&b=demo-mori' },
  { id: 'crystal-compare-invalid', area: 'matches', label: '公開檔案比較，缺少對象', path: '/compare', status: 400 },
  { id: 'compare-new', area: 'matches', label: '合拍比較，對方沒有資料', path: `${me}/compare/demo-nodata`, session: 'member' },

  { id: 'settings', area: 'settings', label: '設定', path: '/account', session: 'member' },
  { id: 'settings-privacy', area: 'settings', label: '設定，隱私與分享', path: '/account?updated=visibility#settings-privacy', session: 'member', act: settle },
  { id: 'settings-sync', area: 'settings', label: '設定，同步', path: '/account#settings-sync', session: 'member', act: settle },
  { id: 'settings-data', area: 'settings', label: '設定，匯入與匯出', path: '/account#settings-data', session: 'member', act: settle },
  { id: 'settings-advanced', area: 'settings', label: '設定，進階與刪除', path: '/account#settings-advanced', session: 'member', act: async page => { await open('#settings-advanced')(page); await open('#account-delete')(page); await page.evaluate(() => scrollTo(0, 0)); } },
  { id: 'settings-badfile', area: 'settings', label: '設定，匯入檔案格式錯誤', path: '/account#settings-data', session: 'member', act: async page => {
    await settle(page); await page.locator('#takeout').setInputFiles({ name: 'history.txt', mimeType: 'text/plain', buffer: Buffer.from('synthetic') });
    await page.locator('[data-takeout-form] button[type=submit]').click(); await settle(page);
  } },
  { id: 'profile-edit', area: 'settings', label: '編輯個人檔案', path: '/account/profile', session: 'member' },
  { id: 'profile-saved', area: 'settings', label: '編輯個人檔案，已儲存', path: '/account/profile?saved=1', session: 'member' },
  { id: 'profile-error', area: 'settings', label: '編輯個人檔案，連結錯誤', path: '/account/profile', session: 'member', status: 400, act: async page => {
    await page.evaluate(() => { const input = document.querySelector<HTMLInputElement>('input[name=linkUrl]')!; input.type = 'text'; input.form!.noValidate = true; });
    // Typed, not assigned: Save only wakes up after a real edit.
    await page.locator('input[name=linkUrl]').first().fill('not a link');
    await Promise.all([page.waitForNavigation(), page.locator('form[action="/account/profile"] button[type=submit]').first().click()]); await settle(page);
  } },

  { id: 'admin', area: 'admin', label: '資料處理監控', path: '/matching-v3/admin', session: 'admin', act: async page => { await page.locator('#cards .card').first().waitFor(); } },

  { id: 'popup-setup', area: 'extension', label: '擴充功能，尚未連結', path: '/__extension/popup.html', only: 'popup', storage: { captureSettings: { enabled: true } } },
  { id: 'popup-ready', area: 'extension', label: '擴充功能，已同步', path: '/__extension/popup.html', only: 'popup', storage: { ...connected, lifelogSyncStatus: { state: 'complete', lastSuccessAt: '2026-12-23T01:20:00.000Z' }, historyImportStatus: { state: 'complete', endReason: 'end-of-history', events: 1100 } } },
  { id: 'popup-syncing', area: 'extension', label: '擴充功能，掃描中', path: '/__extension/popup.html', only: 'popup', storage: { ...connected, captureQueue: [1, 2, 3], lifelogSyncStatus: { state: 'running', stage: 'progress', syncId: 'synthetic', videos: 420 }, historyImportStatus: { state: 'running', mode: 'full', parentSyncId: 'synthetic', videos: 420 } } },
  { id: 'popup-error', area: 'extension', label: '擴充功能，同步失敗且有新版', path: '/__extension/popup.html', only: 'popup', storage: { ...connected, latestExtensionVersion: '2.2.0', captureStatus: { pending: 12 }, lifelogSyncStatus: { state: 'error', lastError: 'HTTP 401', lastSuccessAt: '2026-12-20T01:20:00.000Z' } } },
  { id: 'extension-options', area: 'extension', label: '擴充功能設定', path: '/__extension/options.html', only: 'desktop', storage: connected },
  { id: 'extension-options-error', area: 'extension', label: '擴充功能設定，連結碼錯誤', path: '/__extension/options.html', only: 'desktop', storage: { captureSettings: { enabled: true, autoSync: true } }, act: async page => { await page.evaluate(() => { document.querySelector('form')!.noValidate = true; }); await page.locator('#token').fill('short'); await page.locator('button[type=submit]').click(); await settle(page); } },
];
