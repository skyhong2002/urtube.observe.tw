import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from 'cheerio';
import { guidedOnboardingState } from '../src/onboarding-flow.js';
import { createApp } from './browser-app.js';
import { matchesPage } from '../src/output/matches.js';
import { guidedOnboardingPage } from '../src/output/onboarding.js';
import { UserRegistry, type User } from '../src/users.js';
import { MATCHING_TAXONOMY } from '../src/youtube/matching.js';
import {
  REGISTRY_CRYSTAL_VERSION,
  type RegistryMatchingCrystal,
} from '../src/youtube/registry-crystal.js';
import type {
  YoutubeProcessingStatus,
} from '../src/youtube/processing.js';
import type { YoutubeProgressImportRow } from '../src/youtube/types.js';

const idleProcessing: YoutubeProcessingStatus = {
  stage: 'done',
  pending: 0,
  metadata: null,
  topics: null,
  estimatedMinutes: null,
  lastImportAt: null,
  lastCycleAt: null,
  lastError: null,
};

function eligibleCrystal(): RegistryMatchingCrystal {
  const name = (key: string) =>
    MATCHING_TAXONOMY.topics.find((topic) => topic.key === key)?.name ?? key;
  return {
    kind: 'matching',
    version: REGISTRY_CRYSTAL_VERSION,
    taxonomyVersion: MATCHING_TAXONOMY.version,
    generatedAt: '2026-09-05T12:00:00.000Z',
    windowDays: 90,
    data: {
      watchEvents: 240,
      uniqueVideos: 90,
      estimatedWatchSeconds: 120_000,
      activeDays: 20,
      topicCoverage: 1,
    },
    topics: [
      { key: 'music', name: name('music'), share: 0.65 },
      { key: 'gaming', name: name('gaming'), share: 0.35 },
    ],
    channels: [{ key: 'shared', name: 'Shared Channel', share: 1 }],
  };
}

function seedWatch(registry: UserRegistry, user: User): void {
  registry.repositoryFor(user).ingestYoutubeArchive({
    archiveHash: `guided-${user.handle}`,
    source: 'takeout',
    watches: [{
      eventId: `guided-${user.handle}`,
      videoId: 'GUIDE000001',
      title: 'Guided fixture',
      url: 'https://www.youtube.com/watch?v=GUIDE000001',
      channelId: 'UCguided',
      channelTitle: 'Guided Channel',
      channelUrl: 'https://www.youtube.com/channel/UCguided',
      watchedAt: '2026-09-05T10:00:00.000Z',
      actualWatchedSeconds: null,
      activityType: 'video',
    }],
    searches: [],
  });
  registry.upsertMatchingCrystal(user, eligibleCrystal());
}

function form(values: Record<string, string | string[]>): RequestInit {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) body.append(key, item);
  }
  return {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  };
}

test('guided onboarding resumes from stored data and records either matching choice', async () => {
  const registry = new UserRegistry(':memory:');
  const app = createApp(registry);
  try {
    const privateUser = registry.createUser('guided-private', 'Private Guide');
    seedWatch(registry, privateUser);
    const privateCookie = `urtube_session=${registry.createSession(privateUser)}`;

    const consent = await app.request('/onboarding', { headers: { cookie: privateCookie } });
    assert.equal(consent.headers.get('cache-control'), 'private, no-store');
    assert.equal(consent.headers.get('x-robots-tag'), 'noindex');
    assert.doesNotMatch(await consent.text(), /selectedTopicKeys|watchEvents|estimatedWatchSeconds|topicCoverage/);
    assert.equal((await app.request('/onboarding/interests', {
      ...form({ taxonomyVersion: String(MATCHING_TAXONOMY.version), selectedTopicKeys: 'music' }),
      headers: { ...form({}).headers, cookie: privateCookie },
    })).status, 404, 'the interests step is gone');
    assert.deepEqual(registry.matchingDimensionsFor(privateUser).excludedTopicKeys, []);

    const consentHtml = await (await app.request('/onboarding', {
      headers: { cookie: privateCookie },
    })).text();
    assert.match(consentHtml, /Discover people and share your page/);
    assert.doesNotMatch(consentHtml, /name="matchingOptIn"[^>]*checked/);
    assert.doesNotMatch(consentHtml, /name="dashboardPublic"[^>]*checked/);
    assert.doesNotMatch(consentHtml, /matchingDisclosure|<select/);

    const finishedPrivate = await app.request('/onboarding/finish', {
      ...form({ preferencesSubmitted: '1' }),
      headers: { ...form({}).headers, cookie: privateCookie },
    });
    assert.equal(finishedPrivate.headers.get('location'), '/guided-private');
    const savedPrivate = registry.userByHandle(privateUser.handle)!;
    assert.equal(savedPrivate.matchingOptIn, false);
    assert.ok(savedPrivate.onboardingCompletedAt);
    const resumed = await app.request('/signup', { headers: { cookie: privateCookie } });
    assert.equal(resumed.headers.get('location'), '/guided-private');

    const joinedUser = registry.createUser('guided-join', 'Join Guide');
    seedWatch(registry, joinedUser);
    const joinedCookie = `urtube_session=${registry.createSession(joinedUser)}`;
    const joined = await app.request('/onboarding/finish', {
      ...form({ preferencesSubmitted: '1', matchingOptIn: '1', dashboardPublic: '1' }),
      headers: { ...form({}).headers, cookie: joinedCookie },
    });
    assert.equal(joined.headers.get('location'), '/matches');
    assert.equal(registry.userByHandle(joinedUser.handle)?.matchingOptIn, true);
    assert.ok(registry.userByHandle(joinedUser.handle)?.onboardingCompletedAt);
  } finally {
    registry.close();
  }
});

