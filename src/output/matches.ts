import { compatibilityPercentage } from './compatibility-score.js';
import { genreLabels, personalTopicName } from './genre-labels.js';
import type { Genre } from '../matching-v3/model.js';
import { v3ProcessingStyles } from './v3-processing.js';
import { matchingWorkspace } from '../matching-v3/page.js';
import type { MatchingCandidateBatch, MatchingCandidateCard } from '../youtube/candidates.js';
import type { CohortRecommendations } from '../youtube/cohort-recommendations.js';
import type { MatchRelationship } from '../users.js';
import {
  COMPARISON_RANGES,
  type CommonChannel,
  type CommonItemMeasures,
  type CommonMeasure,
  type CommonTopic,
  type CommonVideo,
  type ComparisonList,
  type ComparisonPair,
  type ComparisonWatchEdge,
  type WatchComparison,
} from '../youtube/comparison.js';
import { messages, type Lang, type Messages } from './i18n.js';
import { hours, hoursText, html, primaryNav, rangeLabel, shell } from './pages.js';
import { chapterScript, radialClock, rhythmClockStyles } from './youtube.js';
import { YOUTUBE_CHANNEL_ID_PATTERN } from './channel.js';
import { channelPreviewDrawer } from './channel-preview.js';

export type MatchesPageState =
  | { kind: 'opt_in_required' }
  | { kind: 'data_pending' }
  | { kind: 'empty' }
  | { kind: 'ready'; batch: ActionableMatchingCandidateBatch };

export interface ActionableMatchingCandidateCard extends MatchingCandidateCard {
  // Scoped to the viewer and candidate for friendship forms.
  actionToken?: string;
  relationship: MatchRelationship;
  targetPublic?: boolean;
  comparisonReady?: boolean;
  // scoped: the viewer picked one topic, so only evidence inside it belongs.
  topicMatch?: { score: number | null; provisional: boolean; scoped?: boolean; reasons: string[]; detailsVisible: boolean; details?: Array<{genre: Genre; score: number | null; keywords?: string[]}>; available?: Genre[]; selected?: Genre[]; unavailable?: 'pending' | 'consent' | 'service' };
}

export interface ActionableMatchingCandidateBatch extends Omit<MatchingCandidateBatch, 'cards'> {
  cards: ActionableMatchingCandidateCard[];
}

const matchesStyles = `
  .mt-intro h1{font-size:clamp(24px,4vw,36px);letter-spacing:-.03em;line-height:1.2;margin:0 0 16px}
  .mt-cohort{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);margin:0 0 20px;padding:20px}.mt-cohort h2{font-size:17px;margin:0 0 7px}.mt-cohort>p{color:var(--ink-2);font-size:13px;margin:0 0 14px;max-width:680px}.mt-cohort-groups{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.mt-cohort-group strong{color:var(--muted);display:block;font-size:13px;letter-spacing:.08em;margin-bottom:7px;text-transform:uppercase}
  .mt-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
  .mt-shares{color:var(--ink-2);font-size:14px;margin:0 0 4px}.mt-waiting{background:#f5c95e;border-radius:99px;color:#191407;display:inline-block;font-size:14px;font-weight:700;margin-right:10px;padding:1px 10px}
  .mt-card[data-closest]{background:radial-gradient(120% 170% at 100% 0,#5f2121 0,#231313 60%,var(--surface) 100%);border-color:#6e2f2f;gap:14px 24px;grid-template-columns:minmax(0,1fr) auto;padding:26px 28px}[data-closest] .mt-person-link{gap:18px}[data-closest] img{border-radius:50%;height:80px;width:80px}.mt-card[data-closest] h2{font-size:28px;margin:0}[data-closest] .mt-percent{font-size:44px;grid-column:2;grid-row:1}[data-closest] p{font-size:17px;grid-column:1/-1;line-height:1.6;margin:0}[data-closest] .mt-tools{grid-column:1/-1;grid-row:auto;justify-content:flex-start;max-width:none}
  @media(max-width:640px){.mt-card[data-closest]{gap:10px 12px;padding:18px}[data-closest] img{height:60px;width:60px}.mt-card[data-closest] h2{font-size:22px}[data-closest] .mt-percent{font-size:30px}[data-closest] .mt-percent small{display:none}[data-closest] p{font-size:15px}}
  .mt-group{align-items:baseline;display:flex;flex-wrap:wrap;gap:2px 12px;margin:26px 0 10px}.mt-group:first-child{margin-top:16px}.mt-group h2{font-size:17px;margin:0}.mt-group span{color:var(--ink-2);font-size:14px}
  .mt-card{display:grid;grid-template-columns:minmax(260px,1fr) minmax(160px,1fr) 340px;align-items:center;gap:8px 22px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:15px 18px;overflow-wrap:anywhere}
  .mt-person-link{min-height:44px;display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none}
  .mt-avatar{background:var(--raised);border-radius:50%;flex:none;height:48px;object-fit:cover;width:48px}
  .mt-person-link:hover h2{text-decoration:underline}.mt-card .mt-person h2{font-size:16px;margin:0;line-height:1.3}
  .mt-person-link>div{flex:1;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 8px}
  .mt-score-note{grid-column:2;text-align:right;max-width:120px;color:var(--ink-2);font-size:13px}
  .mt-partner{grid-column:1;grid-row:2;color:#88d5b4;font-size:13px;font-weight:650}
  .mt-percent{white-space:nowrap;font-size:21px;font-variant-numeric:tabular-nums;font-weight:750;letter-spacing:-.02em}
  .mt-percent[data-empty]{font-size:15px;font-weight:650;color:var(--ink-2)}.mt-percent small{color:var(--ink-2);font-size:13px;font-weight:500;margin-left:5px}
  .mt-clues{display:grid;gap:4px;font-size:14px}.mt-clue-label{color:var(--ink-2);font-size:13px;margin-right:10px}
  .mt-clue-words{color:var(--ink-2);margin-left:8px}.mt-blend-note{color:var(--ink-2);font-size:13px}
  .mt-pills,.mt-actions,.mt-tools,.mt-tools form,.mt-profile-actions,.mt-profile-actions form{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0}
  .mt-pill{border:1px solid var(--line-strong);border-radius:999px;color:var(--ink-2);font-size:13px;padding:3px 9px}
  .mt-tools{justify-content:flex-end}.mt-actions:empty{display:none}
  .mt-tools .btn{font-size:14px;padding:8px 13px}.mt-state{font-size:14px;font-weight:600}
  .mt-tools .sent{color:#f5c95e}.mt-tools .connected{color:#88d5b4}
  .mt-friend-feedback{padding:10px 14px;border-radius:8px;font-size:14px;background:var(--raised)}
  .mt-profile-actions{justify-content:center}
  @media(max-width:900px){
    .mt-card{grid-template-columns:minmax(0,1fr) auto;padding:12px;gap:4px 12px}
    .mt-tools{grid-row:1/3;grid-column:2;max-width:310px}
    .mt-avatar{width:40px;height:40px}.mt-clues{display:flex;flex-wrap:wrap;gap:2px 12px}
  }
  @media(max-width:640px){
    .mt-card{grid-template-columns:minmax(0,1fr);padding:10px 12px;gap:5px}
    .mt-tools{grid-column:auto;grid-row:auto;max-width:none;justify-content:flex-start}
    .mt-tools .btn{padding-inline:10px}.mt-clues:empty,.mt-tools:empty{display:none}
    .mt-clue-label{margin-right:6px}.mt-person-link{gap:9px}
  }
  .mt-pagination{align-items:center;display:flex;flex-wrap:wrap;gap:9px;justify-content:center;margin-top:22px}.mt-pagination a{display:inline-flex;align-items:center;min-height:44px;border:1px solid var(--line-strong);border-radius:999px;color:var(--ink-2);font-size:13px;font-weight:700;padding:8px 13px;text-decoration:none}.mt-page{color:var(--muted);font-size:13px}
  .mt-empty{margin-bottom:16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);max-width:620px;padding:26px}.mt-empty h2{font-size:18px;margin:0 0 8px}.mt-empty p{color:var(--ink-2);margin:0 0 16px}
  .mt-profile{margin:10px auto 40px;max-width:900px}.mt-profile-back{color:var(--ink-2);font-size:13px}.mt-panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);margin-top:16px;padding:22px}.mt-panel h2{font-size:15px;margin:0 0 13px}.mt-panel>p{color:var(--ink-2);font-size:13px;line-height:1.6}.mt-metrics{display:grid;gap:10px}.mt-metric{align-items:center;display:flex;gap:12px}.mt-metric span{color:var(--ink-2);font-size:13px;min-width:108px}.mt-meter{background:var(--raised);border-radius:999px;flex:1;height:8px;overflow:hidden}.mt-meter i{background:var(--ink-2);display:block;height:100%}.mt-metric strong{font-size:14px;font-variant-numeric:tabular-nums;min-width:38px;text-align:right}
  .mt-vs{align-items:start;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);margin:12px 0;padding:18px 12px;text-align:center}
  .mt-side-label,.mt-vs-score span{display:block;color:var(--ink-2);font-size:14px}
  .mt-side img{display:block;margin:6px auto;border-radius:50%;height:clamp(56px,10vw,82px);object-fit:cover;width:clamp(56px,10vw,82px)}
  .mt-side h2{overflow-wrap:anywhere;font-size:clamp(16px,2vw,22px);line-height:1.3;margin:0 0 8px}
  .mt-overlap{grid-column:1/-1;border-top:1px solid var(--line-strong);margin-top:4px;padding:12px 4px 0;overflow-wrap:anywhere}
  .mt-overlap h1{font-size:16px;margin:0}.mt-overlap p,.mt-overlap .mt-consent-note{text-wrap:balance;font-size:14px;margin:3px auto;color:var(--ink-2)}
  .mt-interests{text-align:center;font-size:14px;color:var(--ink-2)}.mt-interests>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:12px 0}
  .mt-interests strong{display:block;margin-bottom:8px;overflow-wrap:anywhere}.mt-interests .mt-pills{justify-content:center;overflow-wrap:anywhere}
  .mt-vs-center{padding-top:32px}
  .mt-vs-score strong{font-size:clamp(24px,4vw,40px);font-variant-numeric:tabular-nums;line-height:1.25}
  .mt-vs-score[data-empty] strong{font-size:16px;color:var(--ink-2)}
  .mt-blend-category{padding:10px 0}.mt-blend-category+.mt-blend-category{border-top:1px solid var(--line)}.mt-blend-keywords{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:10px;color:var(--muted);font-size:13px;line-height:1.6;overflow-wrap:anywhere}.mt-blend-keywords span{max-width:100%}
  @media(max-width:620px){.mt-vs{padding:14px 6px}.mt-side .mt-pill{padding:2px 6px}.mt-panel{padding:14px 10px}.mt-profile .mt-range a{font-size:13px;padding-inline:2px}.mt-row-main img.mt-thumb,.mt-thumb{flex-basis:36px;width:36px}.mt-row-main{gap:5px}}
`;

