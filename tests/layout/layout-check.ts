// Computed-layout checks for the public and signed-in pages, run in a real
// browser:
//   npm run test:layout
// Kept out of `npm test` (no `.test.` in the file name) because it needs a
// Chromium binary. Set URTUBE_LAYOUT_CHROMIUM to a chrome/headless-shell
// executable, or install one with `npx playwright-core install chromium`.
//
// URTUBE_LAYOUT_FAILURES=<dir> saves masked screenshots on failures.
// URTUBE_LAYOUT_SUMMARY=1 prints header and page heights per page and width;
// URTUBE_LAYOUT_SCREENSHOTS=<dir> also saves full-page screenshots, and
// URTUBE_LAYOUT_HTML=<dir> the rendered HTML of each page.
//
// Pages are rendered from synthetic data only: the landing page from a made-up
// CommunityStats object; /signup, /privacy and a 404 through the app with an
// empty in-memory database; and the signed-in pages (dashboard with and
// without finished analysis, insights, history, recap, a channel page,
// /matches, /account, extension setup and each onboarding step) through the
// app with made-up members, videos, topics and interest profiles in an
// in-memory registry and test sessions. Every <details> on a page is opened
// before it is measured.
//
// Nothing touches the network. The browser's requests are answered from
// memory and anything for another origin is aborted; on the server side the
// app gets synthetic channel tag lists, avatars, channel metadata and a
// compute stub, and global fetch is replaced by one that refuses and records
// any outbound request. The run prints how many requests were intercepted and
// fails if the app tried to reach the network.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core';
import { seedEvolution } from '../evolution-fixture.js';
import { serve } from '@hono/node-server';
import { config } from '../../src/config.js';
import { createApp } from '../../src/index.js';
import { historyPage } from '../../src/output/history.js';
import { messages, type Lang } from '../../src/output/i18n.js';
import { guidedOnboardingPage } from '../../src/output/onboarding.js';
import { landingContent } from '../../src/output/landing.js';
import { primaryNav, shell, type ShellNavItem } from '../../src/output/pages.js';
import { UserRegistry, type User } from '../../src/users.js';
import { communityStatsProvider, type CommunityChannel, type CommunityStats } from '../../src/youtube/community.js';
import { GENRES, settings as matchingV3Settings, version as matchingV3Version, type Profile } from '../../src/matching-v3/model.js';
import type { Compute } from '../../src/matching-v3/compute.js';
import { MATCHING_CANDIDATE_PAGE_SIZE } from '../../src/youtube/candidates.js';
import { MATCHING_TAXONOMY } from '../../src/youtube/matching.js';
import { REGISTRY_CRYSTAL_VERSION, type RegistryMatchingCrystal } from '../../src/youtube/registry-crystal.js';
import { TAG_POLICY, type TagListSnapshot } from '../../src/youtube/taglists.js';
import type { YoutubeVideoMetadata } from '../../src/youtube/types.js';

const ORIGIN = 'http://layout.test';
// 751 and 760 sit between the landing page's sticky breakpoint and the
// two-row header breakpoint, which once disagreed.
const WIDTHS = [320, 360, 390, 414, 751, 760, 768, 1440] as const;
const HEIGHTS: Record<number, number> = { 320: 568, 360: 740, 390: 844, 414: 896, 751: 1024, 760: 1024, 768: 1024, 1440: 900 };
const LANGS = ['en', 'zh'] as const;
// Phones get a one-row header; signed-in destinations sit in a bottom bar.
const PHONE_HEADER_MAX = 64;
const MIN_FONT_PX = 12;
// Controls (header links, buttons, form fields, summaries, block links) need
// the product's 44px touch target; links inside running text need 24px.
const MIN_CONTROL_PX = 44;
const MIN_INLINE_LINK_PX = 24;
// WCAG AA text contrast: 4.5:1, or 3:1 for large text.
const MIN_CONTRAST = 4.5;
const MIN_LARGE_CONTRAST = 3;

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const names = ['Open Lab', 'Sound Room with a Rather Long Channel Name', 'Design Notes', 'Small Adventures', '料理研究所 Kitchen Lab', 'Science Hour', 'Night Drive Radio', 'Maps & Places', 'Quiet Piano', 'Retro Games Archive', 'Daily Typography', 'Weekend Hikes'];
const channels: CommunityChannel[] = names.map((name, index) => ({
  id: 'UC' + String.fromCharCode(97 + index).repeat(22),
  name,
  members: index % 3 === 0 ? 7 : 3,
  watches: 240 - index * 13,
  estimatedWatchSeconds: (60 - index * 3) * 3600,
  thumbnailUrl: '',
}));
const stats = (generatedAt: string): CommunityStats => ({
  status: 'ready', generatedAt, publicMembers: 12, activeMembers: 11, watches: 4210, channels: 380, estimatedWatchSeconds: 920 * 3600,
  topChannels: channels, topDurationChannels: channels, topWatchedChannels: [...channels].reverse(),
  profiles: Array.from({ length: 6 }, (_, index) => ({ handle: `sample-${index + 1}`, displayName: `Sample Member ${index + 1}` })),
});
const fresh = stats(new Date(NOW - 5 * 60_000).toISOString());
const delayed = stats(new Date(NOW - 2 * 3600_000).toISOString());

const PUBLIC_KINDS = ['home', 'home-signed-in', 'home-delayed', 'signup', 'privacy', '404'] as const;
const SIGNED_IN_KINDS = ['dashboard', 'dashboard-unavailable', 'insights', 'insights-interests', 'insights-sources', 'evolution', 'history', 'recap', 'channel', 'matches', 'account', 'extension-setup', 'onboarding-setup', 'onboarding-processing', 'onboarding-consent'] as const;
type PageKind = typeof PUBLIC_KINDS[number] | typeof SIGNED_IN_KINDS[number] | 'regression-long-label' | 'regression-small-button' | 'regression-hidden-details';
interface Rendered { kind: PageKind; lang: Lang; status: number; body: string }

function landing(lang: Lang, signedIn: boolean, data: CommunityStats, nav?: ShellNavItem[]): string {
  const t = messages(lang);
  const action = signedIn ? `<a class="lp-primary" href="/sample-1">${t.landingMyDashboard}</a>` : `<a class="lp-primary" href="/signup">${t.landingCta}</a>`;
  const other = lang === 'zh' ? 'en' : 'zh';
  const navItems = nav ?? primaryNav(lang, signedIn
    ? { dashboardHref: '/sample-1', languageHref: `/?lang=${other}` }
    : { exampleHref: '/sample-1', languageHref: `/?lang=${other}` });
  return shell(lang === 'zh' ? '你的 YouTube 人生，都記得。' : 'Your YouTube life, remembered.', landingContent(lang, action, data, NOW), navItems, '', lang, '/');
}

// Synthetic members for the signed-in pages. Channel, video, tag and topic
// names are made up; watch times are spread over the months before the test
// runs.
const syntheticChannels = ['Open Lab', 'Sound Room', 'Design Notes', 'Small Adventures', '料理研究所 Kitchen Lab', 'Science Hour'];
const syntheticChannelId = (index: number) => 'UClayout' + String(index).padStart(16, '0');
const syntheticTags = [['synth', 'modular', 'live set'], ['piano', 'ambient'], ['typography', 'layout', 'grid'], ['hiking', 'trail'], ['recipe', '料理', 'noodles'], ['physics', 'space', 'telescope']];
const syntheticCategories = ['28', '10', '27', '19', '26', '28'];

function seedHistory(registry: UserRegistry, user: User, count: number): void {
  const start = Date.now();
  registry.repositoryFor(user).ingestYoutubeArchive({
    archiveHash: `layout-${user.handle}`,
    source: 'takeout',
    watches: Array.from({ length: count }, (_, index) => {
      const channel = index % syntheticChannels.length;
      const channelId = syntheticChannelId(channel);
      const videoId = 'LAYOUT' + String(index).padStart(5, '0');
      return {
        eventId: `layout-${user.handle}-${index}`,
        videoId,
        title: `Synthetic video ${index + 1} about ${syntheticChannels[channel]}`,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        channelId,
        channelTitle: syntheticChannels[channel]!,
        channelUrl: `https://www.youtube.com/channel/${channelId}`,
        watchedAt: new Date(start - (index * 17 + 3) * 3600_000).toISOString(),
        actualWatchedSeconds: 300 + (index * 97) % 1500,
        activityType: 'video' as const,
      };
    }),
    searches: [],
  });
}

// Finished analysis for a member: video information for every watched video
// and channel, personal topics, and a complete interest profile. This is the
// state most members see, with the densest charts.
function seedAnalysis(registry: UserRegistry, user: User, count: number, v3Version: string): void {
  const repository = registry.repositoryFor(user);
  const metadataHash = (index: number) => `layout-metadata-${index}`;
  const videos: YoutubeVideoMetadata[] = Array.from({ length: count }, (_, index) => {
    const channel = index % syntheticChannels.length;
    const videoId = 'LAYOUT' + String(index).padStart(5, '0');
    return {
      videoId,
      title: `Synthetic video ${index + 1} about ${syntheticChannels[channel]}`,
      channelId: syntheticChannelId(channel),
      channelTitle: syntheticChannels[channel]!,
      description: 'Synthetic description.',
      tags: syntheticTags[channel]!,
      thumbnailUrl: '',
      // A mix of short-form, regular and long videos.
      durationSeconds: index % 5 === 0 ? 45 : index % 7 === 0 ? 5400 : 600 + (index * 53) % 1200,
      publishedAt: new Date(Date.now() - (index * 17 + 400) * 3600_000).toISOString(),
      categoryId: syntheticCategories[channel]!,
      availability: 'available',
      isLivestream: index % 11 === 0,
      viewCount: 1000 * (index + 1) ** 2,
      metadataHash: metadataHash(index),
    };
  });
  repository.upsertYoutubeVideoMetadata(videos);
  repository.upsertYoutubeChannelMetadata(syntheticChannels.map((name, index) => ({
    channelId: syntheticChannelId(index), name, thumbnailUrl: '',
    statistics: { subscriberCount: 5000 * 10 ** (index % 4), hiddenSubscriberCount: false, videoCount: 120 + index, viewCount: 2_000_000 * (index + 1), publishedAt: '2015-03-01T00:00:00Z', topicCategories: [] },
  })));
  const topics = repository.replaceYoutubeTaxonomy([
    ['science-explainers', 'Science explainers'], ['ambient-music', 'Ambient music'], ['graphic-design', 'Graphic design'],
    ['outdoor-trips', 'Outdoor trips'], ['home-cooking', 'Home cooking 家常料理'],
  ].map(([slug, name]) => ({ version: 1, slug: slug!, name: name!, description: `Synthetic topic: ${name}` })));
  for (const video of videos) {
    const channel = syntheticChannels.indexOf(video.channelTitle!);
    repository.saveYoutubeVideoTopics(video.videoId, [{ topicId: topics[channel % topics.length]!.id, rank: 1, confidence: 0.9 }], 'layout-test', 'layout-test', video.metadataHash);
  }
  const store = registry.matchingV3Store();
  const genres = Object.fromEntries(GENRES.map((genre, index) => [genre, {
    status: 'ready' as const, videoCount: 12 + index * 3, retainedCoverage: 0.8, totalMass: 1,
    clusters: [0, 1].map(cluster => ({
      centroid: [0.1 * cluster, 0.2], mass: 0.5, share: cluster ? 0.4 : 0.6,
      tags: syntheticTags.slice(cluster * 3, cluster * 3 + 3).flat().map((text, rank) => ({ text, count: 9 - rank, generatedCount: 0 })),
    })),
  }]));
  const profile: Profile = {
    version: v3Version, sourceFingerprint: `layout-${user.handle}`, builtAt: new Date().toISOString(),
    complete: true, processedVideos: count, totalVideos: count, genres,
  } as Profile;
  store.schedule(user.id, profile.sourceFingerprint, profile.version);
  const job = store.claim()!;
  store.finish(job, profile);
  store.savePreferences(user.id, { genres: ['Music', 'Education'], topics: [] });
}