test('guided onboarding rejects skipped or forged steps', async () => {
  const registry = new UserRegistry(':memory:');
  const app = createApp(registry);
  try {
    assert.equal((await app.request('/onboarding')).status, 302);
    // No history yet: the flow is still at setup, so finishing is refused.
    const user = registry.createUser('guided-guard', 'Guard');
    const cookie = `urtube_session=${registry.createSession(user)}`;
    const skipped = await app.request('/onboarding/finish', {
      ...form({ preferencesSubmitted: '1', matchingOptIn: '1', dashboardPublic: '1' }),
      headers: { ...form({}).headers, cookie },
    });
    assert.equal(skipped.status, 409);
    assert.equal(registry.matchingDimensionsFor(user).status, 'pending');
  } finally {
    registry.close();
  }
});

test('scan diagnostics and provisional readiness are derived without a second state store', () => {
  const registry = new UserRegistry(':memory:');
  try {
    const user = registry.createUser('guided-state', 'State');
    const dimensions = registry.matchingDimensionsFor(user);
    const scan = (endReason: YoutubeProgressImportRow['endReason'], completedAt: string | null) => ({
      scanId: 'guided-scan-0001',
      observedAt: '2026-09-05T10:00:00.000Z',
      startedAt: '2026-09-05T10:00:00.000Z',
      completedAt,
      mode: 'full' as const,
      videos: 0,
      passes: 1,
      endReason,
      oldestWatchedAt: null,
      newestWatchedAt: null,
      error: null,
      landedUrl: null,
    });
    const state = (latestScan: YoutubeProgressImportRow | null, minutes = 1) => guidedOnboardingState({
      user,
      watchEvents: 0,
      processing: idleProcessing,
      dimensions,
      matchingCrystal: null,
      latestScan,
      now: Date.parse('2026-09-05T10:00:00.000Z') + minutes * 60_000,
    });
    assert.equal(state(scan(null, null)).scanStatus, 'running');
    assert.equal(state(scan(null, null), 59).scanStatus, 'running', 'a full scan may take an hour');
    assert.equal(state(scan(null, null), 90).scanStatus, 'retry', 'a closed browser never reports an end');
    const paused = state(scan('history-paused', '2026-09-05T10:01:00.000Z'));
    assert.equal(paused.scanStatus, 'history-paused');
    assert.match(guidedOnboardingPage(user, paused), /YouTube watch history is paused/);
    assert.match(guidedOnboardingPage(user, paused, 'zh'), /YouTube 觀看紀錄目前暫停/);
    assert.equal(state(scan('signed-out', '2026-09-05T10:01:00.000Z')).scanStatus, 'signed-out');
    assert.equal(state(scan('no-receiver', '2026-09-05T10:01:00.000Z')).scanStatus, 'retry');

    const busy: YoutubeProcessingStatus = {
      ...idleProcessing,
      stage: 'metadata',
      pending: 4,
      metadata: { done: 1, total: 5, pending: 4 },
      estimatedMinutes: 5,
    };
    const processing = guidedOnboardingState({
      user,
      watchEvents: 1,
      processing: busy,
      dimensions,
      matchingCrystal: null,
      latestScan: null,
    });
    assert.equal(processing.step, 'processing');
    assert.equal(processing.provisional, true);
    assert.doesNotMatch(
      matchesPage({ handle: 'guided-state', displayName: 'State' }, '/guided-state', { kind: 'empty' }, 'en', true),
      /candidate order may change/,
    );
  } finally {
    registry.close();
  }
});


