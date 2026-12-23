import { EVOLUTION_RULES as rules, isEvolutionMonthValid, isEvolutionSignal } from '../youtube/evolution-analysis.js';
import type { EvolutionModel, EvolutionMonth } from '../youtube/evolution-types.js';
import { PERSONAL_TOPICS } from '../youtube/personal-taxonomy.js';
import { INTEREST_HALF_LIFE_DAYS } from '../youtube/topic-decay.js';
import { YOUTUBE_RANGES } from '../youtube/types.js';
import type { Lang, Messages } from './i18n.js';
import { duration, html } from './pages.js';
import { evolutionStyles } from './evolution-styles.js';

const copy = {
  zh: {
    title: '興趣演化史', private: '只有你看得到', intro: '回看已收錄的紀錄，找出經常出現的主題，重溫久違的頻道和影片。',
    range: '日期範圍', topic: '主題', all: '全部主題', apply: '套用篩選', taipei: '台北時間',
    truncated: '這次只顯示最近 300 個月，最早紀錄也以這段期間為限。',
    earliest: '所選期間最早紀錄', jump: '查看最早紀錄',
    gap: (when: string, n: number) => `上次出現在 ${when}，之後連續 ${n} 個月沒有已確認屬於這個主題的觀看紀錄。`,
    streak: '最長連續觀看', monthly: '逐月查看', method: '怎麼判斷轉折？',
    run: (n: number) => `連續 ${n} 個月`,
    seen: (n: number) => `${n} 個月有觀看紀錄`,
    coverage: (valid: number, missing: number, rest: number) => `${valid} 個月可比較 · ${missing} 個月無紀錄 · ${rest} 個月資料不足或月份不完整`,
    tooShort: '所選範圍內，還沒有連續兩個月符合條件的觀看紀錄。試試更長的日期範圍，或等分類完成後再回來。',
    rule: `只比較相鄰的完整月份。每月須有至少 ${rules.monthDays} 個觀看日，已分類的觀看至少 ${rules.monthWatches} 次、合計至少 ${rules.monthMinutes} 分鐘，並占全部觀看次數至少 ${rules.classifiedPercent}%。可分類的紀錄須全部處理完畢。`,
    signal: `主題在一個月內至少看了 ${rules.topicDays} 天、${rules.topicVideos} 部不同影片，合計至少 ${rules.topicMinutes} 分鐘，且單一日期或影片最多占該主題時間的 ${rules.maxConcentrationPercent}%，才算有持續觀看的證據。缺紀錄或資料不足會中斷連續月份。沒有紀錄的月份不算零觀看。`,
    share: `原始占比是當月此主題的估計觀看時間，除以當月已分類的估計觀看時間。轉折採用原始占比。平滑占比以 ${INTEREST_HALF_LIFE_DAYS} 天為半衰期，會延續較早的觀看影響。`,
    caveat: '日期範圍的首尾或匯入中斷的月份可能不完整。「暫定」表示部分可分類的紀錄尚未歸入主題。補匯或完成分類後，最早紀錄和轉折都可能改變。',
    timeline: '觀看轉折', order: (n: number) => `共 ${n} 筆 · 由新到舊`,
    expand: '依時間順序列出每月原始占比。展開查看計算依據與代表頻道、影片。', raw: '原始占比', smooth: '平滑占比',
    missing: '無觀看紀錄', sparse: '資料不足', noComparison: '沒有可比較的前一個月。',
    topicStats: (days: number, videos: number, watches: number) => `${days} 天 · ${videos} 部影片 · ${watches} 次觀看`,
    monthStats: (days: number, n: number, all: number) => `當月共 ${days} 個觀看日 · 已分類 ${n} / ${all} 次`,
    concentration: (value: string) => `單日或單片最高占比 ${value}`,
    source: '當期代表', sourceBefore: '沉寂前的代表', sourceRule: '按估計觀看時間排序，重播合併計算。連結會在新分頁開啟 YouTube。',
    noSources: '這段期間沒有可回看的頻道或影片。', channel: '頻道', video: '影片',
    page: (current: number, total: number) => `第 ${current} / ${total} 頁`,
    newer: '較新的轉折', older: '較早的轉折', pages: '轉折翻頁',
    pending: '這段期間還沒有可辨識的主題。部分影片可能仍在分類，或資料不足以判定主題。',
    emptyTopic: '這段期間沒有已確認屬於這個主題的觀看紀錄。試試其他主題或較長的日期範圍。',
    kind: { first: '最早紀錄', rise: '持續升溫', peak: '短期高峰', quiet: '沉寂', return: '久違回歸' },
    reason: {
      first: '這是所選期間內最早收錄到這個主題的月份。即使只有一筆也會列出，實際開始觀看的時間可能更早。',
      rise: `連續兩個月，這個主題的原始占比每月上升至少 ${rules.risePoints} 個百分點，估計觀看時間也逐月增加。兩個月都符合主題觀看條件。`,
      peak: `這個月符合主題觀看條件，原始占比比前一個月和後一個月都高至少 ${rules.peakPoints} 個百分點，估計觀看時間也都更長。`,
      quiet: `前一個月符合主題觀看條件，接著連續兩個月沒有已確認屬於這個主題的觀看紀錄，且各月已分類的觀看次數達 ${rules.quietPercent}% 以上。`,
      return: `沉寂至少兩個月後，這個月再度符合主題觀看條件。下方列出回歸前最後兩個月，沉寂期間每月至少 ${rules.quietPercent}% 的觀看已分類。`,
    },
  },
  en: {
    title: 'Interest history', private: 'Only you can see this', intro: 'Look back at the topics that kept showing up in your watch records, faded away or made a comeback.',
    range: 'Date range', topic: 'Topic', all: 'All topics', apply: 'Apply filters', taipei: 'Taipei time',
    truncated: 'Only the latest 300 months are shown. Earliest records refer to this window.',
    earliest: 'Earliest record in this period', jump: 'See earliest record',
    gap: (when: string, n: number) => `Last seen in ${when}, followed by ${n} consecutive months with no confirmed watches of this topic. `,
    streak: 'Longest stretch', monthly: 'Month by month', method: 'How are changes identified?',
    run: (n: number) => `${n} months in a row`,
    seen: (n: number) => `Watched in ${n} month${n === 1 ? '' : 's'}`,
    coverage: (valid: number, missing: number, rest: number) => `${valid} month${valid === 1 ? '' : 's'} with enough data · ${missing} with no records · ${rest} with partial or limited data`,
    tooShort: 'No two consecutive months meet the criteria for this selection yet. Try a longer range or check back after classification.',
    rule: `Only consecutive, complete months count. Each needs at least ${rules.monthDays} watch days and ${rules.monthWatches} classified watches totaling at least ${rules.monthMinutes} minutes. All eligible watches must be processed, with at least ${rules.classifiedPercent}% of all watches classified.`,
    signal: `A topic qualifies for a month with at least ${rules.topicDays} watch days, ${rules.topicVideos} distinct videos and ${rules.topicMinutes} minutes of viewing. No single day or video can account for more than ${rules.maxConcentrationPercent}% of that time. Missing or insufficient data breaks a stretch. A gap in the records does not count as zero watches.`,
    share: `Raw share is the topic’s estimated watch time divided by all classified watch time that month. Changes use raw shares. Smoothed shares carry earlier viewing forward with a ${INTEREST_HALF_LIFE_DAYS}-day half-life.`,
    caveat: 'The first and last months or an interrupted import can leave partial months. Provisional means some eligible watches have no topic yet. Importing older records or completing classification can shift the earliest record and other changes.',
    timeline: 'Turning points', order: (n: number) => `${n} total · Newest first`,
    expand: 'Each row shows raw monthly shares in chronological order. Expand to check the figures and revisit channels and videos.', raw: 'Raw share', smooth: 'Smoothed share',
    missing: 'No watch records', sparse: 'Limited data', noComparison: 'No comparable prior month.',
    topicStats: (days: number, videos: number, watches: number) => `${days}d · ${videos} video${videos === 1 ? '' : 's'} · ${watches} watch${watches === 1 ? '' : 'es'}`,
    monthStats: (days: number, n: number, all: number) => `Month total · ${days} watch day${days === 1 ? '' : 's'} · ${n} of ${all} classified`,
    concentration: (value: string) => `Largest share from one day or video: ${value}`,
    source: 'In this period', sourceBefore: 'Before the quiet spell', sourceRule: 'Ranked by estimated watch time, including replays. Links open YouTube in a new tab.',
    noSources: 'No channels or videos to revisit for this period.', channel: 'Channels', video: 'Videos',
    page: (current: number, total: number) => `Page ${current} of ${total}`,
    newer: 'Newer changes', older: 'Older changes', pages: 'Timeline pages',
    pending: 'No topics identified for this period yet. Some videos may still be processing or lack enough information to classify.',
    emptyTopic: 'No confirmed watches of this topic in this period. Try another topic or a longer range.',
    kind: { first: 'Earliest record', rise: 'Steady rise', peak: 'Brief peak', quiet: 'Quiet spell', return: 'Comeback' },
    reason: {
      first: 'This is the earliest month with a recorded watch of this topic in the selected period. Even one watch counts here. You may have watched it earlier.',
      rise: `The topic qualified for two consecutive months. Each month its raw share grew by at least ${rules.risePoints} percentage points and its estimated watch time increased.`,
      peak: `This month qualified. Its raw share was at least ${rules.peakPoints} percentage points higher than both neighboring months, with more estimated watch time than either.`,
      quiet: `After a qualifying month, there were no confirmed watches of this topic for two consecutive months. Each had at least ${rules.quietPercent}% of all watches classified.`,
      return: `A comeback needs a qualifying month after at least two quiet months. The last two quiet months are shown. Each quiet month had at least ${rules.quietPercent}% of all watches classified.`,
    },
  },
};