export function friendshipActions(card: ActionableMatchingCandidateCard, viewerHandle: string, t: Messages, returnTo: string, includeBlend = true): string {
  const canBlend = card.targetPublic || card.relationship.status === 'connected';
  const blend = includeBlend && canBlend ? `<a class="btn mt-want" href="/${html(viewerHandle)}/compare/${html(card.handle)}">${html(t.memberProfileBlend)}</a>` : '';
  if (card.targetPublic && card.relationship.status === 'none') return blend;
  const sharing = `<small class="mt-shares">${friendshipShares(t.htmlLang === 'zh-Hant' ? 'zh' : 'en')}</small>`;
  const token = `<input type="hidden" name="actionToken" value="${html(card.actionToken ?? '')}"><input type="hidden" name="returnTo" value="${html(returnTo)}">`;
  switch (card.relationship.status) {
    case 'none': return `${blend}${sharing}<form method="post" action="/matches/request">${token}<button class="btn mt-want" type="submit">${html(t.matchesAddFriend)}</button></form>`;
    case 'incoming': return `${blend}${sharing}<form method="post" action="/matches/respond">${token}<input type="hidden" name="requestToken" value="${html(card.relationship.requestToken)}"><button class="btn mt-want" name="response" value="accept">${html(t.matchesAcceptFriend)}</button><button class="btn mt-secondary" name="response" value="decline">${html(t.matchesDecline)}</button></form>`;
    case 'sent': return `${blend}<span class="mt-state sent">${html(t.matchesFriendSent)}</span><form method="post" action="/matches/withdraw">${token}<input type="hidden" name="requestToken" value="${html(card.relationship.requestToken)}"><button class="btn mt-secondary" type="submit">${html(t.matchesWithdraw)}</button></form>`;
    case 'connected': return `${blend}<form method="post" action="/matches/withdraw">${token}<input type="hidden" name="requestToken" value="${html(card.relationship.requestToken)}"><button class="btn mt-secondary" type="submit">${html(t.matchesDisconnect)}</button></form>`;
  }
}

// Translate only the shared taxonomy. Leave channel names and user-created topics alone.
const topicNames = new Map(Object.entries({
  'Autos & Transport': '汽車與交通',
  'Animals & Nature': '動物與自然', 'Sports & Fitness': '運動與健身',
  Gaming: '遊戲', 'Lifestyle & Vlogs': '生活日誌', Comedy: '喜劇', Entertainment: '娛樂',
  'DIY & Style': '手作與時尚', 'Shows & Media': '節目與媒體',
  ...genreLabels('zh'),
}));
// The same subject reads the same here as on Overview and Insights.
const sharedSubjects = new Map(Object.entries({
  Learning: 'learning', 'Science & Technology': 'technology', 'Film & Animation': 'screen', 'Travel & Events': 'travel', Gaming: 'gaming',
}));
export function topicName(value: string, lang: Lang) {
  const subject = sharedSubjects.get(value);
  return subject ? personalTopicName(subject, lang) : lang === 'zh' ? topicNames.get(value) ?? value : value;
}

function menu(content: string, lang: Lang): string {
  const label = lang === 'zh' ? '更多操作' : 'More actions';
  return `<details class="menu"><summary aria-label="${label}" title="${label}"><span aria-hidden="true">⋯</span></summary><div>${content}</div></details>`;
}

function directoryFriendship(card: ActionableMatchingCandidateCard, lang: Lang, returnTo: string): string {
  const t = messages(lang);
  const relationship = card.relationship;
  if (relationship.status === 'none' && !card.actionToken) return '';
  const common = `<input type="hidden" name="actionToken" value="${html(card.actionToken ?? '')}"><input type="hidden" name="returnTo" value="${html(returnTo)}">`;
  const request = relationship.status === 'none' ? '' : `<input type="hidden" name="requestToken" value="${html(relationship.requestToken)}">`;
  const button = (label: string, value?: string) => `<button type="submit" class="btn${value === 'accept' ? ' btn-primary' : ''}" aria-label="${html(value === 'accept' ? t.matchesAcceptFriend : label)}"${value ? ` name="response" value="${value}"` : ''}>${html(label)}</button>`;
  const action = relationship.status === 'none' ? 'request' : relationship.status === 'incoming' ? 'respond' : 'withdraw';
  const controls = relationship.status === 'none' ? button(t.matchesAddFriend)
    : relationship.status === 'incoming' ? button(lang === 'zh' ? t.matchesAcceptFriend : 'Accept', 'accept') + button(t.matchesDecline, 'decline')
    : relationship.status === 'sent' ? `<span class="mt-state sent">${lang === 'zh' ? '已送出邀請' : 'Request sent'}</span>${menu(button(t.matchesWithdraw), lang)}`
    : `<span class="mt-state connected">${html(t.matchesConnectedStatus)}</span>${menu(button(t.matchesDisconnect), lang)}`;
  return `<div data-friendship-tools><form method="post" action="/matches/${action}">${common}${request}${controls}</form></div>`;
}

function matchScore(card: ActionableMatchingCandidateCard, lang: Lang) {
  const percentage = card.topicMatch
    ? card.topicMatch.score === null ? null : compatibilityPercentage(card.topicMatch.score)
    : card.comparisonReady === false ? null : card.matchPercent;
  const label = percentage === null ? (lang === 'zh' ? '尚無資料' : 'No data') : `${percentage}%`;
  return { percentage, label };
}