test('onboarding independently saves all sharing combinations and preserves them on return', async () => {
  const registry = new UserRegistry(':memory:');
  const app = createApp(registry);
  try {
    for (const matchingOptIn of [true, false]) {
      for (const dashboardPublic of [true, false]) {
        const user = registry.createUser(`sharing-${Number(matchingOptIn)}-${Number(dashboardPublic)}`, 'Sharing', { dashboardPublic: true });
        seedWatch(registry, user);
        const cookie = `urtube_session=${registry.createSession(user)}`;
        const before = await (await app.request('/onboarding', { headers: { cookie } })).text();
        assert.doesNotMatch(before, /name="matchingOptIn"[^>]*checked/);
        assert.match(before, /name="dashboardPublic"[^>]*checked/);
        const preview = load(before);
        assert.equal(preview('[data-sharing-variant]:not([hidden])').attr('data-sharing-variant'), '01');
        assert.equal(registry.userByHandle(user.handle)!.matchingOptIn, false, 'preview does not save consent');
        const values: Record<string, string> = { preferencesSubmitted: '1' };
        if (matchingOptIn) values.matchingOptIn = '1';
        if (dashboardPublic) values.dashboardPublic = '1';
        const result = await app.request('/onboarding/finish', {
          ...form(values), headers: { ...form({}).headers, cookie },
        });
        assert.equal(result.status, 302);
        assert.equal(result.headers.get('location'), matchingOptIn ? '/matches' : `/${user.handle}`);
        const saved = registry.userByHandle(user.handle)!;
        assert.equal(saved.matchingOptIn, matchingOptIn);
        assert.equal(saved.dashboardPublic, dashboardPublic);
        assert.ok(saved.onboardingCompletedAt);
        for (const path of [`/${user.handle}`, `/${user.handle}/insights`]) {
          assert.equal((await app.request(path)).status, dashboardPublic ? 200 : 404);
        }
        for (const page of ['history', 'recap']) {
          assert.equal((await app.request(`/${user.handle}/${page}`)).status, 404, 'raw history stays restricted');
        }
        await app.request('/onboarding', { headers: { cookie } });
        assert.equal(registry.userByHandle(user.handle)!.matchingOptIn, matchingOptIn);
        assert.equal(registry.userByHandle(user.handle)!.dashboardPublic, dashboardPublic);
      }
    }
  } finally {
    registry.close();
  }
});

test('sharing form reflects saved opt-outs, does not refresh during edits, and rejects invalid submissions', async () => {
  const registry = new UserRegistry(':memory:');
  const app = createApp(registry);
  try {
    const user = registry.createUser('sharing-off', 'Off');
    registry.setMatchingPreferences(user.handle, false, 'topics_and_channel');
    seedWatch(registry, user);
    const saved = registry.userByHandle(user.handle)!;
    const state = guidedOnboardingState({ user: saved, watchEvents: 240, processing: idleProcessing,
      dimensions: registry.matchingDimensionsFor(saved), matchingCrystal: eligibleCrystal(), latestScan: null });
    for (const lang of ['en', 'zh'] as const) {
      const page = guidedOnboardingPage(saved, { ...state, scanStatus: 'running' }, lang);
      assert.doesNotMatch(page, /name="(?:matchingOptIn|dashboardPublic)"[^>]*checked/);
      assert.doesNotMatch(page, /setTimeout\(\(\)=>location.reload\(\),15000\)|Insight preview|洞察預覽/);
    }
    const cookie = `urtube_session=${registry.createSession(user)}`;
    for (const values of [{}, { preferencesSubmitted: '1', matchingOptIn: 'invalid' }] as Record<string, string>[]) {
      const result = await app.request('/onboarding/finish', {
        ...form(values), headers: { ...form({}).headers, cookie },
      });
      assert.equal(result.status, 400);
      assert.equal(registry.userByHandle(user.handle)!.onboardingCompletedAt, null);
      assert.equal(registry.userByHandle(user.handle)!.dashboardPublic, false);
    }
  } finally {
    registry.close();
  }
});