type Labels = typeof copy.en;
type Card = EvolutionModel['events'][number];

const shortMonth = (month: string, lang: Lang) => new Intl.DateTimeFormat(lang === 'zh' ? 'zh-TW' : 'en', { timeZone: 'UTC', month: 'short' }).format(new Date(`${month.slice(0, 7)}-01T00:00:00Z`));

function monthLabel(month: string, t: Messages): string {
  const [year, number] = month.split('-').map(Number);
  return t.monthYear(year, number);
}

function topicName(slug: string, lang: Lang, fallback: string): string {
  const topic = PERSONAL_TOPICS.find(item => item.slug === slug);
  return topic ? lang === 'zh' ? topic.nameZh : topic.name : fallback;
}

function percentage(share: number | null): string {
  return share === null ? '—' : `${(share * 100).toFixed(1)}%`;
}

function raw(month: EvolutionMonth, slug: string): number | null {
  if (!month.classifiedWatchSeconds) return null;
  return month.topics.find(topic => topic.slug === slug)?.share ?? 0;
}

function period(months: string[], t: Messages): string {
  return [months[0], ...(months.length > 1 ? [months.at(-1)!] : [])].map(month => monthLabel(month, t)).join(' – ');
}

function longestStretch(months: EvolutionMonth[], selected: string) {
  let best = { slug: '', run: 0, start: '', end: '' };
  let previous = new Map<string, number>();
  let lastIndex = -1;
  for (const [i, month] of months.entries()) {
    const [year, number] = month.month.split('-').map(Number);
    const index = year * 12 + number;
    if (index !== lastIndex + 1) previous.clear();
    const current = new Map<string, number>();
    if (isEvolutionMonthValid(month)) {
      for (const topic of month.topics) {
        const { slug } = topic;
        if (slug === 'unknown' || (selected && slug !== selected) || !isEvolutionSignal(topic)) continue;
        const run = (previous.get(slug) ?? 0) + 1;
        current.set(slug, run);
        if (run > best.run) best = { slug, run, start: months[i + 1 - run].month, end: month.month };
      }
    }
    previous = current;
    lastIndex = index;
  }
  return best;
}

