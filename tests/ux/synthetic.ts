// Synthetic members, channels and videos for UI captures. Every name, title,
// number and picture here is invented. Nothing is read from a real archive.
import { NOW } from './env.js';
import { createApp } from '../../src/index.js';
import { seedEvolution } from '../evolution-fixture.js';
import { UserRegistry, type User } from '../../src/users.js';
import { GENRES, settings as matchingV3Settings, version as matchingV3Version, type Genre, type Profile } from '../../src/matching-v3/model.js';
import type { Compute } from '../../src/matching-v3/compute.js';
import { MATCHING_TAXONOMY, matchingTopicForYoutubeCategory } from '../../src/youtube/matching.js';
import { REGISTRY_CRYSTAL_VERSION, type RegistryMatchingCrystal } from '../../src/youtube/registry-crystal.js';
import { PERSONAL_TOPICS } from '../../src/youtube/personal-taxonomy.js';
import { TAG_POLICY, type TagListSnapshot } from '../../src/youtube/taglists.js';
import type { YoutubeVideoMetadata } from '../../src/youtube/types.js';

const HOUR = 3600_000;
// Hosts the product already loads pictures from; captures answer both locally.
const videoThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const channelThumb = (index: number) => `https://yt3.ggpht.com/synthetic-${index}`;

interface SyntheticChannel { name: string; topic: string; category: string; tags: string[]; titles: string[]; minutes: [number, number] }
const CHANNELS: SyntheticChannel[] = [
  { name: '小島廚房', topic: 'food', category: '26', tags: ['料理', '家常菜', '食譜', '備料'], minutes: [8, 18], titles: ['番茄牛肉麵，一鍋到底', '週末備料：五道便當菜', '十五分鐘的麻油雞湯', '新手也能做的蔥油餅', '冰箱剩菜的三種救法'] },
  { name: '慢速合成器', topic: 'music', category: '10', tags: ['合成器', 'ambient', 'live set', '電子音樂'], minutes: [28, 64], titles: ['雨天的模組合成器現場', 'Slow Patch 07｜凌晨兩點', '一小時專注用環境音樂', '用一台合成器寫完整首歌', 'Night Drive Session'] },
  { name: '字型散步', topic: 'arts', category: '27', tags: ['字型', '排版', '設計', 'typography'], minutes: [9, 22], titles: ['招牌上的手寫字怎麼來的', '中英文混排的七個細節', '為什麼這個 Logo 看起來老派', '一張海報的網格拆解', '挑內文字型前先看這三點'] },
  { name: '山徑筆記', topic: 'travel', category: '19', tags: ['登山', '健行', '步道', '露營'], minutes: [14, 38], titles: ['三天兩夜的高山縱走', '下雨天怎麼打包背包', '清晨四點的稜線', '第一次露營要帶什麼', '海邊古道，走六小時'] },
  { name: 'Open Orbit 太空說', topic: 'technology', category: '28', tags: ['太空', '科普', '望遠鏡', 'physics'], minutes: [11, 26], titles: ['黑洞的影子是怎麼拍到的', '把望遠鏡送上太空的理由', '如果月球突然消失', '用便利貼解釋相對論', '一顆衛星的一天'] },
  { name: '像素星期五', topic: 'gaming', category: '20', tags: ['遊戲', '獨立遊戲', '復古', 'speedrun'], minutes: [18, 95], titles: ['獨立遊戲慢慢玩：第 12 集', '這款復古平台遊戲太難了', '兩小時破關挑戰', '關卡設計為什麼讓人上癮', '週五直播精華'] },
  { name: '五分鐘讀懂新聞', topic: 'news', category: '25', tags: ['新聞', '時事', '解說'], minutes: [4, 9], titles: ['一次看懂電價怎麼算', '交通新制上路前要知道的事', '這週的三個數字', '地方選舉的基本規則', '颱風假是誰決定的'] },
  { name: 'Quiet Piano Room', topic: 'music', category: '10', tags: ['piano', '鋼琴', 'ambient', 'focus'], minutes: [36, 120], titles: ['Rainy Evening Piano', 'Two Hours of Soft Keys', '深夜讀書鋼琴', 'Felt Piano, One Take', 'Sunday Morning Loops'] },
  { name: '木工練習生', topic: 'lifestyle', category: '26', tags: ['木工', 'DIY', '手作'], minutes: [12, 30], titles: ['用廢木料做一張邊桌', '榫接失敗的五次紀錄', '一把刨刀的整理', '替陽台做花架', '第一次做抽屜'] },
  { name: '城市騎行', topic: 'travel', category: '17', tags: ['自行車', '城市', '旅行'], minutes: [10, 42], titles: ['沿著河岸騎到海邊', '夜騎：一座橋接一座橋', '通勤車怎麼挑', '爬坡前的十分鐘', '折疊車環島第三天'] },
  { name: '一分鐘語言課', topic: 'learning', category: '27', tags: ['語言', '學習', 'shorts'], minutes: [0.6, 0.95], titles: ['三種說「沒關係」的方式', '點餐只要這一句', '這個發音九成的人念錯', '旅行時最常用的動詞', '一句話學會否定'] },
  { name: '貓咪日常放映室', topic: 'other', category: '15', tags: ['貓', '寵物', 'shorts'], minutes: [0.3, 0.9], titles: ['牠決定不下來', '紙箱驗收中', '早上六點的抗議', '第一次看到雪', '沙發的主人'] },
  { name: 'Podcast 慢慢聊', topic: 'business', category: '22', tags: ['podcast', '訪談', '生活'], minutes: [42, 88], titles: ['EP.31 搬到小鎮的第一年', 'EP.32 我們為什麼害怕無聊', 'EP.33 一個人開店', 'EP.34 重新學會睡覺', 'EP.35 寫信給十年後'] },
  { name: 'Studio Long Name for Independent Animation & Motion Craft', topic: 'arts', category: '1', tags: ['animation', 'motion', '動畫'], minutes: [5, 16], titles: ['How a Two-Second Walk Cycle Gets Made, From First Sketch to Final Clean-up', '逐格動畫的燈光', 'Colour Scripts Explained', '手繪背景的一天', 'Timing Charts for Beginners'] },
];
// The product's own governed topics, so both languages have real names.
const TOPICS = PERSONAL_TOPICS.map(topic => [topic.slug, topic.name] as [string, string]);
export const channelId = (index: number) => 'UCsynthetic' + String(index).padStart(13, '0');
const videoId = (channel: number, episode: number) => `SYN${String(channel).padStart(2, '0')}x${String(episode).padStart(5, '0')}`;

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface HistoryOptions { seed: number; count: number; days: number; weights: number[]; dateOnly?: boolean; analysed?: boolean; topics?: boolean }