// Accepting is a sharing decision. Mutual friends get Overview,
// Insights and the comparison, and nothing else; say so before the button.
export function friendshipShares(lang: Lang): string {
  return lang === 'zh' ? '接受或加好友後，彼此能看到總覽、洞察（包含頻道分類）與合拍分析（包含共同影片，以及第一部和最近一部觀看的影片），看不到歷史頁與回顧。'
    : 'Friends can see each other’s Overview, Insights (including channel labels) and comparison (including shared videos and the first and most recent watch), but not History or Recap.';
}

// The comparison must score the interests this card was scored on.
function scoringScope(card: ActionableMatchingCandidateCard): string {
  return card.topicMatch?.selected?.length ? '?' + card.topicMatch.selected.map(genre => 'genre=' + encodeURIComponent(genre)).join('&') : '';
}

// A member can go private or disconnect while other comparisons finish.
// The card's public flag and relationship are refreshed just before rendering.
function strongestInterest(card: ActionableMatchingCandidateCard) {
  if (!card.topicMatch?.detailsVisible || !(card.targetPublic || card.relationship.status === 'connected')) return;
  return [...card.topicMatch.details ?? []].filter(detail => detail.score !== null).sort((a, b) => b.score! - a.score!)[0];
}

export function candidateCard(card: ActionableMatchingCandidateCard, viewerHandle: string, lang: Lang, compactFriendship = false, returnTo = '/matches'): string {
  const t = messages(lang);
  const topics = card.disclosure.topics;
  const score = matchScore(card, lang);
  // The strongest shared interest tells people apart; the general overlap is
  // often the same two topics for everyone.
  const best = strongestInterest(card);
  const clue = best ? `<div><span class="mt-clue-label">${lang === 'zh' ? '最合拍' : 'Strongest'}</span>${html(genreLabels(lang)[best.genre])}${best.keywords?.length ? `<span class="mt-clue-words">${best.keywords.slice(0, 3).map(html).join(lang === 'zh' ? '、' : ', ')}</span>` : ''}</div>`
    : topics.length && !card.topicMatch?.scoped ? `<div><span class="mt-clue-label">${t.matchesSharedTopics}</span>${topics.map(topic => html(topicName(topic, lang))).join(' · ')}</div>` : '';
  const blendQuery = scoringScope(card);
  const compact = compactFriendship || Boolean(card.topicMatch);
  const tools = compact ? directoryFriendship(card, lang, returnTo) : '';
  // Without a score the comparison still shows viewing side by side; say so.
  const pending = Boolean(card.topicMatch) && score.percentage === null;
  const blend = card.targetPublic || card.relationship.status === 'connected'
    ? `<a class="btn mt-want" href="/${html(viewerHandle)}/compare/${html(card.handle)}${html(blendQuery)}">${pending ? lang === 'zh' ? '先比較觀看紀錄' : 'Compare viewing' : html(t.memberProfileBlend)}</a>` : '';
  const actions = compact ? blend : friendshipActions(card, viewerHandle, t, returnTo, false) + blend;
  // The invitation list supplies a topic/channel comparison, independently of the directory's interest score.
  const invitation = !compact && card.relationship.status === 'incoming';
  const fit = !invitation ? t.matchesFit
    : card.method === 'topics' ? (lang === 'zh' ? '主題相似度' : 'topic match')
    : card.method === 'channels' ? (lang === 'zh' ? '頻道相似度' : 'channel match')
    : lang === 'zh' ? '主題與頻道相似度' : 'topic and channel match';
  // Say when a score is provisional or missing, never whose data is incomplete.
  const scoreNote = !card.topicMatch ? ''
    : card.topicMatch.score === null ? `<small class="mt-score-note">${lang === 'zh' ? '稍後再看看' : 'Check back later'}</small>`
      : card.topicMatch.provisional ? `<small class="mt-score-note" title="${lang === 'zh' ? '興趣資料仍在處理，分數可能變動' : 'Interest data is still processing; this score may change'}">${lang === 'zh' ? '暫定分數' : 'Provisional score'}</small>` : '';
  return `<article class="mt-card"${tools ? ` data-compact-friendship="${card.relationship.status}"` : ''}${card.topicMatch ? ` data-compatibility="${score.percentage ?? -1}"` : ''}>
    <div class="mt-person"><a class="mt-person-link" href="/${html(card.handle)}"><img class="mt-avatar" src="/avatar/member/${html(card.handle)}" alt="" width="54" height="54" loading="lazy"><div><h2>${html(card.displayName)}</h2><div class="mt-percent"${score.percentage === null ? ' data-empty' : ''}>${score.label}${score.percentage === null ? '' : `<small>${fit}</small>`}</div>${scoreNote}</div></a></div>
    <div class="mt-clues">${clue}${card.disclosure.channel && !card.topicMatch?.scoped ? `<div><span class="mt-clue-label">${t.matchesSharedChannel}</span>${html(card.disclosure.channel)}</div>` : ''}</div>
    <div class="mt-tools">${tools}<div class="mt-actions">${actions}</div>${!blend && compact && !pending ? `<span class="mt-blend-note">${lang === 'zh' ? '對方未公開頁面，成為好友後可看合拍分析' : 'Their page is private; comparison opens once you are friends'}</span>` : ''}</div>
  </article>`;
}

function interestPills(items: string[], lang: Lang): string {
  return `<div class="mt-pills">${items.map((item) => `<span class="mt-pill">${html(topicName(item, lang))}</span>`).join('')}</div>`;
}

function metric(label: string, percentage: number | null): string {
  if (percentage === null) return '';
  return `<div class="mt-metric"><span>${html(label)}</span><div class="mt-meter" aria-hidden="true"><i style="width:${percentage}%"></i></div><strong>${percentage}%</strong></div>`;
}

const COMPARISON_PREVIEW_ROWS = 4;

export type ComparisonMetric = 'seconds' | 'watches';
export const COMPARISON_METRICS: readonly ComparisonMetric[] = ['seconds', 'watches'];

function count(value: number): string {
  return new Intl.NumberFormat('en').format(value);
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function taipeiDate(iso: string, t: Messages): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  const local = new Date(time + 8 * 3600_000);
  return t.fullDate(local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate());
}

function metricValue(metric: ComparisonMetric, value: number, t: Messages): string {
  return metric === 'seconds' ? hours(value, t) : t.matchesTimes(value);
}

// Both people on one scale, growing outward from the middle: whose habit an
// item is reads from the shape before any number does.
function sideCell(measure: CommonMeasure, side: 'a' | 'b', metric: ComparisonMetric, showValue: boolean, name: string, max: number, t: Messages): string {
  return `<span class="mt-cell mt-cell-${side}" aria-label="${html(`${t.matchesRankFor(name)} ${measure.rank[side]}${showValue ? ` · ${metricValue(metric, measure.value[side], t)}` : ''}`)}">${showValue ? `<i style="width:${(measure.value[side] / Math.max(1e-9, max) * 100).toFixed(1)}%"></i>` : ''}<span><b>${showValue ? html(metricValue(metric, measure.value[side], t)) : `#${measure.rank[side]}`}</b>${showValue ? `<small>#${measure.rank[side]}</small>` : ''}</span></span>`;
}
function pairRow(measure: CommonMeasure, metric: ComparisonMetric, showValue: boolean, names: ComparisonPair<string>, max: number, main: string, t: Messages): string {
  return `<div class="mt-row"><div class="mt-row-main">${main}</div>${sideCell(measure, 'a', metric, showValue, names.a, max, t)}${sideCell(measure, 'b', metric, showValue, names.b, max, t)}</div>`;
}

// One panel per metric; the page-level toggle shows one at a time. Rows are
// re-sorted by that metric's blend so both people always see the same order.
function metricPanels(render: (metric: ComparisonMetric) => string): string {
  return COMPARISON_METRICS.map((metric) =>
    `<div data-metric-panel="${metric}"${metric === 'seconds' ? '' : ' hidden'}>${render(metric)}</div>`).join('');
}

function sortedBy<T extends CommonItemMeasures>(items: T[], metric: ComparisonMetric): T[] {
  return [...items].sort((x, y) => y[metric].blend - x[metric].blend
    || (x[metric].rank.a + x[metric].rank.b) - (y[metric].rank.a + y[metric].rank.b));
}