function provisional(month: EvolutionMonth): boolean {
  return month.classifiableWatchEvents > 0 && month.classificationCoverage < 0.999;
}

function monthRow(month: EvolutionMonth, slug: string, t: Messages, lang: Lang): string {
  const c = copy[lang];
  const topic = month.topics.find(item => item.slug === slug);
  const value = raw(month, slug);
  const smoothed = month.topics.some(item => item.movingAverageShare > 0) ? topic?.movingAverageShare ?? 0 : null;
  const status: string[] = [];
  if (month.partialPeriod) status.push(t.topicTrendPartial);
  if (!month.watchEvents) status.push(c.missing);
  else if (!month.classifiedWatchEvents) status.push(t.topicTrendUnavailable);
  else if (!month.classifiedWatchSeconds) status.push(t.topicTrendNoTime);
  else if (!month.partialPeriod && !isEvolutionMonthValid(month)) status.push(c.sparse);
  if (provisional(month)) status.push(t.provisional);
  const topicTime = topic?.watches && !topic.estimatedWatchSeconds ? '—' : duration(Math.round(topic?.estimatedWatchSeconds ?? 0), lang);
  const topicStats = month.classifiedWatchEvents
    ? `${c.topicStats(topic?.activeDays ?? 0, topic?.distinctVideos ?? 0, topic?.watches ?? 0)} · ${topicTime}`
    : '';
  const classifiedTime = month.classifiedWatchSeconds ? duration(Math.round(month.classifiedWatchSeconds), lang) : '—';
  return `<li class="ev-month">
    <div><strong>${monthLabel(month.month, t)}</strong>${status.length ? `<small>${status.join(' · ')}</small>` : ''}</div>
    ${month.watchEvents ? `<div><div class="ev-bar"><i aria-hidden="true" style="width:${(value ?? 0) * 100}%"></i></div>
      <span>${c.raw} <b>${percentage(value)}</b> · ${c.smooth} ${percentage(smoothed)}</span></div>
      <div>${topicStats}
        ${topic?.estimatedWatchSeconds ? `<small>${c.concentration(percentage(topic.concentration))}</small>` : ''}
        <small>${c.monthStats(month.activeDays, month.classifiedWatchEvents, month.watchEvents)} · ${classifiedTime}</small></div>` : ''}
  </li>`;
}