function videoFor(channel: number, episode: number): YoutubeVideoMetadata {
  const source = CHANNELS[channel]!;
  const roll = random(channel * 1000 + episode);
  const [low, high] = source.minutes;
  const seconds = Math.round((low + roll() * (high - low)) * 60);
  const id = videoId(channel, episode);
  return {
    videoId: id, title: source.titles[episode % source.titles.length]! + (episode >= source.titles.length ? `（${Math.floor(episode / source.titles.length) + 1}）` : ''),
    channelId: channelId(channel), channelTitle: source.name, description: '合成範例影片。', tags: source.tags,
    thumbnailUrl: videoThumb(id), durationSeconds: seconds,
    publishedAt: new Date(NOW - (200 + episode * 9 + channel) * 24 * HOUR).toISOString(), categoryId: source.category,
    availability: 'available', isLivestream: source.topic === 'gaming' && episode % 5 === 4,
    viewCount: Math.round(10 ** (2.4 + roll() * 4.6)), metadataHash: `synthetic-${id}`,
  };
}

function seedHistory(registry: UserRegistry, user: User, options: HistoryOptions): void {
  const roll = random(options.seed);
  const repository = registry.repositoryFor(user);
  const total = options.weights.reduce((sum, weight) => sum + weight, 0);
  const pick = () => {
    let value = roll() * total;
    for (let index = 0; index < options.weights.length; index++) { value -= options.weights[index]!; if (value <= 0) return index; }
    return 0;
  };
  const videos = new Map<string, YoutubeVideoMetadata>();
  const watches = Array.from({ length: options.count }, (_, index) => {
    const channel = pick();
    const video = videoFor(channel, Math.floor(roll() ** 1.6 * 14));
    videos.set(video.videoId, video);
    // Mostly evenings (Taipei), with quieter mornings.
    const day = Math.floor((index / options.count) * options.days + roll() * 1.5);
    const hour = roll() < 0.68 ? 19 + Math.floor(roll() * 5) : roll() < 0.5 ? 7 + Math.floor(roll() * 3) : 12 + Math.floor(roll() * 6);
    const at = options.dateOnly
      ? Date.UTC(2026, 11, 22 - day, 4)
      : Date.UTC(2026, 11, 22 - day, hour - 8, Math.floor(roll() * 60), Math.floor(roll() * 60));
    return {
      eventId: `synthetic-${user.handle}-${index}`, videoId: video.videoId, title: video.title,
      url: `https://www.youtube.com/watch?v=${video.videoId}`, channelId: video.channelId, channelTitle: video.channelTitle!,
      channelUrl: `https://www.youtube.com/channel/${video.channelId}`, watchedAt: new Date(Math.min(at, NOW - (index + 1) * 60_000)).toISOString(),
      ...(options.dateOnly ? { precision: 'day' as const } : {}),
      actualWatchedSeconds: options.dateOnly || roll() < 0.35 ? null : Math.round((video.durationSeconds ?? 300) * (0.35 + roll() * 0.65)),
      activityType: 'video' as const,
    };
  });
  repository.ingestYoutubeArchive({ archiveHash: `synthetic-${user.handle}`, source: 'takeout', watches, searches: [] } as unknown as Parameters<typeof repository.ingestYoutubeArchive>[0]);
  if (options.analysed === false) return;
  repository.upsertYoutubeVideoMetadata([...videos.values()]);
  repository.upsertYoutubeChannelMetadata(CHANNELS.map((channel, index) => ({
    channelId: channelId(index), name: channel.name, thumbnailUrl: channelThumb(index), statisticsFetchedAt: new Date(NOW - HOUR).toISOString(),
    statistics: { subscriberCount: Math.round(1800 * 3.1 ** (index % 6)), hiddenSubscriberCount: index === 8, videoCount: 60 + index * 23, viewCount: Math.round(210_000 * 2.7 ** (index % 6)), publishedAt: `20${12 + (index % 9)}-03-01T00:00:00Z`, topicCategories: [] },
  })), new Date(NOW - HOUR).toISOString());
  if (options.topics === false) return;
  const topics = repository.replaceYoutubeTaxonomy(TOPICS.map(([slug, name]) => ({ version: 1, slug, name, description: `合成主題：${name}` })));
  for (const video of videos.values()) {
    repository.saveYoutubeVideoMatchingTopic({ videoId: video.videoId, taxonomyVersion: MATCHING_TAXONOMY.version, topicKey: matchingTopicForYoutubeCategory(video.categoryId)?.key ?? null, metadataHash: video.metadataHash });
    const slug = CHANNELS[Number(video.channelId!.slice(11))]!.topic;
    repository.saveYoutubeVideoTopics(video.videoId, [{ topicId: topics[TOPICS.findIndex(([key]) => key === slug)]!.id, rank: 1, confidence: 0.92 }], 'synthetic', 'synthetic', video.metadataHash);
  }
}