// Channel tag lists that /insights would otherwise download.
const tagListSnapshot: TagListSnapshot = {
  lists: {
    news: new Set([syntheticChannelId(5)]), editorial: new Set([syntheticChannelId(2)]), editorialShows: new Set([syntheticChannelId(2)]),
    blue: new Set([syntheticChannelId(0)]), green: new Set([syntheticChannelId(1)]), white: new Set(), red: new Set(),
  },
  provenance: {
    sourceUrl: 'https://tag-lists.layout.test/channels', sourceUpdatedAt: '2026-11-11 08:00:00',
    fetchedAt: '2026-11-11T08:00:01.000Z', membershipVersion: 'sha256:layout', policyVersion: TAG_POLICY.version,
    policyUrl: TAG_POLICY.url, reportUrl: TAG_POLICY.reportUrl,
  },
};

const syntheticAvatar = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8a6d5a"/></svg>');
const offlineCompute: Compute = {
  ready: async () => false,
  cluster: async () => { throw new Error('layout test: compute is offline'); },
  compare: async () => { throw new Error('layout test: compute is offline'); },
};

// Outbound requests the app tried to make while rendering. Global fetch is
// replaced for the duration of the run; nothing may leave the process.
const blockedServerRequests: string[] = [];
const realFetch = globalThis.fetch;
function refuseNetwork(): void {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    blockedServerRequests.push(url.host);
    throw new Error(`layout test: outbound request to ${url.host} refused`);
  }) as typeof fetch;
}

function eligibleCrystal(shares: [string, number][]): RegistryMatchingCrystal {
  const name = (key: string) => MATCHING_TAXONOMY.topics.find(topic => topic.key === key)?.name ?? key;
  return {
    kind: 'matching',
    version: REGISTRY_CRYSTAL_VERSION,
    taxonomyVersion: MATCHING_TAXONOMY.version,
    generatedAt: new Date().toISOString(),
    windowDays: 90,
    data: { watchEvents: 240, uniqueVideos: 90, estimatedWatchSeconds: 120_000, activeDays: 20, topicCoverage: 1 },
    topics: shares.map(([key, share]) => ({ key, name: name(key), share })),
    channels: [{ key: 'open-lab', name: 'Open Lab', share: 1 }],
  };
}

// Signed-in pages, rendered by the app for made-up members in an in-memory
// registry. Returns the session cookie each page is requested with.
function signedInFixture(registry: UserRegistry, v3Version: string): Record<typeof SIGNED_IN_KINDS[number], { path: string; cookie: string }> {
  const session = (user: User) => `urtube_session=${registry.createSession(user)}`;
  const member = registry.createUser('layout-member', 'Alex Sample Member');
  seedHistory(registry, member, 120);
  seedAnalysis(registry, member, 120, v3Version);
  registry.upsertMatchingCrystal(member, eligibleCrystal([['music', 0.5], ['gaming', 0.3], ['education', 0.2]]));
  registry.completeOnboarding(member.handle, true, 'topics_and_channel', true);
  for (const [handle, name, shares] of [['layout-mia', 'Mia Sample', [['music', 0.6], ['education', 0.4]]], ['layout-sam', 'Sam Sample With A Longer Display Name', [['gaming', 0.7], ['music', 0.3]]]] as const) {
    const friend = registry.createUser(handle, name);
    seedHistory(registry, friend, 40);
    registry.upsertMatchingCrystal(friend, eligibleCrystal(shares.map(([key, share]) => [key, share])));
    registry.completeOnboarding(friend.handle, true, 'topics_and_channel', true);
  }
  // A member whose analysis has not run: video information and interest
  // analysis are unavailable, so the processing notice reports a problem.
  const waiting = registry.createUser('layout-waiting', 'Waiting Sample Member');
  seedHistory(registry, waiting, 120);
  registry.completeOnboarding(waiting.handle, true, 'topics_and_channel', true);
  const fresh = registry.createUser('layout-new', 'New Sample');
  const processing = registry.createUser('layout-processing', 'Processing Sample');
  seedHistory(registry, processing, 20);
  const consent = registry.createUser('layout-consent', 'Consent Sample');
  seedHistory(registry, consent, 60);
  registry.upsertMatchingCrystal(consent, eligibleCrystal([['music', 0.65], ['gaming', 0.35]]));
  const memberCookie = session(registry.userByHandle(member.handle)!);
  return {
    dashboard: { path: `/${member.handle}`, cookie: memberCookie },
    'dashboard-unavailable': { path: `/${waiting.handle}`, cookie: session(registry.userByHandle(waiting.handle)!) },
    insights: { path: `/${member.handle}/insights`, cookie: memberCookie },
    'insights-interests': { path: `/${member.handle}/insights`, cookie: memberCookie },
    'insights-sources': { path: `/${member.handle}/insights`, cookie: memberCookie },
    evolution: { path: `/${member.handle}/insights/evolution`, cookie: memberCookie },
    history: { path: `/${member.handle}/history`, cookie: memberCookie },
    recap: { path: `/${member.handle}/recap`, cookie: memberCookie },
    channel: { path: `/channel/${syntheticChannelId(0)}`, cookie: memberCookie },
    matches: { path: '/matches', cookie: memberCookie },
    account: { path: '/account', cookie: memberCookie },
    'extension-setup': { path: '/extension-setup', cookie: memberCookie },
    'onboarding-setup': { path: '/onboarding', cookie: session(fresh) },
    'onboarding-processing': { path: '/onboarding', cookie: session(processing) },
    'onboarding-consent': { path: '/onboarding', cookie: session(consent) },
  };
}

// The registry and app stay open while the browser runs so member avatars can
// be served from memory.
async function renderAll(): Promise<{ pages: Map<string, Rendered>; app: ReturnType<typeof createApp>; registry: UserRegistry }> {
  const pages = new Map<string, Rendered>();
  const registry = new UserRegistry(':memory:');
  const v3 = matchingV3Settings({ MATCHING_V3_ENABLED: 'true' });
  const app = createApp(registry, {
    matchingV3: { settings: v3, compute: offlineCompute },
    loadTagLists: async () => tagListSnapshot,
    avatarService: { avatarFor: async () => ({ body: syntheticAvatar, contentType: 'image/svg+xml', source: 'fallback' }) },
    loadChannelMetadata: async () => null,
  });
  const signedIn = signedInFixture(registry, matchingV3Version(v3));
  for (const lang of LANGS) {
    const add = (kind: PageKind, status: number, body: string) => pages.set(`/${kind}/${lang}`, { kind, lang, status, body });
    add('home', 200, landing(lang, false, fresh));
    add('home-signed-in', 200, landing(lang, true, fresh));
    add('home-delayed', 200, landing(lang, false, delayed));
    for (const [kind, path] of [['signup', '/signup'], ['privacy', '/privacy'], ['404', '/no-such-page/for-layout']] as const) {
      const response = await app.request(`${path}?lang=${lang}`);
      add(kind, response.status, await response.text());
    }
    for (const kind of SIGNED_IN_KINDS) {
      const { path, cookie } = signedIn[kind];
      const response = await app.request(`${path}${path.includes('?') ? '&' : '?'}lang=${lang}`, { headers: { cookie } });
      add(kind, response.status, await response.text());
    }
  }
  // Negative control: the phone header must notice a label that is too long
  // (the regression that once pushed the language switch off screen).
  const long = primaryNav('en', { exampleHref: '/sample-1', languageHref: '/?lang=zh' })
    .map(item => item.shortLabel ? { ...item, shortLabel: undefined } : item);
  pages.set('/regression-long-label/en', { kind: 'regression-long-label', lang: 'en', status: 200, body: landing('en', false, fresh, long) });
  // Negative control: a 40px-tall button must fail the 44px control check.
  const small = landing('en', false, fresh).replace('</style>', '.lp-hero .lp-actions>a{min-height:0;padding-block:8px;height:40px}</style>');
  pages.set('/regression-small-button/en', { kind: 'regression-small-button', lang: 'en', status: 200, body: small });
  // Negative control: problems inside a closed <details> and a focusable
  // element without a name must both be caught.
  const hidden = landing('en', false, fresh).replace('</main>', '<details><summary>More</summary><button type="button" style="height:30px;min-height:0">Tiny</button><span style="font-size:9px">Fine print</span></details><div class="regression-unnamed" tabindex="0" style="width:48px;height:48px"></div><p style="opacity:.35">Faint text</p></main>');
  pages.set('/regression-hidden-details/en', { kind: 'regression-hidden-details', lang: 'en', status: 200, body: hidden });
  return { pages, app, registry };
}

interface Report {
  failures: string[];
  headerHeight: number;
  docHeight: number;
  contrastUnchecked: number;
  google?: { height: number; lines: number };
}