// Six rows stay visible; the rest fold into a native disclosure so the page
// needs no script to behave like stats.fm's "show more".
function foldedRows(rows: string[], t: Messages): string {
  const visible = rows.slice(0, COMPARISON_PREVIEW_ROWS).join('');
  const rest = rows.slice(COMPARISON_PREVIEW_ROWS);
  if (!rest.length) return `<div class="mt-rows">${visible}</div>`;
  return `<div class="mt-rows">${visible}</div><details class="mt-more"><summary><span class="mt-show-more">${html(t.matchesShowMore(rest.length))}</span><span class="mt-show-less">${html(t.matchesShowLess)}</span></summary><div class="mt-rows">${rest.join('')}</div></details>`;
}

function listSection<T extends CommonItemMeasures>(
  title: string,
  subtitle: string,
  list: ComparisonList<T>,
  row: (item: T, metric: ComparisonMetric, max: number) => string,
  t: Messages,
  // Topics stay visible (bounded, ranks only) while locked; channels and
  // videos do not.
  previewWhileLocked = false,
): string {
  const listed = list.state === 'unlocked' && list.total > list.items.length
    ? t.htmlLang === 'zh-Hant' ? `，列出前 ${list.items.length} 項` : `, top ${list.items.length} listed` : '';
  let body: string;
  if (list.state === 'locked' && !previewWhileLocked) {
    body = `<p class="mt-gate mt-gate-locked">${t.matchesUnlockNote}</p>`;
  } else if (!list.items.length) {
    body = `<p class="mt-gate">${t.matchesNothingInCommon}</p>`;
  } else {
    body = metricPanels((metric) => {
      const max = Math.max(0, ...list.items.flatMap((item) => [item[metric].value.a, item[metric].value.b]));
      return foldedRows(sortedBy(list.items, metric).map((item) => row(item, metric, max)), t);
    });
  }
  return `<section class="mt-panel"><div class="mt-panel-head"><h2>${html(title)}</h2><span>${html(subtitle)}${listed}</span></div>${body}</section>`;
}

function topicRow(names: ComparisonPair<string>, t: Messages, lang: Lang) {
  return (topic: CommonTopic, metric: ComparisonMetric, max: number) =>
    pairRow(topic[metric], metric, topic.valuesVisible, names, max, `<strong>${html(topicName(topic.name, lang))}</strong>`, t);
}

// Channels keyed by a YouTube channel id open the urtube channel page;
// name-only keys (older capture rows) fall back to a YouTube search.
export function channelHref(channel: { key: string; name: string }): string {
  return YOUTUBE_CHANNEL_ID_PATTERN.test(channel.key)
    ? `/channel/${channel.key}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(channel.name)}`;
}

function channelRow(names: ComparisonPair<string>, t: Messages) {
  return (channel: CommonChannel, metric: ComparisonMetric, max: number) => {
    const avatar = channel.thumbnailUrl
      ? `<img src="${html(channel.thumbnailUrl)}" alt="" loading="lazy" width="36" height="36">`
      : `<span class="mt-row-avatar" aria-hidden="true">${html([...channel.name][0] ?? '?')}</span>`;
    const href = channelHref(channel);
    const linkedAvatar = href.startsWith('/')
      ? `<a class="mt-channel-avatar-link" href="${html(href)}" data-channel-preview tabindex="-1" aria-hidden="true">${avatar}</a>`
      : avatar;
    return pairRow(channel[metric], metric, true, names, max, `${linkedAvatar}<strong><a href="${html(href)}"${href.startsWith('/') ? ' data-channel-preview aria-haspopup="dialog"' : ' rel="noopener" target="_blank"'}>${html(channel.name)}</a></strong>`, t);
  };
}

function videoRow(names: ComparisonPair<string>, t: Messages) {
  return (video: CommonVideo, metric: ComparisonMetric, max: number) => {
    const thumb = video.thumbnailUrl
      ? `<img class="mt-thumb" src="${html(video.thumbnailUrl)}" alt="" loading="lazy" width="64" height="36">`
      : `<span class="mt-thumb" aria-hidden="true"></span>`;
    return pairRow(video[metric], metric, true, names, max, `${thumb}<div><strong><a href="https://www.youtube.com/watch?v=${html(video.videoId)}" rel="noopener" target="_blank">${html(video.title)}</a></strong>${video.channelTitle ? `<small>${html(video.channelTitle)}</small>` : ''}</div>`, t);
  };
}

function statsSection(comparison: WatchComparison, t: Messages): string {
  if (!comparison.stats) {
    return `<section class="mt-panel mt-locked"><div class="mt-panel-head"><h2>${t.matchesWatchStats}</h2></div><p class="mt-gate mt-gate-locked">${t.matchesUnlockNote}</p></section>`;
  }
  // Minutes repeat the hours in another unit.
  const rows = comparison.stats.filter((row) => row.key !== 'minutes').map((row) => `<div class="mt-stat-row"><strong>${count(row.a)}</strong><span>${html(t.matchesStat[row.key] ?? row.key)}</span><strong>${count(row.b)}</strong></div>`).join('');
  return `<section class="mt-panel"><div class="mt-panel-head"><h2>${t.matchesWatchStats}</h2></div><div class="mt-stats">${rows}</div></section>`;
}

function clockSection(comparison: WatchComparison, names: ComparisonPair<string>, t: Messages, lang: Lang): string {
  const share = comparison.clock.mode === 'share';
  const figure = (side: 'a' | 'b', metric: ComparisonMetric) => {
    const data = comparison.clock[side];
    if (!data.reliable) return `<div class="mt-clock-empty"><span>${html(names[side])}</span><p>${side === 'a' ? t.matchesClockUnreliable : t.matchesClockOtherUnreliable}</p>${side === 'a' ? `<div class="mt-actions"><a class="btn mt-secondary-link" href="/account?lang=${lang}#account-takeout">${t.matchesClockImport}</a></div>` : ''}</div>`;
    const values = metric === 'watches' ? data.watches : data.seconds;
    const tip = (_hour: number, value: number) => {
      if (share) return metric === 'watches' ? t.matchesClockShare(percent(value)) : t.matchesClockShareTime(percent(value));
      return metric === 'watches' ? t.tipVideos(value) : hours(value, t);
    };
    return radialClock(values, names[side], t.rhythmAria(names[side]), tip);
  };
  return `<section class="mt-panel"><div class="mt-panel-head"><div class="mt-panel-title"><h2>${t.matchesClock}</h2><span>${t.matchesClockSub}</span></div></div>
    ${metricPanels((metric) => `<div class="mt-clocks">${figure('a', metric)}${figure('b', metric)}</div>`)}
    ${share ? `<p class="mt-gate">${t.matchesShareMode}</p>` : ''}
  </section>`;
}

function weekdaySection(comparison: WatchComparison, t: Messages): string {
  const share = comparison.weekdays.mode === 'share';
  const rowsFor = (metric: ComparisonMetric) => {
    const pick = (row: WatchComparison['weekdays']['rows'][number], side: 'a' | 'b') =>
      metric === 'watches' ? row.watches[side] : row.seconds[side];
    const max = Math.max(1e-9, ...comparison.weekdays.rows.flatMap((row) => [pick(row, 'a'), pick(row, 'b')]));
    const label = (value: number) => (share ? percent(value) : metricValue(metric, Math.round(value * 10) / 10, t));
    const bar = (side: 'a' | 'b', row: WatchComparison['weekdays']['rows'][number]) => {
      const value = pick(row, side);
      return `<div class="mt-bar mt-bar-${side}" data-tip="${html(label(value))}" tabindex="0"><i style="width:${Math.round(value / max * 100)}%"></i><b>${html(label(value))}</b></div>`;
    };
    const subtitle = share
      ? metric === 'seconds' ? t.matchesWeekdaysShareTime : t.matchesWeekdaysShareWatches
      : metric === 'seconds' ? t.matchesWeekdaysTime : t.matchesWeekdaysWatches;
    return `<p class="mt-week-sub">${html(subtitle)}</p><div class="mt-week">${comparison.weekdays.rows.map((row) => `<div class="mt-week-row">${bar('a', row)}<span>${html(t.matchesWeekdayNames[row.weekday] ?? '')}</span>${bar('b', row)}</div>`).join('')}</div>`;
  };
  return `<section class="mt-panel"><div class="mt-panel-head"><div class="mt-panel-title"><h2>${t.matchesWeekdays}</h2></div></div>${metricPanels(rowsFor)}<p class="mt-gate mt-week-note">${html(share ? t.matchesShareMode : t.matchesWeekdaysAverageNote)}</p></section>`;
}