// The history at a glance: one row per topic, one cell per month, one shared
// scale. The timeline below it is the evidence.
function map(model: EvolutionModel, topics: Map<string, string>, t: Messages, lang: Lang): string {
  // Start and end where the history does; years of nothing are one sentence.
  const from = model.months.findIndex(month => month.classifiedWatchSeconds > 0), to = model.months.reduce((last, month, index) => month.classifiedWatchSeconds > 0 ? index : last, -1);
  const months = from < 0 ? [] : model.months.slice(from, to + 1);
  if (months.length < 2) return '';
  const quiet = model.months.length - 1 - to;
  const totals = new Map<string, number>();
  for (const month of months) for (const topic of month.topics) if (topics.has(topic.slug)) totals.set(topic.slug, (totals.get(topic.slug) ?? 0) + topic.estimatedWatchSeconds);
  const leaders = model.topic ? [model.topic] : [...totals].filter(([, seconds]) => seconds > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([slug]) => slug);
  const max = Math.max(0, ...leaders.flatMap(slug => months.map(month => raw(month, slug) ?? 0)));
  if (!leaders.length || !max) return '';
  const zh = lang === 'zh';
  const rows = leaders.map(slug => {
    const shares = months.map(month => raw(month, slug));
    const top = shares.reduce<number>((best, share, index) => (share ?? -1) > (shares[best] ?? -1) ? index : best, 0);
    const peak = `${monthLabel(months[top].month, t)} ${percentage(shares[top]).replace('.0%', '%')}`;
    return `<div class="ev-map-row"><span><b>${html(topics.get(slug))}</b><small>${zh ? '最高' : 'Peak'} ${peak}</small></span>
      <div role="img" aria-label="${html(`${topics.get(slug)} · ${zh ? '最高' : 'peak'} ${peak}`)}">${shares.map(share => share === null ? '<i class="none"></i>' : `<i style="--s:${(share / max).toFixed(2)}"></i>`).join('')}</div></div>`;
  }).join('');
  return `<section class="ev-map" aria-labelledby="ev-map-title"><h2 id="ev-map-title">${zh ? '每個月都在看什麼' : 'What each month was about'}</h2>
    ${rows}<div class="ev-map-axis"><span>${monthLabel(months[0].month, t)}</span><span>${monthLabel(months.at(-1)!.month, t)}</span></div>
    <p class="ev-map-key">${months.some(month => !month.classifiedWatchSeconds) ? `<i class="none"></i>${zh ? '沒有可比較的紀錄' : 'No comparable records'}` : ''}<i style="--s:.15"></i><i style="--s:.55"></i><i style="--s:1"></i>${zh ? `顏色越亮，當月占比越高（最亮 ${percentage(max).replace('.0%', '%')}）${quiet > 1 ? `。之後 ${quiet} 個月沒有紀錄` : ''}` : `Brighter means a larger share that month (brightest ${percentage(max).replace('.0%', '%')})${quiet > 1 ? `. No records in the ${quiet} months since` : ''}`}</p></section>`;
}