test('the import shows what arrived, for how long, and what runs next', () => {
  const registry = new UserRegistry(':memory:');
  try {
    const user = registry.createUser('journey', 'Journey');
    const now = Date.now();
    // Every state is derived from a stored scan, as the page does.
    const page = (scan: Partial<YoutubeProgressImportRow> | null, input: { received?: number; crystal?: RegistryMatchingCrystal; imported?: boolean } = {}) => {
      const latestScan: YoutubeProgressImportRow | null = scan && { scanId: 'journey', observedAt: new Date(now - 12 * 60_000).toISOString(), startedAt: new Date(now).toISOString(),
        completedAt: new Date(now).toISOString(), mode: 'full', videos: 0, passes: 1, endReason: null, oldestWatchedAt: null, newestWatchedAt: null, error: null, landedUrl: null, ...scan };
      const $ = load(guidedOnboardingPage(user, guidedOnboardingState({ user, watchEvents: input.received ?? 1234, processing: idleProcessing,
        dimensions: registry.matchingDimensionsFor(user), matchingCrystal: input.crystal ?? null, latestScan, imported: input.imported }), 'zh'));
      const text = (status: string) => $(`.go-status .${status} > div > strong`).toArray().map((el) => $(el).text());
      return { $, title: $('.go-card h2').first().text(), step: $('.go-progress .current').text(), all: $('.go-status').text(), done: text('done'), current: text('current'), next: text('next'), stopped: text('stopped') };
    };
    const open = { completedAt: null };
    const running = page(open);
    assert.match(running.all, /帳號裡目前有 1,234 筆觀看 · 已進行 12 分鐘/);
    assert.deepEqual([running.done, running.current, running.next], [['擴充功能已連接'], ['正在讀取 YouTube 紀錄'], ['分析主題與配對']]);
    assert.equal(running.step, '匯入紀錄', 'the step bar agrees that importing goes on');
    const waiting = page(open, { received: 0 });
    assert.match(waiting.all, /還沒收到第一批紀錄/);
    assert.doesNotMatch(waiting.all, /現在就能看/);
    for (const endReason of ['history-start', 'covered'] as const) {
      const finished = page({ endReason });
      assert.deepEqual([finished.title, finished.step, finished.done, finished.stopped],
        ['觀看紀錄已匯入', '資料分析', ['擴充功能已連接', '觀看紀錄已匯入'], []], endReason);
    }
    const legacy = page({ endReason: 'end-of-history' });
    assert.equal(legacy.title, '已收到觀看紀錄');
    assert.match(legacy.all, /1,234.*無法確認是否已讀完整份紀錄/);
    assert.equal(page({ endReason: 'end-of-history' }, { imported: true }).title, '觀看紀錄已匯入');
    // A Takeout upload never claims an extension, and the first activity also
    // arrives before any scan exists, so nothing says imported.
    const received = page(null);
    assert.deepEqual([received.title, received.done], ['已收到觀看紀錄', ['已收到觀看紀錄']]);
    assert.doesNotMatch(received.all, /已匯入/);
    const visibleAlways = (result: ReturnType<typeof page>) => assert.equal(result.$('.go-status').closest('[data-processing-status]').length, 0, 'hiding processing notes keeps the fix visible');
    for (const endReason of ['stalled', 'history-paused', 'signed-out', 'no-content'] as const) {
      const stopped = page({ endReason });
      assert.deepEqual([stopped.title, stopped.step, stopped.done, stopped.stopped],
        ['匯入還沒完成', '匯入紀錄', ['擴充功能已連接'], ['上次讀取沒有完成']], endReason);
      visibleAlways(stopped);
      // An update only runs after a full scan, so its failure takes nothing back.
      const update = page({ endReason, mode: 'incremental' }, { imported: true });
      assert.deepEqual([update.title, update.step, update.done, update.stopped],
        ['觀看紀錄已匯入', '資料分析', ['擴充功能已連接', '觀看紀錄已匯入'], ['最近一次更新沒有完成']], endReason);
      visibleAlways(update);
    }
    // The mode is stored only when a scan ends, so these are told apart by the
    // earlier full read alone: updating, and a browser closed during an update.
    const updating = page({ ...open, mode: null }, { imported: true });
    assert.deepEqual([updating.title, updating.step, updating.done, updating.current, updating.stopped],
      ['觀看紀錄已匯入', '資料分析', ['擴充功能已連接', '觀看紀錄已匯入'], ['正在更新最近的紀錄', '分析主題與配對'], []]);
    const longAgo = { ...open, mode: null, observedAt: new Date(now - 90 * 60_000).toISOString() };
    const cutOff = page(longAgo, { imported: true });
    assert.deepEqual([cutOff.title, cutOff.step, cutOff.stopped], ['觀看紀錄已匯入', '資料分析', ['最近一次更新沒有完成']]);
    const firstCutOff = page(longAgo);
    assert.deepEqual([firstCutOff.title, firstCutOff.step, firstCutOff.stopped], ['匯入還沒完成', '匯入紀錄', ['上次讀取沒有完成']]);
    // Each ending names the step that works in the extension after it.
    assert.match(firstCutOff.all, /還沒有回報完成.*「停止同步新紀錄」（舊版是「取消同步」）就先按它，再按「立即同步」/);
    assert.match(page({ endReason: 'segment-limit' }).all, /按「重新掃描全部紀錄」.*全部掃完後這裡才會更新/);
    assert.match(page({ endReason: 'stalled' }).all, /按「立即同步」，再讀一次/);
    const setupSteps = (scan: Partial<YoutubeProgressImportRow>) => page(scan, { received: 0 }).$('.go-steps').text();
    assert.match(setupSteps(longAgo), /「停止同步新紀錄」（舊版是「取消同步」）就先按它，再按「立即同步」/);
    assert.match(setupSteps({ endReason: 'segment-limit' }), /按「重新掃描全部紀錄」.*全部掃完後這裡才會更新/);
    assert.match(setupSteps({ endReason: 'error' }), /按「立即同步」，再讀一次/);
    assert.equal(page({ endReason: 'error' }, { received: 0 }).$('.btn-primary[href="/extension-setup"]').not('.go-other *').length, 0, 'reconnecting is not the main way on');
    assert.equal(page({ endReason: 'no-content' }, { received: 0 }).title, '還沒有找到紀錄');
    const crystal = eligibleCrystal();
    assert.match(page(open, { crystal }).$('.go-note[role=status]').text(), /還在讀取紀錄/);
    assert.match(page({ endReason: 'stalled' }, { crystal }).$('.go-note[role=status]').text(), /上次讀取沒有完成/);
    for (const [scan, imported] of [[{ endReason: 'history-start' }, true], [open, true], [{ endReason: 'stalled' }, true]] as const) {
      assert.equal(page(scan, { crystal, imported }).$('.go-note[role=status]').length, 0, 'an update never interrupts the sharing step');
    }
  } finally { registry.close(); }
});