function edgeSection(
  title: string,
  edges: ComparisonPair<ComparisonWatchEdge | null>,
  names: ComparisonPair<string>,
  t: Messages,
): string {
  const row = (side: 'a' | 'b') => {
    const edge = edges[side];
    return `<div class="mt-edge"><span class="mt-side-label">${html(names[side])}</span>${edge ? `<strong>${html(edge.title)}</strong><small>${html(taipeiDate(edge.watchedAt, t))}</small>` : `<small>${t.matchesNoHistory}</small>`}</div>`;
  };
  return `<section class="mt-panel"><div class="mt-panel-head"><h2>${html(title)}</h2></div><div class="mt-edges">${row('a')}${row('b')}</div></section>`;
}

// The single page-level metric switch. Panels for both metrics are in the
// HTML, so switching is instant and needs no request; the choice persists
// in the query string of the range links and in localStorage.
export const metricScript = `(()=>{const buttons=[...document.querySelectorAll('[data-metric]')];const panels=[...document.querySelectorAll('[data-metric-panel]')];const links=[...document.querySelectorAll('.mt-range a, .mt-profile-link, .mp-blend')];const valid=['seconds','watches'];const fromQuery=new URLSearchParams(location.search).get('metric');let stored=null;try{stored=localStorage.getItem('urtube-compare-metric')}catch{}const apply=(metric)=>{if(!valid.includes(metric))metric='seconds';for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.metric===metric));for(const p of panels)p.hidden=p.dataset.metricPanel!==metric;for(const a of links){const u=new URL(a.getAttribute('href'),location.href);u.searchParams.set('metric',metric);a.setAttribute('href',u.pathname+u.search)}try{localStorage.setItem('urtube-compare-metric',metric)}catch{}};for(const b of buttons)b.addEventListener('click',()=>apply(b.dataset.metric));apply(fromQuery||stored||'seconds');})();`;