// Runs inside the page. Returns human-readable failures plus a few metrics.
async function inspect(page: Page, kind: PageKind): Promise<Report> {
  return page.evaluate(({ kind, minFont, minControl, minInline, minContrast, minLargeContrast, phoneHeaderMax }) => {
    const failures: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const describe = (element: Element) => {
      const text = (element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return `<${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? '.' + element.className.split(' ')[0] : ''}> "${text}"`;
    };
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none') return false;
      if (element.closest('details:not([open])') && !element.closest('summary')) return false;
      return true;
    };

    // 1. Header: every item fully inside the viewport, not clipped, no overlap,
    //    and keyboard order follows the visual reading order.
    const header = document.querySelector('.site-header')!;
    // Signed-in phones hide the header destinations: the bottom bar has them.
    const items = [header.querySelector('.site-brand')!, ...header.querySelectorAll('.site-nav a')].filter(visible);
    const rects = items.map(item => item.getBoundingClientRect());
    items.forEach((item, index) => {
      const rect = rects[index]!;
      if (rect.left < -0.5 || rect.right > vw + 0.5 || rect.top < -0.5) failures.push(`header item outside viewport: ${describe(item)} [${Math.round(rect.left)}–${Math.round(rect.right)} of ${vw}]`);
      if (item.scrollWidth > item.clientWidth + 1) failures.push(`header item text clipped: ${describe(item)}`);
      for (let other = index + 1; other < items.length; other++) {
        const b = rects[other]!;
        const overlapX = Math.min(rect.right, b.right) - Math.max(rect.left, b.left);
        const overlapY = Math.min(rect.bottom, b.bottom) - Math.max(rect.top, b.top);
        if (overlapX > 0.5 && overlapY > 0.5) failures.push(`header items overlap: ${describe(item)} and ${describe(items[other]!)}`);
      }
    });
    const visualOrder = items.map((item, index) => ({ index, rect: rects[index]! }))
      .sort((a, b) => Math.abs(a.rect.top - b.rect.top) > 8 ? a.rect.top - b.rect.top : a.rect.left - b.rect.left)
      .map(entry => entry.index);
    if (visualOrder.some((value, index) => value !== index)) failures.push(`header tab order differs from visual order: visual ${visualOrder.join(',')}`);
    const headerHeight = header.getBoundingClientRect().height;
    // One row, for anonymous and signed-in menus alike.
    if (vw <= 480 && headerHeight > phoneHeaderMax) failures.push(`phone header is ${Math.round(headerHeight)}px tall (max ${phoneHeaderMax})`);
    // A header that wraps onto two rows scrolls away instead of staying fixed
    // over the content.
    const headerPosition = getComputedStyle(header).position;
    const stacked = header.querySelector('.site-nav')!.getBoundingClientRect().top >= rects[0]!.bottom - 1;
    if (stacked && (headerPosition === 'sticky' || headerPosition === 'fixed')) failures.push(`two-row ${Math.round(headerHeight)}px header stays fixed on screen (${headerPosition})`);

    // 1b. Bottom bar: on narrow signed-in pages every destination is visible,
    //     inside the viewport, and the page can scroll clear of the bar.
    const tabs = document.querySelector('.site-tabs');
    if (tabs) {
      const links = [...tabs.querySelectorAll('a')];
      const shown = links.filter(visible);
      const headerShown = [...header.querySelectorAll('.site-nav a:not(.nav-lang)')].filter(visible);
      if (shown.length + headerShown.length !== links.length) failures.push(`destinations shown ${shown.length} in the bar and ${headerShown.length} in the header, expected ${links.length} in one place`);
      if (shown.length) {
        const bar = tabs.getBoundingClientRect();
        if (Math.abs(bar.bottom - vh) > 1) failures.push(`bottom bar ends at ${Math.round(bar.bottom)} of ${vh}`);
        for (const link of shown) {
          const rect = link.getBoundingClientRect();
          if (rect.left < -0.5 || rect.right > vw + 0.5 || link.scrollWidth > link.clientWidth + 1) failures.push(`bottom bar item clipped: ${describe(link)}`);
        }
        const reserved = parseFloat(getComputedStyle(document.body).paddingBottom);
        if (reserved < bar.height - 1) failures.push(`page reserves ${reserved}px for a ${Math.round(bar.height)}px bottom bar`);
      }
    }

    // 2. No horizontal page scroll.
    const scrollWidth = document.documentElement.scrollWidth;
    if (scrollWidth > vw) failures.push(`horizontal overflow: scrollWidth ${scrollWidth} > ${vw}`);

    // 3. No visible text below the minimum size.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const small = new Set<string>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest('script,style,noscript') || !visible(parent)) continue;
      const size = parseFloat(getComputedStyle(parent).fontSize);
      if (size < minFont) small.add(`${size}px ${describe(parent)}`);
    }
    for (const entry of small) failures.push(`text below ${minFont}px: ${entry}`);

    // 3b. Text contrast against the composited background (WCAG AA), with the
    //     opacity of the text and its ancestors applied to the ink. Text over
    //     an image or gradient has no single background colour: it is counted
    //     as unchecked and reported in the summary, not passed silently.
    const parseColor = (value: string): [number, number, number, number] | null => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
      return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
    };
    const over = (top: [number, number, number, number], bottom: [number, number, number]): [number, number, number] =>
      [0, 1, 2].map(index => top[index]! * top[3] + bottom[index]! * (1 - top[3])) as [number, number, number];
    const luminance = (rgb: [number, number, number]) => {
      const [r, g, b] = rgb.map(channel => { const c = channel / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const backgroundOf = (element: Element): [number, number, number] | null => {
      const layers: [number, number, number, number][] = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (node !== document.body && node !== document.documentElement && style.backgroundImage !== 'none') return null;
        const color = parseColor(style.backgroundColor);
        if (color && color[3] > 0) {
          layers.push(color);
          if (color[3] >= 1) break;
        }
      }
      let base: [number, number, number] = [255, 255, 255];
      for (const layer of layers.reverse()) base = over(layer, base);
      return base;
    };
    const effectiveOpacity = (element: Element) => {
      let opacity = 1;
      for (let node: Element | null = element; node; node = node.parentElement) opacity *= parseFloat(getComputedStyle(node).opacity);
      return opacity;
    };
    const lowContrast = new Set<string>();
    let contrastUnchecked = 0;
    const contrastWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = contrastWalker.nextNode(); node; node = contrastWalker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest('script,style,noscript,[aria-hidden="true"],[aria-disabled="true"],:disabled') || !visible(parent)) continue;
      const style = getComputedStyle(parent);
      const background = backgroundOf(parent);
      const ink = parseColor(style.color);
      if (!background || !ink) { contrastUnchecked++; continue; }
      const text = over([ink[0], ink[1], ink[2], ink[3] * effectiveOpacity(parent)], background);
      const [light, dark] = [luminance(text), luminance(background)].sort((a, b) => b - a);
      const ratio = (light! + 0.05) / (dark! + 0.05);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const needed = large ? minLargeContrast : minContrast;
      if (ratio < needed) lowContrast.add(`${ratio.toFixed(2)}:1 ${describe(parent)}`);
    }
    for (const entry of lowContrast) failures.push(`text contrast below AA: ${entry}`);

    // 4. Touch targets. Controls need minControl in both directions: header
    //    links, buttons, form fields, summaries, and links drawn as buttons,
    //    pills or cards (with a background or border). Other links (in
    //    running text, lists and word clouds) need minInline.
    const filled = (style: CSSStyleDeclaration) => (parseColor(style.backgroundColor)?.[3] ?? 0) > 0
      || style.backgroundImage !== 'none'
      || ['Top', 'Right', 'Bottom', 'Left'].some(side => parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 && style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none');
    const targets = document.querySelectorAll('a[href],button,summary,input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"]),[role=button],[role=tab]');
    const nameOf = (element: Element): string => {
      const labelledBy = element.getAttribute('aria-labelledby');
      const fromIds = labelledBy ? labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ') : '';
      const id = element.id;
      return (element.getAttribute('aria-label') || fromIds || (element as HTMLElement).innerText || element.textContent || element.getAttribute('title')
        || [...element.querySelectorAll('img[alt]')].map(image => image.getAttribute('alt')).join(' ')
        || (id ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent : '') || element.closest('label')?.textContent
        || element.getAttribute('placeholder') || (element.matches('input[type=submit],input[type=button]') ? (element as HTMLInputElement).value : '') || '').trim();
    };
    for (const target of targets) {
      if (!visible(target) || target.classList.contains('skip-link')) continue;
      // A checkbox or radio is operated through its label.
      const box = target.matches('input[type=checkbox],input[type=radio]') ? target.closest('label') ?? target : target;
      const rect = box.getBoundingClientRect();
      const textLink = target.tagName === 'A' && !target.closest('.site-header') && !filled(getComputedStyle(target));
      const min = textLink ? minInline : minControl;
      if (rect.height < min - 0.5 || rect.width < min - 0.5) failures.push(`${textLink ? 'text link' : 'control'} below ${min}px: ${describe(box)} ${Math.round(rect.width)}×${Math.round(rect.height)}`);
      // Everything reachable by keyboard has an accessible name.
      if (target.getAttribute('tabindex') !== '-1' && !nameOf(target)) failures.push(`focusable element without a name: ${describe(target)}`);
    }

    // 5. The page's main call to action is on the first screen.
    const ctaSelector = { home: '.lp-hero .lp-primary', 'home-signed-in': '.lp-hero .lp-primary', 'home-delayed': '.lp-hero .lp-primary', 'regression-long-label': '.lp-hero .lp-primary', 'regression-small-button': '.lp-hero .lp-primary', signup: 'a.ob-google', '404': 'main a[href="/"]', privacy: 'main h1', 'regression-hidden-details': '.lp-hero .lp-primary', dashboard: 'main h1', 'dashboard-unavailable': 'main h1', insights: 'main h1', 'insights-interests': 'main h1', 'insights-sources': 'main h1', evolution: 'main h1', history: 'main h1', recap: 'main h1', channel: 'main h1', 'extension-setup': 'main h1', matches: 'main h1', account: 'main h1', 'onboarding-setup': 'main h1', 'onboarding-processing': 'main h1', 'onboarding-consent': 'main h1' }[kind];
    const cta = document.querySelector(ctaSelector);
    if (!cta) failures.push(`missing call to action ${ctaSelector}`);
    else {
      const rect = cta.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > vh) failures.push(`call to action below the fold: ${describe(cta)} bottom ${Math.round(rect.bottom)} > ${vh}`);
    }

    // The Google button keeps its label on one line, or centres it on two.
    let google: Report['google'];
    const button = document.querySelector<HTMLElement>('a.ob-google');
    if (button) {
      const label = button.querySelector('span') ?? button;
      const range = document.createRange();
      range.selectNodeContents(label);
      const lines = new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.top))).size;
      google = { height: Math.round(button.getBoundingClientRect().height), lines };
      if (lines > 1 && getComputedStyle(label).textAlign !== 'center') failures.push('Google button label wraps without centring');
      if (lines > 2) failures.push(`Google button label wraps to ${lines} lines`);
      // From 360px up the label fits on one line.
      if (vw >= 360 && lines > 1) failures.push(`Google button label wraps at ${vw}px`);
    }

    // The delayed state names what is delayed: the calculation.
    if (kind === 'home-delayed' && !document.querySelector('.lp-stale')) failures.push('delayed statistics badge missing');

    return { failures, headerHeight: Math.round(headerHeight), docHeight: document.documentElement.scrollHeight, contrastUnchecked, google };
  }, { kind, minFont: MIN_FONT_PX, minControl: MIN_CONTROL_PX, minInline: MIN_INLINE_LINK_PX, minContrast: MIN_CONTRAST, minLargeContrast: MIN_LARGE_CONTRAST, phoneHeaderMax: PHONE_HEADER_MAX });
}