test('the onboarding page reads coverage once, and only the page does', async () => {
  const registry = new UserRegistry(':memory:');
  const app = createApp(registry);
  try {
    const user = registry.createUser('coverage', 'Coverage');
    const repository = registry.repositoryFor(user);
    const now = Date.now();
    const scan = (scanId: string, minutesAgo: number, endReason: 'history-start' | null) => repository.ingestYoutubeProgress({
      scanId, observedAt: new Date(now - minutesAgo * 60_000).toISOString(), items: [], complete: Boolean(endReason),
      ...(endReason ? { summary: { mode: 'full', videos: 1, passes: 1, endReason, oldestWatchedAt: null, newestWatchedAt: null, error: null, landedUrl: null } } : {}),
    } as Parameters<typeof repository.ingestYoutubeProgress>[0]);
    repository.ingestYoutubeArchive({ archiveHash: 'coverage', source: 'takeout', searches: [], watches: [{ eventId: 'coverage-1', videoId: 'COVERAGE001', title: 'Synthetic',
      url: 'https://www.youtube.com/watch?v=COVERAGE001', channelTitle: 'Synthetic', channelUrl: null, channelId: null, watchedAt: '2026-09-01T04:00:00.000Z', actualWatchedSeconds: null, activityType: 'video' }] });
    const headers = { cookie: `urtube_session=${registry.createSession(user)}` };
    const title = async () => load(await (await app.request('/onboarding?lang=zh', { headers })).text())('.go-card h2').first().text();
    scan('first-scan-0001', 5, null);
    assert.equal(await title(), '正在匯入觀看紀錄');
    scan('first-scan-0001', 5, 'history-start');
    scan('second-scan-001', 1, null);
    assert.equal(await title(), '觀看紀錄已匯入');
    let reads = 0;
    const shared = registry.repositoryFor(user), original = shared.youtubeHistoryCoverage.bind(shared);
    shared.youtubeHistoryCoverage = () => { reads++; return original(); };
    await app.request('/onboarding', { headers });
    assert.equal(reads, 1);
    await app.request('/onboarding/finish', { method: 'POST', headers });
    assert.equal(reads, 1, 'submitting reads nothing extra');
  } finally { registry.close(); }
});