export function matchingCandidatePage(
  viewer: { handle: string; displayName: string },
  dashboardHref: string,
  card: ActionableMatchingCandidateCard,
  comparison: WatchComparison,
  lang: Lang = 'en',
  languageHref = `/${viewer.handle}/compare/${card.handle}?lang=${lang === 'zh' ? 'en' : 'zh'}`,
): string {
  const viewerName = viewer.displayName;
  const t = messages(lang);
  const connected = comparison.connected;
  const names: ComparisonPair<string> = { a: viewerName, b: card.displayName };
  const viewerInterests = card.viewerInterests.length
    ? interestPills(card.viewerInterests.slice(0, connected ? 5 : 3), lang)
    : `<p>${t.matchesNoProfileTopics}</p>`;
  const candidateInterests = card.interests.length
    ? interestPills(card.interests.slice(0, connected ? 5 : 3), lang)
    : `<p>${t.matchesNoProfileTopics}</p>`;
  const metrics = card.topicMatch ? (card.topicMatch.details ?? []).map(detail => {
    const keywords = card.topicMatch?.detailsVisible ? detail.keywords ?? [] : [];
    return `<div class="mt-blend-category" data-blend-genre="${html(detail.genre)}">${metric(genreLabels(lang)[detail.genre], detail.score === null ? null : compatibilityPercentage(detail.score))}
      ${keywords.length ? `<div class="mt-blend-keywords" aria-label="${html(genreLabels(lang)[detail.genre])} · ${lang === 'zh' ? '共同關鍵字' : 'Shared keywords'}">${keywords.map(word => `<span>${html(word)}</span>`).join('')}</div>` : ''}</div>`;
  }).join('') : `${metric(t.matchesTopicFit, card.topicPercent)}${metric(t.matchesChannelFit, card.channelPercent)}`;
  const score = matchScore(card, lang);
  const actions = friendshipActions(card, viewer.handle, t, `/${card.handle}`, false);
  // Access is enforced before rendering; repeating its rules obscures the shared content.
  const basePath = `/${html(viewer.handle)}/compare/${html(card.handle)}`;
  const ranges = `<nav class="yt-range mt-range" aria-label="${html(t.matchesRange)}">${COMPARISON_RANGES.map((range) =>
    `<a href="${basePath}?range=${range}${card.topicMatch?.selected ? html('&genre=' + card.topicMatch.selected.map(genre => encodeURIComponent(genre)).join('&genre=')) : ''}"${range === comparison.range ? ' aria-current="page"' : ''}>${rangeLabel(range, lang)}</a>`).join('')}</nav>`;
  const zh = lang === 'zh';
  // Show only the bounded topic preview and channels already unlocked for this range.
  const best = [...card.topicMatch?.details ?? []].filter(detail => detail.score !== null).sort((a, b) => b.score! - a.score!);
  const noSharedItems = [comparison.topics, comparison.channels, comparison.shortsChannels, comparison.videos]
    .every(list => list.state === 'unlocked' && !list.items.length);
  // Three things to talk about, from lists this pair has already unlocked: a
  // channel both love, a video both saw, then a channel one can tell the other
  // about. "Watches more" is about hours, never about rank or share.
  const channels = comparison.channels.state === 'unlocked' ? comparison.channels.items : [];
  const videos = comparison.videos.state === 'unlocked' ? comparison.videos.items : [];
  const gap = (item: CommonChannel) => item.seconds.value.b - item.seconds.value.a;
  const bothFirst = channels.find((item) => item.seconds.rank.a === 1 && item.seconds.rank.b === 1);
  const together = bothFirst ?? channels[0];
  const byGap = channels.filter((item) => item !== together && Math.abs(gap(item)) >= 1800).sort((a, b) => gap(b) - gap(a));
  const theirs = byGap[0] && gap(byGap[0]) > 0 ? byGap[0] : undefined;
  const yours = !theirs && byGap.length ? byGap.at(-1) : undefined;
  const other = html(card.displayName);
  const channelLink = (item: CommonChannel) => { const href = channelHref(item); return `<a href="${html(href)}"${href.startsWith('/') ? ' data-channel-preview aria-haspopup="dialog"' : ' rel="noopener" target="_blank"'}>${html(item.name)}</a>`; };
  const pair = (a: string, b: string) => zh ? `你 ${a} · ${other} ${b}` : `You ${a} · ${other} ${b}`;
  const both = (item: CommonChannel) => pair(hoursText(item.seconds.value.a, t), hoursText(item.seconds.value.b, t));
  const point = (label: string, figure: string, note: string) => `<li><small>${label}</small><strong>${figure}</strong><span>${note}</span></li>`;
  const top = best[0];
  const topWords = card.topicMatch?.detailsVisible ? top?.keywords?.slice(0, 3) ?? [] : [];
  const points = [
    together ? point(bothFirst ? (zh ? '你們的第 1 名都是' : 'No. 1 for both of you') : zh ? '都常看' : 'You both watch', channelLink(together), both(together))
      : top ? point(zh ? '最合拍' : 'Closest match', html(genreLabels(lang)[top.genre]), topWords.map(html).join(zh ? '、' : ', ')) : '',
    videos[0] ? point(zh ? '都看過這支影片' : 'You both saw', `<a href="https://www.youtube.com/watch?v=${encodeURIComponent(videos[0].videoId)}" rel="noopener" target="_blank">${html(videos[0].title)}</a>`, pair(t.matchesTimes(videos[0].watches.value.a), t.matchesTimes(videos[0].watches.value.b))) : '',
    theirs ? point(zh ? `${other} 比你常看` : `${other} watches more`, channelLink(theirs), both(theirs))
      : yours ? point(zh ? `你比 ${other} 常看` : 'You watch more', channelLink(yours), both(yours)) : '',
  ].join('');
  // Rows of zeros would read as a verdict on the other person. Say that the
  // data is missing and keep one's own figures one tap away.
  const otherHasNothing = Boolean(comparison.stats?.length) && comparison.stats!.every(row => row.b === 0);
  const overlap = !otherHasNothing && (points || noSharedItems) ? `<div class="mt-overlap"><h1>${zh ? '從這裡聊起' : 'Start here'}</h1>${points ? `<ul class="mt-points">${points}</ul>`
    : `<p class="mt-consent-note">${zh ? '尚無共同主題、頻道或影片。試試其他時間範圍。' : 'No shared topics, channels or videos in this range. Try another range.'}</p>`}</div>` : '';
  const interests = card.viewerInterests.length || card.interests.length ? `<details class="mt-interests">
    <summary>${zh ? '比較個人興趣' : 'Compare individual interests'}</summary>
    <div><div><strong>${html(viewerName)}</strong>${viewerInterests}</div><div><strong>${html(card.displayName)}</strong>${candidateInterests}</div></div>
  </details>` : '';
  const person = (handle: string, name: string, label: string) => `<section class="mt-side">
    <span class="mt-side-label">${label}</span>
    <a class="mt-profile-link" href="/${html(handle)}?range=${comparison.range}&lang=${lang}">
      <img src="/avatar/member/${html(handle)}" alt="" width="116" height="116"><h2>${html(name)}</h2>
    </a></section>`;
  const header = `<div class="mt-vs">
    ${person(viewer.handle, viewerName, t.matchesYou)}
    <div class="mt-vs-center"><div class="mt-vs-score"${score.percentage === null ? ' data-empty' : ''}><strong>${score.label}</strong><span>${t.matchesFit}</span></div></div>
    ${person(card.handle, card.displayName, t.matchesCandidate)}
    <div class="mt-profile-actions">${card.relationship.status === 'connected' ? `<span class="mt-state connected">${t.matchesConnectedStatus}</span>${menu(actions, lang)}` : actions}</div>
    ${overlap}
  </div>`;

  const topicsSubtitle = comparison.topics.state === 'locked'
    ? t.matchesLockedTopics
    : zh ? 'YouTube 自己的分法，不影響合拍度' : 'YouTube’s own grouping; it does not affect the match';
  const emptyLists: string[] = [];
  const sharedList = <T extends CommonItemMeasures>(...args: Parameters<typeof listSection<T>>) => {
    const [title, , list] = args;
    if (list.state === 'unlocked' && !list.items.length) {
      emptyLists.push(title);
      return '';
    }
    return listSection(...args);
  };
  const rhythm = clockSection(comparison, names, t, lang) + weekdaySection(comparison, t);
  const figures = [
    statsSection(comparison, t),
    sharedList(zh ? '依 YouTube 影片分類' : 'By YouTube video category', topicsSubtitle, comparison.topics, topicRow(names, t, lang), t, true),
    comparison.firstWatch ? edgeSection(t.matchesFirstWatch, comparison.firstWatch, names, t) : '',
    comparison.lastWatch ? edgeSection(t.matchesLastWatch, comparison.lastWatch, names, t) : '',
  ].join('');
  const shared = [
    sharedList(t.matchesCommonChannels, comparison.channels.state === 'unlocked' ? t.matchesInCommon(comparison.channels.total, card.displayName) : '', comparison.channels, channelRow(names, t), t),
    sharedList(t.matchesCommonShorts, comparison.shortsChannels.state === 'unlocked' ? t.matchesInCommon(comparison.shortsChannels.total, card.displayName) : '', comparison.shortsChannels, channelRow(names, t), t),
    sharedList(t.matchesCommonVideos, comparison.videos.state === 'unlocked' ? t.matchesInCommon(comparison.videos.total, card.displayName) : '', comparison.videos, videoRow(names, t), t),
    !noSharedItems && emptyLists.length ? `<p class="mt-consent-note">${zh ? '這段期間沒有' : 'None in this range · '}${emptyLists.join(zh ? '、' : ', ')}${zh ? '。試試其他時間範圍。' : '. Try another range.'}</p>` : '',
    interests,
  ].join('');
  // Three questions, one at a time; without scripts they follow one another.
  const tabs = [
    { id: 'shared', title: zh ? '共同內容' : 'In common', body: `<p class="mt-consent-note">${t.matchesBlendNote}</p>${shared}` },
    { id: 'time', title: zh ? '時間習慣' : 'When you watch', body: rhythm },
    { id: 'figures', title: zh ? '統計' : 'Figures', body: figures },
  ];
  const chapters = `<nav class="mt-tabs" aria-label="${zh ? '比較內容' : 'Comparison'}">${tabs.map(tab => `<a href="#${tab.id}">${tab.title}</a>`).join('')}</nav><script>${chapterScript}</script>${tabs.map(tab => `<div id="${tab.id}" data-chapter="${tab.id}"><h2 class="mt-tab-title">${tab.title}</h2>${tab.body}</div>`).join('')}`;
  const sections = otherHasNothing ? `<section class="mt-panel mt-no-data"><h2>${zh ? `${html(card.displayName)} 這段期間還沒有紀錄` : `${html(card.displayName)} has no history in this period`}</h2><p class="mt-consent-note">${zh ? '對方匯入紀錄後，這裡會自動出現比較。也可以試試其他時間範圍。' : 'The comparison appears here once they import their history. Try another range in the meantime.'}</p><div class="btn-row"><a class="btn" href="/${html(card.handle)}">${zh ? `看 ${html(card.displayName)} 的頁面` : `View ${html(card.displayName)}’s page`}</a><a class="btn" href="/matches">${zh ? '回配對找其他人' : 'Find someone else'}</a></div></section><details class="mt-solo"><summary>${zh ? '先看我的統計' : 'See my figures'}</summary>${figures}${rhythm}</details>` : chapters;
  const why = `<details class="mt-panel mt-why" open><summary><h2>${score.percentage === null ? t.matchesPercentBreakdown : zh ? `為什麼是 ${score.label}` : `Why ${score.label}`}</h2></summary>${card.topicMatch ? `<p>${zh ? '分數比較的是你們都開放的「配對興趣」，也就是你在配對頁選的那幾類。不受下方期間影響。' : 'The score compares the matching interests you both share, the ones chosen on the Matches page. The period below does not change it.'}</p>` : ''}<div class="mt-metrics">${metrics}</div><details><summary>${lang === 'zh' ? '分數如何計算' : 'How the score is calculated'}</summary>${card.topicMatch ? `<p>${lang === 'zh' ? '使用 v3 興趣分析，對本次選定、雙方共同開放且已有可比較結果的類別等權平均；缺少資料的類別不計入平均。顯示分數為原始相似度的平方根 × 100；總分先平均再換算，各類別分數各自換算。計分方式與配對頁相同；比較類別相同時分數相同，不隨下方日期範圍改變。' : 'Uses v3 interest analysis, equally weighted across selected, mutually shared categories with comparable results; categories without data are excluded. Displayed scores use √similarity × 100; the total is averaged before calibration, while category scores are calibrated individually. The same categories produce the same score as Matches, independently of the date range below.'}</p>` : `<p>${t.matchesScoreScope}</p><p>${t.matchesFormulaNote}</p>`}</details></details><script>if(matchMedia('(max-width:600px)').matches)document.currentScript.previousElementSibling.open=false</script>`;
  const metricToggle = `<div class="mt-metric-bar"><div class="seg" role="group" aria-label="${html(t.matchesMetric)}"><button type="button" data-metric="seconds" aria-pressed="true">${t.rhythmTime}</button><button type="button" data-metric="watches" aria-pressed="false">${t.rhythmWatches}</button></div></div>`;
  const body = `<style>${matchesStyles}${rhythmClockStyles}${comparisonStyles}</style><div class="mt-profile"><a class="mt-profile-back" href="/matches">← ${t.navMatches}</a>${header}${otherHasNothing && score.percentage === null ? '' : why}${otherHasNothing ? `<div class="mt-view">${ranges}</div>` : `<div class="mt-view">${ranges}${metricToggle}</div><div class="mt-legend"><span class="mt-key-a">${html(viewerName)}</span><span class="mt-key-b">${html(card.displayName)}</span></div>`}${sections}</div><script>${metricScript}</script>${channelPreviewDrawer(lang, comparison.range)}`;
  return shell(`${card.displayName} · ${t.navMatches}`, body, primaryNav(lang, {
    active: 'matches', dashboardHref, languageHref,
  }), '', lang);
}