function pageHref(model: EvolutionModel, lang: Lang, page: number, target = 'evolution-timeline'): string {
  const params = new URLSearchParams({ range: model.range, lang, page: String(page) });
  if (model.topic) params.set('topic', model.topic);
  return html(`${model.path}?${params}#${target}`);
}

function recap(model: EvolutionModel, topics: Map<string, string>, t: Messages, lang: Lang): string {
  const c = copy[lang];
  const { months } = model;
  const { slug, run, start, end } = longestStretch(months, model.topic);
  const featured = model.topic || (run >= 2 ? slug : '');
  const valid = months.filter(isEvolutionMonthValid).length;
  const missing = months.filter(month => !month.watchEvents).length;
  const seen = months.filter(month => month.topics.some(topic => topic.slug === featured && topic.watches > 0));
  const jump = model.page < model.totalPages
    ? `<a href="${pageHref(model, lang, model.totalPages, 'evolution-first')}">${c.jump} →</a>`
    : '';
  const heading = run >= 2
    ? `<h2>${html(topics.get(slug))} <span>· ${c.run(run)}</span></h2><p>${c.streak} · ${period([start, end], t)}</p>`
    : `<p>${c.tooShort}</p>`;
  return `<section class="ev-overview">
    ${heading}
    ${model.topic && seen.length ? `<div class="ev-first">${c.earliest} · ${monthLabel(seen[0].month, t)} ${jump}</div>` : ''}
    <p>${c.coverage(valid, missing, months.length - valid - missing)}</p>
    ${seen.length ? `<details><summary>${c.monthly} · ${html(topics.get(featured))} · ${c.seen(seen.length)}</summary>
      <ol>${months.map(month => monthRow(month, featured, t, lang)).join('')}</ol></details>` : ''}
    <details><summary>${c.method}</summary><p>${c.rule}</p><p>${c.signal}</p><p>${t.heroFoot} ${c.share}</p><p>${c.caveat}</p></details>
  </section>`;
}