// In-page anchors must not land underneath the sticky landing header.
async function anchorClearsHeader(page: Page): Promise<string | undefined> {
  return page.evaluate(() => {
    const target = document.getElementById('community')!;
    document.documentElement.style.scrollBehavior = 'auto';
    target.scrollIntoView({ block: 'start' });
    const header = document.querySelector('.site-header')!.getBoundingClientRect();
    const top = target.getBoundingClientRect().top;
    window.scrollTo(0, 0);
    return top + 0.5 < header.bottom ? `#community starts ${Math.round(header.bottom - top)}px under the sticky header` : undefined;
  });
}

// Keyboard order through the header: brand first, then each item left to
// right, top to bottom (no jump back to an earlier row).
async function tabOrder(page: Page): Promise<string[]> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const seen: string[] = [];
  for (let step = 0; step < 8; step++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || !element.closest('.site-header')) return null;
      const rect = element.getBoundingClientRect();
      return { label: (element.textContent ?? '').trim().slice(0, 20), top: rect.top, left: rect.left };
    });
    if (!info) { if (seen.length) break; else continue; }
    seen.push(`${info.label}@${Math.round(info.top)},${Math.round(info.left)}`);
  }
  return seen;
}

describe('page layout in a real browser', () => {
  let browser: Browser;
  let pages: Map<string, Rendered>;
  let app: ReturnType<typeof createApp>;
  let registry: UserRegistry;
  const summary: string[] = [];
  // Browser requests answered from memory, answered 404, or aborted.
  const network = { served: 0, avatars: 0, missing: 0, aborted: 0, abortedHosts: new Set<string>() };

  before(async () => {
    refuseNetwork();
    ({ pages, app, registry } = await renderAll());
    if (process.env.URTUBE_LAYOUT_HTML) {
      for (const [path, rendered] of pages) writeFileSync(`${process.env.URTUBE_LAYOUT_HTML}/${path.slice(1).replace('/', '-')}.html`, rendered.body);
    }
    browser = await chromium.launch({ executablePath: process.env.URTUBE_LAYOUT_CHROMIUM || undefined });
  });
  after(async () => {
    await browser?.close();
    registry?.close();
    globalThis.fetch = realFetch;
    if (process.env.URTUBE_LAYOUT_SUMMARY) console.log(summary.join('\n'));
  });

  async function captureFailure(context: BrowserContext, label: string) {
    const dir = process.env.URTUBE_LAYOUT_FAILURES;
    if (!dir) return;
    for (const [index, page] of context.pages().entries()) {
      // Capture synthetic UI only. Mask any contact copy and editable values.
      await page.screenshot({
        path: `${dir}/${label}-${index}.png`, fullPage: true, timeout: 5000,
        mask: [page.getByText(/\S+@\S+\.\S+/), page.locator('input:not([type=hidden]), textarea')],
      }).catch(() => console.warn(`Could not capture ${label}`));
    }
  }

  async function open(width: number, path: string): Promise<Page> {
    const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    // tsx keeps function names with an `__name` helper that only exists in
    // Node; give the page a no-op copy so evaluated callbacks run.
    await context.addInitScript('globalThis.__name = (fn) => fn;');
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      const key = url.pathname === '/privacy' ? `/privacy/${url.searchParams.get('lang')}` : url.pathname;
      const rendered = url.origin === ORIGIN ? pages.get(key) : undefined;
      if (rendered) { network.served++; return route.fulfill({ status: rendered.status, contentType: 'text/html; charset=utf-8', body: rendered.body }); }
      if (url.origin === ORIGIN && url.pathname.startsWith('/avatar/')) {
        network.avatars++;
        const response = await app.request(url.pathname);
        return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') ?? 'application/octet-stream', body: Buffer.from(await response.arrayBuffer()) });
      }
      if (url.origin === ORIGIN) { network.missing++; return route.fulfill({ status: 404, body: '' }); }
      network.aborted++;
      network.abortedHosts.add(url.host);
      return route.abort();
    });
    const page = await context.newPage();
    try {
      // A link to one answer opens the charts behind it.
      const chapter = path.match(/^\/insights-(\w+)\//)?.[1];
      await page.goto(ORIGIN + path + (chapter ? `#${chapter}` : ''), { waitUntil: 'load' });
      if (chapter) assert.equal(await page.locator(`#${chapter} [data-evidence]`).getAttribute('open'), '', `a link to ${chapter} opens its charts`);
      if (chapter === 'interests') {
        await page.locator('#interests .yt-topic-details > summary').click();
        const chart = page.locator('[data-topic-trend]');
        await chart.locator('.viz-table > summary').click();
        const table = chart.getByRole('table');
        assert.ok(await table.isVisible(), 'the chart opens a readable data table');
        assert.equal(await table.getByRole('columnheader').count(), 3);
        assert.ok(await table.getByRole('cell').count() >= 3);
        const duration = (panel: Locator) => panel.locator('.yt-trend-race-row').first().evaluate(row =>
          Math.max(...getComputedStyle(row).transitionDuration.split(',').map(value => parseFloat(value))));
        assert.ok(await duration(chart) <= 0.001, 'reduced motion suppresses chart movement');
        assert.ok(await chart.locator('[data-race-play]').isHidden());
        // Keep the smooth fragment scroll in its own document. A reload can
        // restore its offset after we reset the layout page for measurement.
        const animated = await context.newPage();
        try {
          await animated.emulateMedia({ reducedMotion: 'no-preference' });
          await animated.goto(page.url());
          assert.ok(await duration(animated.locator('[data-topic-trend]')) > 0.001, 'the chart normally transitions between months');
        } finally {
          await animated.close();
        }
      }
      // Expanding charts and following a fragment can both scroll the document.
      await page.evaluate(reset => new Promise<void>(resolve => {
        for (const details of document.querySelectorAll('details')) details.open = true;
        requestAnimationFrame(() => {
          if (!reset) return resolve();
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          requestAnimationFrame(() => resolve());
        });
      }), Boolean(chapter));
      if (chapter) assert.equal(await page.evaluate(() => window.scrollY), 0, 'measure the header at the top');
      return page;
    } catch (error) {
      await captureFailure(context, `${path.slice(1).replace('/', '-')}-${width}`);
      await context.close();
      throw error;
    }
  }

  for (const kind of [...PUBLIC_KINDS, ...SIGNED_IN_KINDS]) {
    for (const lang of LANGS) {
      test(`${kind} (${lang})`, async () => {
        const rendered = pages.get(`/${kind}/${lang}`)!;
        assert.equal(rendered.status, kind === '404' ? 404 : 200, `${kind} renders`);
        const problems: string[] = [];
        for (const width of WIDTHS) {
          const page = await open(width, `/${kind}/${lang}`);
          const previous = problems.length;
          try {
            const report = await inspect(page, kind);
            // URTUBE_LAYOUT_SCREENSHOTS=<dir> saves a full-page capture of each
            // page and width for visual review (synthetic data only).
            if (process.env.URTUBE_LAYOUT_SCREENSHOTS) await page.screenshot({ path: `${process.env.URTUBE_LAYOUT_SCREENSHOTS}/${kind}-${lang}-${width}.png`, fullPage: true });
            problems.push(...report.failures.map(failure => `${width}px: ${failure}`));
            if (kind.startsWith('home')) {
              const anchor = await anchorClearsHeader(page);
              if (anchor) problems.push(`${width}px: ${anchor}`);
            }
            if (width <= 414) {
              const order = await tabOrder(page);
              const tops = order.map(entry => Number(entry.split('@')[1]!.split(',')[0]));
              if (tops.some((top, index) => index > 0 && top < tops[index - 1]! - 8)) problems.push(`${width}px: keyboard focus jumps back up in the header: ${order.join(' → ')}`);
            }
            summary.push(`${kind}\t${lang}\t${width}\theader=${report.headerHeight}\tpage=${report.docHeight}\tcontrast-unchecked=${report.contrastUnchecked}${report.google ? `\tgoogle=${report.google.height}px/${report.google.lines} line(s)` : ''}`);
            if (problems.length > previous) await captureFailure(page.context(), `${kind}-${lang}-${width}`);
          } catch (error) {
            await captureFailure(page.context(), `${kind}-${lang}-${width}`);
            throw error;
          } finally {
            await page.context().close();
          }
        }
        assert.deepEqual(problems, []);
      });
    }
  }

  test('negative control: a long phone label is caught', async () => {
    const page = await open(320, '/regression-long-label/en');
    try {
      const report = await inspect(page, 'regression-long-label');
      assert.ok(report.failures.some(failure => /header/.test(failure)), `expected a header failure, got ${JSON.stringify(report.failures)}`);
    } finally {
      await page.context().close();
    }
  });

  test('negative control: content in a closed <details>, an unnamed focusable element and faded text are caught', async () => {
    const page = await open(390, '/regression-hidden-details/en');
    try {
      const report = await inspect(page, 'regression-hidden-details');
      for (const expected of [/control below 44px: <button> "Tiny"/, /text below 12px: 9px <span> "Fine print"/, /focusable element without a name: <div\.regression-unnamed>/, /text contrast below AA: [\d.]+:1 <p> "Faint text"/]) {
        assert.ok(report.failures.some(failure => expected.test(failure)), `expected ${expected}, got ${JSON.stringify(report.failures)}`);
      }
    } finally {
      await page.context().close();
    }
  });

  test('negative control: a 40px button is caught', async () => {
    const page = await open(390, '/regression-small-button/en');
    try {
      const report = await inspect(page, 'regression-small-button');
      assert.ok(report.failures.some(failure => /control below 44px: <a\.lp-primary>.*×40$/.test(failure)), `expected a 44px failure, got ${JSON.stringify(report.failures)}`);
    } finally {
      await page.context().close();
    }
  });

  // Exercise query updates and language navigation through the same synthetic member's routes.
  async function memberPage(context: BrowserContext, suffix: string, holdRange?: Promise<void>) {
    const member = registry.userByHandle('layout-member')!;
    const cookie = `urtube_session=${registry.createSession(member)}`;
    const profile = '/' + member.handle;
    const start = new URL(profile + suffix, ORIGIN);
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN || ![profile, profile + '/insights'].includes(url.pathname)) return route.abort();
      if (url.searchParams.get('range') === '28d' && holdRange) await holdRange;
      const response = await app.request(url.pathname + url.search, { headers: { cookie } });
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(start.href);
    return page;
  }

  async function tabTo(target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
    await target.waitFor();
    for (let i = 0; i < 64; i++) {
      if (await target.evaluate(element => element === document.activeElement)) return;
      await target.page().keyboard.press(key);
    }
    assert.fail(`Cannot reach ${target} by ${key}`);
  }

  for (const width of [360, 390, 768, 1440]) {
    test(`privacy language switch keeps the selected section (${width}px)`, async () => {
      const page = await open(width, '/privacy?lang=en');
      try {
        const language = page.locator('.nav-lang');
        await tabTo(page.locator('.privacy-page nav a[href="#privacy-4"]'));
        await page.keyboard.press('Enter');
        await page.waitForURL(url => url.hash === '#privacy-4');
        await tabTo(language, 'Shift+Tab');
        await page.keyboard.press('Enter');
        await page.waitForURL(url => url.searchParams.get('lang') === 'zh');
        assert.equal(new URL(page.url()).hash, '#privacy-4');
        assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant');
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'privacy-4');
        const heading = page.locator('#privacy-4 h2');
        assert.ok(await heading.evaluate(h => h.getBoundingClientRect().top >= 0 && h.getBoundingClientRect().bottom <= innerHeight));
        const destination = () => language.evaluate(link => (link as HTMLAnchorElement).href);
        assert.equal(await destination(), ORIGIN + '/privacy?lang=en#privacy-4');
        await page.goBack();
        assert.equal(page.url(), ORIGIN + '/privacy?lang=en#privacy-4');
        await page.goBack();
        await page.waitForFunction(() => document.querySelector<HTMLAnchorElement>('.nav-lang')?.hash === '');
        assert.equal(await destination(), ORIGIN + '/privacy?lang=zh');
      } finally {
        await page.context().close();
      }
    });

    test(`dashboard keyboard sort, language and period changes (${width}px)`, async () => {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      try {
        // The first local sort adds a query parameter the header didn't have at render time.
        const page = await memberPage(context, '?range=7d&lang=en');
        const key = (name: string) => page.keyboard.press(name);
        const language = async (lang: Lang) => {
          await tabTo(page.locator('.nav-lang'), 'Shift+Tab');
          await key('Enter');
          await page.waitForURL(url => url.searchParams.get('lang') === lang);
          assert.equal(await page.locator('html').getAttribute('lang'), lang === 'zh' ? 'zh-Hant' : 'en');
          assert.equal(new URL(page.url()).searchParams.get('sort'), 'watches');
          assert.equal(await page.locator('[data-youtube-sort][aria-current]').first().innerText(), messages(lang).rhythmWatches);
          assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
        };
        const watches = page.locator('[data-youtube-sort=watches]').first();
        await tabTo(watches);
        await key('Enter');
        assert.equal(await watches.getAttribute('aria-current'), 'page');
        assert.equal(new URL(await page.locator('.nav-lang').evaluate(link => (link as HTMLAnchorElement).href)).searchParams.get('sort'), 'watches');
        await page.goBack();
        const back = new URL(await page.locator('.nav-lang').evaluate(link => (link as HTMLAnchorElement).href));
        assert.equal(back.searchParams.get('sort') ?? 'duration', 'duration');
        await page.goForward();
        await language('zh');

        const period = page.locator('.yt-period');
        const current = page.locator('.yt-range a[aria-current]');
        const folded = await period.isVisible();
        if (folded) {
          await tabTo(period);
          await key('Enter');
          assert.ok(await current.evaluate(link => link === document.activeElement));
          await key('Escape');
          assert.equal(await period.getAttribute('aria-expanded'), 'false');
          assert.ok(await period.evaluate(button => button === document.activeElement));
          await key('Enter');
        } else await tabTo(current);
        await key('Tab');
        assert.ok(await page.locator('.yt-range a[href*="range=28d"]:focus').count());
        await key('Enter');
        await page.waitForURL(url => url.searchParams.get('range') === '28d');
        await page.locator('.yt-range a[aria-current][href*="range=28d"]').waitFor({ state: 'attached' });
        const selected = folded ? period : current;
        assert.ok(await selected.isVisible());
        assert.ok(await selected.evaluate(element => element === document.activeElement), 'focus stays on the visible period control');
        await language('en');
        assert.equal(new URL(page.url()).searchParams.get('range'), '28d');
      } catch (error) {
        await captureFailure(context, `dashboard-keyboard-${width}`);
        throw error;
      } finally { await context.close(); }
    });
  }

  for (const width of [390, 1440]) {
    test(`overview sort survives the topic link, a language switch and return (${width}px)`, async () => {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      try {
        const page = await memberPage(context, '?range=7d&lang=en&metric=plays&extra=discard');
        const more = page.locator('.yt-stable-topics .yt-more-link');
        const channel = page.locator('.yt-highlights a[href^="/channel/"]').first();
        const original = await channel.getAttribute('href');
        await tabTo(page.locator('[data-youtube-sort=watches]').first());
        await page.keyboard.press('Enter');
        assert.equal(await more.getAttribute('href'), '/layout-member/insights?range=7d&sort=watches#interests');
        assert.equal(await channel.getAttribute('href'), original);
        await tabTo(more);
        await page.keyboard.press('Enter');
        await page.waitForURL(url => url.pathname === '/layout-member/insights' && url.hash === '#interests');
        await tabTo(page.locator('.nav-lang'), 'Shift+Tab');
        await page.keyboard.press('Enter');
        await page.waitForURL(url => url.searchParams.get('lang') === 'zh' && url.hash === '#interests');
        await tabTo(page.locator('.yt-page-nav a').first());
        await page.keyboard.press('Enter');
        await page.waitForURL(url => url.pathname === '/layout-member');
        assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant');
        assert.equal(new URL(page.url()).searchParams.get('sort'), 'watches');
        assert.equal(await page.locator('[data-youtube-sort][aria-current]').first().getAttribute('data-youtube-sort'), 'watches');
      } finally { await context.close(); }
    });

    test(`a delayed period response respects focus outside the replaced content (${width}px)`, async () => {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      try {
        const page = await memberPage(context, '?range=7d&lang=en', held);
        const period = page.locator('.yt-period');
        if (await period.isVisible()) {
          await tabTo(period);
          await page.keyboard.press('Enter');
        }
        await tabTo(page.locator('.yt-range a[href*="range=28d"]'));
        const pending = page.waitForRequest(request => request.resourceType() === 'fetch' && request.url().includes('range=28d'));
        await page.keyboard.press('Enter');
        await pending;
        const destination = page.locator('.site-tabs a:visible, .site-footer a[href="/privacy"]').last();
        await tabTo(destination);
        assert.equal(await page.locator('.site-main').getAttribute('aria-busy'), 'true');
        const chosen = await page.evaluateHandle(() => document.activeElement);
        release();
        await page.locator('.site-main[aria-busy=false] .yt-range a[aria-current][href*="range=28d"]').waitFor({ state: 'attached' });
        // Scroll restoration runs on the next frame.
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        assert.ok(await chosen.evaluate(link => link === document.activeElement && link?.matches(':focus-visible')));
        assert.ok(await destination.evaluate(link => {
          const rect = link.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight;
        }));
      } finally { release(); await context.close(); }
    });

    test(`insights language switch and live motion preference (${width}px)`, async () => {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      try {
        const page = await memberPage(context, '/insights?lang=en#interests');
        const key = (name: string) => page.keyboard.press(name);
        await tabTo(page.locator('.nav-lang'), 'Shift+Tab');
        await key('Enter');
        await page.waitForURL(url => url.searchParams.get('lang') === 'zh');
        assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant');
        assert.equal(new URL(page.url()).hash, '#interests');
        await page.locator('#interests [data-evidence][open]').waitFor();
        await tabTo(page.locator('#interests .yt-topic-details > summary'));
        await key('Enter');
        const chart = page.locator('[data-topic-trend]');
        const play = chart.locator('[data-race-play]');
        const slider = chart.getByRole('slider', { name: messages('zh').topicTrendMonth });
        assert.ok(await play.isHidden());
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await tabTo(chart.getByRole('button', { name: messages('zh').topicTrendPlay, exact: true }));
        await key('Enter');
        assert.equal(await play.getAttribute('aria-pressed'), 'true');

        // A preference change while playing should leave the manual controls usable.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await play.waitFor({ state: 'hidden' });
        assert.equal(await play.getAttribute('aria-pressed'), 'false');
        assert.ok(await play.isDisabled());
        assert.ok(await slider.evaluate(input => input === document.activeElement), 'manual slider takes focus from hidden Play');
        const frame = Number(await slider.inputValue());
        await key('ArrowRight');
        assert.equal(Number(await slider.inputValue()), frame + 1);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await play.waitFor();
        assert.ok(await play.isEnabled());
        assert.equal(await play.getAttribute('aria-pressed'), 'false');
      } catch (error) {
        await captureFailure(context, `insights-motion-${width}`);
        throw error;
      } finally { await context.close(); }
    });
  }

  test('private evolution on mobile supports filtering, expansion, paging and session revocation', async () => {
    const owner = registry.createUser('layout-evolution', 'Synthetic timeline');
    seedEvolution(registry.repositoryFor(owner), 3);
    const session = registry.createSession(owner);
    const base = '/layout-evolution/insights';
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
    try {
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) return route.abort();
        if (!url.pathname.startsWith(base)) return route.fulfill({ status: 404 });
        const response = await app.request(url.pathname + url.search, {
          method: route.request().method(), headers: { cookie: `urtube_session=${session}` },
        });
        return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
          body: await response.text() });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(ORIGIN + base + '?lang=zh');
      await page.locator('[data-evolution-entry] a').last().tap();
      await page.locator('select[name=topic]').selectOption('music');
      await page.locator('.ev-filter button').tap();
      await page.waitForURL(/topic=music/);
      const peak = page.locator('[data-evolution-event="peak"]').first();
      await peak.locator('summary').press('Enter');
      assert.ok(await peak.locator('.ev-sources').isVisible());
      assert.equal(await peak.locator('a[href*="watch?v="]').count(), 3);
      assert.equal(await peak.locator('.ev-month').count(), 3);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.URTUBE_LAYOUT_SCREENSHOTS) await page.screenshot({
        path: `${process.env.URTUBE_LAYOUT_SCREENSHOTS}/evolution-peak-zh.png`, fullPage: true,
      });
      // A capture in a second tab should not close the source card.
      registry.repositoryFor(owner).upsertYoutubeCapture({
        eventId: 'layout-capture', videoId: 'EVO00000000', title: 'Synthetic concert',
        url: 'https://www.youtube.com/watch?v=EVO00000000', channelTitle: 'Synthetic',
        channelUrl: null, channelId: null, watchedAt: new Date().toISOString(),
        actualWatchedSeconds: 45, durationSeconds: 300, activityType: 'video',
      });
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.locator('[data-evolution-refresh] button').waitFor({ state: 'visible' });
      assert.ok(await peak.locator('.ev-sources').isVisible());
      await page.locator('[data-evolution-refresh] button').tap();
      await page.locator('[data-evolution-refresh]').waitFor({ state: 'hidden' });
      await page.locator('a[rel=next]').tap();
      await page.waitForURL(/page=2/);
      assert.equal(await page.locator('[data-evolution-event="first"] time').getAttribute('datetime'), '2020-01');
      await page.locator('.nav-lang').tap();
      await page.waitForURL(/lang=en/);
      await page.locator('html[lang=en]').waitFor();
      assert.equal(await page.locator('select[name=topic]').inputValue(), 'music');
      assert.equal(await page.locator('[data-evolution-event="first"]').count(), 1);
      await page.locator('select[name=range]').selectOption('7d');
      await page.locator('.ev-filter button').tap();
      await page.waitForURL(/range=7d/);
      assert.equal(await page.locator('[data-evolution-event]').count(), 1, 'the new capture is the only recent observation');
      assert.equal(await page.locator('[data-evolution-event="first"]').count(), 1);
      await page.goBack();
      await page.locator('[data-evolution-event="first"]').waitFor();
      // A pagehide without a persisted pageshow must not leave an empty page.
      const restored = page.waitForResponse(r => r.request().method() === 'GET' && r.url().includes('/evolution'));
      await page.evaluate(() => {
        window.dispatchEvent(new Event('pagehide'));
        window.dispatchEvent(new Event('focus'));
      });
      await restored;
      await page.locator('[data-evolution-event="first"]').waitFor();
      registry.repositoryFor(owner).ingestYoutubeArchive({
        archiveHash: 'earlier-layout', source: 'takeout', searches: [], watches: [{
          eventId: 'layout-earlier', videoId: 'EVO00000000', title: 'Synthetic concert',
          url: 'https://www.youtube.com/watch?v=EVO00000000', channelTitle: 'Synthetic',
          channelUrl: null, channelId: null, watchedAt: '2018-01-10T04:00:00.000Z',
          actualWatchedSeconds: 60, activityType: 'video',
        }],
      });
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.locator('[data-evolution-event="first"] time[datetime="2018-01"]').waitFor();
      registry.deleteSession(session);
      const denied = page.waitForResponse(response => response.request().method() === 'GET' && response.status() === 404);
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await denied;
      await page.locator('[data-evolution]').waitFor({ state: 'detached' });
      assert.doesNotMatch(await page.content(), /Synthetic concert/);
      assert.deepEqual(errors, []);
    } catch (error) {
      await captureFailure(context, 'evolution');
      throw error;
    } finally { await context.close(); }
  });

  test('history groups repeats on the page and puts them back; the upload link reaches a computer or shows itself', async () => {
    const registry = new UserRegistry(':memory:');
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true });
    try {
      const entry = (id: string, video: string, day: string) => ({ eventId: id, videoId: video, title: `Synthetic ${video}`, url: `https://www.youtube.com/watch?v=${video}`,
        channelId: null, channelTitle: 'Synthetic', thumbnailUrl: '', durationSeconds: null, actualWatchedSeconds: null, watchedAt: `${day}T04:00:00.000Z`, watchCount: 1, precision: 'exact' as const });
      const markup = historyPage({ ownerName: 'Demo', profilePath: '/demo', profileHtml: '', viewerOwns: true, nav: [], lang: 'en',
        result: { entries: [entry('1', 'AAAAAAAAAAA', '2026-09-18'), entry('2', 'BBBBBBBBBBB', '2026-09-18'), entry('3', 'AAAAAAAAAAA', '2026-09-17')],
          filters: { range: 'all', q: '', from: '', to: '' }, olderCursor: null, newerCursor: null } });
      const pages: Record<string, string> = { '/history': markup };
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) return route.abort();
        const body = pages[url.pathname];
        return body ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }) : route.fulfill({ status: 404 });
      });
      const page = await context.newPage();
      await page.goto(ORIGIN + '/history');
      const visible = async () => [await page.locator('.hs-rows>li:visible').count(), await page.locator('.hs-day:visible').count(), await page.locator('.hs-times').allTextContents()];
      assert.deepEqual(await visible(), [3, 2, []]);
      await page.locator('[data-merge]').tap();
      assert.deepEqual(await visible(), [2, 1, ['2 times on this page']]);
      assert.equal(await page.locator('[data-merge]').getAttribute('aria-pressed'), 'true');
      await page.locator('[data-merge]').tap();
      assert.deepEqual(await visible(), [3, 2, []]);

      const user = registry.createUser('layout-carry', 'Synthetic');
      const setup = guidedOnboardingPage(user, { step: 'setup', activeStep: 2, provisional: false, scanStatus: null, scan: null, received: 0,
        processing: { stage: 'done', pending: 0, metadata: null, topics: null, estimatedMinutes: null, lastImportAt: null, lastCycleAt: null, lastError: null },
        dimensions: registry.matchingDimensionsFor(user) }, 'en');
      for (const [mode, expected] of [['copies', /^Copied\./], ['fails', /^Could not copy\. On a computer, open: .*\/auth\/google\?next=%2Faccount%23account-takeout$/]] as const) {
        const phone = await context.newPage();
        pages[`/${mode}`] = setup.replace('<head>', `<head><script>Object.defineProperty(navigator,'share',{value:undefined});Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{if(${mode === 'fails'})throw new Error('blocked');window.copied=text}}})</script>`);
        await phone.goto(`${ORIGIN}/${mode}`);
        await phone.locator('.go-carry').tap();
        await phone.locator('[data-carried]:not(:empty)').waitFor();
        assert.match(await phone.locator('[data-carried]').innerText(), expected);
        if (mode === 'copies') assert.match(await phone.evaluate(() => (window as unknown as { copied: string }).copied), /\/auth\/google\?next=%2Faccount%23account-takeout$/);
      }
      // The phone's own share sheet comes first, and closing it is not a failure.
      pages['/shares'] = setup.replace('<head>', `<head><script>Object.defineProperty(navigator,'share',{value:async data=>{window.shared=data.url;throw new DOMException('closed','AbortError')}})</script>`);
      const sharing = await context.newPage();
      await sharing.goto(`${ORIGIN}/shares`);
      await sharing.locator('.go-carry').tap();
      await sharing.waitForFunction(() => 'shared' in window);
      assert.match(await sharing.evaluate(() => (window as unknown as { shared: string }).shared), /next=%2Faccount%23account-takeout$/);
      assert.equal(await sharing.locator('[data-carried]').textContent(), '');
    } catch (error) {
      await captureFailure(context, 'history');
      throw error;
    } finally { await context.close(); registry.close(); }
  });

  for (const width of [390, 1440]) {
    test(`landing community language switch keeps the fragment and query (${width}px)`, async () => {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      try {
        await context.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.origin !== ORIGIN || url.pathname !== '/') return route.abort();
          const response = await app.request(url.pathname + url.search);
          return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        const start = ORIGIN + '/?via=demo&lang=en';
        const other = ORIGIN + '/?via=demo&lang=zh';
        const language = page.locator('.nav-lang');
        const destination = () => language.evaluate(link => (link as HTMLAnchorElement).href);
        await page.goto(start + '#community');
        assert.equal(await destination(), other + '#community');

        await page.goto(start);
        await tabTo(page.locator('a[href="#community"]'));
        await page.keyboard.press('Enter');
        await page.locator('.nav-lang[href$="#community"]').waitFor();
        assert.equal(page.url(), start + '#community');
        await page.goBack();
        await page.locator('.nav-lang:not([href*="#"])').waitFor();
        assert.equal(await destination(), other);
        await page.goForward();
        await tabTo(language, 'Shift+Tab');
        await page.keyboard.press('Enter');
        await page.waitForURL(other + '#community');
        assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant');
        await page.locator('#community:focus').waitFor();
        assert.equal(await destination(), start + '#community');
      } finally { await context.close(); }
    });
  }

  for (const width of [360, 1440]) for (const lang of LANGS) {
    test(`community timeout, empty ranking and recovery (${lang}, ${width}px)`, async () => {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      const members = [1, 2, 3].map(id => ({ id, dashboardPublic: id !== 3 }));
      let release!: () => void;
      const blocked = new Promise<void>(resolve => { release = resolve; });
      const stats = communityStatsProvider({
        listUsers: () => members,
        repositoryFor: () => ({
          lastWatchImportAt: () => null,
          youtubeChannelTotals: async () => {
            await blocked;
            return [{ channelId: syntheticChannelId(0), name: 'Synthetic Studio', thumbnailUrl: '', watches: 1, estimatedWatchSeconds: 60 }];
          },
        }),
      }, () => NOW, 10);
      try {
        await context.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.origin !== ORIGIN || url.pathname !== '/') return route.abort();
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: landing(lang, false, await stats()) });
        });
        const page = await context.newPage();
        await page.goto(ORIGIN + '/');
        const empty = page.locator('#community .lp-empty');
        assert.ok(await empty.isVisible());
        assert.match(await empty.innerText(), lang === 'zh' ? /暫時無法載入/ : /statistics are unavailable/);
        assert.equal(await empty.getAttribute('role'), 'status');
        assert.equal(await page.locator('.lp-hero .lp-primary').getAttribute('href'), '/signup');
        release();
        await page.reload();
        assert.ok(await empty.isVisible());
        assert.match(await empty.innerText(), lang === 'zh' ? /還沒有足夠的公開成員/ : /Not enough public members/);
        assert.doesNotMatch(await page.locator('#community').textContent() ?? '', /Synthetic Studio/);
        members[2]!.dashboardPublic = true;
        await page.reload();
        assert.equal(await empty.count(), 0);
        assert.equal(await page.locator('#community .ch-name:visible').innerText(), 'Synthetic Studio');
        assert.equal(await page.locator('#community a[href^="/channel/"]').count(), 0);
      } catch (error) {
        await captureFailure(context, `community-${lang}-${width}`);
        throw error;
      } finally { release(); await context.close(); }
    });

    test(`signed-in topic timeout retries into an empty list (${lang}, ${width}px)`, async () => {
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      const session = registry.createSession(registry.userByHandle('layout-member')!);
      const loads: string[] = [];
      try {
        await context.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.origin !== ORIGIN) return route.abort();
          const request = route.request();
          if (url.pathname === '/api/matching-v3') {
            loads.push(request.method());
            if (loads.length === 1) return route.abort('timedout');
          }
          const response = await app.request(url.pathname + url.search, {
            method: request.method(), body: request.postData(), headers: { cookie: `urtube_session=${session}` },
          });
          return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        await page.goto(ORIGIN + '/matches?view=topics&lang=' + lang);
        const retry = page.getByRole('button', { name: lang === 'zh' ? '重新載入主題' : 'Reload topics' });
        await retry.waitFor();
        assert.equal(await page.locator('#detail').innerText(), '');
        await retry.click();
        await page.locator('#detail button').waitFor();
        assert.deepEqual(loads, ['GET', 'GET']);
        assert.equal(await page.locator('#message').innerText(), '');
        assert.match(await page.locator('#detail').innerText(), lang === 'zh' ? /還沒有配對主題/ : /No topics yet/);
        await page.locator('#detail button').click();
        await page.getByRole('dialog', { name: lang === 'zh' ? '新增配對主題' : 'New matching topic' }).waitFor();
      } catch (error) {
        await captureFailure(context, `topic-retry-${lang}-${width}`);
        throw error;
      } finally { await context.close(); registry.deleteSession(session); }
    });
  }

  // Locator.press would focus even controls omitted from the tab order.
  async function activate(target: Locator) {
    const key = (name: string) => target.page().keyboard.press(name);
    await target.waitFor();
    for (let i = 0; i < 6 * MATCHING_CANDIDATE_PAGE_SIZE; i++) {
      if (await target.evaluate(element => element === document.activeElement)) {
        await key('Enter');
        return;
      }
      await key('Tab');
    }
    assert.fail(`Cannot reach ${target} by Tab`);
  }

  for (const width of [360, 390, 768, 1440]) {
    test(`topic editor recovery and language round trip (${width}px)`, async () => {
      const members = new UserRegistry(':memory:');
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      try {
        const settings = matchingV3Settings({ MATCHING_V3_ENABLED: 'true' });
        const viewer = members.createUser('topic-viewer', 'Topic viewer');
        members.setMatchingOptIn(viewer.handle, true);
        seedHistory(members, viewer, 40);
        seedAnalysis(members, viewer, 40, matchingV3Version(settings));
        const store = members.matchingV3Store();
        // A fallback to the first topic must not pass as restoring the new one.
        const first = { id: '11111111-1111-4111-8111-111111111111', name: 'Study', genres: ['Education' as const] };
        store.savePreferences(viewer.id, { genres: ['Music', 'Education'], topics: [first] });
        const cookie = `urtube_session=${members.createSession(viewer)}`;
        const matches = createApp(members, { matchingV3: { settings, compute: offlineCompute } });
        const origin = new URL(config.publicBaseUrl).origin;
        let failSave = true;
        await context.route('**/*', async route => {
          const request = route.request(), url = new URL(request.url());
          if (url.origin !== origin) return route.abort();
          if (failSave && request.method() === 'PUT' && url.pathname === '/api/matching-v3/preferences') {
            failSave = false;
            return route.fulfill({ status: 503, json: { error: 'matching_unavailable' } });
          }
          const response = await matches.request(url.pathname + url.search, {
            method: request.method(), body: request.postData(),
            headers: { cookie, origin, 'content-type': request.headers()['content-type'] ?? '' },
          });
          return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        await page.goto(origin + '/matches?lang=en');
        const key = (name: string) => page.keyboard.press(name);
        const add = async () => {
          await activate(page.locator('#add'));
          await page.getByRole('dialog', { name: 'New matching topic' }).waitFor();
          await page.keyboard.type('Evening');
          await key('Tab'); await key('Space');
          await activate(page.getByRole('button', { name: 'Save', exact: true }));
        };
        await activate(page.locator('#topic-tools summary'));
        const directory = page.url();
        await add();
        await page.getByText('Matching is unavailable. Please try again later.').waitFor();
        assert.ok(await page.locator('#form-error:focus').count());
        await key('Escape');
        await page.locator('#editor').waitFor({ state: 'hidden' });
        assert.ok(await page.locator('#add:focus').count());
        assert.deepEqual(store.preferences(viewer.id).topics, [first]);
        assert.equal(page.url(), directory);
        assert.ok(await page.locator('#mv-directory').isVisible());

        await add();
        await page.getByRole('heading', { name: 'Evening' }).waitFor();
        const saved = store.preferences(viewer.id).topics[1]!;
        assert.deepEqual(saved.genres, ['Music']);
        const edit = page.getByRole('button', { name: 'Edit', exact: true });
        assert.ok(await edit.evaluate(button => button === document.activeElement), 'focus Edit on the new topic');
        await key('Enter');
        await page.getByRole('dialog', { name: 'Edit matching topic' }).waitFor();
        await key('End'); await page.keyboard.type(' class');
        await key('Tab'); await key('Space');
        await key('Tab'); await key('Space');
        await activate(page.getByRole('button', { name: 'Save', exact: true }));
        await page.getByRole('heading', { name: 'Evening class' }).waitFor();
        assert.deepEqual(store.preferences(viewer.id).topics, [first, { ...saved, name: 'Evening class', genres: ['Education'] }]);
        assert.ok(await edit.evaluate(button => button === document.activeElement), 'return focus after replacing Edit');

        await activate(page.getByRole('link', { name: '中文' }));
        await page.waitForURL(/lang=zh/);
        await page.locator('#topic-tools summary').waitFor();
        assert.equal(new URL(page.url()).searchParams.get('topic'), saved.id);
        assert.equal(await page.locator('html').getAttribute('lang'), 'zh-Hant');
        assert.equal(await page.locator('#detail h2').innerText(), 'Evening class');
        assert.equal(await page.locator('#detail .chip').innerText(), '知識與教育');
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
        await activate(page.locator('#topic-tools summary'));
        await activate(page.getByRole('button', { name: '所有配對興趣' }));
        assert.ok(await page.locator('#topic-tools summary:focus').count());
        await activate(page.getByRole('link', { name: 'EN', exact: true }));
        await page.waitForURL(/lang=en/);
        await page.locator('#topic-tools summary').waitFor();
        assert.ok(await page.locator('#mv-directory').isVisible());
        assert.equal(await page.locator('html').getAttribute('lang'), 'en');
        assert.equal(new URL(page.url()).searchParams.has('topic'), false);
      } catch (error) {
        await captureFailure(context, `topic-editor-${width}`);
        throw error;
      } finally { await context.close(); members.close(); }
    });
  }

  for (const width of [360, 768, 1440]) {
    test(`matching keyboard, retry and second-page friendship (${width}px)`, async () => {
      const members = new UserRegistry(':memory:');
      const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width]! }, reducedMotion: 'reduce' });
      let stop = () => {};
      try {
        const v3 = matchingV3Settings({ MATCHING_V3_ENABLED: 'true' });
        const viewer = members.createUser('keyboard-viewer', 'Keyboard viewer');
        const store = members.matchingV3Store();
        const session = members.createSession(viewer);
        members.setMatchingOptIn(viewer.handle, true);
        for (let i = 0; i < MATCHING_CANDIDATE_PAGE_SIZE + 2; i++) {
          const peer = members.createUser(`keyboard-peer-${i}`, `Peer ${i}`);
          members.setMatchingOptIn(peer.handle, true);
          if (i === 0) {
            for (const user of [viewer, peer]) {
              seedHistory(members, user, 40);
              seedAnalysis(members, user, 40, matchingV3Version(v3));
            }
          }
        }
        const matches = createApp(members, {
          matchingV3: { settings: v3, compute: { ...offlineCompute, compare: async () => ({ score: 0.65, transport: [] }) } },
          loadTagLists: async () => tagListSnapshot,
          avatarService: { avatarFor: async () => ({ body: syntheticAvatar, contentType: 'image/svg+xml', source: 'fallback' }) },
        });
        // Follow real friendship redirects. Loopback also provides crypto.randomUUID.
        let failOnce = true;
        const server = serve({ hostname: '127.0.0.1', port: 0, fetch: async (request: Request) => {
          const url = new URL(request.url);
          if (failOnce && url.pathname === '/api/matching-v3/match') {
            failOnce = false;
            return Response.json({ error: 'matching_unavailable' }, { status: 503 });
          }
          return matches.request(url.pathname + url.search, {
            method: request.method, body: request.body ? await request.text() : undefined,
            headers: { cookie: `urtube_session=${session}`, origin: new URL(config.publicBaseUrl).origin, 'content-type': request.headers.get('content-type') ?? '' },
          });
        } });
        stop = () => { server.close(); };
        if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
        const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
        await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        await page.goto(origin + '/matches?lang=en');
        const key = (name: string) => page.keyboard.press(name);
        const focused = async (selector: string) => assert.ok(await page.locator(selector + ':focus').count(), selector);
        await activate(page.locator('#topic-tools summary'));
        await key('Tab'); await focused('#topic-all');
        await key('Tab'); await focused('#add');
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
        await key('Enter');
        await page.getByRole('dialog', { name: 'New matching topic' }).waitFor();
        await focused('#topic-name');
        await page.keyboard.type('Practice');
        await key('Tab'); await focused('#choices input[value=Music]'); await key('Space');
        await key('Tab'); await focused('#choices input[value=Education]');
        await key('Tab'); await focused('#cancel');
        await key('Tab'); await focused('#editor button[type=submit]'); await key('Enter');
        await page.getByText('Matching is unavailable. Please try again later.').waitFor();
        await activate(page.getByRole('button', { name: 'Try matching again' }));
        await page.locator('#mv-topic .mt-card').waitFor();
        const saved = store.preferences(viewer.id).topics[0]!;
        assert.equal(saved.name, 'Practice');
        assert.deepEqual(saved.genres, ['Music']);
        const edit = page.getByRole('button', { name: 'Edit', exact: true });
        await activate(edit);
        await page.getByRole('dialog', { name: 'Edit matching topic' }).waitFor();
        await focused('#topic-name');
        await key('End'); await page.keyboard.type(' two'); await key('Enter');
        await page.locator('#editor').waitFor({ state: 'hidden' });
        assert.deepEqual(store.preferences(viewer.id).topics, [{ ...saved, name: 'Practice two' }]);
        await page.locator('#mv-topic .mt-card').waitFor();
        await activate(page.locator('#mv-all'));
        await activate(page.locator('#mv-directory a[href="/matches?page=2"]'));
        await page.waitForURL(/page=2/);
        await page.locator('#topic-tools summary').waitFor();
        const card = page.locator('#mv-directory .mt-card').first();
        const href = await card.locator('.mt-person-link').getAttribute('href');
        assert.ok(href);
        await activate(card.locator('form[action="/matches/request"] button'));
        const updated = page.locator(`#mv-directory .mt-card:has(.mt-person-link[href="${href}"])`);
        await updated.locator('form[action="/matches/withdraw"] summary').waitFor();
        assert.ok(await updated.locator('summary:focus').count(), 'focus returns to the updated card');
        assert.equal(new URL(page.url()).searchParams.get('page'), '2');
        assert.equal(members.matchingRelationshipFor(viewer, members.userByHandle(href.slice(1))!.id).status, 'sent');
        await activate(page.locator('#topic-tools summary'));
        await activate(page.locator('#topics').getByRole('button', { name: 'Practice two' }));
        await page.locator('#mv-topic .mt-card').waitFor();
        await activate(edit);
        members.deleteSession(session);
        await focused('#topic-name');
        await key('Control+a'); await page.keyboard.type('Expired edit');
        await key('Enter');
        await page.getByText('Your sign-in expired. Please sign in again.').waitFor();
        await focused('#form-error');
        assert.equal(store.preferences(viewer.id).topics[0]!.name, 'Practice two');
      } catch (error) {
        await captureFailure(context, `matching-${width}`);
        throw error;
      } finally { await context.close(); stop(); members.close(); }
    });
  }

  test('returning from a saved topic keeps the Members request valid', async () => {
    const topicApp = createApp(registry, {
      matchingV3: { settings: matchingV3Settings({ MATCHING_V3_ENABLED: 'true' }),
        compute: { ...offlineCompute, compare: async () => ({ score: 0.65, transport: [] }) } },
      loadTagLists: async () => tagListSnapshot,
      avatarService: { avatarFor: async () => ({ body: syntheticAvatar, contentType: 'image/svg+xml', source: 'fallback' }) },
    });
    const viewer = registry.userByHandle('layout-member')!, target = registry.userByHandle('layout-mia')!;
    const store = registry.matchingV3Store();
    seedAnalysis(registry, target, 40, store.profile(viewer.id)!.version);
    store.savePreferences(viewer.id, { genres: ['Music'], topics: [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Together', genres: ['Music'] },
    ] });
    const cookie = `urtube_session=${registry.createSession(viewer)}`;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    try {
      await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== ORIGIN) return route.abort();
        const response = await topicApp.request(url.pathname + url.search, {
          method: request.method(), body: request.postData(),
          headers: { cookie, origin: new URL(config.publicBaseUrl).origin, 'content-type': request.headers()['content-type'] ?? '' },
        });
        return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(ORIGIN + '/matches?lang=en');
      await page.locator('#topic-tools summary').tap();
      await page.locator('#topics button').tap();
      await page.locator('#mv-topic .mt-card').first().waitFor();
      assert.match(await page.locator('#mv-topic').innerText(), /Friends can see/);
      await page.locator('#mv-all').tap();
      const post = page.waitForResponse(r => r.url().endsWith('/matches/request'));
      await page.locator('#mv-directory article:has(a[href="/layout-mia"]) form button').tap();
      assert.equal((await post).status(), 302);
      assert.equal(registry.matchingRelationshipFor(viewer, target.id).status, 'sent');
    } catch (error) {
      await captureFailure(context, 'saved-topic');
      throw error;
    } finally { await context.close(); }
  });

  test('sharing switches stay reachable and tell the stored state through a delayed and a failed save', async () => {
    const owner = registry.createUser('layout-sharing', 'Synthetic sharing');
    registry.setMatchingPreferences(owner.handle, true, 'topics_and_channel', true);
    const session = registry.createSession(owner);
    const stored = () => { const user = registry.userByHandle(owner.handle)!; return [user.matchingOptIn, user.dashboardPublic, user.referenceOptIn]; };
    for (const width of [320, 390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 760, reducedMotion: 'reduce' });
      let stop = () => {};
      try {
        registry.setDashboardPublic(owner.handle, false); registry.setReferenceOptIn(owner.handle, false);
        let release = () => {}, hold: Promise<void> | undefined, fail = false;
        const posts: string[] = []; let documents = 0;
        // A real loopback server: saving is recognised by the redirect that follows.
        const server = serve({ hostname: '127.0.0.1', port: 0, fetch: async (request: Request) => {
          const url = new URL(request.url), post = request.method === 'POST', body = post ? await request.text() : undefined;
          if (post) posts.push(`${url.pathname.split('/').at(-1)} ${body}`.trim());
          else if (request.headers.get('sec-fetch-dest') === 'document') documents++;
          if (post && fail && url.pathname.endsWith('reference-population')) return new Response('synthetic', { status: 503 });
          const response = await app.request(url.pathname + url.search, { method: request.method, body, headers: { cookie: `urtube_session=${session}`,
            ...(post ? { origin: new URL(config.publicBaseUrl).origin, 'content-type': 'application/x-www-form-urlencoded' } : {}) } });
          if (post && hold && url.pathname.endsWith('visibility')) await hold;
          return response;
        } });
        stop = () => { release(); server.close(); };
        if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
        const local = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
        await context.route('**/*', route => new URL(route.request().url()).origin === local ? route.continue() : route.abort());
        const page = await context.newPage();
        page.setDefaultTimeout(4000);
        await page.goto(`${local}/account?updated=visibility&lang=en`);
        const box = (name: string) => page.locator(`input[name=${name}]`), names = ['matchingOptIn', 'dashboardPublic', 'referenceOptIn'];
        const press = (name: string) => width < 760 ? box(name).tap() : box(name).click();
        const save = page.locator('[data-save-all] button'), state = (name: string) => page.locator(`form:has(input[name=${name}]) [data-state]`).innerText();
        // Every switch, brought into view, is what a finger at its centre hits.
        const reachable = async (when: string) => { for (const name of names) assert.equal(await box(name).evaluate(input => {
          input.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const at = input.getBoundingClientRect();
          return document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2) === input; }), true, `${name} ${when} at ${width}px`); };
        await press('referenceOptIn');
        assert.equal(await box('referenceOptIn').evaluate(input => { const at = input.getBoundingClientRect(); return document.elementFromPoint(at.x + 9, at.y + 9) === input; }), true, `the bar does not cover the switch that summoned it at ${width}px`);
        await press('referenceOptIn'); await press('referenceOptIn'); await press('dashboardPublic');
        await reachable('while unsaved');

        hold = new Promise(resolve => { release = resolve; }); fail = true;
        const sent = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/visibility'));
        await save.click(); await sent;
        await press('dashboardPublic');
        assert.match(await state('dashboardPublic'), /Saving “Public”\. Your later change to “Private” is not saved yet/);
        release(); hold = undefined;
        await page.locator('[data-save-note]', { hasText: 'Not everything was saved' }).waitFor();
        assert.deepEqual(stored(), [true, true, false]);
        assert.match(await state('dashboardPublic'), /Not saved yet\. It is still “Public”/);
        assert.match(await state('referenceOptIn'), /could not confirm/);
        assert.equal(await page.locator('[data-saved=dashboardPublic]').textContent(), 'Public');
        assert.equal(await page.locator('#settings-feedback').isVisible(), false, 'the earlier "currently private" notice is gone');
        await reachable('after a failed save');
        if (process.env.URTUBE_LAYOUT_SCREENSHOTS) await page.screenshot({ path: `${process.env.URTUBE_LAYOUT_SCREENSHOTS}/sharing-failed-${width}.png` });

        // Reloading shows what is stored, never the unsaved private choice.
        if (width === 390) { await page.reload(); assert.equal(await box('dashboardPublic').isChecked(), true); await press('dashboardPublic'); await press('referenceOptIn'); }
        fail = false; posts.length = 0; documents = 0;
        await save.click();
        await page.waitForURL(/updated=reference/);
        await page.waitForLoadState('load');
        assert.deepEqual(posts, ['visibility', 'reference-population referenceOptIn=1']);
        assert.deepEqual(stored(), [true, false, true]);
        assert.equal(documents, 1, 'the result is loaded once');
      } catch (error) {
        await captureFailure(context, `sharing-${width}`);
        throw error;
      } finally { await context.close(); stop(); }
    }
  });

  test('choosing a month keeps a search that was typed but not sent', async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    try {
      const page = await context.newPage();
      await context.route('**/*', route => new URL(route.request().url()).pathname === '/demo/history' ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8',
        body: historyPage({ ownerName: 'Demo', profilePath: '/demo', profileHtml: '', viewerOwns: true, nav: [], lang: 'en',
          result: { entries: [], filters: { range: 'all', q: 'sent', from: '2026-09-01', to: '2026-09-30' }, olderCursor: null, newerCursor: null } }) }) : route.fulfill({ status: 404 }));
      const search = async (act: () => Promise<unknown>) => { await Promise.all([page.waitForURL(/from=2026-(03|08)-01/), act()]); return new URL(page.url()).searchParams.get('q'); };
      for (const [typed, expected] of [['合成器 & more', '合成器 & more'], ['', null]] as const) {
        await page.goto(`${ORIGIN}/demo/history?range=all&q=sent&from=2026-09-01&to=2026-09-30`);
        await page.locator('#history-q').fill(typed);
        assert.equal(await search(() => page.locator('[data-month-jump] select').last().selectOption('03')), expected);
        await page.goto(`${ORIGIN}/demo/history?range=all&q=sent&from=2026-09-01&to=2026-09-30`);
        await page.locator('#history-q').fill(typed);
        assert.equal(await search(() => page.locator('.hs-jump a').first().tap()), expected, 'the neighbouring month link too');
      }
    } catch (error) {
      await captureFailure(context, 'month');
      throw error;
    } finally { await context.close(); }
  });

  // Runs last. Browser requests for other origins were aborted, never sent;
  // the app itself must not have tried to reach the network at all.
  test('no request leaves the test', () => {
    console.log(`network: ${network.served} pages and ${network.avatars} avatars served from memory, ${network.missing} other same-origin requests answered 404, ${network.aborted} requests to other origins aborted${network.abortedHosts.size ? ` (${[...network.abortedHosts].sort().join(', ')})` : ''}, ${blockedServerRequests.length} outbound requests attempted by the app`);
    assert.deepEqual(blockedServerRequests, [], 'the app tried to reach the network');
  });
});