export const comparisonStyles = `
  .mt-points{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));list-style:none;margin:12px 0 0;padding:0;text-align:left}.mt-points li{background:var(--raised);border-radius:12px;padding:14px 16px}.mt-points small{color:var(--ink-2);display:block;font-size:14px}.mt-points strong{display:block;font-size:19px;letter-spacing:-.01em;line-height:1.4;margin:2px 0}.mt-points strong a{color:var(--ink);display:inline-block;min-height:26px;text-underline-offset:4px}.mt-points span{color:var(--ink-2);display:block;font-size:14px;line-height:1.5}
  .mt-tabs{border-bottom:1px solid var(--line);display:flex;gap:4px;margin-top:14px}.mt-tabs a{align-items:center;border-bottom:3px solid transparent;color:var(--ink-2);display:inline-flex;font-size:15px;font-weight:650;min-height:46px;padding:0 16px;text-decoration:none}.mt-tabs a[aria-current]{border-color:var(--ink);color:var(--ink)}.mt-tabs[data-tabs]~[data-chapter] .mt-tab-title{display:none}.mt-tab-title{margin:30px 0 0}
  .mt-profile-link{display:block;color:inherit;text-decoration:none}.mt-profile-link:hover h2{color:var(--ink)}
  .mt-profile{max-width:960px}.mt-profile .mt-profile-back{display:block;width:fit-content}.mt-profile .mt-panel-head{justify-content:flex-start}.mt-profile .mt-row-main{justify-content:flex-start;text-align:left}.mt-solo{margin-top:16px}.mt-solo>summary{color:var(--ink-2);font-size:14px;margin:auto;width:fit-content}.mt-no-data{text-align:center}.mt-no-data p{color:var(--ink-2);margin:0 auto;max-width:480px}.mt-why .mt-metrics{gap:0 28px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}.mt-why .mt-blend-category{border:0!important}.mt-range{margin:0}.mt-view{align-items:center;display:flex;flex-wrap:wrap;gap:10px 16px;justify-content:space-between;margin:28px 0 4px}.mt-profile-back,.mt-row-main a{display:inline-block;min-height:24px;max-width:100%;vertical-align:middle;overflow:hidden;text-overflow:ellipsis}
  .mt-metric-bar{margin:0}.mt-metric-bar .seg{margin:0}.mt-metric-bar .mt-gate{max-width:560px}[data-metric-panel][hidden]{display:none}
  .mt-no-data{text-align:center}.mt-no-data .btn-row{justify-content:center;margin-top:14px}.mt-profile>.mt-consent-note{color:var(--muted);font-size:14px;margin:9px auto 14px;max-width:620px;text-align:center}
  .mt-panel-head{align-items:center;display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:space-between;margin-bottom:14px}.mt-panel-head h2{margin:0}.mt-panel-head span{color:var(--muted);font-size:13px}.mt-panel-title{display:flex;flex-direction:column;gap:2px}
  .mt-gate{color:var(--muted);font-size:13px;line-height:1.6;margin:0}.mt-gate-locked{background:var(--raised);border-radius:10px;padding:12px 14px}
  .mt-stats{display:grid;gap:2px}.mt-stat-row{align-items:center;border-bottom:1px solid var(--line);display:grid;grid-template-columns:1fr auto 1fr;gap:12px;padding:9px 0}.mt-stat-row:last-child{border-bottom:0}.mt-stat-row strong{font-size:17px;font-variant-numeric:tabular-nums;font-weight:750;letter-spacing:-.02em}.mt-stat-row strong:last-child{text-align:right}.mt-stat-row span{color:var(--muted);font-size:13px;text-align:center}
  .mt-rows{display:grid;gap:2px}.mt-row{align-items:center;border-radius:10px;display:grid;gap:12px;grid-template-columns:64px minmax(0,1fr) 64px;padding:7px 6px}.mt-row:hover{background:var(--raised)}
  .mt-row{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr);gap:0 4px}.mt-row-main{padding-right:14px}
  /* The label has its own column, so no bar is squeezed and one scale holds. */
  .mt-cell{align-items:center;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) 118px;min-width:0}.mt-cell i{border-radius:4px;display:block;grid-row:1;height:14px;min-width:2px}.mt-cell>span{grid-row:1;font-variant-numeric:tabular-nums;white-space:nowrap}.mt-cell b{font-size:14px}.mt-cell small{color:var(--muted);font-size:13px;margin-left:5px}
  .mt-cell-a{grid-template-columns:118px minmax(0,1fr)}.mt-cell-a i{background:var(--data);grid-column:2;justify-self:end}.mt-cell-a>span{grid-column:1;text-align:right}.mt-cell-b i{background:var(--peer);grid-column:1}.mt-cell-b>span{grid-column:2}
  .mt-legend{display:flex;gap:22px;margin:16px 0 0}.mt-vs .mt-profile-actions{grid-column:1/-1;justify-content:center}.mt-legend span{align-items:center;display:inline-flex;font-size:14px;font-weight:650;gap:8px}.mt-legend span::before{border-radius:3px;content:"";height:12px;width:12px}.mt-key-a::before{background:var(--data)}.mt-key-b::before{background:var(--peer)}
  .mt-clocks>:nth-child(2) .yt-rhythm-sector{fill:var(--peer)}.mt-why>summary h2{display:inline;margin:0}.mt-why>p{margin-top:10px}

  .mt-row-main{align-items:center;display:flex;gap:12px;min-width:0}.mt-row-main strong{display:block;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mt-row-main strong a{color:var(--ink);text-decoration:none}.mt-row-main strong a:hover{color:var(--ink)}.mt-row-main small{color:var(--muted);display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mt-row-main>div{min-width:0}
  .mt-row-main img,.mt-row-avatar{background:var(--raised);border-radius:50%;color:var(--ink-2);display:grid;flex:0 0 36px;font-size:14px;font-weight:700;height:36px;object-fit:cover;place-items:center;width:36px}
  .mt-channel-avatar-link{flex:0 0 36px;text-decoration:none}
  .mt-thumb,.mt-row-main img.mt-thumb{border-radius:6px;flex:0 0 64px;height:36px;width:64px}
  .mt-more summary{color:var(--muted);cursor:pointer;font-size:13px;margin:8px 6px 4px}
  .mt-more{position:relative}.mt-more .mt-show-less,.mt-more[open] .mt-show-more{display:none}.mt-more[open] .mt-show-less{display:inline}.mt-more[open]{padding-bottom:44px}.mt-more[open]>summary{position:absolute;bottom:0;left:0;right:0}.mt-more summary{min-height:44px;align-content:center}.mt-more summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .mt-clocks{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}.mt-clocks .yt-rhythm-clock svg{max-width:300px}.mt-clock-empty{align-items:center;color:var(--muted);display:flex;flex-direction:column;font-size:13px;justify-content:center;min-height:120px;text-align:center}.mt-clock-empty span{color:var(--ink-2);font-weight:700}.mt-clock-empty[hidden]{display:none}
  .mt-week-sub{color:var(--muted);font-size:13px;margin:-8px 0 14px;text-align:center}.mt-week-note{margin:14px auto 0;max-width:620px}
  .mt-week{display:grid;gap:4px}.mt-week-row{align-items:center;display:grid;gap:10px;grid-template-columns:minmax(0,1fr) 80px minmax(0,1fr)}.mt-week-row>span{color:var(--muted);font-size:13px;text-align:center}
  .mt-bar{align-items:center;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) 72px;min-width:0;outline-offset:2px}.mt-bar :is(i,b){grid-row:1}.mt-bar i{background:var(--data);border-radius:999px;display:block;height:10px;min-width:2px;transition:width .2s}.mt-bar b{color:var(--ink-2);white-space:nowrap;font-size:13px;font-variant-numeric:tabular-nums;font-weight:650}.mt-bar-a{grid-template-columns:72px minmax(0,1fr)}.mt-bar-a i{grid-column:2;justify-self:end}.mt-bar-a b{grid-column:1;text-align:right}.mt-bar-b i{background:var(--peer)}
  .mt-edges{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.mt-edge{background:var(--raised);border-radius:10px;padding:12px 14px}.mt-edge strong{display:block;font-size:14px;margin:4px 0 2px}.mt-edge small{color:var(--muted);font-size:13px}
  @media(max-width:620px){.mt-row .mt-cell{gap:10px;grid-template-columns:minmax(0,1fr) 118px}.mt-row .mt-cell i{grid-column:1;justify-self:start}.mt-row .mt-cell>span{grid-column:2;text-align:right}.mt-row{gap:5px;grid-template-columns:minmax(0,1fr);padding:9px 0}.mt-row-main{grid-column:1/-1;padding:0}.mt-week-row{grid-template-columns:minmax(0,1fr) 64px minmax(0,1fr)}.mt-stat-row strong{font-size:14px}.mt-clocks{gap:6px}}
`;