function sources(event: Card, t: Messages, lang: Lang): string {
  const c = copy[lang];
  const { channels, videos } = event.sources;
  if (!channels.length && !videos.length) return `<p>${c.noSources}</p>`;
  const link = (id: string | null, path: string, label: string) => id && /^[\w-]+$/.test(id)
    ? `<a href="https://www.youtube.com/${path}${id}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${html(label || id)} <span aria-hidden="true">↗</span></a>`
    : html(label);
  const meta = (watches: number, seconds: number) => {
    const estimate = seconds > 0 ? duration(Math.round(seconds), lang) : '—';
    return lang === 'en' && watches === 1 ? `1 watch · ${estimate} est.` : t.topicMeta(watches, estimate);
  };
  const channelRows = channels.map(channel => `<li>
    ${link(channel.channelId, 'channel/', channel.channelTitle)}
    <small>${meta(channel.watches, channel.estimatedWatchSeconds)}</small></li>`).join('');
  const videoRows = videos.map(video => `<li>
    ${link(video.videoId, 'watch?v=', video.title)}
    <small>${video.channelTitle ? html(video.channelTitle) + ' · ' : ''}${meta(video.watches, video.estimatedWatchSeconds)}</small></li>`).join('');
  return `<div class="ev-sources">
    <strong>${event.kind === 'quiet' ? c.sourceBefore : c.source} · ${period(event.kind === 'quiet' ? event.before : event.after, t)}</strong>
    <p>${c.sourceRule}</p>
    <div>${channelRows ? `<section><h3>${c.channel}</h3><ol>${channelRows}</ol></section>` : ''}
    ${videoRows ? `<section><h3>${c.video}</h3><ol>${videoRows}</ol></section>` : ''}</div>
  </div>`;
}

function quietSpell(event: Card, months: EvolutionMonth[], t: Messages, c: Labels): string {
  if (event.kind !== 'return') return '';
  const back = months.findIndex(month => month.month === event.month);
  for (let i = back - 1; i >= 0; i--) {
    if (months[i].topics.some(topic => topic.slug === event.slug && topic.watches > 0)) {
      return c.gap(monthLabel(months[i].month, t), back - i - 1);
    }
  }
  return '';
}

function eventCard(event: Card, model: EvolutionModel, months: Map<string, EvolutionMonth>, topic: string, t: Messages, lang: Lang): string {
  const c = copy[lang];
  const frames = [...event.before, ...event.after, ...(event.followUp ? [event.followUp] : [])]
    .map(key => months.get(key)).filter((month): month is EvolutionMonth => month !== undefined);
  const pending = frames.some(provisional);
  return `<li><details class="ev-card" data-evolution-event="${event.kind}"${model.topic && event.kind === 'first' ? ' id="evolution-first"' : ''}>
    <summary>
      <time datetime="${html(event.month)}">${monthLabel(event.month, t)}</time>
      <span class="ev-name"><strong>${html(topic)}</strong><span>${c.kind[event.kind]}</span></span>
      <span class="ev-shares">${frames.map(month => `<span><i aria-hidden="true" style="--h:${((raw(month, event.slug) ?? 0) * 100).toFixed(0)}%"></i><small>${html(shortMonth(month.month, lang))}</small> ${percentage(raw(month, event.slug)).replace('.0%', '%')}</span>`).join('<span class="ev-to"> → </span>')}${pending ? ` · ${t.provisional}` : ''}</span>
    </summary>
    <div class="ev-detail">
      <p>${quietSpell(event, model.months, t, c)}${c.reason[event.kind]}${event.before.length ? '' : ' ' + c.noComparison}</p>
      <ol>${frames.map(month => monthRow(month, event.slug, t, lang)).join('')}</ol>
      ${sources(event, t, lang)}
    </div>
  </details></li>`;
}

