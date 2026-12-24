import { timelineWindow, timelineBounds } from '../youtube/timeline.js';
import { dashboardFlatStyles } from './dashboard-flat.js';
import { popularShelfControls, popularShelfStyles, popularShelfScript } from './popular-shelves.js';
import { popularitySection, popularityStyles } from './popularity.js';
import { rankRaceSection } from './rank-race.js';
import {
  YOUTUBE_RANGES,
  type YoutubeDailySummary,
  type YoutubeDashboardData,
  type YoutubeHourlySummary,
  type YoutubePopularity,
  type YoutubeRecentVideo,
} from '../youtube/types.js';
import {
  PERSONAL_TAXONOMY_TRUSTED_COVERAGE,
  PERSONAL_TOPICS,
} from '../youtube/personal-taxonomy.js';
import { messages, type Lang, type Messages } from './i18n.js';
import { isVisibleKeyword } from './keyword-display.js';
import { duration, hours, hoursText, hrefAttribute, html, rangeLabel, shell, viewBar, timeAgo, type ShellNavItem } from './pages.js';
import { processingStyles } from './processing.js';
import { v3ProcessingStyles } from './v3-processing.js';
import { buildTopicTrendModel, topicTrendSection, topicTrendStyles } from './topic-trend.js';

function compact(value: number): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function channelAvatar(channel: { name: string; thumbnailUrl: string }): string {
  return channel.thumbnailUrl
    ? `<img src="${html(channel.thumbnailUrl)}" alt="" loading="lazy">`
    : `<span class="yt-channel-avatar" aria-hidden="true">${html([...channel.name][0] ?? '?')}</span>`;
}

interface RhythmBar {
  label: string;
  key: string;
  watches: number;
  estimatedWatchSeconds: number;
}

// Zero-filled rhythm series: every day between the first and last active day
// exists, so quiet stretches are visible instead of silently collapsed. Long
// spans fold to months to keep one bar ≥ a few pixels wide.
function rhythmBars(daily: YoutubeDailySummary[], t: Messages): { bars: RhythmBar[]; unit: 'day' | 'month' } {
  if (!daily.length) return { bars: [], unit: 'day' };
  const byDay = new Map(daily.map((entry) => [entry.day, entry]));
  const first = new Date(`${daily[0].day}T00:00:00Z`);
  const last = new Date(`${daily[daily.length - 1].day}T00:00:00Z`);
  const spanDays = Math.round((last.getTime() - first.getTime()) / 86400_000) + 1;
  if (spanDays > 200) {
    const months = new Map<string, RhythmBar>();
    // Step from the first of the month: starting on the 23rd used to skip a last
    // month that ends on the 22nd, and lose its hours from the chart.
    for (let cursor = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1)); cursor <= last; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
      const key = cursor.toISOString().slice(0, 7);
      months.set(key, {
        key,
        label: t.monthYear(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1),
        watches: 0,
        estimatedWatchSeconds: 0,
      });
    }
    for (const entry of daily) {
      const bucket = months.get(entry.day.slice(0, 7));
      if (!bucket) continue;
      bucket.watches += entry.watches;
      bucket.estimatedWatchSeconds += entry.estimatedWatchSeconds;
    }
    return { bars: [...months.values()], unit: 'month' };
  }
  const bars: RhythmBar[] = [];
  for (let cursor = new Date(first); cursor <= last; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const key = cursor.toISOString().slice(0, 10);
    const entry = byDay.get(key);
    bars.push({
      key,
      label: t.monthDay(cursor.getUTCMonth() + 1, cursor.getUTCDate()),
      watches: entry?.watches ?? 0,
      estimatedWatchSeconds: entry?.estimatedWatchSeconds ?? 0,
    });
  }
  return { bars, unit: 'day' };
}

// The headline chart stays readable on a phone: days up to six weeks, then
// weeks, then months.
function trendBars(daily: YoutubeDailySummary[], t: Messages): { bars: RhythmBar[]; unit: 'day' | 'week' | 'month' } {
  const { bars, unit } = rhythmBars(daily, t);
  if (unit === 'month' || bars.length <= 45) return { bars, unit };
  const weeks: RhythmBar[] = [];
  for (let index = 0; index < bars.length; index += 7) {
    const slice = bars.slice(index, index + 7);
    weeks.push({ key: slice[0]!.key, label: slice.length > 1 ? `${slice[0]!.label} – ${slice.at(-1)!.label}` : slice[0]!.label,
      watches: slice.reduce((sum, bar) => sum + bar.watches, 0), estimatedWatchSeconds: slice.reduce((sum, bar) => sum + bar.estimatedWatchSeconds, 0) });
  }
  return { bars: weeks, unit: 'week' };
}

// The first and last month of a rolling window are usually cut short; a short
// bar there is the calendar, not a change of habit.
function partialMonths(data: YoutubeDashboardData): Set<string> {
  const end = new Date(Date.parse(data.generatedAt) + 8 * 3600_000);
  const months = new Set<string>();
  const nextDay = new Date(end.getTime() + 86400_000);
  if (nextDay.getUTCMonth() === end.getUTCMonth()) months.add(end.toISOString().slice(0, 7));
  const days = Number(/^(\d+)d$/.exec(data.range)?.[1] ?? 0);
  if (days) {
    const start = new Date(end.getTime() - days * 86400_000);
    if (start.getUTCDate() !== 1) months.add(start.toISOString().slice(0, 7));
  }
  return months;
}

// "What is different lately" from days already on the page. Needs both windows
// inside the selected period, so 7 and 28 days say nothing.
function recentChange(data: YoutubeDashboardData, t: Messages): string {
  const days = Number(/^(\d+)d$/.exec(data.range)?.[1] ?? Infinity);
  const end = Date.parse(data.generatedAt) + 8 * 3600_000;
  const day = (ago: number) => new Date(end - ago * 86400_000).toISOString().slice(0, 10);
  if (days < 57 || !data.daily.length || data.daily[0]!.day > day(56)) return '';
  const sum = (from: string, to: string) => data.daily.reduce((total, entry) => entry.day >= from && entry.day <= to ? total + entry.estimatedWatchSeconds : total, 0);
  // Whole days only: today is still running and would read as a drop.
  const now = sum(day(28), day(1)), before = sum(day(56), day(29));
  if (!before) return '';
  const change = Math.round((now / before - 1) * 100);
  const zh = t.htmlLang === 'zh-Hant';
  const amount = `<strong>${hoursText(now, t)}</strong>`;
  return zh ? `最近 28 天看了 ${amount}，${Math.abs(change) < 3 ? '和再前 28 天差不多' : `比再前 28 天${change > 0 ? '多' : '少'} <strong>${Math.abs(change)}%</strong>`}。`
    : `${amount} in the last 28 days, ${Math.abs(change) < 3 ? 'about the same as' : `<strong>${Math.abs(change)}% ${change > 0 ? 'more' : 'less'}</strong> than`} the 28 days before.`;
}

function polarPoint(angle: number, radius: number): [number, number] {
  const radians = (angle - 90) * Math.PI / 180;
  return [150 + Math.cos(radians) * radius, 150 + Math.sin(radians) * radius];
}

function radialSector(hour: number, value: number, max: number): string {
  const inner = 9;
  const outer = inner + value / (max > 0 ? max : 1) * 108;
  const startAngle = hour * 15 + 1.5;
  const endAngle = (hour + 1) * 15 - 1.5;
  const [innerStartX, innerStartY] = polarPoint(startAngle, inner);
  const [outerStartX, outerStartY] = polarPoint(startAngle, outer);
  const [outerEndX, outerEndY] = polarPoint(endAngle, outer);
  const [innerEndX, innerEndY] = polarPoint(endAngle, inner);
  return `M${innerStartX.toFixed(2)},${innerStartY.toFixed(2)}L${outerStartX.toFixed(2)},${outerStartY.toFixed(2)}A${outer.toFixed(2)},${outer.toFixed(2)} 0 0 1 ${outerEndX.toFixed(2)},${outerEndY.toFixed(2)}L${innerEndX.toFixed(2)},${innerEndY.toFixed(2)}A${inner},${inner} 0 0 0 ${innerStartX.toFixed(2)},${innerStartY.toFixed(2)}Z`;
}

// One 24-hour rose chart. Values are any non-negative series (counts,
// seconds, or shares); the caller formats the tooltip.
export function radialClock(
  values: number[],
  label: string,
  ariaLabel: string,
  tip: (hour: number, value: number) => string,
  panel = '',
): string {
  const max = Math.max(1e-9, ...values);
  const spokes = values.map((_, hour) => {
    const [x1, y1] = polarPoint(hour * 15, 10);
    const [x2, y2] = polarPoint(hour * 15, 126);
    return `<line${hour % 6 === 0 ? ' class="yt-rhythm-major"' : ''} x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"></line>`;
  }).join('');
  const sectors = values.map((value, hour) => value > 0
    ? `<path class="yt-rhythm-sector" d="${radialSector(hour, value, max)}" data-tip="${html(hourLabel(hour))}" data-tip-label="${html(tip(hour, value))}"></path>`
    : '').join('');
  return `<figure class="yt-rhythm-clock"${panel ? ` data-rhythm-panel="${html(panel)}"` : ''}><svg viewBox="0 0 300 300" role="img" aria-label="${html(ariaLabel)}">
    <g class="yt-rhythm-spokes">${spokes}</g>${sectors}<circle cx="150" cy="150" r="3"></circle>
    <g class="yt-rhythm-hours" aria-hidden="true"><text x="150" y="12">00</text><text x="287" y="155">06</text><text x="150" y="298">12</text><text x="13" y="155">18</text></g>
    </svg><figcaption>${label}</figcaption></figure>`;
}