const GENRE_TAGS: Record<Genre, string[]> = {
  Politic: ['時事', '選舉', '政策'], Music: ['合成器', '鋼琴', 'ambient', 'live set', '電子音樂'], Sport: ['登山', '自行車', '健行'],
  Education: ['科普', '太空', '字型', '排版', '語言'], 'Video gaming': ['獨立遊戲', 'speedrun', '復古'], Streaming: ['直播', '精華'],
  News: ['新聞', '解說'], Podcast: ['訪談', '生活', '創業'], 'channel type': ['personal creator', 'media team', 'educational institution'],
};
function seedProfile(registry: UserRegistry, user: User, version: string, taste: number, genres: Genre[], state: 'done' | 'partial' = 'done'): void {
  const store = registry.matchingV3Store();
  const profile = {
    version, sourceFingerprint: `synthetic-${user.handle}`, builtAt: new Date(NOW - 5 * HOUR).toISOString(), complete: state === 'done',
    processedVideos: state === 'done' ? 412 : 188, totalVideos: 412,
    genres: Object.fromEntries(GENRES.map((genre, index) => [genre, {
      status: 'ready', videoCount: 18 + index * 7, retainedCoverage: 0.82, totalMass: 1,
      clusters: [0, 1].map(cluster => ({ centroid: [taste + ((user.id * (index * 3 + 7) + index * 5) % 11) * 0.035 + cluster * 0.05, 0.2], mass: 0.5, share: cluster ? 0.4 : 0.6,
        tags: GENRE_TAGS[genre].slice(cluster).map((text, rank) => ({ text, count: 9 - rank, generatedCount: 0 })) })),
    }])),
  } as unknown as Profile;
  store.schedule(user.id, profile.sourceFingerprint, version);
  store.finish(store.claim()!, profile);
  store.savePreferences(user.id, { genres, topics: [] });
}