function pages(model: EvolutionModel, lang: Lang, c: Labels): string {
  if (model.totalPages <= 1) return '';
  return `<nav class="ev-pages" aria-label="${c.pages}">
    ${model.page > 1 ? `<a rel="prev" href="${pageHref(model, lang, model.page - 1)}">← ${c.newer}</a>` : ''}
    <span>${c.page(model.page, model.totalPages)}</span>
    ${model.page < model.totalPages ? `<a rel="next" href="${pageHref(model, lang, model.page + 1)}">${c.older} →</a>` : ''}
  </nav>`;
}

export function renderEvolution(model: EvolutionModel, t: Messages, lang: Lang): string {
  const c = copy[lang];
  const topics = new Map<string, string>();
  for (const month of model.months) {
    for (const topic of month.topics) {
      if (topic.slug !== 'unknown' && topic.watches > 0) topics.set(topic.slug, topicName(topic.slug, lang, topic.name));
    }
  }
  if (model.topic && !topics.has(model.topic)) topics.set(model.topic, topicName(model.topic, lang, model.topic));
  const months = new Map(model.months.map(month => [month.month, month]));
  const first = model.months[0];
  const last = model.months.at(-1);
  const hasWatches = model.months.some(month => month.watchEvents);
  const dates = first && last && (hasWatches || model.range !== 'all') ? `${html(first.periodStart ?? first.month)} – ${html(last.periodEnd ?? last.month)} · ${c.taipei}` : '';
  const options = [...topics].sort((a, b) => a[1].localeCompare(b[1], t.htmlLang)).map(([slug, name]) =>
    `<option value="${html(slug)}"${model.topic === slug ? ' selected' : ''}>${html(name)}</option>`).join('');
  const empty = !hasWatches ? t.historyEmpty : model.topic ? c.emptyTopic : c.pending;
  return `<style>${evolutionStyles}</style><div class="ev" data-evolution>
    <div class="ev-top"><a href="${html(model.insightsPath)}?range=${model.range}&amp;lang=${lang}">← ${t.navInsights}</a>
      <span><svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="7" width="10" height="8" rx="2"/><path d="M5 7V4a3 3 0 0 1 6 0v3"/></svg>${c.private}</span></div>
    <h1>${c.title}</h1><p>${c.intro}</p>
    <div class="ev-refresh" data-evolution-refresh role="status" hidden>
      ${lang === 'zh' ? '觀看紀錄或分類可能有更新。' : 'Your watch records or classifications may have changed.'}
      <button type="button">${lang === 'zh' ? '重新整理' : 'Refresh'}</button>
    </div>
    <form class="ev-filter" action="${html(model.path)}" method="get" autocomplete="off">
      <input type="hidden" name="lang" value="${lang}">
      <label>${c.range}<select name="range">${YOUTUBE_RANGES.map(range => `<option value="${range}"${range === model.range ? ' selected' : ''}>${t.ranges[range]}</option>`).join('')}</select></label>
      <label>${c.topic}<select name="topic"><option value="">${c.all}</option>${options}</select></label>
      <button type="submit">${c.apply}</button>
    </form>
    ${dates ? `<p class="ev-dates">${dates}</p>` : ''}
    ${model.truncated ? `<p class="ev-alert">${c.truncated}</p>` : ''}
    ${hasWatches ? map(model, topics, t, lang) + recap(model, topics, t, lang) : ''}
    <section id="evolution-timeline" aria-labelledby="ev-heading">
      <div class="ev-head"><h2 id="ev-heading">${c.timeline}</h2><span>${c.order(model.totalEvents)}</span></div>
      ${model.events.length ? `<p>${c.expand}</p><ol class="ev-timeline">${model.events.map(event => eventCard(event, model, months, topics.get(event.slug) ?? event.slug, t, lang)).join('')}</ol>${pages(model, lang, c)}`
        : `<p>${empty}</p>${hasWatches ? '' : `<div class="btn-row"><a class="btn btn-primary" href="/onboarding">${lang === 'zh' ? '匯入觀看紀錄' : 'Import history'}</a></div>`}`}
    </section>
  </div>`;
}