function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00–${String((hour + 1) % 24).padStart(2, '0')}:00`;
}

function rhythmClock(
  hourly: YoutubeHourlySummary[],
  metric: 'watches' | 'estimatedWatchSeconds',
  label: string,
  t: Messages,
): string {
  const byHour = new Map(hourly.map((entry) => [entry.hour, entry]));
  const values = Array.from({ length: 24 }, (_, hour) => byHour.get(hour)?.[metric] ?? 0);
  return radialClock(
    values,
    label,
    t.rhythmAria(label),
    (_hour, value) => (metric === 'watches' ? t.tipVideos(value) : hours(value, t)),
    metric,
  );
}

// Charts lead with what they show; the picture is the evidence.
function finding(text: string): string {
  return text ? `<p class="yt-finding">${text}</p>` : '';
}

function rhythmFinding(data: YoutubeDashboardData, t: Messages, metric: 'watches' | 'estimatedWatchSeconds'): string {
  const peak = [...data.hourly].sort((a, b) => b[metric] - a[metric] || a.hour - b.hour)[0];
  const total = data.hourly.reduce((sum, entry) => sum + entry[metric], 0);
  if (!peak || !total) return '';
  const night = data.hourly.filter((entry) => entry.hour >= 18).reduce((sum, entry) => sum + entry[metric], 0) / total;
  const byTime = metric === 'estimatedWatchSeconds';
  return t.htmlLang === 'zh-Hant'
    ? `<strong>${t.hourRange(peak.hour)}</strong> ${byTime ? '看得最久' : '最常打開影片'}，晚上六點後占 ${Math.round(night * 100)}%。`
    : `${byTime ? 'Most time goes to' : 'Most videos start at'} <strong>${t.hourRange(peak.hour)}</strong>; ${Math.round(night * 100)}% is after 6 pm.`;
}

function rhythmSection(data: YoutubeDashboardData, t: Messages, owner = false): string {
  const { exactWatches, dateOnlyWatches } = data.rhythmCoverage;
  if (!exactWatches && !dateOnlyWatches) return '';
  // A date-only history row is stored at local noon solely so it has a stable
  // calendar date. It must never become a fake 12:00 viewing habit. When such
  // rows dominate the selected range, suppress the visualization entirely;
  // otherwise chart only the exact subset and disclose what was excluded.
  const unreliable = dateOnlyWatches > 0 && dateOnlyWatches >= exactWatches;
  if (unreliable) {
    return `<section class="section"><div class="section-head"><div><h2>${t.rhythm}</h2>
      <span>${t.rhythmSub(t.ranges[data.range])}</span></div></div>
      <div class="yt-rhythm-quality yt-rhythm-quality-blocking" role="note">
        <span class="yt-rhythm-quality-mark" aria-hidden="true">!</span><div><strong>${t.rhythmUnavailableTitle}</strong>
        <p>${t.rhythmUnavailable}</p>${owner ? `<a class="btn" href="/account#account-takeout">${t.htmlLang === 'zh-Hant' ? '匯入 Takeout 補上觀看時間' : 'Add viewing times with Takeout'}</a>` : ''}</div>
      </div></section>`;
  }
  const quality = dateOnlyWatches > 0
    ? `<div class="yt-rhythm-quality" role="note"><span class="yt-rhythm-quality-mark" aria-hidden="true">!</span><div><strong>${t.rhythmPartialTitle}</strong><p>${t.rhythmPartial(exactWatches, dateOnlyWatches)}</p></div></div>`
    : '';
  const tableRows = Array.from({ length: 24 }, (_, hour) => {
    const entry = data.hourly.find((item) => item.hour === hour);
    return entry?.watches
      ? `<tr><td>${t.hourRange(hour)}</td><td>${entry.watches}</td><td>${hours(entry.estimatedWatchSeconds, t)}</td></tr>`
      : '';
  }).join('');
  return `<section class="section"><div class="section-head"><div><h2>${t.rhythm}</h2>
    <span>${t.rhythmSub(t.ranges[data.range])}</span></div>
    <div class="yt-metric-toggle" role="group" aria-label="${t.rhythm}">
      <button type="button" data-rhythm-metric="watches" aria-pressed="false">${t.rhythmWatches}</button>
      <button type="button" data-rhythm-metric="estimatedWatchSeconds" aria-pressed="true">${t.rhythmTime}</button>
    </div></div>
    ${(['watches', 'estimatedWatchSeconds'] as const).map((metric) => `<div data-rhythm-finding="${metric}"${metric === 'watches' ? ' hidden' : ''}>${finding(rhythmFinding(data, t, metric))}</div>`).join('')}${quality}
    <div class="yt-rhythm-clocks">${rhythmClock(data.hourly, 'watches', t.rhythmWatches, t)}${rhythmClock(data.hourly, 'estimatedWatchSeconds', t.rhythmTime, t)}</div>
    <details class="viz-table"><summary>${t.tableView}</summary><table>
      <thead><tr><th>${t.colHour}</th><th>${t.colVideos}</th><th>${t.colEstTime}</th></tr></thead>
      <tbody>${tableRows}</tbody></table></details>
    <script>(()=>{const root=document.currentScript?.closest('section');if(!root)return;const toggle=root.querySelector('.yt-metric-toggle');const buttons=[...root.querySelectorAll('[data-rhythm-metric]')];const panels=[...root.querySelectorAll('[data-rhythm-panel]')];const notes=[...root.querySelectorAll('[data-rhythm-finding]')];const apply=(metric)=>{for(const panel of panels)panel.hidden=panel.dataset.rhythmPanel!==metric;for(const note of notes)note.hidden=note.dataset.rhythmFinding!==metric;for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.rhythmMetric===metric))};for(const button of buttons)button.addEventListener('click',()=>apply(button.dataset.rhythmMetric));apply('estimatedWatchSeconds')})();</script>
  </section>`;
}

interface ShortFormBar {
  key: string;
  label: string;
  shortWatchSeconds: number;
  knownDurationWatchSeconds: number;
}

export type ShortFormVariant =
  | 'current' | 'stacked' | 'compare' | 'heatmap'
  | 'absolute' | 'dual';

function shortFormBars(data: YoutubeDashboardData, t: Messages): {
  bars: ShortFormBar[];
  unit: 'day' | 'month';
} {
  const rhythm = rhythmBars(data.daily, t);
  const bars = rhythm.bars.map((bar) => ({
    key: bar.key,
    label: bar.label,
    shortWatchSeconds: 0,
    knownDurationWatchSeconds: 0,
  }));
  const byKey = new Map(bars.map((bar) => [bar.key, bar]));
  for (const entry of data.shortFormDaily) {
    const bar = byKey.get(rhythm.unit === 'month' ? entry.day.slice(0, 7) : entry.day);
    if (!bar) continue;
    bar.shortWatchSeconds += entry.shortWatchSeconds;
    bar.knownDurationWatchSeconds += entry.knownDurationWatchSeconds;
  }
  return { bars, unit: rhythm.unit };
}

// The main chart uses all estimated time, including measured events without duration.
function watchTimeSection(data: YoutubeDashboardData, t: Messages): string {
  const { bars: rhythm, unit } = rhythmBars(data.daily, t);
  if (!rhythm.length) return '';
  const zh = t.htmlLang === 'zh-Hant';
  const labels = zh
    ? { total: '總觀看時間', regular: '一般影片', short: '短影音（推估）', live: '直播／回放', unknown: '片長未知', method: '短影音以片長 3 分鐘內推估。直播／回放包含首播，觀看時不一定正在直播。' }
    : { total: 'Total watch time', regular: 'Regular videos', short: 'Short-form (estimated)', live: 'Livestreams / replays', unknown: 'Unknown duration', method: 'Short-form is estimated from videos up to 3 minutes long. Livestreams / replays include premieres and may have been watched after the live broadcast.' };
  const dayBars = rhythm.map((bar) => ({ ...bar, short: 0, live: 0, regular: 0 }));
  const byKey = new Map(dayBars.map((bar) => [bar.key, bar]));
  for (const day of data.shortFormDaily) {
    const bar = byKey.get(unit === 'month' ? day.day.slice(0, 7) : day.day);
    if (!bar) continue;
    bar.short += day.shortWatchSeconds;
    bar.live += day.liveWatchSeconds ?? 0;
    bar.regular += day.regularWatchSeconds ?? Math.max(0, day.knownDurationWatchSeconds - day.shortWatchSeconds - (day.liveWatchSeconds ?? 0));
  }
  // Five months of days are slivers on a phone; weeks keep every hour visible.
  const weekly = unit === 'day' && dayBars.length > 45;
  const bars = !weekly ? dayBars : Array.from({ length: Math.ceil(dayBars.length / 7) }, (_, index) => {
    const week = dayBars.slice(index * 7, index * 7 + 7);
    const sum = (key: 'watches' | 'estimatedWatchSeconds' | 'short' | 'live' | 'regular') => week.reduce((total, day) => total + day[key], 0);
    return { key: week[0]!.key, label: week.length > 1 ? `${week[0]!.label} – ${week.at(-1)!.label}` : week[0]!.label,
      watches: sum('watches'), estimatedWatchSeconds: sum('estimatedWatchSeconds'), short: sum('short'), live: sum('live'), regular: sum('regular') };
  });
  const categories = ['regular', 'short', 'live', 'unknown'] as const;
  const values = (bar: typeof bars[number]) => ({ ...bar,
    unknown: Math.max(0, bar.estimatedWatchSeconds - bar.short - bar.live - bar.regular),
  });
  const max = Math.max(1, ...bars.map((bar) => bar.estimatedWatchSeconds));
  const total = bars.reduce((sum, bar) => sum + bar.estimatedWatchSeconds, 0);
  const columns = bars.map((bar) => {
    const amounts = values(bar);
    const tip = `${labels.total} ${hours(bar.estimatedWatchSeconds, t)} · ` + categories.map((key) => `${labels[key]} ${hours(amounts[key], t)}`).join(' · ');
    const segments = categories.map((key) => `<i class="yt-watch-${key}" style="height:${(bar.estimatedWatchSeconds ? amounts[key] / bar.estimatedWatchSeconds * 100 : 0).toFixed(3)}%"></i>`).join('');
    return `<div class="yt-short-absolute-col" data-tip="${html(bar.label)}" data-tip-label="${html(tip)}"><span style="height:${(bar.estimatedWatchSeconds / max * 100).toFixed(3)}%">${segments}</span></div>`;
  }).join('');
  const rows = bars.map((bar) => {
    const amounts = values(bar);
    return `<tr><td>${html(bar.label)}</td><td>${hours(bar.estimatedWatchSeconds, t)}</td>${categories.map((key) => `<td>${hours(amounts[key], t)}</td>`).join('')}</tr>`;
  }).join('');
  const active = bars.filter((bar) => bar.estimatedWatchSeconds > 0);
  const top = [...active].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0];
  const average = active.length ? total / active.length : 0;
  const summary = !top || active.length < 2 ? '' : zh
    ? `<strong>${html(top.label)}</strong> 最多，${hours(top.estimatedWatchSeconds, t)}；有觀看的${weekly ? '週次每週' : unit === 'day' ? '日子每天' : '月份每月'}平均 ${hours(average, t)}。`
    : `<strong>${html(top.label)}</strong> was the peak at ${hours(top.estimatedWatchSeconds, t)}; active ${weekly ? 'weeks' : unit === 'day' ? 'days' : 'months'} average ${hours(average, t)}.`;
  return `<section class="section yt-watch-time"><div class="section-head"><h2>${t.shortForm}</h2><span>${labels.total} ${hours(total, t)}</span></div>${finding(summary)}
    <div class="yt-chart-max">${zh ? '最高' : 'Peak'} ${hours(max, t)}</div>
    <div class="yt-short-absolute"${bars.length > 60 ? ' style="gap:0"' : ''} role="img" aria-label="${html(t.shortForm + ': ' + categories.map((key) => labels[key]).join(', '))}">${columns}</div>
    <div class="yt-short-absolute-axis"><span>${html(bars[0]!.label.split(' – ')[0])}</span><span>${html(bars.at(-1)!.label.split(' – ').at(-1))}</span></div>
    <div class="yt-watch-legend">${categories.map((key) => `<span><i class="yt-watch-${key}"></i>${labels[key]}</span>`).join('')}</div>
    <div class="yt-short-method">${labels.method}</div>
    <details class="viz-table"><summary>${t.tableView}</summary><table><thead><tr><th>${weekly ? (zh ? '週' : 'Week') : unit === 'day' ? t.colDay : t.colMonth}</th><th>${labels.total}</th>${categories.map((key) => `<th>${labels[key]}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></details></section>`;
}

function shortFormSection(
  data: YoutubeDashboardData,
  t: Messages,
  variant: ShortFormVariant = 'absolute',
): string {
  if (variant === 'absolute') return watchTimeSection(data, t);
  const { bars, unit } = shortFormBars(data, t);
  if (!bars.length) return '';
  const midpoint = bars.length > 1 ? Math.floor(bars.length / 2) : 0;
  const totalsFor = (slice: ShortFormBar[]) => {
    const short = slice.reduce((sum, bar) => sum + bar.shortWatchSeconds, 0);
    const known = slice.reduce((sum, bar) => sum + bar.knownDurationWatchSeconds, 0);
    return { short, known, share: known ? short / known * 100 : 0 };
  };
  const recent = totalsFor(midpoint ? bars.slice(midpoint) : bars);
  const previous = midpoint ? totalsFor(bars.slice(0, midpoint)) : recent;
  const known = bars.reduce((sum, bar) => sum + bar.knownDurationWatchSeconds, 0);
  if (!known) return '';
  const total = data.daily.reduce((sum, day) => sum + day.estimatedWatchSeconds, 0);
  const coverage = total ? known / total * 100 : 0;
  const delta = recent.share - previous.share;
  const isZh = t.htmlLang === 'zh-Hant';
  const copy = isZh ? {
    stacked: '觀看占比趨勢',
    absolute: 'Shorts 與一般影片時間',
    dual: '觀看占比與總時數',
    compare: '前後期比較',
    heatmap: '逐月觀看占比',
    short: 'Shorts', other: '一般影片', previous: '前半段', recent: '近期半段',
    delta: '占比變化', coverage: '片長涵蓋率', months: '月份', total: '總觀看時間',
  } : {
    stacked: 'Viewing share over time',
    absolute: 'Shorts and regular-video time',
    dual: 'Viewing share and total time',
    compare: 'Period comparison',
    heatmap: 'Monthly viewing share',
    short: 'Shorts', other: 'Regular videos', previous: 'Earlier half', recent: 'Recent half',
    delta: 'Share change', coverage: 'Duration coverage', months: 'Months', total: 'Total watch time',
  };
  const shareOf = (bar: ShortFormBar) => bar.knownDurationWatchSeconds
    ? bar.shortWatchSeconds / bar.knownDurationWatchSeconds * 100
    : 0;
  const tableRows = bars.filter((bar) => bar.knownDurationWatchSeconds > 0).map((bar) => {
    const share = shareOf(bar);
    return `<tr><td>${html(bar.label)}</td><td>${Math.round(share)}%</td><td>${hours(bar.shortWatchSeconds, t)}</td><td>${hours(bar.knownDurationWatchSeconds - bar.shortWatchSeconds, t)}</td></tr>`;
  }).join('');
  const details = `<details class="viz-table"><summary>${t.tableView}</summary><table>
    <thead><tr><th>${unit === 'day' ? t.colDay : t.colMonth}</th><th>${t.colShare}</th><th>${t.colShortTime}</th><th>${copy.other}</th></tr></thead>
    <tbody>${tableRows}</tbody></table></details>`;
  const method = `<div class="yt-short-method"><span>${t.shortFormMethod}</span><span>${copy.coverage} ${Math.round(coverage)}%</span></div>`;

  if (variant === 'compare') {
    const periodLabel = (slice: ShortFormBar[]) => slice.length
      ? `${slice[0].label}–${slice.at(-1)!.label}` : '';
    const periods = [
      { label: copy.previous, range: periodLabel(bars.slice(0, midpoint || bars.length)), totals: previous },
      { label: copy.recent, range: periodLabel(midpoint ? bars.slice(midpoint) : bars), totals: recent },
    ];
    const cards = periods.map((period) => `<div class="yt-short-compare-card">
      <div class="yt-short-compare-head"><span><strong>${period.label}</strong><small>${html(period.range)}</small></span><b>${Math.round(period.totals.share)}%</b></div>
      <div class="yt-short-compare-track"><i style="width:${period.totals.share.toFixed(1)}%"></i></div>
      <div class="yt-short-compare-meta"><span>${copy.short} ${hours(period.totals.short, t)}</span><span>${copy.other} ${hours(period.totals.known - period.totals.short, t)}</span></div>
    </div>`).join('');
    return `<section class="section"><div class="section-head"><h2>${t.shortForm}</h2><span>${copy.compare}</span></div>
      <div class="yt-short-compare-summary"><strong>${delta >= 0 ? '+' : ''}${Math.round(delta)}<small>pp</small></strong><span>${copy.delta}</span></div>
      <div class="yt-short-compare">${cards}</div>${method}${details}</section>`;
  }

  if (variant === 'heatmap') {
    const monthly = new Map<string, ShortFormBar>();
    for (const entry of data.shortFormDaily) {
      const key = entry.day.slice(0, 7);
      const month = monthly.get(key) ?? {
        key, label: key, shortWatchSeconds: 0, knownDurationWatchSeconds: 0,
      };
      month.shortWatchSeconds += entry.shortWatchSeconds;
      month.knownDurationWatchSeconds += entry.knownDurationWatchSeconds;
      monthly.set(key, month);
    }
    const keys = [...monthly.keys()].sort();
    const firstYear = Number(keys[0]?.slice(0, 4));
    const lastYear = Number(keys.at(-1)?.slice(0, 4));
    const monthHeads = Array.from({ length: 12 }, (_, index) =>
      `<span>${t.monthTick(index + 1)}</span>`).join('');
    const rows = Array.from({ length: lastYear - firstYear + 1 }, (_, offset) => {
      const year = firstYear + offset;
      const cells = Array.from({ length: 12 }, (_, monthIndex) => {
        const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
        const bar = monthly.get(key);
        if (!bar?.knownDurationWatchSeconds) return '<span class="yt-short-heat-empty"></span>';
        const share = shareOf(bar);
        const alpha = Math.min(.95, .12 + share / 100 * .83);
        const tip = `${Math.round(share)}% · ${hours(bar.shortWatchSeconds, t)} / ${hours(bar.knownDurationWatchSeconds, t)}`;
        return `<span class="yt-short-heat-cell" style="--heat:${alpha.toFixed(2)}" data-tip="${key}" data-tip-label="${html(tip)}"><strong>${Math.round(share)}</strong><small>%</small></span>`;
      }).join('');
      return `<strong class="yt-short-heat-year">${year}</strong>${cells}`;
    }).join('');
    return `<section class="section"><div class="section-head"><h2>${t.shortForm}</h2><span>${copy.heatmap}</span></div>
      <div class="yt-short-heat-wrap"><div class="yt-short-heat-head"><span>${copy.months}</span>${monthHeads}</div><div class="yt-short-heat">${rows}</div></div>
      <div class="yt-short-heat-scale"><span>0%</span><i></i><span>100%</span></div>${method}${details}</section>`;
  }

  const maxKnown = Math.max(1, ...bars.map((bar) => bar.knownDurationWatchSeconds));
  const stackColumns = bars.map((bar) => {
    const share = shareOf(bar);
    const tip = `${Math.round(share)}% · ${copy.total} ${hours(bar.knownDurationWatchSeconds, t)}`;
    return `<div class="yt-short-stack-col" data-tip="${html(bar.label)}" data-tip-label="${html(tip)}"><i style="height:${share.toFixed(1)}%"></i></div>`;
  }).join('');
  const volumeColumns = bars.map((bar) => {
    const tip = `${copy.total} ${hours(bar.knownDurationWatchSeconds, t)}`;
    return `<div class="yt-short-volume-col" data-tip="${html(bar.label)}" data-tip-label="${html(tip)}"><i style="height:${(bar.knownDurationWatchSeconds / maxKnown * 100).toFixed(1)}%"></i></div>`;
  }).join('');

  if (variant === 'dual') {
    return `<section class="section"><div class="section-head"><h2>${t.shortForm}</h2><span>${copy.dual}</span></div>
      <div class="yt-short-dual-label"><strong>${t.colShare}</strong><span>100%</span></div>
      <div class="yt-short-stack yt-short-stack-compact" role="img" aria-label="${t.shortFormAria}">${stackColumns}</div>
      <div class="yt-short-dual-label"><strong>${copy.total}</strong><span>max ${hours(maxKnown, t)}</span></div>
      <div class="yt-short-volume">${volumeColumns}</div>
      <div class="yt-short-stack-legend"><span><i></i>${copy.short}</span><span><i></i>${copy.other}</span><span class="yt-short-total-key"><i></i>${copy.total}</span></div>${method}${details}</section>`;
  }

  const columns = bars.map((bar) => {
    const share = shareOf(bar);
    const tip = `${Math.round(share)}% · ${hours(bar.shortWatchSeconds, t)} / ${hours(bar.knownDurationWatchSeconds, t)}`;
    return variant === 'stacked'
      ? `<div class="yt-short-stack-col" data-tip="${html(bar.label)}" data-tip-label="${html(tip)}"><i style="height:${share.toFixed(1)}%"></i></div>`
      : `<div class="yt-short-col" data-tip="${html(bar.label)}" data-tip-label="${html(tip)}"><i style="height:${share.toFixed(1)}%"></i></div>`;
  }).join('');
  if (variant === 'stacked') {
    return `<section class="section"><div class="section-head"><h2>${t.shortForm}</h2><span>${copy.stacked}</span></div>
      <div class="yt-short-stack" role="img" aria-label="${t.shortFormAria}">${columns}</div>
      <div class="yt-short-stack-legend"><span><i></i>${copy.short}</span><span><i></i>${copy.other}</span></div>${method}${details}</section>`;
  }
  return `<section class="section"><div class="section-head"><h2>${t.shortForm}</h2>
    <span>${t.shortFormSub(Math.round(recent.share), Math.round(delta), Math.round(coverage))}</span></div>
    <div class="yt-short-chart" role="img" aria-label="${t.shortFormAria}">${columns}</div>
    <div class="yt-short-legend"><span>100%</span><strong>${t.shortFormMethod}</strong><span>0%</span></div>
    ${details}</section>`;
}

function raceTimeline(data: YoutubeDashboardData, t: Messages) {
  const first = data.topicTrend[0]?.periodStart ?? data.channelRace.frames[0]?.period;
  const window = timelineWindow(data.range, new Date(data.generatedAt), first ? `${first}T00:00:00+08:00` : null);
  const label = (period: string) => {
    const bounds = timelineBounds(window, period);
    return bounds.start === bounds.end ? bounds.start : `${bounds.start} – ${bounds.end}`;
  };
  return {
    label,
    timeline: {
      start: timelineBounds(window, window.periods[0]).start,
      end: timelineBounds(window, window.periods.at(-1)!).end,
      interval: t.topicTrendOther === '其他' ? (window.weekly ? '每週' : '每日') : (window.weekly ? 'Weekly' : 'Daily'),
    },
  };
}

function channelChase(data: YoutubeDashboardData, t: Messages): string {
  const timeline = raceTimeline(data, t);
  return rankRaceSection({
    ...data.channelRace, kind: 'channels', title: t.momentum,
    timeline: timeline.timeline,
    frames: data.channelRace.frames.map(frame => ({ ...frame, period: timeline.label(frame.period) })),
    subtitle: t.momentumSub, format: 'index',
    playLabel: t.playHistory, pauseLabel: t.pauseHistory, empty: t.topicTrendEmpty,
  });
}

function topicDynamics(data: YoutubeDashboardData, t: Messages): string {
  const model = buildTopicTrendModel(data.topicTrend, t);
  const timeline = raceTimeline(data, t);
  const section = rankRaceSection({
    kind: 'topics', title: t.htmlLang === 'zh-Hant' ? '主題熱度' : 'Topic heat', subtitle: t.topicDynamicsSub, format: 'index',
    timeline: timeline.timeline,
    playLabel: t.topicTrendPlay, pauseLabel: t.topicTrendPause, empty: t.topicTrendUnavailable,
    channels: model.topics.map(({ name }) => ({ name })),
    frames: model.frames.map((frame) => ({
      period: timeline.label(frame.month),
      empty: frame.empty,
      note: frame.label + ' · ' + (frame.coverage === null ? t.topicTrendNoCoverage
        : t.topicTrendCoverage(Math.round(frame.coverage * 100)) + (frame.provisional ? ` · ${t.provisional}` : '')),
      entries: frame.values.map((value, index) => [index, value.share] as const)
        .filter((pair): pair is readonly [number, number] => pair[1] !== null && pair[1] > 0)
        .sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 8)
        .map(([index, share]) => [index, share]),
    })),
  });
  return section;
}