const TOPIC_KEYS = ['music', 'learning', 'travel-events', 'gaming', 'diy-style', 'science-technology'];
function crystal(shares: number[], channels: number[]): RegistryMatchingCrystal {
  const total = shares.reduce((sum, share) => sum + share, 0);
  return {
    kind: 'matching', version: REGISTRY_CRYSTAL_VERSION, taxonomyVersion: MATCHING_TAXONOMY.version, generatedAt: new Date(NOW - 6 * HOUR).toISOString(), windowDays: 90,
    data: { watchEvents: 320, uniqueVideos: 180, estimatedWatchSeconds: 260_000, activeDays: 71, topicCoverage: 0.96 },
    topics: shares.map((share, index) => ({ key: TOPIC_KEYS[index]!, name: MATCHING_TAXONOMY.topics.find(topic => topic.key === TOPIC_KEYS[index])!.name, share: share / total })).filter(topic => topic.share > 0),
    channels: channels.map(index => ({ key: channelId(index), name: CHANNELS[index]!.name, share: 1 / channels.length })),
  } as RegistryMatchingCrystal;
}

const similarity = (a: number, b: number) => Math.max(0.05, 0.92 - Math.abs(a - b) * 0.9);
const compute: Compute = {
  ready: async () => true,
  cluster: async () => { throw new Error('synthetic data never clusters'); },
  compare: async (left, right) => {
    const score = similarity(left.clusters[0]!.centroid[0]!, right.clusters[0]!.centroid[0]!);
    return { score, transport: [{ left: 0, right: 0, mass: 1, similarity: score, contribution: score }] };
  },
};
const tagLists: TagListSnapshot = {
  lists: { news: new Set([channelId(6)]), editorial: new Set([channelId(12)]), editorialShows: new Set([channelId(12)]), blue: new Set([channelId(4)]), green: new Set([channelId(9)]), white: new Set(), red: new Set() },
  provenance: { sourceUrl: 'https://tag-lists.example/channels', sourceUpdatedAt: '2026-12-22 08:00:00', fetchedAt: '2026-12-22T08:00:01.000Z', membershipVersion: 'sha256:synthetic', policyVersion: TAG_POLICY.version, policyUrl: TAG_POLICY.url, reportUrl: TAG_POLICY.reportUrl },
};