function cohortSection(recommendations: CohortRecommendations, lang: Lang): string {
  if (!recommendations.topics.length && !recommendations.channels.length) return '';
  const t = messages(lang);
  const group = (label: string, items: string[]) => items.length
    ? `<div class="mt-cohort-group"><strong>${label}</strong><div class="mt-pills">${items.map((item) => `<span class="mt-pill">${html(item)}</span>`).join('')}</div></div>`
    : '';
  return `<section class="mt-cohort"><h2>${t.matchesCohortTitle}</h2><p>${t.matchesCohortPara}</p><div class="mt-cohort-groups">${group(t.matchesCohortTopics, recommendations.topics.map(item => topicName(item, lang)))}${group(t.matchesCohortChannels, recommendations.channels)}</div></section>`;
}

export function matchesPage(
  viewer: { handle: string; displayName: string },
  dashboardHref: string,
  state: MatchesPageState,
  lang: Lang = 'en',
  provisional = false,
  recommendations: CohortRecommendations = { topics: [], channels: [] },
  languageHref = `/matches?lang=${lang === 'zh' ? 'en' : 'zh'}`,
  workspace?: { admin: boolean; invitations: string },
  processingHtml = '',
): string {
  const t = messages(lang);
  let content: string;
  if (state.kind === 'opt_in_required') {
    content = `<section class="mt-empty"><h2>${t.matchesOptInTitle}</h2><p>${t.matchesOptInPara}</p><a class="btn btn-primary" href="/account#settings-privacy">${t.matchesSettings}</a></section>`;
  } else if (state.kind === 'data_pending') {
    content = `<section class="mt-empty" data-processing-status><h2>${t.matchesPendingTitle}</h2><p>${t.matchesPendingPara}</p><a class="btn btn-primary" href="/onboarding">${lang === 'zh' ? '匯入觀看紀錄' : 'Import history'}</a></section>`;
  } else if (state.kind === 'empty') {
    content = `<section class="mt-empty"><h2>${t.matchesEmptyTitle}</h2><p>${t.matchesEmptyPara}</p><a class="btn btn-primary" href="/signup">${t.matchesInvite}</a></section>`;
  } else {
    const { batch } = state;
    const returnTo = batch.page > 1 ? `/matches?page=${batch.page}` : '/matches';
    const zh = lang === 'zh';
    // One ranked list, cut where its meaning changes. Order inside a group is
    // the server's ranking; only waiting requests move to the top.
    const kind = (card: ActionableMatchingCandidateCard) => card.relationship.status === 'incoming' ? 'waiting'
      : matchScore(card, lang).percentage === null ? 'pending' : card.topicMatch?.provisional ? 'provisional' : 'scored';
    // The closest person leads, even while their request is waiting: a smaller
    // number under "closest" would contradict the list beneath it.
    const top = batch.page > 1 ? undefined : [...batch.cards].filter(card => !card.topicMatch?.provisional && (matchScore(card, lang).percentage ?? 0) > 0).sort((x, y) => (matchScore(y, lang).percentage ?? 0) - (matchScore(x, lang).percentage ?? 0))[0];
    const closest = (card: ActionableMatchingCandidateCard) => {
      const best = strongestInterest(card);
      const words = best?.keywords?.slice(0, 3).map(html).join(zh ? '、' : ', ');
      const channel = card.disclosure.channel ? html(card.disclosure.channel) : '';
      const line = best ? (zh ? `最合拍的是<b>${html(genreLabels(lang)[best.genre])}</b>${words ? `（${words}）` : ''}${channel ? `，也都看 <b>${channel}</b>` : ''}。` : `Closest on <b>${html(genreLabels(lang)[best.genre])}</b>${words ? ` (${words})` : ''}${channel ? `, and you both watch <b>${channel}</b>` : ''}.`)
        : channel ? (zh ? `你們都看 <b>${channel}</b>。` : `You both watch <b>${channel}</b>.`) : '';
      const compare = card.targetPublic || card.relationship.status === 'connected' ? `<a class="btn${card.relationship.status === 'incoming' ? '' : ' btn-primary'}" href="/${html(viewer.handle)}/compare/${html(card.handle)}${html(scoringScope(card))}">${html(t.memberProfileBlend)}</a>` : '';
      return `<header class="mt-group"><h2>${zh ? '最合拍' : 'Your closest match'}</h2></header>
        <article class="mt-card" data-closest data-compact-friendship="${card.relationship.status}" data-compatibility="${matchScore(card, lang).percentage ?? -1}"><a class="mt-person-link" href="/${html(card.handle)}"><img src="/avatar/member/${html(card.handle)}" alt="" width="88" height="88"><h2>${html(card.displayName)}</h2></a><p>${card.relationship.status === 'incoming' ? `<span class="mt-waiting">${zh ? '正在等你回覆' : 'Waiting for your reply'}</span>` : ''}${line}</p><div class="mt-percent">${matchScore(card, lang).label}<small>${html(t.matchesFit)}</small></div><div class="mt-tools"><div class="mt-actions">${compare}</div>${directoryFriendship(card, lang, returnTo)}</div></article>`;
    };
    const lead = top ? closest(top) : '';
    const groups = ([
      ['waiting', zh ? '等你回覆' : 'Waiting for your reply', zh ? '他們想加你為好友' : 'They asked to be your friend'],
      ['scored', top ? (zh ? '其他合拍的成員' : 'More matches') : zh ? '合拍的成員' : 'Your matches', zh ? '依合拍度由高到低' : 'Highest match first'],
      ['provisional', zh ? '暫定分數' : 'Provisional scores', zh ? '興趣資料還在整理，分數可能變動' : 'Interest data is still being prepared, so scores may change'],
      ['pending', zh ? '還沒有分數' : 'No score yet', zh ? '有結果後會自動出現' : 'Scores appear on their own once ready'],
    ] as const).map(([id, title, note]) => {
      const cards = batch.cards.filter((card) => card !== top && kind(card) === id);
      return cards.length ? `<header class="mt-group"><h2>${title}</h2><span>${note}</span></header><div class="mt-grid" data-match-group="${id}">${cards.map((card) => candidateCard(card, viewer.handle, lang, true, returnTo)).join('')}</div>` : '';
    }).join('');
    content = `<p class="mt-shares" data-directory-return="${html(returnTo)}">${friendshipShares(lang)}</p>${lead}${groups}
      ${batch.hasPrevious || batch.hasNext ? `<nav class="mt-pagination" aria-label="${html(t.matchesPages)}">
        ${batch.hasPrevious ? `<a href="/matches?page=${batch.page - 1}">${t.matchesPrevious}</a>` : ''}
        <span class="mt-page">${t.matchesPage(batch.page)}</span>
        ${batch.hasNext ? `<a href="/matches?page=${batch.page + 1}">${t.matchesNext}</a>` : ''}
      </nav>` : ''}`;
  }
  content += cohortSection(recommendations, lang);
  if (workspace) content = matchingWorkspace(content, workspace.invitations, workspace.admin, lang);
  // Introduce the experience, not its disclosure policy; sharing controls explain consequences.
  const body = `<style>${matchesStyles}${v3ProcessingStyles}</style><section class="mt-intro"><h1>${t.matchesTitle}</h1></section>${content}${state.kind === 'data_pending' && processingHtml ? `<details class="mt-processing"><summary>${lang === 'zh' ? '資料處理狀態' : 'Processing status'}</summary>${processingHtml}</details>` : processingHtml}`;
  return shell(t.matchesTitle, body, primaryNav(lang, {
    active: 'matches', dashboardHref, languageHref,
  }), '', lang);
}