// Shared with the two-person comparison page.
export const rhythmClockStyles = `
  .yt-rhythm-clocks{margin:4px auto 8px;max-width:460px}
  .yt-rhythm-clock{margin:0;min-width:0;text-align:center}.yt-rhythm-clock[hidden]{display:none}.yt-rhythm-clock svg{display:block;margin:auto;max-width:420px;overflow:visible;width:100%}
  .yt-rhythm-spokes line{stroke:var(--line-strong);stroke-width:1}.yt-rhythm-spokes .yt-rhythm-major{stroke:var(--muted);stroke-width:1.4}
  .yt-rhythm-sector{fill:var(--data);outline:none;transition:fill .15s}.yt-rhythm-sector:hover,.yt-rhythm-sector:focus{fill:var(--data-hover)}
  .yt-rhythm-clock circle{fill:var(--ink)}.yt-rhythm-hours{fill:var(--muted);font-size:14px;font-variant-numeric:tabular-nums}.yt-rhythm-hours text{text-anchor:middle}
  .yt-rhythm-clock figcaption{color:var(--ink-2);font-size:13px;font-weight:700;letter-spacing:.08em;margin-top:5px;text-transform:uppercase}
  .yt-rhythm-quality{align-items:flex-start;background:rgba(208,59,59,.08);border:1px solid rgba(230,103,103,.28);border-radius:12px;display:flex;gap:12px;margin:0 0 20px;padding:14px 16px}
  .yt-rhythm-quality-mark{align-items:center;background:var(--accent);border-radius:50%;color:#fff;display:flex;flex:0 0 24px;font-size:14px;font-weight:800;height:24px;justify-content:center}
  .yt-rhythm-quality strong{display:block;font-size:14px;margin-bottom:3px}.yt-rhythm-quality p{color:var(--ink-2);font-size:13px;line-height:1.6;margin:0;max-width:820px}
  .yt-rhythm-quality-blocking{margin-bottom:0}.yt-rhythm-quality-blocking strong{font-size:16px}.yt-rhythm-quality-blocking p{font-size:14px}.yt-rhythm-quality-blocking .btn{margin-top:14px}

  .yt-metric-toggle{background:var(--raised);border:1px solid var(--line);border-radius:999px;display:flex;padding:2px}
  .yt-metric-toggle[hidden]{display:none}
  .yt-metric-toggle button{background:transparent;border:0;border-radius:999px;color:var(--muted);cursor:pointer;font:inherit;font-size:13px;font-weight:700;min-height:44px;padding:6px 12px}
  .yt-metric-toggle button[aria-pressed=true]{background:var(--ink);color:#111}
`;