const SHAPES = ['M0 90 L60 40 L110 80 L160 30 L160 90Z', 'M0 90 Q40 20 80 60 T160 40 V90Z', 'M20 20h50v50h-50z M90 35h45v35h-45z', 'M80 45m-30 0a30 30 0 1 0 60 0a30 30 0 1 0 -60 0'];
export function fixtureImage(url: URL): string | null {
  const video = url.host === 'i.ytimg.com' && url.pathname.match(/^\/vi\/SYN(\d{2})x(\d{5})\//);
  const picture = url.host === 'yt3.ggpht.com' && url.pathname.match(/^\/synthetic-(\d+)/);
  const match = video || picture;
  if (!match) return null;
  const channel = Number(match[1]), episode = Number(match[2] ?? 0);
  const hue = (channel * 47 + 12) % 360;
  if (picture) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="hsl(${hue} 42% 34%)"/><circle cx="48" cy="40" r="18" fill="hsl(${hue} 60% 78%)"/><path d="M14 96a34 30 0 0 1 68 0z" fill="hsl(${hue} 60% 78%)"/></svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${hue} 45% ${28 + episode % 4 * 5}%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360} 50% 18%)"/></linearGradient></defs><rect width="160" height="90" fill="url(#g)"/><path d="${SHAPES[(channel + episode) % SHAPES.length]}" fill="hsl(${(hue + 25) % 360} 70% 72%)" opacity=".75"/></svg>`;
}
const avatar = (user: User) => {
  const hue = (user.id * 67 + 5) % 360;
  return new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="hsl(${hue} 38% 40%)"/><text x="48" y="62" font-family="sans-serif" font-size="40" font-weight="700" text-anchor="middle" fill="#fff">${[...user.displayName][0]}</text></svg>`);
};

const PEOPLE: { handle: string; name: string; weights: number[]; taste: number; isPublic: boolean; genres: Genre[]; relation: 'none' | 'sent' | 'incoming' | 'connected'; profile?: 'partial' | 'none' }[] = [
  { handle: 'sample-public', name: '示範公開帳號', weights: [6, 9, 7, 4, 6, 2, 3, 8, 2, 3, 2, 2, 4, 1], taste: 0.12, isPublic: true, genres: ['Music', 'Education'], relation: 'none' },
  { handle: 'demo-mori', name: '森野', weights: [2, 10, 4, 7, 5, 1, 2, 9, 1, 6, 1, 1, 3, 1], taste: 0.05, isPublic: true, genres: ['Music', 'Education', 'Sport'], relation: 'connected' },
  { handle: 'demo-kiki', name: '琪琪', weights: [9, 4, 6, 1, 3, 2, 4, 6, 5, 1, 4, 6, 5, 2], taste: 0.22, isPublic: true, genres: ['Music', 'Education'], relation: 'incoming' },
  { handle: 'demo-tomo', name: 'Tomo', weights: [1, 3, 2, 8, 7, 10, 2, 2, 3, 7, 1, 1, 2, 4], taste: 0.48, isPublic: false, genres: ['Music', 'Video gaming', 'Sport'], relation: 'none' },
  { handle: 'demo-anlan', name: '安嵐', weights: [5, 6, 10, 2, 5, 1, 1, 8, 4, 1, 2, 1, 6, 7], taste: 0.16, isPublic: true, genres: ['Music', 'Education', 'Podcast'], relation: 'sent' },
  { handle: 'demo-longname', name: 'Alexandria Montgomery-Sinclair 長名稱測試', weights: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3], taste: 0.6, isPublic: true, genres: ['Music', 'Education'], relation: 'none', profile: 'partial' },
  { handle: 'demo-bo', name: '阿柏', weights: [8, 1, 1, 6, 1, 6, 7, 1, 8, 5, 2, 3, 2, 1], taste: 0.75, isPublic: false, genres: ['Sport', 'News'], relation: 'incoming' },
  { handle: 'demo-yun', name: '小芸', weights: [4, 7, 5, 3, 8, 1, 2, 7, 2, 2, 5, 3, 5, 3], taste: 0.3, isPublic: true, genres: ['Music', 'Education'], relation: 'none' },
  { handle: 'demo-nodata', name: '新朋友', weights: [], taste: 0, isPublic: true, genres: [], relation: 'none', profile: 'none' },
];

export type Session = 'member' | 'empty' | 'pending' | 'dateonly' | 'fresh' | 'scanning' | 'reading' | 'updating' | 'paused' | 'signedout' | 'retry' | 'processing' | 'consent' | 'evolution' | 'admin' | 'private' | 'optedout';
export interface SyntheticWorld { app: ReturnType<typeof createApp>; registry: UserRegistry; sessions: Record<Session, { handle: string; token: string }>; pendingSignup: string; dashboardKeyFor(handle: string): string }

// `lonely` has no other public member, for the states a busy site never shows.
export function syntheticWorld(kind: 'busy' | 'lonely' = 'busy'): SyntheticWorld {
  const registry = new UserRegistry(':memory:');
  const settings = matchingV3Settings({ MATCHING_V3_ENABLED: 'true', MATCHING_V3_ADMIN_HANDLES: 'demo-admin' });
  const version = matchingV3Version(settings);
  const app = createApp(registry, {
    matchingV3: { settings, compute }, loadTagLists: async () => tagLists, loadChannelMetadata: async () => null,
    avatarService: { avatarFor: async user => ({ body: avatar(user), contentType: 'image/svg+xml', source: 'fallback' }) },
  });
  const keys = new Map<string, string>();
  const create = (handle: string, name: string, isPublic = false) => {
    const user = registry.createUser(handle, name, { googleSub: `synthetic-${handle}`, googleEmail: `${handle}@example.com`, dashboardPublic: isPublic });
    keys.set(handle, user.dashboardToken);
    return user;
  };
  const complete = (handle: string, matching: boolean, isPublic: boolean) => registry.completeOnboarding(handle, matching, 'topics_and_channel', isPublic);
  const memberWeights = [7, 10, 8, 5, 7, 3, 2, 9, 3, 4, 3, 4, 5, 2];

  const member = create('demo-member', '林予安');
  seedHistory(registry, member, { seed: 11, count: 1100, days: 420, weights: memberWeights });
  registry.upsertMatchingCrystal(member, crystal([0.34, 0.24, 0.16, 0.06, 0.08, 0.12], [1, 7, 2]));
  registry.updateProfile(member.id, { displayName: '林予安', handle: 'demo-member', bio: '白天排版，晚上聽合成器。週末通常在山上。', socialLinks: [{ name: '作品集', url: 'https://portfolio.example.com', platform: 'website' }] });
  complete(member.handle, kind === 'busy', false);
  if (kind === 'busy') {
    seedProfile(registry, member, version, 0.1, ['Music', 'Education', 'Sport', 'Podcast']);
    registry.matchingV3Store().savePreferences(member.id, { genres: ['Music', 'Education', 'Sport', 'Podcast'], topics: [
      { id: '11111111-1111-4111-8111-111111111111', name: '一起聽音樂', genres: ['Music'] },
      { id: '22222222-2222-4222-8222-222222222222', name: '設計與學習', genres: ['Education', 'Music'] },
    ] });
    for (const [index, person] of PEOPLE.entries()) {
      const user = create(person.handle, person.name, person.isPublic);
      if (person.weights.length) {
        seedHistory(registry, user, { seed: 100 + index, count: 360, days: 200, weights: person.weights });
        registry.upsertMatchingCrystal(user, crystal([0.3 - person.taste * 0.2, 0.25, 0.15, 0.05 + person.taste * 0.4, 0.1, 0.15], [index % 3 + 1, 7, 2]));
      }
      complete(user.handle, person.profile !== 'none', person.isPublic);
      if (person.profile !== 'none') seedProfile(registry, user, version, person.taste, person.genres, person.profile);
      const target = registry.userByHandle(person.handle)!, me = registry.userByHandle(member.handle)!;
      if (person.relation === 'none') continue;
      const [from, to] = person.relation === 'incoming' ? [target, me] : [me, target];
      registry.createMatchRequest(from, registry.issueMatchActionToken(from, to.id, ['Music']));
      if (person.relation !== 'connected') continue;
      const inbox = registry.matchingInboxFor(to) as unknown as { incoming: { requestToken: string }[] };
      registry.respondToMatchRequest(to, inbox.incoming[0]!.requestToken, 'accept');
    }
  }

  const empty = create('demo-empty', '還沒匯入的帳號'); complete(empty.handle, false, false);
  const pending = create('demo-pending', '分析中的帳號');
  seedHistory(registry, pending, { seed: 21, count: 220, days: 160, weights: memberWeights, analysed: false }); complete(pending.handle, true, false);
  const dateonly = create('demo-dateonly', '只有日期的帳號');
  seedHistory(registry, dateonly, { seed: 22, count: 220, days: 160, weights: memberWeights, dateOnly: true, topics: false }); complete(dateonly.handle, false, false);
  const fresh = create('demo-fresh', '剛註冊的帳號');
  const scanned = (handle: string, name: string, endReason: string | null, minutes = 60, user = create(handle, name)) => {
    registry.repositoryFor(user).ingestYoutubeProgress({ scanId: `synthetic-${handle}-${minutes}`, observedAt: new Date(NOW - minutes * 60_000).toISOString(), items: [], complete: Boolean(endReason),
      ...(endReason ? { summary: { mode: 'deep', videos: 0, passes: 1, endReason, oldestWatchedAt: null, newestWatchedAt: null, error: null, landedUrl: null } } : {}) } as unknown as Parameters<ReturnType<UserRegistry['repositoryFor']>['ingestYoutubeProgress']>[0]);
    return user;
  };
  const scanning = scanned('demo-scanning', '掃描中的帳號', null, 2);
  const reading = create('demo-reading', '讀到一半的帳號');
  seedHistory(registry, reading, { seed: 26, count: 640, days: 200, weights: memberWeights, analysed: false });
  scanned('demo-reading', '讀到一半的帳號', null, 18, reading);
  const updating = create('demo-updating', '更新中的帳號');
  seedHistory(registry, updating, { seed: 27, count: 60, days: 30, weights: memberWeights, analysed: false });
  scanned('demo-updating', '更新中的帳號', 'history-start', 180, updating);
  scanned('demo-updating', '更新中的帳號', null, 3, updating);
  const paused = scanned('demo-paused', '紀錄暫停的帳號', 'history-paused');
  const signedout = scanned('demo-signedout', '登出的帳號', 'signed-out');
  const retry = scanned('demo-retry', '需要重試的帳號', 'stalled');
  const processing = create('demo-processing', '處理中的帳號');
  seedHistory(registry, processing, { seed: 23, count: 40, days: 30, weights: memberWeights, analysed: false });
  const consent = create('demo-consent', '準備分享的帳號');
  seedHistory(registry, consent, { seed: 24, count: 260, days: 160, weights: memberWeights });
  registry.upsertMatchingCrystal(consent, crystal([0.4, 0.2, 0.1, 0.1, 0.1, 0.1], [1, 2]));
  const evolution = create('demo-evolution', '長期紀錄帳號');
  seedEvolution(registry.repositoryFor(evolution), 3); complete(evolution.handle, false, false);
  const admin = create('demo-admin', '管理帳號'); complete(admin.handle, false, false);
  const optedout = create('demo-optedout', '未開探索的帳號');
  seedHistory(registry, optedout, { seed: 25, count: 120, days: 100, weights: memberWeights }); complete(optedout.handle, false, false);
  const quiet = create('demo-private', '私人帳號'); complete(quiet.handle, false, false);

  if (kind === 'busy') {
    const store = registry.matchingV3Store();
    store.workerHeartbeat();
    for (const [kindName, items, error] of [['gpt_classification', 5, null], ['gemini_embedding', 64, null], ['channel_processing', 12, null], ['gpt_classification', 5, 'HTTP 429'], ['gemini_embedding', 40, null]] as const) {
      const id = store.operationStart(kindName, items); store.operationEnd(id, error);
    }
    store.schedule(pending.id, 'synthetic-pending', version);
    const job = store.claim();
    if (job) store.progress(job, { phase: 'classification', processed: 84, total: 212 } as unknown as Parameters<typeof store.progress>[1]);
    store.schedule(processing.id, 'synthetic-processing', version);
  }
  const session = (user: User) => ({ handle: user.handle, token: registry.createSession(registry.userByHandle(user.handle)!) });
  return {
    app, registry,
    sessions: { member: session(member), empty: session(empty), pending: session(pending), dateonly: session(dateonly), fresh: session(fresh), scanning: session(scanning), reading: session(reading), updating: session(updating), paused: session(paused), signedout: session(signedout), retry: session(retry), processing: session(processing), consent: session(consent), evolution: session(evolution), admin: session(admin), private: session(quiet), optedout: session(optedout) },
    pendingSignup: registry.createPendingSignup('synthetic-new', 'new.member@example.com', null),
    dashboardKeyFor: handle => keys.get(handle)!,
  };
}