const dashboardStyles = `${rhythmClockStyles}
  .yt-import-control{align-items:center;display:flex;gap:8px;flex-wrap:wrap;margin:0}.yt-import-control[hidden]{display:none}
  .yt-import-control button{background:var(--raised);border:1px solid var(--line-strong);border-radius:999px;color:var(--ink);cursor:pointer;font:inherit;font-size:13px;font-weight:600;padding:7px 14px}
  .yt-import-control button:hover{border-color:var(--muted)}.yt-import-control button:disabled{cursor:wait;opacity:.6}
  .yt-import-control span{color:var(--muted);font-size:13px}

  .yt-hero{padding:0}
  .yt-hero-figure strong{display:block;font-weight:750;letter-spacing:-.045em}
  .yt-hero-figure>strong{font-size:clamp(56px,7.5vw,88px);line-height:.95}
  .yt-hero-figure strong em{color:var(--ink-2);font-size:.36em;font-style:normal;font-weight:650;letter-spacing:0;margin-left:6px}
  .yt-hero-figure>span{color:var(--ink-2);display:block;font-size:14px;margin-top:10px}
  .yt-highlights{display:grid;gap:10px;margin:22px 0 0}.yt-highlight{align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:12px;color:inherit;display:flex;gap:14px;min-width:0;padding:14px 16px;text-decoration:none}.yt-highlight:hover{border-color:var(--line-strong)}.yt-highlight>span:last-child{min-width:0}.yt-highlight small,.yt-highlight span span{color:var(--ink-2);display:block;font-size:14px}.yt-highlight strong{display:block;font-size:19px;font-weight:700;letter-spacing:-.01em;line-height:1.35;overflow-wrap:anywhere}.yt-highlight :is(img,.yt-channel-avatar){border-radius:50%;display:grid;flex:0 0 48px;height:48px;object-fit:cover;place-items:center;width:48px;background:var(--raised)}
  .in-answer{scroll-margin-top:110px;align-items:center;border-top:1px solid var(--line);display:grid;gap:18px 48px;grid-template-columns:minmax(0,1fr) minmax(0,1fr);padding:34px 0}.in-answer:first-of-type{border-top:0;padding-top:14px}.in-answer>:not(div){grid-column:1/-1;margin:0}.in-q{color:var(--ink-2);font-size:15px;margin:0}.in-answer h2{font-size:clamp(23px,2.6vw,32px);font-weight:650;letter-spacing:-.02em;line-height:1.4;margin:4px 0 0}.in-answer>div>h2 b{color:var(--accent-text);font-weight:750}
  .yt-chase-note{color:var(--muted);font-size:13px;margin:-6px 0 12px;min-height:16px}.yt-chase-controls :disabled{cursor:default;opacity:.45}.yt-topic-details{margin:18px 0;color:var(--muted);font-size:13px}.yt-topic-details>summary{cursor:pointer}.yt-topic-details>.section{color:var(--ink)}
  .in-fixed{border:1px solid var(--line-strong);border-radius:99px;display:inline-block;font-size:14px;margin-left:10px;padding:1px 10px}
  .in-missing{color:var(--ink-2);font-size:16px;margin:6px 0 14px}
  .in-answer>details[data-evidence]>summary{background:var(--surface);border:1px solid var(--line);border-radius:12px;font-size:15px;font-weight:650;justify-content:space-between;padding-inline:18px}.in-answer>details[data-evidence]>summary:hover{border-color:var(--line-strong)}
  .in-slope{display:grid;gap:14px}.in-slope>:is(.up,.down){display:grid;gap:6px 12px;grid-template-columns:minmax(0,1fr) auto}.in-slope span b{font-size:15px}.in-slope small{color:var(--ink-2);font-size:14px;margin-left:8px}.in-line{border-bottom:1px solid var(--line-strong);grid-column:1/-1;height:12px;margin:0 8px 10px;position:relative}.in-line :is(i,u,s){bottom:-1px;position:absolute;text-decoration:none}.in-line i{background:var(--c);height:3px;transform:translateY(50%)}.in-line u,.in-line s{border:3px solid var(--c);border-radius:50%;height:16px;transform:translate(-50%,50%);width:16px}.in-line u{background:var(--bg)}.in-line s{background:var(--c)}.in-slope>div{--c:var(--data)}.in-slope>.down{--c:var(--peer)}.in-slope em{grid-column:2;grid-row:1;color:var(--ink-2);font-size:14px;font-style:normal}.in-slope em b{color:var(--ink)}
  .in-day{align-items:end;display:flex;gap:3px;height:96px}.in-day i{background:#5a5094;border-radius:3px 3px 0 0;flex:1}.in-day .peak{background:var(--data)}.in-axis{color:var(--muted);display:flex;font-size:13px;justify-content:space-between;margin-top:6px}
  .in-mix{display:flex;gap:4px}.in-mix>div{flex-basis:0;min-width:0}.in-mix i{background:var(--data);border-radius:6px;display:block;height:44px}.in-mix span{color:var(--ink-2);display:block;font-size:14px;line-height:1.4;margin-top:6px;overflow-wrap:anywhere}.in-mix b{color:var(--ink);display:block}
  .in-faces{display:grid;gap:12px}.in-faces>div{align-items:center;display:flex;gap:14px}.in-faces :is(img,.yt-channel-avatar){background:var(--raised);border-radius:50%;display:grid;height:44px;object-fit:cover;place-items:center;width:44px}.in-faces small{color:var(--ink-2);display:block;font-size:14px}
  @media(max-width:700px){.in-answer{gap:16px;grid-template-columns:minmax(0,1fr);padding:26px 0}.in-mix{display:grid;gap:8px}.in-mix>div{align-items:center;display:grid;gap:10px;grid-template-columns:minmax(0,1fr) 130px}.in-mix i{height:16px;width:var(--w)}.in-mix span{margin:0}.in-mix b{display:inline}}
  .yt-secondary{border-top:1px solid var(--line);margin-top:18px}.yt-secondary>:is(summary,h3){font-size:15px;font-weight:650}.yt-secondary>h3{margin:16px 0 8px}.yt-secondary .section-head h2{font-size:16px}.yt-more-link{align-items:center;display:inline-flex;font-size:14px;min-height:44px}
  .yt-recap-save:not([hidden]){align-items:center;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);display:grid;gap:20px 32px;grid-template-columns:minmax(0,230px) minmax(0,1fr);margin-top:14px;padding:22px}.yt-recap-save canvas{border:1px solid var(--line-strong);border-radius:12px;height:auto;width:100%}.yt-recap-save h2{font-size:22px;margin:0 0 6px}.yt-recap-save p{color:var(--ink-2);font-size:14px;margin:0 0 16px;max-width:460px}@media(max-width:560px){.yt-recap-save:not([hidden]){grid-template-columns:minmax(0,1fr);justify-items:center;text-align:center}.yt-recap-save canvas{max-width:240px}}
  .yt-recap-still{border-radius:14px;display:block;height:auto;margin-top:20px;max-width:380px;object-fit:cover;width:100%}
  .yt-recap-cover{align-items:end;display:flex;gap:3px;height:96px;margin:22px -26px -24px}.yt-recap-cover i{background:#ffffff38;border-radius:3px 3px 0 0;flex:1 1 0;min-width:1px}
  .yt-hero-lately{color:var(--ink-2);font-size:16px;line-height:1.5;margin:14px 0 0}.yt-hero-lately strong{color:var(--ink);display:inline;font-size:inherit;letter-spacing:0;line-height:inherit}
  .yt-hero-lead{font-size:17px;line-height:1.55;margin:14px 0 0}.yt-hero-lead strong{display:inline;font-weight:700;letter-spacing:0}.yt-hero-lead a{color:inherit;text-decoration-color:var(--muted);text-underline-offset:3px}
  .yt-hero-trend{margin-top:22px}.yt-hero-trend-bars{align-items:end;border-bottom:1px solid var(--line-strong);display:flex;gap:2px;height:84px}.yt-hero-trend-bars i{background:var(--data);border-radius:2px 2px 0 0;flex:1 1 0;min-width:1px}.yt-hero-trend-bars i.partial{opacity:.45}.yt-hero-trend-bars i:hover{background:var(--data-hover)}
  .yt-hero-trend-axis{color:var(--muted);display:flex;font-size:13px;gap:4px 10px;justify-content:space-between;margin-top:6px}.yt-hero-trend-axis span:nth-child(odd){white-space:nowrap}.yt-hero-trend-axis span:nth-child(2){text-align:center}@media(max-width:480px){.yt-hero-trend-axis{flex-wrap:wrap}.yt-hero-trend-axis span:nth-child(2){flex-basis:100%;order:1;text-align:left}}
  .yt-hero-stats{display:grid;gap:14px 20px;grid-template-columns:repeat(4,minmax(0,1fr));margin-top:20px}.yt-hero-stats .yt-stat span{font-weight:500;letter-spacing:0;text-transform:none}
  .yt-dashboard-content .card.yt-hero{background:radial-gradient(120% 150% at 100% 0,#4b2f7c 0,#2d2257 42%,#17142a 88%);border:1px solid #4d4187;border-radius:22px;margin-top:14px;padding:24px}
  .yt-hero :is(.yt-hero-figure>span,.yt-hero-lately,.yt-stat span,.yt-hero-trend-axis,.yt-hero-foot,.yt-hero-foot summary,.yt-hero-figure strong em){color:#d8d2ee}.yt-hero-trend-bars{border-color:#6a5da8}.yt-hero-trend-bars i,.yt-hero-trend-bars i:hover{background:#d9ceff}
  .yt-hero .yt-highlight{background:rgba(13,13,12,.42);border-color:#51468a}.yt-hero .yt-highlight small,.yt-hero .yt-highlight span span{color:#d8d2ee}.yt-highlight img.wide{aspect-ratio:16/9;border-radius:8px;flex-basis:84px;height:auto;width:84px}
  .yt-highlight strong{-webkit-box-orient:vertical;-webkit-line-clamp:2;display:-webkit-box;overflow:hidden}
  @media(max-width:560px){.yt-dashboard-content .card.yt-hero{border-radius:16px;padding:18px 16px}}
  .yt-hero-foot{color:var(--muted);font-size:14px;margin-top:10px}
  .yt-finding{color:var(--ink-2);font-size:15px;margin:-6px 0 16px}.yt-finding strong{color:var(--ink)}
  .yt-chart-max{color:var(--muted);font-size:13px;margin-bottom:4px}

  .yt-channels{display:grid;gap:4px}
  .yt-channel-row{align-items:center;border-radius:10px;display:grid;gap:12px;grid-template-columns:18px 36px minmax(0,1fr) 92px;padding:6px 8px 6px 2px}
  .yt-channel-row:hover{background:var(--raised)}
  .yt-channel-rank{color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums;text-align:right}
  .yt-channel-row img,.yt-channel-avatar{background:var(--raised);border-radius:50%;color:var(--ink-2);display:grid;flex:0 0 36px;font-size:14px;font-weight:700;height:36px;object-fit:cover;place-items:center;width:36px}
  .yt-channel-main{min-width:0}
  .yt-channel-name{display:block;font-size:14px;font-weight:600;margin-bottom:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .yt-channel-name a{color:var(--ink);display:block;overflow:hidden;padding-block:3px;text-decoration:none;text-overflow:ellipsis}.yt-channel-name a:hover{color:var(--accent-text)}
  .yt-channel-track{background:var(--raised);border-radius:999px;height:7px}
  .yt-channel-track i{background:var(--accent);border-radius:999px 4px 4px 999px;display:block;height:100%;min-width:2px}
  .yt-channel-nums{text-align:right}
  .yt-channel-nums strong{display:block;font-size:14px;font-variant-numeric:tabular-nums;font-weight:650}
  .yt-channel-nums span{color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums}
  .yt-sort.seg{margin:0}
  .yt-channel-row[hidden],.yt-top-video[hidden]{display:none}

  .yt-mix{display:grid;gap:11px}
  .yt-mix-row{align-items:center;display:grid;gap:10px;grid-template-columns:84px minmax(0,1fr) 72px}
  .yt-mix-row>span:first-child{color:var(--ink-2);font-size:13px}
  .yt-mix-row>span:last-child{color:var(--ink-2);font-size:13px;font-variant-numeric:tabular-nums;text-align:right}
  .yt-mix-track{background:var(--raised);border-radius:999px;height:8px}
  .yt-mix-track i{border-radius:999px 4px 4px 999px;display:block;height:100%;min-width:2px}

  .yt-top-videos{display:grid;gap:8px;grid-template-columns:1fr}
  .yt-top-video{align-items:center;border-radius:10px;color:inherit;display:grid;gap:10px;grid-template-columns:18px 80px minmax(0,1fr) 72px;padding:6px 8px 6px 2px;text-decoration:none}
  .yt-top-video:hover{background:var(--raised)}
  .yt-top-video-media{aspect-ratio:16/9;background:var(--raised);border-radius:7px;display:block;overflow:hidden;position:relative}
  .yt-top-video-media img,.yt-top-video-placeholder{display:block;height:100%;object-fit:cover;width:100%}
  .yt-top-video-media .yt-video-length{bottom:3px;right:3px}
  .yt-top-video-main{min-width:0}.yt-top-video-main strong{display:block;font-size:13px;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .yt-top-video-main span{color:var(--muted);display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .yt-top-video-nums{text-align:right}.yt-top-video-nums strong{display:block;font-size:13px;font-variant-numeric:tabular-nums}.yt-top-video-nums span{color:var(--muted);font-size:13px;white-space:nowrap}

  .yt-short-chart{align-items:end;background:linear-gradient(to bottom,var(--line) 1px,transparent 1px,transparent 50%,var(--line) 50%,transparent calc(50% + 1px));display:flex;height:150px}
  .yt-short-col{align-items:end;display:flex;flex:1 0 3px;height:100%;justify-content:center;min-width:0;padding:0 1px}
  .yt-short-col i{background:var(--accent);border-radius:3px 3px 0 0;display:block;max-width:22px;min-height:1px;width:100%}
  .yt-short-legend{color:var(--muted);display:flex;font-size:13px;justify-content:space-between;margin-top:6px}.yt-short-legend strong{font-weight:500}
  .yt-short-method{border-top:1px solid var(--line);color:var(--muted);display:flex;font-size:13px;justify-content:space-between;margin-top:14px;padding-top:10px}

  .yt-short-stack{align-items:stretch;display:flex;gap:2px;height:180px}
  .yt-short-stack-compact{height:112px}
  .yt-short-stack-col{background:var(--raised);border-radius:3px 3px 0 0;display:flex;flex:1 1 4px;justify-content:stretch;min-width:2px;overflow:hidden;position:relative}
  .yt-short-stack-col i{align-self:end;background:var(--accent);display:block;min-height:1px;width:100%}
  .yt-short-stack-legend{display:flex;gap:20px;justify-content:center;margin-top:12px}.yt-short-stack-legend span{align-items:center;color:var(--muted);display:flex;font-size:13px;gap:6px}.yt-short-stack-legend i{background:var(--data);border-radius:2px;height:10px;width:10px}.yt-short-stack-legend span+span i{background:#55534e;border:0}
  .yt-short-stack-legend .yt-short-total-key i{background:var(--ink-2);border:0}

  .yt-watch-legend{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;margin-top:10px}.yt-watch-legend span{display:flex;align-items:center;gap:5px}.yt-watch-legend i{width:9px;height:9px;border-radius:2px}.yt-watch-regular{background:var(--data)}.yt-watch-short{background:var(--peer)}.yt-watch-live{background:#4f9fc4}.yt-watch-unknown{background:#66635c}.yt-short-absolute-col>span>i{display:block;width:100%;flex-shrink:0}
  .yt-short-absolute{align-items:end;background:linear-gradient(to bottom,var(--line) 1px,transparent 1px);display:flex;gap:2px;height:190px;overflow:hidden}.yt-short-absolute-col{align-items:end;display:flex;flex:1 1 0;height:100%;justify-content:center;min-width:0}.yt-short-absolute-col>span{max-width:44px}.yt-short-absolute-col>span{border-radius:3px 3px 0 0;display:flex;flex-direction:column;overflow:hidden;width:100%}.yt-short-absolute-col .yt-short-segment,.yt-short-absolute-col .yt-regular-segment{display:block;width:100%}.yt-short-absolute-col .yt-short-segment{background:var(--data)}.yt-short-absolute-col .yt-regular-segment{background:#55534e}.yt-short-absolute-axis{color:var(--muted);display:flex;font-size:13px;justify-content:space-between;margin-bottom:4px}

  .yt-short-dual-label{align-items:center;color:var(--muted);display:flex;font-size:13px;justify-content:space-between;margin:12px 0 5px}.yt-short-dual-label strong{color:var(--ink-2);font-size:13px;font-weight:650;text-transform:uppercase}
  .yt-short-volume{align-items:end;display:flex;gap:2px;height:64px}.yt-short-volume-col{align-items:end;display:flex;flex:1 1 4px;height:100%;min-width:2px}.yt-short-volume-col i{background:var(--ink-2);border-radius:2px 2px 0 0;display:block;opacity:.72;width:100%}

  .yt-short-compare-summary{align-items:baseline;display:flex;gap:10px;margin:-4px 0 18px}.yt-short-compare-summary>strong{color:var(--accent-text);font-size:34px;letter-spacing:-.04em}.yt-short-compare-summary small{font-size:14px;margin-left:2px}.yt-short-compare-summary>span{color:var(--muted);font-size:13px}
  .yt-short-compare{display:grid;gap:14px;grid-template-columns:1fr}.yt-short-compare-card{background:var(--raised);border:1px solid var(--line);border-radius:12px;padding:16px}
  .yt-short-compare-head{align-items:start;display:flex;justify-content:space-between}.yt-short-compare-head span strong,.yt-short-compare-head span small{display:block}.yt-short-compare-head span strong{font-size:14px}.yt-short-compare-head span small{color:var(--muted);font-size:13px;margin-top:3px}.yt-short-compare-head>b{font-size:28px;letter-spacing:-.04em}
  .yt-short-compare-track{background:var(--surface);border-radius:999px;height:12px;margin:16px 0 8px;overflow:hidden}.yt-short-compare-track i{background:var(--data);border-radius:999px;display:block;height:100%}
  .yt-short-compare-meta{color:var(--muted);display:flex;font-size:13px;justify-content:space-between}

  .yt-short-heat-wrap{overflow-x:auto;padding-bottom:5px}.yt-short-heat-head,.yt-short-heat{display:grid;gap:5px;grid-template-columns:52px repeat(12,minmax(42px,1fr));min-width:680px}.yt-short-heat-head{color:var(--muted);font-size:13px;margin-bottom:5px;text-align:center}.yt-short-heat-head>span:first-child{text-align:left}
  .yt-short-heat-year{align-self:center;color:var(--ink-2);font-size:13px;font-variant-numeric:tabular-nums}.yt-short-heat-cell,.yt-short-heat-empty{align-items:baseline;aspect-ratio:1.45;border-radius:6px;display:flex;justify-content:center;place-self:stretch}.yt-short-heat-cell{background:rgba(230,103,103,var(--heat));color:#fff;padding-top:9px;text-shadow:0 1px 2px rgba(0,0,0,.35)}.yt-short-heat-cell strong{font-size:13px}.yt-short-heat-cell small{font-size:8px}.yt-short-heat-empty{background:var(--raised);opacity:.35}
  .yt-short-heat-scale{align-items:center;color:var(--muted);display:flex;font-size:13px;gap:8px;justify-content:flex-end;margin-top:8px}.yt-short-heat-scale i{background:linear-gradient(90deg,rgba(230,103,103,.12),rgba(230,103,103,.95));border-radius:999px;height:7px;width:110px}

  @media(prefers-reduced-motion:reduce){.yt-chase-row,.yt-chase-track i{transition:none}}
  .yt-chase-controls{align-items:center;display:grid;gap:12px;grid-template-columns:44px minmax(0,1fr);margin-bottom:8px}.yt-chase-controls input[type=range]{height:44px;margin:0}
  .yt-chase-controls input{grid-column:1/-1}.yt-chase-timeline{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--muted);margin-bottom:16px}.yt-chase-period{font-size:13px}
  .yt-chase-controls button{align-items:center;background:var(--raised);border:1px solid var(--line-strong);border-radius:50%;color:var(--ink);cursor:pointer;display:flex;font-size:13px;height:44px;justify-content:center;padding:0;width:44px}
  .yt-chase-controls button:hover{border-color:var(--muted)}
  .yt-chase-controls input{accent-color:var(--data);width:100%}
  .yt-chase-period{color:var(--ink-2);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
  .yt-chase-rows{overflow:hidden;position:relative}
  .yt-chase-row{align-items:center;display:grid;gap:10px;grid-template-columns:32px minmax(0,1fr) 62px;left:0;position:absolute;right:0;top:0;transition:opacity .45s ease,transform .45s ease}
  .yt-chase-row img,.yt-chase-row .yt-channel-avatar{border-radius:50%;flex-basis:32px;height:32px;width:32px}
  .yt-chase-copy{min-width:0}
  .yt-chase-label{display:flex;font-size:13px;justify-content:space-between;margin-bottom:4px}
  .yt-chase-label strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .yt-chase-track{border-radius:999px;height:7px;overflow:hidden}
  .yt-chase-track i{background:var(--race-color,var(--accent));border-radius:999px;display:block;height:100%;transform:scaleX(var(--share));transform-origin:left;transition:transform .4s ease;width:100%}
  .yt-chase-value{color:var(--ink-2);font-size:13px;font-variant-numeric:tabular-nums;text-align:right}

  .yt-taxonomy{display:block}.yt-taxonomy>section{margin-top:18px}
  .yt-topic-list{display:grid;gap:12px}
  .yt-topic{background:var(--raised);border:1px solid var(--line);border-radius:10px;padding:9px 12px}
  .yt-topic{align-items:center;display:grid;gap:2px 14px;grid-template-columns:minmax(104px,190px) minmax(0,1fr) 158px}.yt-topic strong{display:block;font-size:14px;font-weight:600;overflow-wrap:anywhere}.yt-topic-track{background:var(--raised);border-radius:99px;height:8px}.yt-topic-track i{background:var(--data);border-radius:99px;display:block;height:100%}.yt-topic>span:last-child{font-variant-numeric:tabular-nums;text-align:right}
  .yt-topics-pair{display:grid;gap:0 48px}
  .yt-topic span{color:var(--muted);font-size:13px}
  .yt-keywords{align-content:center;align-items:center;display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:center;min-height:190px;padding:8px}
  .yt-keywords a{color:var(--cloud-color);font-size:var(--cloud-size);font-weight:650;line-height:1;padding-block:max(2px,calc((26px - 1em) / 2));text-decoration:none}
  .yt-keywords a:hover{color:var(--accent-text)}

  .yt-recent{display:grid;gap:0;grid-template-columns:1fr}
  .yt-recent-history-link{color:var(--accent-text)!important;font-weight:650;padding-block:6px;text-decoration:none}.yt-recent-history-link:hover{text-decoration:underline}
  .yt-video{align-items:center;border-bottom:1px solid var(--line);color:inherit;display:grid;gap:16px;grid-template-columns:96px minmax(0,1fr) auto;min-height:48px;min-width:0;padding:9px 0;text-decoration:none}.yt-video:last-child{border-bottom:0}
  .yt-video-media{aspect-ratio:16/9;background:var(--raised);border-radius:7px;display:block;overflow:hidden;width:96px}
  .yt-video img,.yt-video-placeholder{display:block;height:100%;object-fit:cover;transition:transform .25s ease;width:100%}
  .yt-video:hover img{transform:scale(1.045)}
  .yt-video-length{background:rgba(0,0,0,.78);border-radius:5px;bottom:6px;color:#fff;font-size:13px;font-variant-numeric:tabular-nums;font-weight:600;padding:2px 5px;position:absolute;right:6px}
  .yt-video-copy{min-width:0}.yt-video h3{font-size:16px;font-weight:600;line-height:1.4;margin:0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .yt-video:hover h3{color:var(--accent-text)}
  .yt-video p{color:var(--ink-2);font-size:14px;line-height:1.4;margin:2px 0 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .yt-video .yt-video-when{color:var(--muted);font-size:13px;white-space:nowrap}

  .yt-history-day{border-top:1px solid var(--line);padding-top:16px}.yt-history-day:first-child{border-top:0;padding-top:0}.yt-history-day>h2{color:var(--ink-2);font-size:13px;font-variant-numeric:tabular-nums;letter-spacing:.04em;margin:0 0 6px}.yt-history-day-rows{display:grid;gap:0;grid-template-columns:1fr}
  .yt-history-row{align-items:center;border-bottom:1px solid var(--line);color:inherit;display:grid;gap:14px;grid-template-columns:90px minmax(0,1fr) auto;padding:10px 0;text-decoration:none}.yt-history-row:last-child{border-bottom:0}.yt-history-row img,.yt-history-placeholder{aspect-ratio:16/9;background:var(--raised);border-radius:7px;height:auto;object-fit:cover;width:90px}.yt-history-copy{min-width:0}.yt-history-copy strong,.yt-history-copy span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.yt-history-copy strong{font-size:13px}.yt-history-copy span,.yt-history-when{color:var(--muted);font-size:13px}.yt-history-when{font-variant-numeric:tabular-nums;white-space:nowrap}
  .yt-history-finder [hidden]{display:none!important}.yt-history-filters{align-items:end;display:grid;gap:12px;grid-template-columns:minmax(0,1fr) minmax(0,240px) auto;margin-bottom:10px}.yt-history-filters label{display:grid;gap:6px;color:var(--ink-2);font-size:13px;min-width:0}.yt-history-filters :is(input,select,button){background:var(--raised);border:1px solid var(--line-strong);border-radius:8px;color:var(--ink);font:inherit;min-height:44px;padding:10px 12px;width:100%}.yt-history-filters input::placeholder{color:var(--muted)}.yt-history-filters :is(input,select,button):focus-visible{outline:2px solid var(--accent);outline-offset:2px}.yt-history-filters button{cursor:pointer;font-size:13px;white-space:nowrap}.yt-history-filters button:disabled{cursor:default;opacity:.45}.yt-history-search-meta{align-items:baseline;color:var(--muted);display:flex;flex-wrap:wrap;font-size:13px;gap:6px 18px;justify-content:space-between;margin-bottom:20px}.yt-history-search-meta p{margin:0}.yt-history-search-empty{color:var(--ink-2);padding:24px 0}.yt-history-finder .yt-history-copy strong{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:1.5;white-space:normal;overflow-wrap:anywhere}.yt-history-finder .yt-history-row:hover strong{color:var(--accent-text)}
  @media(max-width:700px){.yt-history-filters{grid-template-columns:minmax(0,1fr) auto}.yt-history-filters label:first-child{grid-column:1/-1}.yt-history-filters :is(input,select){font-size:16px}.yt-history-search-meta{align-items:start;flex-direction:column}}
  .yt-private-note h2{font-size:22px;margin:0 0 8px}.yt-private-note p{color:var(--ink-2);margin:0;max-width:560px}.yt-private-note .btn-row{margin-top:16px}
  .yt-recap-intro{margin:26px 0 20px}.yt-recap-intro h2{font-size:clamp(28px,4vw,40px);letter-spacing:-.035em;line-height:1.1;margin:0 0 6px}.yt-recap-intro p{color:var(--ink-2);margin:0}
  .yt-recap-grid{display:grid;gap:14px}
  .yt-recap-grid .yt-recap-chapter.section{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);display:flex;flex-direction:column;justify-content:flex-end;margin:0;overflow:hidden;padding:22px}
  .yt-recap-figure>strong{-webkit-box-orient:vertical;-webkit-line-clamp:3;display:-webkit-box;overflow:hidden;font-size:clamp(26px,3vw,36px);letter-spacing:-.035em;line-height:1.12;margin:4px 0 8px;overflow-wrap:anywhere;padding-bottom:.14em}.yt-recap-chapter h2.eyebrow{color:var(--ink-2);font-size:14px;font-weight:600;letter-spacing:0;margin:0;text-transform:none}.yt-recap-chapter p{color:var(--ink-2);font-size:14px;margin:0;overflow-wrap:anywhere}
  .yt-recap-grid .yt-recap-chapter.section.is-lead{background:radial-gradient(120% 160% at 100% 0,#7a3fa8 0,#5b3ea3 38%,#2c2250 78%);border-color:#6b55b8;padding:26px 26px 24px}.yt-recap-chapter.is-lead :is(.eyebrow,p,h2,strong){color:#fff}.yt-recap-chapter.is-lead .yt-recap-figure>strong{font-size:clamp(60px,9vw,104px);line-height:1}
  .yt-recap-thumb{display:block;height:210px;margin:-22px -22px 20px;max-width:none;object-fit:cover;width:calc(100% + 44px)}
  .yt-recap-grid .yt-recap-chapter.section:not(.is-lead,:has(.yt-recap-avatar,.yt-recap-thumb)){justify-content:flex-start}
  .yt-recap-avatar{margin-bottom:auto;padding-bottom:20px}.yt-recap-avatar :is(img,span){background:var(--raised);border-radius:50%;display:grid;font-size:24px;height:64px;object-fit:cover;place-items:center;width:64px}
  @media(min-width:900px){
    .yt-hero{align-items:end;display:grid;gap:14px 64px;grid-template-columns:minmax(300px,.85fr) minmax(0,1.15fr)}
    .yt-hero-trend{margin-top:0}
    .yt-hero-foot,.yt-hero>.yt-highlights{grid-column:1/-1;margin-top:0}.yt-hero>.yt-highlights{margin-top:14px}.yt-highlights{grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}
    .yt-topics-pair{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)}
    [id=when] [data-evidence][open]{align-items:start;display:grid;gap:0 56px;grid-template-columns:minmax(0,5fr) minmax(0,7fr)}[id=when] [data-evidence]>:is(summary,.yt-secondary){grid-column:1/-1}
    .yt-rhythm-clock svg{max-width:320px}
    .yt-channels,.yt-top-videos{column-gap:28px;grid-template-columns:repeat(2,minmax(0,1fr))}
    .yt-short-compare{grid-template-columns:repeat(2,minmax(0,1fr))}
    .yt-mix{column-gap:36px;grid-template-columns:repeat(2,minmax(0,1fr))}
    .yt-history-day-rows{column-gap:28px;grid-template-columns:repeat(2,minmax(0,1fr))}
    .yt-recap-grid{grid-template-columns:repeat(6,minmax(0,1fr))}.yt-recap-chapter{grid-column:span 2}.yt-recap-chapter.is-lead{grid-column:1/-1}.yt-recap-chapter:is(.is-video,.is-channel,.is-half){grid-column:span 3}
    .yt-recap-grid .yt-recap-chapter.section.is-lead{align-items:end;display:grid;gap:48px;grid-template-columns:auto minmax(0,1fr)}.yt-recap-still{justify-self:end;margin:0}.yt-recap-cover{height:190px;margin:0 -26px -24px 0}.yt-recap-chapter.is-lead .yt-recap-figure>strong{margin-bottom:0}
  }
  @media(max-width:560px){.yt-hero-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.yt-topic{grid-template-columns:minmax(0,1fr) auto}.yt-topic-track{grid-column:1/-1;grid-row:2}.yt-channel-row{grid-template-columns:14px 30px minmax(0,1fr) 84px}.yt-channel-row img,.yt-channel-avatar{flex-basis:30px;height:30px;width:30px}.yt-video{gap:12px;grid-template-columns:72px minmax(0,1fr) auto}.yt-video-media{width:72px}.yt-video h3{font-size:15px}.yt-history-row{grid-template-columns:72px minmax(0,1fr)}.yt-history-row img,.yt-history-placeholder{width:72px}.yt-history-when{display:none}}
`;

// Ordinal ramp for the length buckets (short → long, light → dark), validated
// with the dataviz --ordinal checks on the dark surface. Unknown wears gray.
const LENGTH_RAMP: Record<string, string> = {
  '< 1 min': '#f2b3b3',
  '1-5 min': '#ee8a8a',
  '5-20 min': '#e66767',
  '20-60 min': '#d03b3b',
  '60+ min': '#a92f2f',
  Unknown: '#55534e',
};

function taipeiDateLabel(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-TW' : 'en-US', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
  }).format(date);
}

function taipeiTimeLabel(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-TW' : 'en-US', {
    timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date);
}

function recentSection(
  data: YoutubeDashboardData,
  t: Messages,
  lang: Lang,
  showRecent: boolean,
  historyHref?: string,
): string {
  if (!showRecent || !data.recent.length) return '';
  const rows = data.recent.map((video) => `<a class="yt-video"${hrefAttribute(video.url)} title="${html(video.title)}">
    <span class="yt-video-media">${video.thumbnailUrl ? `<img src="${html(video.thumbnailUrl)}" alt="" loading="lazy" width="96" height="54">` : '<span class="yt-video-placeholder"></span>'}</span>
    <span class="yt-video-copy"><h3>${html(video.title)}</h3><p>${html(video.channelTitle)}${video.watchCount > 1 ? ` · ${t.plays(video.watchCount)}` : ''}${video.durationSeconds === null ? '' : ` · ${duration(video.durationSeconds, lang)}`}</p></span>
    <time class="yt-video-when" datetime="${html(video.watchedAt)}">${timeAgo(video.watchedAt, lang)}</time></a>`).join('');
  const historyLink = historyHref ? `<a class="yt-recent-history-link" href="${html(historyHref)}">${html(t.recentHistoryLink)}</a>` : '';
  return `<section class="section yt-recent-section"><div class="section-head"><h2>${t.recent}</h2><span>${t.recentSub(data.recent.length)}${historyLink ? ` · ${historyLink}` : ''}</span></div><div class="yt-recent">${rows}</div></section>`;
}

const historyFinderScript = String.raw`(()=>{
  const root=document.currentScript?.closest('[data-history-finder]');
  if(!root)return;
  const form=root.querySelector('[data-history-filters]');
  const search=form.querySelector('input');
  const channel=form.querySelector('select');
  const clear=form.querySelector('button');
  const count=root.querySelector('[data-history-count]');
  const empty=root.querySelector('[data-history-empty]');
  const normalize=value=>value.normalize('NFKC').toLowerCase();
  const rows=[...root.querySelectorAll('[data-history-row]')].map(row=>({
    row,text:normalize([...row.querySelectorAll('.yt-history-copy strong,.yt-history-copy span')].map(part=>part.textContent).join(' '))
  }));
  const days=[...root.querySelectorAll('[data-history-day]')];
  const apply=()=>{
    const words=normalize(search.value).trim().split(/\s+/u).filter(Boolean);
    let shown=0;
    for(const {row,text} of rows){
      row.hidden=Boolean(channel.value&&row.dataset.historyChannel!==channel.value)||!words.every(word=>text.includes(word));
      if(!row.hidden)shown++;
    }
    for(const day of days)day.hidden=![...day.querySelectorAll('[data-history-row]')].some(row=>!row.hidden);
    count.textContent=count.dataset.countTemplate.replace('{shown}',String(shown)).replace('{total}',String(rows.length));
    empty.hidden=shown>0;
    clear.disabled=!search.value&&!channel.value;
  };
  form.addEventListener('submit',event=>event.preventDefault());
  search.addEventListener('input',apply);
  channel.addEventListener('change',apply);
  clear.addEventListener('click',()=>{search.value='';channel.value='';apply();search.focus()});
  form.hidden=false;
  root.querySelector('[data-history-search-meta]').hidden=false;
  apply();
})();`;

function historyChannelKey(video: YoutubeRecentVideo): string {
  return video.channelId ? `id:${video.channelId}` : `name:${video.channelTitle}`;
}

function historySection(
  history: YoutubeRecentVideo[] | undefined,
  data: YoutubeDashboardData,
  t: Messages,
  lang: Lang,
  showRecent: boolean,
): string {
  if (!showRecent) return `<section class="section yt-private-note"><div class="section-head"><h2>${t.historyTitle}</h2></div><p>${t.historyPrivate}</p></section>`;
  if (!history?.length) return `<section class="section yt-private-note"><div class="section-head"><h2>${t.historyTitle}</h2></div><p>${t.historyEmpty}</p></section>`;
  const channels = new Map<string, { name: string; watches: number }>();
  const groups = new Map<string, YoutubeRecentVideo[]>();
  for (const row of history) {
    const key = historyChannelKey(row);
    const channel = channels.get(key) ?? { name: row.channelTitle, watches: 0 };
    channel.watches++;
    channels.set(key, channel);
    const day = taipeiDateLabel(row.watchedAt, lang);
    const entries = groups.get(day) ?? [];
    entries.push(row);
    groups.set(day, entries);
  }
  const channelOptions = [...channels].sort((a, b) => b[1].watches - a[1].watches || a[1].name.localeCompare(b[1].name, t.htmlLang))
    .map(([key, channel]) => `<option value="${html(key)}">${html(channel.name)} (${channel.watches})</option>`).join('');
  const days = [...groups].map(([day, entries]) => `<div class="yt-history-day" data-history-day><h2>${html(day)}</h2><div class="yt-history-day-rows">${entries.map((video) => `<a class="yt-history-row" data-history-row data-history-channel="${html(historyChannelKey(video))}"${hrefAttribute(video.url)} title="${html(video.title)}">
    ${video.thumbnailUrl ? `<img src="${html(video.thumbnailUrl)}" alt="" loading="lazy">` : '<span class="yt-history-placeholder"></span>'}
    <span class="yt-history-copy"><strong>${html(video.title)}</strong><span>${html(video.channelTitle)}</span></span>
    <time class="yt-history-when" datetime="${html(video.watchedAt)}">${html(taipeiTimeLabel(video.watchedAt, lang))}</time>
  </a>`).join('')}</div></div>`).join('');
  return `<section class="section yt-history-finder" data-history-finder><div class="section-head"><h2>${t.historyTitle}</h2><span>${t.historySub(history.length, t.ranges[data.range])}</span></div>
    <form class="yt-history-filters" data-history-filters role="search" aria-label="${html(t.historyTitle)}" hidden>
      <label>${html(t.historySearchLabel)}<input type="search" placeholder="${html(t.historySearchPlaceholder)}" autocomplete="off" aria-describedby="history-search-scope"></label>
      <label>${html(t.historyChannelLabel)}<select><option value="">${html(t.historyAllChannels)}</option>${channelOptions}</select></label>
      <button type="button" disabled>${html(t.historyClearFilters)}</button>
    </form>
    <div class="yt-history-search-meta" data-history-search-meta hidden><p id="history-search-scope">${html(t.historySearchScope(history.length))}</p><span data-history-count data-count-template="${html(t.historySearchCount)}" role="status" aria-live="polite" aria-atomic="true"></span></div>
    <div>${days}</div><p class="yt-history-search-empty" data-history-empty hidden>${html(t.historySearchEmpty)}</p>
    <script>${historyFinderScript}</script></section>`;
}

function recapSection(data: YoutubeDashboardData, t: Messages, archiveEmpty = false): string {
  if (!data.stats.watchEvents) {
    const zh = t.htmlLang === 'zh-Hant';
    return `<section class="section yt-private-note"><h2>${archiveEmpty ? (zh ? '匯入紀錄後，這裡會寫下你的觀看故事' : 'Import your history and your story appears here') : zh ? '這段期間還沒有故事' : 'No story for this period yet'}</h2>${archiveEmpty ? '' : `<p>${t.recapEmpty}</p>`}<div class="btn-row">${data.range === 'all' || archiveEmpty ? '' : `<a class="btn" href="?range=all">${zh ? '看全部時間' : 'See all time'}</a>`}<a class="btn btn-primary" href="/onboarding">${zh ? '匯入觀看紀錄' : 'Import history'}</a></div></section>`;
  }
  const activeDays = data.daily.filter((day) => day.watches > 0);
  const peakDay = [...activeDays].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0];
  const topChannel = [...data.topChannels].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0];
  const topVideo = [...data.topVideos].sort((a, b) => b.watches - a.watches || b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0];
  const rhythmReliable = data.rhythmCoverage.dateOnlyWatches === 0
    || data.rhythmCoverage.exactWatches > data.rhythmCoverage.dateOnlyWatches;
  const peakHour = rhythmReliable
    ? [...data.hourly].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0]
    : undefined;
  const shortSeconds = data.shortFormDaily.reduce((sum, day) => sum + day.shortWatchSeconds, 0);
  const knownSeconds = data.shortFormDaily.reduce((sum, day) => sum + day.knownDurationWatchSeconds, 0);
  const zh = t.htmlLang === 'zh-Hant';
  const day = (iso: string) => new Intl.DateTimeFormat(zh ? 'zh-TW' : 'en', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short', ...(iso.slice(0, 4) === data.generatedAt.slice(0, 4) ? {} : { year: 'numeric' as const }) }).format(new Date(`${iso}T00:00:00Z`));
  const chapter = (eyebrow: string, figure: string, copy: string, picture = '', kind = '', extra = '') => `<section class="section yt-recap-chapter${kind ? ` is-${kind}` : ''}">${picture}<div class="yt-recap-figure"><h2 class="eyebrow">${html(eyebrow)}</h2><strong>${html(figure)}</strong>${extra ? `<p>${html(copy)}</p></div>${extra}` : `</div><div class="yt-recap-copy"><p>${html(copy)}</p></div>`}</section>`;
  const shortShare = knownSeconds ? shortSeconds / knownSeconds * 100 : 0;
  // "0%" reads as "none" even when there was some.
  const shortFigure = shortSeconds > 0 && shortShare < 1 ? (zh ? '不到 1%' : 'Under 1%') : `${Math.round(shortShare)}%`;
  // What changed inside the period: each topic's share in the first and the
  // second half, from the classified time the topic trend already uses.
  const halves = [data.topicTrend.slice(0, Math.floor(data.topicTrend.length / 2)), data.topicTrend.slice(Math.floor(data.topicTrend.length / 2))]
    .map((frames) => {
      const seconds = new Map<string, number>();
      for (const frame of frames) for (const topic of frame.topics) seconds.set(topic.slug, (seconds.get(topic.slug) ?? 0) + topic.estimatedWatchSeconds);
      return { seconds, total: [...seconds.values()].reduce((sum, value) => sum + value, 0) };
    });
  const topicNames = new Map(buildTopicTrendModel(data.topicTrend, t).topics.map((topic) => [topic.slug, topic.name]));
  const moves = halves[0]!.total > 3600 && halves[1]!.total > 3600 ? [...topicNames].filter(([slug]) => slug !== 'unknown' && slug !== 'other').map(([slug, name]) => {
    const before = (halves[0]!.seconds.get(slug) ?? 0) / halves[0]!.total, after = (halves[1]!.seconds.get(slug) ?? 0) / halves[1]!.total;
    return { name, before, after, delta: after - before };
  }).sort((a, b) => b.delta - a.delta) : [];
  const riser = moves[0] && moves[0].delta >= 0.01 ? moves[0] : undefined;
  const faller = moves.at(-1) && moves.at(-1)!.delta <= -0.01 ? moves.at(-1) : undefined;
  const pct = (share: number) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
  const moveCopy = (move: typeof moves[number]) => zh ? `從前半段的 ${pct(move.before)} 到後半段的 ${pct(move.after)}。` : `From ${pct(move.before)} in the first half to ${pct(move.after)} in the second.`;
  const total = hoursText(data.stats.estimatedWatchSeconds, t);
  const { bars: coverBars } = trendBars(data.daily, t);
  const coverMax = Math.max(1, ...coverBars.map((bar) => bar.estimatedWatchSeconds));
  const cover = coverBars.length < 3 ? '' : `<div class="yt-recap-cover" aria-hidden="true">${coverBars.map((bar) => `<i style="height:${Math.max(3, bar.estimatedWatchSeconds / coverMax * 100).toFixed(1)}%"></i>`).join('')}</div>`;
  const chapters = [
    topVideo && topVideo.watches > 1
      ? chapter(t.recapVideoTitle, zh ? `${topVideo.watches} 次` : `${topVideo.watches} times`, zh ? `你一再回到《${topVideo.title}》，共 ${hoursText(topVideo.estimatedWatchSeconds, t)}。` : `You kept coming back to “${topVideo.title}”, ${hoursText(topVideo.estimatedWatchSeconds, t)} in total.`, '', 'lead', topVideo.thumbnailUrl ? `<img class="yt-recap-still" src="${html(topVideo.thumbnailUrl)}" alt="" width="480" height="270">` : '')
      : chapter(zh ? '這段期間，你看了' : 'In this period you watched', total, zh ? `${data.stats.watchEvents} 次觀看，分布在 ${activeDays.length} 天。` : `${data.stats.watchEvents} watches on ${activeDays.length} days.`, '', 'lead', cover),
    topChannel ? chapter(t.recapChannelTitle, topChannel.name, zh ? `${topChannel.watches} 次，共 ${hoursText(topChannel.estimatedWatchSeconds, t)}。` : `${topChannel.watches} watches, ${hoursText(topChannel.estimatedWatchSeconds, t)} in total.`,
      `<div class="yt-recap-avatar">${channelAvatar(topChannel)}</div>`, 'channel') : '',
    topVideo && topVideo.watches > 1 ? chapter(zh ? '這段期間，你看了' : 'In this period you watched', total, zh ? `${data.stats.watchEvents} 次觀看，分布在 ${activeDays.length} 天。` : `${data.stats.watchEvents} watches on ${activeDays.length} days.`, '', 'half') : '',
    riser ? chapter(zh ? '後半段看得更多' : 'More in the second half', riser.name, moveCopy(riser), '', 'half') : '',
    faller ? chapter(zh ? '後半段看得更少' : 'Less in the second half', faller.name, moveCopy(faller), '', 'half') : '',
    peakDay ? chapter(t.recapPeakTitle, day(peakDay.day), zh ? `一天看了 ${hoursText(peakDay.estimatedWatchSeconds, t)}。` : `${hoursText(peakDay.estimatedWatchSeconds, t)} in a single day.`) : '',
    peakHour ? chapter(t.recapRhythmTitle, t.hourRange(peakHour.hour), zh ? `這個時段累積 ${hoursText(peakHour.estimatedWatchSeconds, t)}。` : `${hoursText(peakHour.estimatedWatchSeconds, t)} in this hour.`) : '',
    knownSeconds ? chapter(zh ? '短影音占比' : 'Short-form share', shortFigure, zh ? `約 ${hoursText(shortSeconds, t)}，以片長 3 分鐘內推估。` : `About ${hoursText(shortSeconds, t)}, estimated from videos up to 3 minutes.`) : '',
  ].join('');
  // The card is drawn in this browser from the figures above; nothing is sent.
  const card = JSON.stringify({ range: t.ranges[data.range], total, title: t.recapTitle, file: `urtube-recap-${data.range}.png`, bars: coverBars.map((bar) => Math.round(bar.estimatedWatchSeconds / coverMax * 100) / 100),
    lines: [[t.recapChannelTitle, topChannel?.name], [t.recapVideoTitle, topVideo?.title], [zh ? '後半段看得更多' : 'More in the second half', riser?.name], [t.recapRhythmTitle, peakHour ? t.hourRange(peakHour.hour) : undefined]].filter(([, value]) => value) }).replace(/</g, '\\u003c');
  const download = `<section class="yt-recap-save" data-recap-card hidden><canvas width="1080" height="1350" role="img" aria-label="${zh ? '回顧圖卡預覽' : 'Recap card preview'}"></canvas><div><h2>${zh ? '把這段故事帶走' : 'Take this story with you'}</h2><p>${zh ? '圖卡在你的瀏覽器產生，不會上傳，也不會公開。要不要分享由你決定。' : 'The card is made in your browser. It is not uploaded or published; sharing it is up to you.'}</p><button type="button" class="btn btn-primary">${zh ? '下載回顧圖卡' : 'Download recap card'}</button></div><script>(()=>{
    const root=document.currentScript.parentElement,canvas=root.querySelector('canvas'),data=${card};
    if(!canvas.toBlob)return;
    const c=canvas.getContext('2d'),font=getComputedStyle(document.body).fontFamily;
    const fit=(text,size,weight,max)=>{do{c.font=weight+' '+size+'px '+font;size-=2}while(size>24&&c.measureText(text).width>max);while(c.measureText(text).width>max)text=text.slice(0,-2)+'…';return text};
    c.fillStyle='#0d0d0c';c.fillRect(0,0,1080,1350);
    const cover=c.createRadialGradient(1080,0,0,1080,0,1250);cover.addColorStop(0,'#7a3fa8');cover.addColorStop(.4,'#5b3ea3');cover.addColorStop(1,'#2c2250');c.fillStyle=cover;c.fillRect(0,0,1080,600);
    c.fillStyle='rgba(255,255,255,.22)';const step=1080/data.bars.length;data.bars.forEach((value,index)=>c.fillRect(index*step+2,600-value*190,Math.max(1,step-4),value*190));
    c.fillStyle='#fff';c.fillText(fit(data.title+' · '+data.range,40,600,920),80,120);c.fillText(fit(data.total,210,750,920),72,350);
    data.lines.forEach(([label,value],index)=>{const y=700+index*150;c.fillStyle='#b8b5ad';c.fillText(fit(label,30,500,920),80,y);c.fillStyle='#f4f2ee';c.fillText(fit(value,52,700,920),80,y+62)});
    c.fillStyle='#8a877f';c.fillText(fit('urtube',30,600,400),80,1310);root.hidden=false;
    root.querySelector('button').addEventListener('click',()=>canvas.toBlob(blob=>{const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=data.file;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)}));
  })();</script></section>`;
  return `<section class="yt-recap-intro"><h2>${t.recapTitle}</h2><p>${t.recapSub(t.ranges[data.range])}</p></section><div class="yt-recap-grid">${chapters}</div>${download}`;
}

// Each chapter becomes a tab. Without scripts all three stay on one page and
// the same links jump between them.
export const chapterScript = `(()=>{const nav=document.currentScript.previousElementSibling,root=nav.parentElement,signal=window.urtubePageController?.signal;
  const links=[...nav.querySelectorAll('a')],all=()=>[...root.querySelectorAll('[data-chapter]')];
  const show=(id,move)=>{if(!links.some(link=>link.hash==='#'+id))id=links[0].hash.slice(1);window.urtubeChapter=id;
    for(const chapter of all())chapter.hidden=chapter.dataset.chapter!==id;
    for(const link of links)link.hash==='#'+id?link.setAttribute('aria-current','true'):link.removeAttribute('aria-current');
    if(move&&root.getBoundingClientRect().top<0)root.scrollIntoView();window.dispatchEvent(new Event('resize'))};
  root.addEventListener('click',event=>{const link=event.target.closest?.('a[href*="#"]');if(!link||event.metaKey||event.ctrlKey||event.shiftKey||link.pathname!==location.pathname||!links.some(item=>item.hash===link.hash))return;
    event.preventDefault();history.replaceState(history.state,'',link.hash);show(link.hash.slice(1),true)},{signal});
  addEventListener('hashchange',()=>show(location.hash.slice(1),true),{signal});
  // A tab sits right under the page head, so arriving by link must not scroll past it.
  const start=()=>{nav.dataset.tabs='';for(const chapter of all())chapter.removeAttribute('id');if(location.hash&&!window.urtubeChapter)requestAnimationFrame(()=>scrollTo(0,0));show(location.hash.slice(1)||window.urtubeChapter||'',false)};
  document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start,{once:true}):queueMicrotask(start);
})();`;

export type YoutubeDashboardPageKind = 'overview' | 'insights' | 'history' | 'recap';

export interface YoutubeDashboardOptions {
  profileHtml?: string;
  // Only the signed-in owner sees the extension import controls.
  viewerOwns?: boolean;
  // Path the dashboard is served under; range/sort links stay on it.
  basePath?: string;
  nav?: ShellNavItem[];
  // Nothing imported in any period: only an import can help.
  archiveEmpty?: boolean;
  // Extra HTML (e.g. onboarding instructions) rendered above the dashboard.
  setupHtml?: string;
  lang?: Lang;
  // Individual watch rows are private detail, not aggregate dashboard data.
  showRecent?: boolean;
  showPrivatePages?: boolean;
  blendHref?: string;
  // Signed-out visitors of a public page can start their own.
  joinHref?: string;
  // Server-rendered friendship controls, independent of public profile access.
  friendshipHtml?: string;
  // Local design-review variants for the short-form visualization.
  shortFormVariant?: ShortFormVariant;
  page?: YoutubeDashboardPageKind;
  // Stable root for switching between the four profile pages.
  profilePath?: string;
  // Private raw watch events, provided only to authorized History viewers.
  history?: YoutubeRecentVideo[];
  // Background-processing notice, rendered above every profile page while
  // the worker still owes this archive metadata or topics. Its presence also
  // marks the headline figure as provisional.
  processingHtml?: string;
  statsProvisional?: boolean;
  // Insight-only content computed outside the dashboard aggregate cache.
  insightsHtml?: string;
  shifts?: { key: string; kind: 'channel' | 'topic'; name: string; delta: number; recentShare: number; priorShare: number }[];
  contentLead?: { key: keyof Messages['tagGroups']; share: number; channel?: string };
  // What changed lately; shown with interests rather than channel labels.
  shiftsHtml?: string;
  // Watched-video channel size / view-count distributions for this range.
  popularity?: YoutubePopularity;
  // Current v3 interests coexist with range-based channel and topic analysis.
  v3Html?: string;
  // Public examples must not imply that their current dashboard is private.
  dashboardPrivate?: boolean;
}

export function youtubeImportControl(lang: Lang): string {
  const t = messages(lang);
  const importLabels = JSON.stringify({
    now: t.syncNow, cancel: t.syncCancel, last: t.syncLast, failed: t.syncFailed,
    ready: t.syncReady, events: t.syncEvents, rows: t.syncRows,
  }).replace(/</g, '\\u003c');
  return `<div class="yt-import-control" data-youtube-import-control hidden>
    <button type="button">${t.syncNow}</button><span aria-live="polite"></span>
  </div><script>(()=>{const c=document.querySelector('[data-youtube-import-control]');if(!c)return;const L=${importLabels};const b=c.querySelector('button');const s=c.querySelector('span');let state='idle';window.addEventListener('urtube-youtube-import-status',()=>{let value={};try{value=JSON.parse(c.dataset.extensionStatus||'{}')}catch{}if(!value.extensionReady)return;c.hidden=false;state=value.state||'idle';const running=state==='running';b.disabled=false;b.textContent=running?L.cancel:L.now;if(running){s.textContent=value.stage==='activity'?(value.events+' '+L.events):(value.videos+' '+L.rows)}else if(state==='complete'&&value.lastSuccessAt){s.textContent=L.last+' '+new Date(value.lastSuccessAt).toLocaleString()}else if(state==='error'){s.textContent=L.failed}else{s.textContent=L.ready}},{signal:window.urtubePageController.signal});b.addEventListener('click',()=>{b.disabled=true;c.dataset.importAction=state==='running'?'cancel':'start';window.dispatchEvent(new Event('urtube-youtube-import-request'));},{signal:window.urtubePageController.signal});})();</script>`;
}

export function youtubeDashboardPage(
  ownerName: string,
  data: YoutubeDashboardData,
  sort: 'watches' | 'duration' = 'duration',
  options: YoutubeDashboardOptions = {},
): string {
  const lang = options.lang ?? 'en';
  const t = messages(lang);
  const basePath = options.basePath ?? '/youtube';
  const profilePath = options.profilePath ?? basePath;
  const page = options.page ?? 'overview';
  const rangeNav = `<nav class="yt-range" aria-label="${lang === 'zh' ? '觀看期間' : 'Time range'}">${YOUTUBE_RANGES.map((range) =>
    `<a href="${basePath}?range=${range}&sort=${sort}"${range === data.range ? ' aria-current="page"' : ''}>${rangeLabel(range, lang)}</a>`
  ).join('')}</nav>`;
  const importControl = options.viewerOwns ? youtubeImportControl(lang) : '';
  const heroHours = data.stats.estimatedWatchSeconds === null ? null : Math.round(data.stats.estimatedWatchSeconds / 3600);
  const zh = lang === 'zh';
  const byTime = [...data.topChannels].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0];
  const localizedTopicName = (slug: string, fallback: string) => {
    const definition = PERSONAL_TOPICS.find((topic) => topic.slug === slug);
    return definition ? zh ? definition.nameZh : definition.name : fallback;
  };
  const topicTotal = data.topics.reduce((sum, topic) => sum + topic.estimatedWatchSeconds, 0);
  const topicLead = data.stats.topicCoverage >= PERSONAL_TAXONOMY_TRUSTED_COVERAGE && topicTotal > 0
    ? [...data.topics].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0] : undefined;
  const hoursReliable = data.rhythmCoverage.exactWatches > data.rhythmCoverage.dateOnlyWatches;
  const peakHour = hoursReliable ? [...data.hourly].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0] : undefined;
  // Three answers before any chart; each opens the evidence behind it.
  const highlight = (href: string, label: string, figure: string, note: string, picture = '') =>
    `<a class="yt-highlight" href="${html(href)}">${picture}<span><small>${label}</small><strong>${html(figure)}</strong><span>${html(note)}</span></span></a>`;
  const insightsHref = `${profilePath}/insights?range=${data.range}&sort=${sort}`;
  const topicHighlight = topicLead ? highlight(`${insightsHref}#interests`, zh ? '最多的主題' : 'Leading topic', localizedTopicName(topicLead.slug, topicLead.name),
    zh ? `占已分類時間 ${Math.round(topicLead.estimatedWatchSeconds / topicTotal * 100)}%` : `${Math.round(topicLead.estimatedWatchSeconds / topicTotal * 100)}% of classified time`) : '';
  const hourHighlight = peakHour?.estimatedWatchSeconds ? highlight(`${insightsHref}#when`, zh ? '最常看的時段' : 'Favorite hour', t.hourRange(peakHour.hour),
    zh ? `這個時段共 ${hoursText(peakHour.estimatedWatchSeconds, t)}` : `${hoursText(peakHour.estimatedWatchSeconds, t)} in this hour`) : '';
  const topVideo = [...data.topVideos].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds)[0];
  const highlights = [
    byTime ? highlight(byTime.channelId ? `/channel/${byTime.channelId}` : `${insightsHref}#sources`, zh ? '看最久的頻道' : 'Most watched channel', byTime.name,
      `${hoursText(byTime.estimatedWatchSeconds, t)} · ${t.plays(byTime.watches)}`, channelAvatar(byTime)) : '',
    topVideo ? highlight(topVideo.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(topVideo.videoId)}` : insightsHref, zh ? '看最久的影片' : 'Most watched video', topVideo.title,
      `${hoursText(topVideo.estimatedWatchSeconds, t)} · ${t.plays(topVideo.watches)}`, topVideo.thumbnailUrl ? `<img class="wide" src="${html(topVideo.thumbnailUrl)}" alt="" loading="lazy">` : '') : '',
    topicHighlight, hourHighlight,
  ].join('');
  const { bars: trend, unit: trendUnit } = trendBars(data.daily, t);
  const trendName = zh ? { day: '每日', week: '每週', month: '每月' }[trendUnit] : trendUnit;
  const trendMax = Math.max(1, ...trend.map((bar) => bar.estimatedWatchSeconds));
  const partial = trendUnit === 'month' ? partialMonths(data) : new Set<string>();
  const lately = recentChange(data, t);
  const heroTrend = trend.length < 2 ? '' : `<div class="yt-hero-trend"><div class="yt-hero-trend-bars" role="img" aria-label="${html(zh ? `${trendName}觀看時間，最高 ${hours(trendMax, t)}` : `Watch time per ${trendUnit}, peak ${hours(trendMax, t)}`)}">${trend.map((bar) => `<i style="height:${Math.max(bar.estimatedWatchSeconds ? 3 : 0, bar.estimatedWatchSeconds / trendMax * 100).toFixed(1)}%"${partial.has(bar.key) ? ' class="partial"' : ''} data-tip="${html(bar.label)}" data-tip-label="${hours(bar.estimatedWatchSeconds, t)}"></i>`).join('')}</div>
      <div class="yt-hero-trend-axis"><span>${html(trend[0]!.label.split(' – ')[0])}</span><span>${zh ? `${trendName}觀看時間，最高 ${hours(trendMax, t)}${partial.size ? ' · 淡色未滿一個月' : ''}` : `per ${trendUnit}, peak ${hours(trendMax, t)}${partial.size ? ' · faded: part month' : ''}`}</span><span>${html(trend.at(-1)!.label.split(' – ').at(-1))}</span></div></div>`;
  const latelyHtml = lately ? `<p class="yt-hero-lately">${lately}</p>` : '';
  const hero = `<section class="card yt-hero">
    <div class="yt-hero-figure">
      <strong>${heroHours === null ? '—' : new Intl.NumberFormat('en').format(heroHours)}<em>${t.heroHoursUnit}</em></strong>
      <span>${t.heroSub(t.ranges[data.range])}${(options.statsProvisional ?? Boolean(options.processingHtml)) ? `<span class="yt-provisional">${t.provisional}</span>` : ''}</span>${latelyHtml}
    </div>
    <div class="yt-hero-side">${heroTrend}<div class="yt-hero-stats">
      <div class="yt-stat"><strong>${compact(data.stats.watchEvents)}</strong><span>${t.statWatchEvents}</span></div>
      <div class="yt-stat"><strong>${compact(data.stats.uniqueVideos)}</strong><span>${t.statVideos}</span></div>
      <div class="yt-stat"><strong>${compact(data.stats.uniqueChannels)}</strong><span>${t.statChannels}</span></div>
      <div class="yt-stat"><strong>${hours(data.stats.actualWatchedSeconds, t)}</strong><span>${t.statMeasured}</span></div>
    </div></div>
    ${highlights ? `<div class="yt-highlights">${highlights}</div>` : ''}
    <details class="yt-hero-foot"><summary>${zh ? '觀看時間如何估算' : 'How watch time is estimated'}</summary><p>${t.heroFoot}</p></details>
  </section>`;
  const channels = [...data.topChannels].sort((a, b) =>
    sort === 'duration'
      ? b.estimatedWatchSeconds - a.estimatedWatchSeconds || b.watches - a.watches
      : b.watches - a.watches || b.estimatedWatchSeconds - a.estimatedWatchSeconds
  );
  const maxChannel = Math.max(1, ...channels.slice(0, 12).map((channel) =>
    sort === 'duration' ? channel.estimatedWatchSeconds : channel.watches));
  const sortLinks = `<nav class="yt-sort seg" aria-label="${html(t.matchesMetric)}">${(['duration', 'watches'] as const).map((metric) => `<a data-youtube-sort="${metric}" href="${basePath}?range=${data.range}&sort=${metric}"${sort === metric ? ' aria-current="page"' : ''}>${metric === 'duration' ? t.rhythmTime : t.rhythmWatches}</a>`).join('')}</nav>`;
  const channelList = `<section class="section yt-popular-shelf ch-shelf"><div class="section-head"><h2>${t.topChannels}</h2>${sortLinks}${popularShelfControls(lang)}</div>
    <div class="yt-channels ch-rows" role="region" aria-label="${t.topChannels}" tabindex="0" data-youtube-sort-list="channels">${channels.map((channel, index) => {
      const metric = sort === 'duration' ? channel.estimatedWatchSeconds : channel.watches;
      return `<div class="yt-channel-row" data-watches="${channel.watches}" data-duration="${channel.estimatedWatchSeconds}">
        <span class="yt-channel-rank">#${index + 1}</span>
        ${channelAvatar(channel)}
        <div class="yt-channel-main">
          <span class="yt-channel-name">${channel.channelId ? `<a href="/channel/${html(channel.channelId)}">${html(channel.name)}</a>` : html(channel.name)}</span>
          <div class="yt-channel-track"><i style="width:${Math.max(1, Math.round(metric / maxChannel * 100))}%"></i></div>
        </div>
        <div class="yt-channel-nums"><strong>${hours(channel.estimatedWatchSeconds, t)}</strong><span>${t.plays(channel.watches)}</span></div>
      </div>`;
    }).join('')}</div></section>`;
  const videos = [...data.topVideos].sort((a, b) =>
    sort === 'duration'
      ? b.estimatedWatchSeconds - a.estimatedWatchSeconds || b.watches - a.watches
      : b.watches - a.watches || b.estimatedWatchSeconds - a.estimatedWatchSeconds
  );
  const topVideos = videos.length ? `<section class="section yt-popular-shelf ch-shelf"><div class="section-head"><h2>${t.topVideos}</h2>${sortLinks}${popularShelfControls(lang)}</div>
    <div class="yt-top-videos ch-rows" role="region" aria-label="${t.topVideos}" tabindex="0" data-youtube-sort-list="videos">${videos.map((video, index) => `<a class="yt-top-video"${hrefAttribute(video.url)} data-watches="${video.watches}" data-duration="${video.estimatedWatchSeconds}">
      <span class="yt-channel-rank">#${index + 1}</span>
      <span class="yt-top-video-media">${video.thumbnailUrl ? `<img src="${html(video.thumbnailUrl)}" alt="" loading="lazy">` : '<span class="yt-top-video-placeholder"></span>'}${video.durationSeconds === null ? '' : `<span class="yt-video-length">${duration(video.durationSeconds, lang)}</span>`}</span>
      <span class="yt-top-video-main"><strong>${html(video.title)}</strong><span>${html(video.channelTitle)}</span></span>
      <span class="yt-top-video-nums"><strong>${hours(video.estimatedWatchSeconds, t)}</strong><span>${t.plays(video.watches)}</span></span>
    </a>`).join('')}</div></section>` : '';
  const bucketOrder = ['< 1 min', '1-5 min', '5-20 min', '20-60 min', '60+ min', 'Unknown'];
  const lengthTotal = Math.max(1, data.lengthBuckets.reduce((sum, bucket) => sum + bucket.videos, 0));
  // A missing bucket is a finding too, so the known lengths always appear.
  const orderedBuckets = bucketOrder.map((label) => data.lengthBuckets.find((bucket) => bucket.label === label) ?? { label, videos: 0 })
    .filter((bucket) => bucket.videos > 0 || bucket.label !== 'Unknown');
  const distribution = `<section class="section"><div class="section-head"><h2>${t.lengthMix}</h2><span>${t.uniqueVideos}</span></div><div class="yt-mix">${orderedBuckets.map((bucket) =>
    `<div class="yt-mix-row"><span>${html(t.buckets[bucket.label] ?? bucket.label)}</span><div class="yt-mix-track">${bucket.videos ? `<i style="background:${LENGTH_RAMP[bucket.label] ?? '#55534e'};width:${(bucket.videos / lengthTotal * 100).toFixed(1)}%"></i>` : ''}</div><span>${Math.round(bucket.videos / lengthTotal * 100)}% · ${bucket.videos}</span></div>`
  ).join('')}</div></section>`;
  const visibleKeywords = data.keywords.filter(keyword => isVisibleKeyword(keyword.term));
  const maxKeywordScore = Math.max(0.001, ...visibleKeywords.map((item) => item.score));
  const trustedTopics = data.stats.topicCoverage >= PERSONAL_TAXONOMY_TRUSTED_COVERAGE;
  const topicsByTime = [...data.topics].sort((a, b) => b.estimatedWatchSeconds - a.estimatedWatchSeconds || b.watches - a.watches);
  // Show useful coverage without exposing classification quality gates.
  const topicCoverage = lang === 'zh'
    ? `已分類 ${Math.round(data.stats.topicCoverage * 100)}%`
    : `${Math.round(data.stats.topicCoverage * 100)}% classified`;
  const topicPending = lang === 'zh'
    ? '主題資料尚未齊全，暫時無法顯示排名。'
    : 'Topic data is not yet complete enough to show rankings.';
  const stableTopics = `<section class="section yt-stable-topics"><div class="section-head"><h2>${t.topics}</h2><span>${topicCoverage}</span></div>
    <div class="yt-topic-list">${trustedTopics && data.topics.length ? topicsByTime.slice(0, 5).map((topic) =>
      `<div class="yt-topic"><strong>${html(localizedTopicName(topic.slug, topic.name))}</strong><span class="yt-topic-track" aria-hidden="true"><i style="width:${(topic.estimatedWatchSeconds / Math.max(1, topicTotal) * 100).toFixed(1)}%"></i></span><span>${Math.round(topic.estimatedWatchSeconds / Math.max(1, topicTotal) * 100)}% · ${hours(topic.estimatedWatchSeconds, t)}</span></div>`
    ).join('') : `<span class="muted">${topicPending}</span>`}</div><a class="yt-more-link" href="${html(insightsHref)}#interests">${zh ? '在洞察看所有主題與變化' : 'See every topic and how it changes'} →</a></section>`;
  const keywords = `<section class="section"><div class="section-head"><h2>${t.keywords}</h2><span>${t.keywordsSub(data.keywordCoverage.sampledVideos, data.keywordCoverage.eligibleVideos)}</span></div>
    <div class="yt-keywords">${visibleKeywords.length ? visibleKeywords.map((keyword, index) => {
      // Size follows the visible keywords’ scores. The tooltip shows video and channel counts.
      const size = 12 + Math.round(Math.sqrt(keyword.score / maxKeywordScore) * 18);
      // Keywords are text, so they wear ink tokens; size carries the weight.
      const colors = ['#f4f2ee', '#b8b5ad', '#8a877f'];
      const query = encodeURIComponent(keyword.term);
      const tip = `${keyword.term} · ${t.keywordTip(keyword.channels)}`;
      return `<a href="https://www.youtube.com/results?search_query=${query}" data-tip="${t.tipVideos(keyword.videos)}" data-tip-label="${html(tip)}" style="--cloud-size:${size}px;--cloud-color:${colors[index % colors.length]}">${html(keyword.term)}</a>`;
    }).join('') : `<span class="muted">${t.keywordsEmpty}</span>`}</div></section>`;
  const pageLabels: Record<YoutubeDashboardPageKind, string> = {
    overview: t.navOverview, insights: t.navInsights, history: t.navHistory, recap: t.navRecap,
  };
  const pagePaths: Record<YoutubeDashboardPageKind, string> = {
    overview: profilePath,
    insights: `${profilePath}/insights`,
    history: `${profilePath}/history`,
    recap: `${profilePath}/recap`,
  };
  const pageNav = `<nav class="yt-page-nav" aria-label="${lang === 'zh' ? '個人頁面' : 'YouTube profile'}">${(Object.keys(pagePaths) as YoutubeDashboardPageKind[]).filter(key => options.showPrivatePages !== false || key === 'overview' || key === 'insights').map((key) =>
    `<a href="${html(pagePaths[key])}?range=${data.range}&sort=${sort}"${key === page ? ' aria-current="page"' : ''}>${html(pageLabels[key])}</a>`
  ).join('')}</nav>`;
  // Range and sort ride along in the title so every view is clearly named.
  const scope = page === 'overview'
    ? `${pageLabels[page]} · ${t.ranges[data.range]} · ${t.sortedBy(sort === 'watches' ? t.sortPlays : t.sortTime)}`
    : `${pageLabels[page]} · ${t.ranges[data.range]}`;
  const sortState = JSON.stringify({
    watches: {
      scope: `${pageLabels.overview} · ${t.ranges[data.range]} · ${t.sortedBy(t.sortPlays)}`,
      title: `${ownerName} · YouTube · ${pageLabels.overview} · ${t.ranges[data.range]} · ${t.sortedBy(t.sortPlays)} · urtube`,
    },
    duration: {
      scope: `${pageLabels.overview} · ${t.ranges[data.range]} · ${t.sortedBy(t.sortTime)}`,
      title: `${ownerName} · YouTube · ${pageLabels.overview} · ${t.ranges[data.range]} · ${t.sortedBy(t.sortTime)} · urtube`,
    },
  }).replace(/</g, '\\u003c');
  const sortScript = `<script>(()=>{const states=${sortState};const links=[...document.querySelectorAll('[data-youtube-sort]')];const lists=[...document.querySelectorAll('[data-youtube-sort-list]')];const scope=document.querySelector('[data-youtube-sort-scope]');const apply=(sort,write)=>{if(!states[sort])return;for(const list of lists){const items=[...list.children].sort((a,b)=>Number(b.dataset[sort])-Number(a.dataset[sort])||Number(b.dataset[sort==='watches'?'duration':'watches'])-Number(a.dataset[sort==='watches'?'duration':'watches']));items.forEach((item,index)=>{list.append(item);item.hidden=false;const rank=item.querySelector('.yt-channel-rank');if(rank)rank.textContent='#'+(index+1)});if(list.dataset.youtubeSortList==='channels'){const shown=items.slice(0,12);const max=Math.max(1,...shown.map(item=>Number(item.dataset[sort])));shown.forEach(item=>{const bar=item.querySelector('.yt-channel-track i');if(bar)bar.style.width=Math.max(1,Math.round(Number(item.dataset[sort])/max*100))+'%'})}}for(const link of links){if(link.dataset.youtubeSort===sort)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')}if(scope)scope.textContent=states[sort].scope;document.title=states[sort].title;if(write){const url=new URL(location.href);url.searchParams.set('sort',sort);history.pushState({youtubeSort:sort},'',url);dispatchEvent(new Event('urtube:query-updated'))}};for(const link of links)link.addEventListener('click',event=>{if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();apply(link.dataset.youtubeSort,true)});addEventListener('urtube:sort',event=>apply(event.detail,false),{signal:window.urtubePageController.signal});})();</script>`;
  const intro = `<style>${dashboardStyles}${topicTrendStyles}${processingStyles}${v3ProcessingStyles}${popularShelfStyles}${popularityStyles}${dashboardFlatStyles}
    .yt-friendship,.yt-friendship form{align-items:center;display:flex;flex-wrap:wrap;gap:10px}.yt-friendship{margin:0}.yt-profile-copy{flex:1}.yt-profile-actions{display:flex;align-items:center;flex-wrap:wrap;gap:10px}.yt-friendship form{margin:0}.yt-friendship button{border:1px solid var(--line-strong);border-radius:999px;cursor:pointer;font:inherit;font-size:14px;font-weight:700;min-height:44px;padding:10px 20px}.yt-friendship .mt-want{background:var(--accent);border-color:var(--accent);color:#fff}.yt-friendship .mt-secondary{background:var(--raised);color:var(--ink-2)}.yt-friendship .mt-state{color:var(--muted);font-size:14px}
  </style><section class="yt-profile${page === 'overview' ? '' : ' is-sub'}">
    <img class="yt-avatar" src="${html(`/avatar${options.profilePath}`)}" alt="" width="64" height="64">
    <div class="yt-profile-copy">
    <h1>${html(ownerName)}</h1>
    <div class="sr-only" data-youtube-sort-scope>${scope}</div>
    ${options.profileHtml ?? ''}</div>
    ${importControl || options.friendshipHtml || options.blendHref ? `<div class="yt-profile-actions">${importControl}${options.joinHref ? `<a class="btn btn-primary" href="${html(options.joinHref)}">${lang === 'zh' ? '建立我的' : 'Create mine'}</a>` : ''}${options.blendHref ? `<a class="btn${options.joinHref ? '' : ' btn-primary'}" href="${html(options.blendHref)}">${html(t.memberProfileBlend)}</a>` : ''}${options.friendshipHtml ? `<div class="yt-friendship">${options.friendshipHtml}</div>` : ''}</div>` : ''}</section>`;
  const showRecent = options.showRecent !== false;
  // With nothing imported there is one thing to do. Zeros, empty shelves and
  // idle charts would only bury it.
  const nothingYet = data.stats.watchEvents === 0 && data.range === 'all';
  const setup = options.setupHtml ?? '';
  const overview = page !== 'overview' ? '' : setup || nothingYet
    ? setup || `<section class="yt-private-note section"><h2>${zh ? '這裡還沒有觀看紀錄' : 'No watch history here yet'}</h2><p>${zh ? '匯入紀錄後，總覽會出現在這裡。' : 'The overview appears once history is imported.'}</p></section>`
    : hero + channelList + topVideos + recentSection(data, t, lang, showRecent,
      `${profilePath}/history?range=${data.range}&sort=${sort}`) + stableTopics + sortScript + popularShelfScript;
  const evolution = page === 'insights' && options.viewerOwns ? `
    <section class="yt-evolution-entry" data-evolution-entry>
      <div><h2>${zh ? '興趣演化史' : 'Interest history'} <span class="yt-lock">${zh ? '只有你看得到' : 'Only you can see this'}</span></h2>
        <p>${zh ? '沿月份回看主題何時出現、升溫或回歸，重訪當時的頻道和影片。'
          : 'See when a topic appeared, grew or returned, and revisit the channels and videos from those months.'}</p>
      </div>
      <div class="btn-row"><a class="btn" href="${html(profilePath)}/insights/evolution?range=${data.range}&amp;lang=${lang}">${zh ? '看主題時間軸' : 'Topic timeline'} · ${t.ranges[data.range]} →</a>
      ${data.range === 'all' ? '' : `<a class="btn" href="${html(profilePath)}/insights/evolution?range=all&amp;lang=${lang}">${zh ? '看全部時間' : 'All time'} →</a>`}</div>
    </section>` : '';
  // Insights answers three questions; the bar stays in reach so nobody has to
  // scroll through one long page to find theirs.
  const secondary = (title: string, body: string) => body ? `<section class="yt-secondary"><h3>${title}</h3>${body}</section>` : '';
  const chapters: { id: string; title: string; question: string; body: string }[] = page !== 'insights' ? [] : [
    { id: 'when', title: zh ? '時間' : 'Time', question: zh ? '什麼時候看、看多久' : 'When you watch, and for how long',
      body: rhythmSection(data, t, options.viewerOwns) + shortFormSection(data, t, options.shortFormVariant) + secondary(t.lengthMix, distribution) },
    { id: 'interests', title: zh ? '興趣' : 'Interests', question: zh ? '在看什麼、最近怎麼變' : 'What you watch, and what is changing',
      body: topicDynamics(data, t)
        + `<details class="yt-topic-details"><summary>${t.topicDynamicsDetails}</summary>${topicTrendSection(data, t)}</details>`
        + secondary(zh ? '各類興趣的代表詞' : 'Typical terms per interest', options.v3Html ?? '') + secondary(t.keywords, keywords) },
    { id: 'sources', title: zh ? '頻道' : 'Channels', question: zh ? '看了哪些類型、多大的頻道' : 'What kind of channels, and how big',
      body: channelChase(data, t) + (options.insightsHtml ?? '') + (options.popularity ? secondary(zh ? '頻道規模與影片熱門程度' : 'Channel size and video popularity', popularitySection(options.popularity, lang)) : '') },
  ].filter((chapter) => chapter.body);
  // Four questions people actually have. Each gets a sentence and one small
  // picture; every chart it came from is one tap below it.
  const moves = [...options.shifts ?? []].sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  const moveName = (move: typeof moves[number]) => html(move.kind === 'topic' ? localizedTopicName(move.key, move.name) : move.name);
  const up = moves.find((move) => move.delta > 0), down = moves.find((move) => move.delta < 0);
  const share = (value: number) => `${Math.round(value * 100)}%`;
  const slopeMoves = [up, down].filter((move) => move !== undefined);
  const slopeTop = Math.max(0.1, Math.ceil(Math.max(0, ...slopeMoves.flatMap((move) => [move.recentShare, move.priorShare])) * 10) / 10);
  const at = (value: number) => `${(value / slopeTop * 100).toFixed(1)}%`;
  const slope = `<div class="in-slope">${slopeMoves.map((move) => `<div class="${move.delta > 0 ? 'up' : 'down'}"><span><b>${moveName(move)}</b><small>${move.kind === 'topic' ? (zh ? '主題' : 'Topic') : (zh ? '頻道' : 'Channel')}</small></span><em>${share(move.priorShare)} → <b>${share(move.recentShare)}</b></em><div class="in-line" aria-hidden="true"><i style="left:${at(Math.min(move.priorShare, move.recentShare))};width:${at(Math.abs(move.recentShare - move.priorShare))}"></i><u style="left:${at(move.priorShare)}"></u><s style="left:${at(move.recentShare)}"></s></div></div>`).join('')}<div class="in-axis" aria-hidden="true"><span>0%</span><span>${zh ? '○ 之前　● 最近，占觀看時間' : '○ before  ● now, share of watch time'}</span><span>${share(slopeTop)}</span></div></div>`;
  const changed = !slopeMoves.length ? '' : zh ? `${up ? `<b>${moveName(up)}</b> 比再前 28 天看得更多` : ''}${up && down ? '，' : ''}${down ? `<b>${moveName(down)}</b> 看得少了` : ''}。`
    : `${up ? `More <b>${moveName(up)}</b>` : ''}${up && down ? ', less ' : down ? 'Less ' : ''}${down ? `<b>${moveName(down)}</b>` : ''}.`;
  const hourTotal = data.hourly.reduce((sum, entry) => sum + entry.estimatedWatchSeconds, 0);
  const evening = Math.round(data.hourly.filter((entry) => entry.hour >= 18).reduce((sum, entry) => sum + entry.estimatedWatchSeconds, 0) / Math.max(1, hourTotal) * 100);
  const hourTop = Math.max(1, ...data.hourly.map((entry) => entry.estimatedWatchSeconds));
  const day = `<div class="in-day" aria-hidden="true">${Array.from({ length: 24 }, (_, hour) => { const seconds = data.hourly.find((entry) => entry.hour === hour)?.estimatedWatchSeconds ?? 0; return `<i${hour === peakHour?.hour ? ' class="peak"' : ''} style="height:${Math.max(3, seconds / hourTop * 100).toFixed(0)}%"></i>`; }).join('')}</div><div class="in-axis" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>`;
  const leaders = [...data.topics].sort((x, y) => y.estimatedWatchSeconds - x.estimatedWatchSeconds).slice(0, 3);
  const rest = Math.max(0, topicTotal - leaders.reduce((sum, topic) => sum + topic.estimatedWatchSeconds, 0));
  const parts = [...leaders.map((topic, index) => ({ name: localizedTopicName(topic.slug, topic.name), seconds: topic.estimatedWatchSeconds, look: `opacity:${1 - index * 0.2}` })),
    ...(rest / Math.max(1, topicTotal) >= 0.01 ? [{ name: zh ? '其他' : 'Other', seconds: rest, look: 'background:#45423d' }] : [])];
  const widest = Math.max(1, ...parts.map((part) => part.seconds));
  const mix = `<div class="in-mix">${parts.map((part) => `<div style="flex-grow:${(part.seconds / Math.max(1, topicTotal) * 100).toFixed(1)}"><i style="--w:${(part.seconds / widest * 100).toFixed(1)}%;${part.look}"></i><span>${html(part.name)} <b>${share(part.seconds / Math.max(1, topicTotal))}</b></span></div>`).join('')}</div>`;
  const faces = `<div class="in-faces">${[...data.topChannels].sort((x, y) => y.estimatedWatchSeconds - x.estimatedWatchSeconds).slice(0, 3).map((channel) => `<div>${channelAvatar(channel)}<span><b>${html(channel.name)}</b><small>${hoursText(channel.estimatedWatchSeconds, t)}</small></span></div>`).join('')}</div>`;
  const evidence = Object.fromEntries(chapters.map((chapter) => [chapter.id, chapter.body]));
  const more = (label: string, content: string) => content ? `<details data-evidence><summary>${label}</summary>${content}</details>` : '';
  const answer = (id: string, question: string, sentence: string, picture: string, below: string, missing = '') => sentence || below ? `<section class="in-answer" id="${id}"><div><p class="in-q">${question}</p><h2>${sentence || (zh ? '資料還不夠回答。' : 'Not enough data to say yet.')}</h2>${sentence ? '' : missing}</div>${sentence ? `<div class="in-picture">${picture}</div>` : ''}${below}</section>` : '';
  const insights = page !== 'insights' ? '' : data.stats.watchEvents === 0 && !options.insightsHtml
    ? `<section class="section yt-private-note"><h2>${zh ? '這段期間沒有觀看紀錄' : 'No watches in this period'}</h2><p>${zh ? '換一個較長的期間，或先匯入紀錄。' : 'Try a longer period, or import your history first.'}</p></section>`
    : ''
      + answer('interests', zh ? '主要在看什麼？' : 'What gets watched most?', topicLead ? (zh ? `最多時間花在 <b>${html(localizedTopicName(topicLead.slug, topicLead.name))}</b>，占 ${share(topicLead.estimatedWatchSeconds / Math.max(1, topicTotal))}。` : `Mostly <b>${html(localizedTopicName(topicLead.slug, topicLead.name))}</b>, ${share(topicLead.estimatedWatchSeconds / Math.max(1, topicTotal))} of watch time.`) : '', mix, more(zh ? '主題怎麼變、常見的詞' : 'How topics moved, and common terms', evidence.interests ?? ''),
        `<p class="in-missing">${zh ? '影片主題還在分析，完成後會自動出現。' : 'Video topics are still being analyzed and appear on their own.'}</p>`)
      + answer('when', zh ? '什麼時候看？' : 'When?', peakHour?.estimatedWatchSeconds ? (zh ? `最常在 <b>${t.hourRange(peakHour.hour)}</b>，${evening}% 的時間在晚上六點後。` : `Mostly <b>${t.hourRange(peakHour.hour)}</b>; ${evening}% is after 6 pm.`) : '', day, more(zh ? '時段、趨勢與影片長度' : 'Hours, trend and video length', evidence.when ?? ''),
        hoursReliable ? '' : `<p class="in-missing">${zh ? '這批紀錄大多只有日期，沒有時間。' : 'Most of these records have a date but no time.'}</p>${options.viewerOwns ? `<a class="btn" href="/account#account-takeout">${zh ? '匯入 Takeout 補上時間' : 'Add times with Takeout'}</a>` : ''}`)
      + answer('sources', zh ? '看的是哪種頻道？' : 'What kind of channels?', byTime ? (zh ? `看最久的是 <b>${html(byTime.name)}</b>${options.contentLead ? `；${share(options.contentLead.share)} 的時間在「${html(t.tagGroups[options.contentLead.key])}」類型的頻道` : ''}。` : `<b>${html(byTime.name)}</b> leads${options.contentLead ? `; ${share(options.contentLead.share)} of watch time is on “${html(t.tagGroups[options.contentLead.key])}” channels` : ''}.`) : '', faces, more(zh ? '近期熱度、頻道分類與規模' : 'Recent heat, channel labels and size', evidence.sources ?? ''))
      + (changed ? answer('changed', zh ? '最近有什麼變了？<span class="in-fixed">固定比較最近 28 天與再前 28 天</span>' : 'What changed lately?<span class="in-fixed">Always the last 28 days against the 28 before</span>', changed, slope, more(zh ? `全部 ${moves.length} 項變化` : `All ${moves.length} changes`, options.shiftsHtml ?? '')) : '')
      + evolution
      + `<script>(()=>{const open=()=>{const target=document.getElementById(location.hash.slice(1));if(!target?.matches('.in-answer'))return;const box=target.querySelector('[data-evidence]');if(box)box.open=true;target.scrollIntoView()};addEventListener('hashchange',open,{signal:window.urtubePageController?.signal});document.readyState==='loading'?addEventListener('DOMContentLoaded',open,{once:true}):open()})();</script>`;
  const history = historySection(options.history, data, t, lang, showRecent);
  const recap = recapSection(data, t, options.archiveEmpty);
  // A private page is not a private default, and friends may still have access.
  const bare = page === 'overview' && Boolean(setup || nothingYet);
  const content = (bare || (page === 'recap' && options.archiveEmpty) ? '' : options.processingHtml ?? '') + (page === 'overview' ? overview + (bare ? options.processingHtml ?? '' : '')
    : page === 'insights' ? insights
      : page === 'history' ? history : recap);
  return shell(`${ownerName} · YouTube · ${scope}`, intro + `${viewBar(pageNav, bare || (page === 'recap' && options.archiveEmpty) ? '' : rangeNav, data.range, lang)}` + `<div class="yt-dashboard-content">${content}</div>`,
    options.nav ?? [], '', lang, basePath);
}
