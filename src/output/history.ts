import { YOUTUBE_RANGES } from '../youtube/types.js';
import type { YoutubeHistoryEntry, YoutubeHistoryFilters, YoutubeHistoryPage } from '../youtube/history.js';
import { messages, type Lang } from './i18n.js';
import { html, rangeLabel, shell, viewBar, type ShellNavItem } from './pages.js';
import { youtubeImportControl } from './youtube.js';

const copy = {
  zh: {
    description: '找回看過的影片，從一句片名或一個頻道開始。',
    private: '私人觀看紀錄', search: '影片名稱或頻道', placeholder: '搜尋已匯入的觀看紀錄',
    from: '開始日期', to: '結束日期', apply: '搜尋紀錄', reset: '清除篩選',
    hint: '在選定期間搜尋已匯入的影片與頻道名稱；指定日期會取代上方期間。日期與時間皆為台北時間。',
    older: '較早的紀錄', newer: '較新的紀錄', first: '回到最新結果', pagination: '觀看紀錄翻頁',
    dateOnly: '僅有日期', empty: '找不到符合條件的觀看紀錄',
    emptyHelp: '試試其他關鍵字或放寬日期範圍。尚未匯入的紀錄不會出現在這裡。',
    custom: '自訂日期', start: '最早紀錄', end: '至今', unavailable: '影片連結無法使用',
    pageCount: (count: number) => `本頁 ${count} 筆紀錄 · 由新到舊`,
    precision: '「僅有日期」表示來源沒有精確觀看時間；同一天內的排列不代表觀看先後。',
    errors: {
      q: '搜尋文字請勿超過 120 個字。',
      dates: '請輸入有效的日期，並確認開始日期不晚於結束日期。',
      cursor: '這個翻頁連結已無法使用。請重新搜尋，從最新結果開始。',
    },
  },
  en: {
    description: 'Find a video again, starting with a title or a channel.',
    private: 'Private watch history', search: 'Video title or channel', placeholder: 'Search imported watch history',
    from: 'Start date', to: 'End date', apply: 'Search history', reset: 'Clear filters',
    hint: 'Searches imported video and channel names within the selected period. Custom dates replace the period above. Dates and times use Taipei time.',
    older: 'Older watches', newer: 'Newer watches', first: 'Back to latest results', pagination: 'Watch history pages',
    dateOnly: 'Date only', empty: 'No watches match these filters',
    emptyHelp: 'Try another keyword or a wider date range. Watches that have not been imported will not appear here.',
    custom: 'Custom dates', start: 'Earliest watch', end: 'Present', unavailable: 'Video link unavailable',
    pageCount: (count: number) => `${count} watches on this page · Newest first`,
    precision: '“Date only” means the source has no exact watch time. The order within that day does not indicate viewing order.',
    errors: {
      q: 'Keep your search to 120 characters or fewer.',
      dates: 'Enter valid dates, with the start date on or before the end date.',
      cursor: 'This page link is no longer valid. Search again to start from the latest results.',
    },
  },
};

// Only explicit History controls go into links; credentials and unrelated
// request parameters never become hidden form values or pagination URLs.
function historyHref(path: string, filters: YoutubeHistoryFilters, lang: Lang, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ range: filters.range, lang });
  for (const name of ['q', 'from', 'to'] as const) if (filters[name]) params.set(name, filters[name]);
  for (const [name, value] of Object.entries(extra)) params.set(name, value);
  return `${path}?${params}`;
}

function safeWebUrl(value: string): string {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? value : '';
  } catch { return ''; }
}

const styles = `
  .hs-intro{margin:0 0 16px}.hs-intro h2{margin:0;font-size:26px;letter-spacing:-.02em}.hs-intro p{color:var(--ink-2);margin:8px 0}.hs-form{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:end;background:var(--surface);padding:20px;border:1px solid var(--line);border-radius:var(--radius)}.hs-form label{display:grid;gap:7px;color:var(--ink-2);font-size:14px;min-width:0}.hs-form input{width:100%;min-width:0;min-height:44px;background:var(--bg);border:1px solid var(--line-strong);border-radius:7px;color:var(--ink);font:inherit;font-size:16px;padding:10px}.hs-form button,.yt-import-control button{min-height:44px;padding:10px 18px;border:1px solid var(--line-strong);border-radius:999px;background:var(--raised);color:var(--ink);font:inherit;cursor:pointer}.hs-form button{background:var(--ink);border-color:var(--ink);color:#111;font-weight:700}.hs-hint,.hs-alert{grid-column:1/-1;margin:0;color:var(--ink-2);font-size:14px}.hs-alert{border-left:3px solid #f5c95e;padding:8px 12px;color:var(--ink)}.hs-reset{display:inline-flex;align-items:center;min-height:44px;font-size:14px;width:fit-content}.hs-heading{align-items:center;display:flex;flex-wrap:wrap;gap:4px 12px}.hs-private{border:1px solid var(--line-strong);border-radius:99px;color:var(--ink-2);display:inline-block;font-size:13px;font-weight:600;padding:2px 10px}.hs-summary{display:flex;justify-content:space-between;align-items:center;gap:0 12px;flex-wrap:wrap;margin:12px 0 8px;color:var(--ink-2);font-size:14px}.hs-summary p{margin:0 auto 0 0}.hs-day{margin:22px 0}.hs-day h3{font-size:14px;margin:0 0 4px;color:var(--ink-2)}.hs-rows{list-style:none;padding:0;margin:0}.hs-rows li{border-bottom:1px solid var(--line)}.hs-row{display:grid;grid-template-columns:112px minmax(0,1fr) auto;gap:16px;align-items:center;padding:14px 0;color:var(--ink);text-decoration:none}.hs-row:hover strong{text-decoration:underline}.hs-thumb{width:112px;aspect-ratio:16/9;object-fit:cover;border-radius:7px;background:var(--raised)}.hs-copy{min-width:0}.hs-copy strong{display:block;font-size:15px;font-weight:600;overflow-wrap:anywhere}.hs-copy>span{display:block;color:var(--ink-2);font-size:14px;margin-top:4px;overflow-wrap:anywhere}.hs-when{color:var(--ink-2);font-size:14px;white-space:nowrap;font-variant-numeric:tabular-nums}.hs-empty{padding:36px 0}.hs-empty h3{font-size:18px}.hs-empty p{color:var(--ink-2)}.hs-pages{display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;margin:28px 0}.hs-pages a{min-height:44px;display:inline-flex;align-items:center;border:1px solid var(--line-strong);border-radius:999px;padding:10px 18px;text-decoration:none;color:var(--ink)}.hs-precision{color:var(--ink-2);font-size:14px;margin:24px 0}.yt-import-control{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--ink-2)}.yt-import-control[hidden]{display:none}
  .hs-day{display:grid;gap:0 24px;grid-template-columns:150px minmax(0,1fr);margin:0;border-top:1px solid var(--line)}.hs-day h3{padding-top:14px}.hs-day h3 time{position:sticky;top:12px}.hs-rows li:last-child{border-bottom:0}.hs-row{padding:9px 0}.hs-thumb{width:96px}.hs-row{grid-template-columns:96px minmax(0,1fr) auto}
  .hs-row mark{background:#7a2b2b;border-radius:3px;color:inherit;padding:0 1px}.hs-rows [hidden],.hs-day[hidden]{display:none}.hs-summary [data-merge][aria-pressed=true]{background:var(--ink);color:#111}.hs-copy .hs-times{color:var(--accent-text)}
  .hs-jump{align-items:end;display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.hs-jump>div:not([hidden]){align-items:center;color:var(--ink-2);display:flex;font-size:14px;gap:10px}.hs-jump select{background:var(--surface);border:1px solid var(--line-strong);border-radius:10px;color:var(--ink);font:inherit;font-size:16px;min-height:44px;padding:8px 12px}
  .hs-dates{grid-column:1/-1}.hs-dates [aria-invalid]{border-color:#f5c95e}.hs-dates .hs-alert{margin:4px 0 12px}.hs-dates>summary{color:var(--ink-2);font-size:14px;width:fit-content}.hs-dates>.hs-range{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,220px));padding-bottom:8px}
  @media(max-width:850px){.hs-day{grid-template-columns:minmax(0,1fr)}.hs-day h3{margin:0;padding:12px 0 0}}@media(max-width:480px){.hs-form{padding:12px 12px 6px;gap:4px 8px}.hs-dates>.hs-range{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.hs-form input[type=date]{padding-inline:6px}.hs-hint{display:none}.hs-dates[open]+.hs-hint{display:block;padding-bottom:8px}.hs-row{grid-template-columns:64px minmax(0,1fr) auto;gap:10px;padding:6px 0}.hs-thumb{height:auto;width:64px}.hs-copy strong{-webkit-box-orient:vertical;-webkit-line-clamp:1;display:-webkit-box;font-size:14px;line-height:1.4;overflow:hidden}.hs-copy>span{margin-top:1px}.hs-when{align-self:start;padding-top:1px}}
`;

// Show why a row matched. Pieces are escaped one by one.
function marked(text: string, query: string): string {
  const needle = query.trim();
  if (!needle) return html(text);
  const pattern = new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'iu');
  return text.split(new RegExp(pattern.source, 'giu')).map((piece) => pattern.test(piece) ? `<mark>${html(piece)}</mark>` : html(piece)).join('');
}

function monthEnd(key: string): string {
  return `${key}-${new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5)), 0)).getUTCDate()}`;
}
function shiftMonth(key: string, by: number): string {
  return new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5)) - 1 + by, 1)).toISOString().slice(0, 7);
}

export interface HistoryPageOptions {
  ownerName: string;
  profilePath: string;
  profileHtml: string;
  viewerOwns: boolean;
  nav: ShellNavItem[];
  lang: Lang;
  result: YoutubeHistoryPage;
  hasCursor?: boolean;
  error?: 'q' | 'dates' | 'cursor';
}

export function historyPage(options: HistoryPageOptions): string {
  const { ownerName, profilePath, profileHtml, viewerOwns, lang, result, error } = options;
  const t = messages(lang);
  const h = copy[lang];
  const path = `${profilePath}/history`;
  const { filters } = result;
  const href = (extra: Record<string, string> = {}) => html(historyHref(path, filters, lang, extra));
  const reset = html(historyHref(path, { range: 'all', q: '', from: '', to: '' }, lang));
  const dates = Boolean(filters.from || filters.to);
  const scope = dates ? `${filters.from || h.start} — ${filters.to || h.end}` : t.ranges[filters.range];
  const alert = error ? `<p class="hs-alert" id="history-error" role="alert">${h.errors[error]}</p>` : '';
  const invalid = (field: string) => error === field ? ' aria-invalid="true" aria-describedby="history-error history-hint"' : ' aria-describedby="history-hint"';
  const date = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-TW' : 'en', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
  const time = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-TW' : 'en', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const groups = new Map<string, YoutubeHistoryEntry[]>();
  for (const entry of result.entries) {
    const day = new Date(Date.parse(entry.watchedAt) + 8 * 3600_000).toISOString().slice(0, 10);
    groups.set(day, [...(groups.get(day) ?? []), entry]);
  }
  const rows = [...groups].map(([day, entries]) => `<section class="hs-day"><h3><time datetime="${day}">${html(date.format(new Date(`${day}T12:00:00+08:00`)))}</time></h3><ul class="hs-rows">${entries.map(entry => {
    const url = safeWebUrl(entry.url);
    const thumbnail = safeWebUrl(entry.thumbnailUrl);
    const content = `${thumbnail ? `<img class="hs-thumb" src="${html(thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="112" height="63">` : '<span class="hs-thumb" aria-hidden="true"></span>'}
      <span class="hs-copy"><strong>${marked(entry.title, filters.q)}</strong><span>${marked(entry.channelTitle, filters.q)}</span>${url ? '' : `<span>${h.unavailable}</span>`}</span>
      <time class="hs-when" datetime="${html(entry.precision === 'day' ? day : entry.watchedAt)}">${entry.precision === 'day' ? h.dateOnly : html(time.format(new Date(entry.watchedAt)))}</time>`;
    return `<li>${url ? `<a class="hs-row" href="${html(url)}" rel="noreferrer">${content}</a>` : `<div class="hs-row">${content}</div>`}</li>`;
  }).join('')}</ul></section>`).join('');
  // The advice follows what was actually asked for.
  const zh = lang === 'zh';
  const narrowed = Boolean(filters.q || dates || filters.range !== 'all');
  const advice = !narrowed ? (zh ? '匯入 YouTube 紀錄後，看過的影片會依日期列在這裡。' : 'Once your YouTube history is imported, every watch is listed here by date.')
    : filters.range !== 'all' || dates ? (filters.q ? (zh ? '試試其他關鍵字，或改搜尋全部時間。' : 'Try another keyword, or search all time.') : (zh ? '換一段期間，或查看全部時間。' : 'Pick another period, or see all time.'))
      : (zh ? '已經搜尋全部時間。試試較短的關鍵字，或只輸入頻道名稱。' : 'All time was searched. Try a shorter keyword or just the channel name.');
  const emptyState = `<section class="hs-empty"><h3>${filters.q || dates ? h.empty : narrowed ? (zh ? '這段期間沒有觀看紀錄' : 'No watches in this period') : zh ? '還沒有觀看紀錄' : 'No watches yet'}</h3><p>${advice}</p><div class="btn-row">${
    !narrowed ? (viewerOwns ? `<a class="btn btn-primary" href="/onboarding">${zh ? '匯入觀看紀錄' : 'Import history'}</a>` : '')
      : `${filters.range !== 'all' || dates ? `<a class="btn btn-primary" href="${html(historyHref(path, { ...filters, range: 'all', from: '', to: '' }, lang))}">${zh ? '改搜尋全部時間' : 'Search all time'}</a>` : ''}${filters.q || dates ? `<a class="btn" href="${reset}">${h.reset}</a>` : ''}`}</div></section>`;
  const pageNav = `<nav class="yt-page-nav" aria-label="${html(lang === 'zh' ? '個人頁面' : 'YouTube profile')}">${[
    ['', t.navOverview], ['/insights', t.navInsights], ['/history', t.navHistory], ['/recap', t.navRecap],
  ].map(([suffix, label]) => `<a href="${html(profilePath + suffix)}?range=${filters.range}&amp;lang=${lang}"${suffix === '/history' ? ' aria-current="page"' : ''}>${html(label)}</a>`).join('')}</nav>`;
  // A month is the unit people remember. The picker needs a script; the
  // neighbouring-month links and the date fields work without one.
  const month = /^\d{4}-\d{2}-01$/.test(filters.from) && filters.to === monthEnd(filters.from.slice(0, 7)) ? filters.from.slice(0, 7) : '';
  const monthHref = (key: string) => html(historyHref(path, { ...filters, range: 'all', from: `${key}-01`, to: monthEnd(key) }, lang));
  const monthName = (key: string) => t.monthYear(Number(key.slice(0, 4)), Number(key.slice(5)));
  const thisYear = new Date(Date.now() + 8 * 3600_000).getUTCFullYear();
  const years = Array.from({ length: thisYear - 2004 }, (_, index) => String(thisYear - index));
  const months = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));
  const neighbours = `${month ? `<a class="btn" href="${monthHref(shiftMonth(month, -1))}">← ${html(monthName(shiftMonth(month, -1)))}</a><a class="btn" href="${monthHref(shiftMonth(month, 1))}">${html(monthName(shiftMonth(month, 1)))} →</a>` : ''}`;
  const jump = `<div class="hs-jump"><div data-month-jump role="group" aria-label="${zh ? '跳到年月' : 'Go to month'}" hidden><span>${zh ? '跳到' : 'Go to'}</span><select aria-label="${zh ? '年份' : 'Year'}">${years.map(year => `<option${month.startsWith(year) ? ' selected' : ''} value="${year}">${zh ? `${year}年` : year}</option>`).join('')}</select><select aria-label="${zh ? '月份' : 'Month'}"><option value="">${zh ? '月份' : 'Month'}</option>${months.map(value => `<option${month.endsWith(`-${value}`) ? ' selected' : ''} value="${value}">${zh ? `${Number(value)}月` : new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, Number(value) - 1, 1)))}</option>`).join('')}</select></div><script>(()=>{const typed=url=>{const q=document.querySelector('#history-q')?.value.trim();if(q)url.searchParams.set('q',q);else url.searchParams.delete('q');return url};
    // The month links keep a search that was typed but not sent, like the picker.
    document.querySelector('.hs-form').parentElement.addEventListener('click',event=>{const link=event.target.closest?.('.hs-jump a');if(link)link.href=typed(new URL(link.href))},true);
    const group=document.currentScript.parentElement.querySelector('[data-month-jump]'),[year,month]=group.querySelectorAll('select');group.hidden=false;
    group.addEventListener('change',()=>{if(!month.value)return;const url=typed(new URL(location.href)),key=year.value+'-'+month.value;for(const name of ['cursor','direction'])url.searchParams.delete(name);url.searchParams.set('range','all');url.searchParams.set('from',key+'-01');url.searchParams.set('to',key+'-'+new Date(Date.UTC(+year.value,+month.value,0)).getUTCDate());location.assign(url)})})();</script></div>`;
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const reversed = day.test(filters.from) && day.test(filters.to) && filters.from > filters.to;
  const rangeNav = `<nav class="yt-range" aria-label="${lang === 'zh' ? '觀看期間' : 'Time range'}">${YOUTUBE_RANGES.map(range =>
    `<a href="${html(historyHref(path, { ...filters, range, from: '', to: '' }, lang))}"${!dates && range === filters.range ? ' aria-current="page"' : ''}>${rangeLabel(range, lang)}</a>`
  ).join('')}</nav>`;
  const body = `<style>${styles}</style><section class="yt-profile is-sub hs-profile"><img class="yt-avatar" src="${html(`/avatar${profilePath}`)}" width="64" height="64" alt=""><div class="yt-profile-copy"><h1>${html(ownerName)}</h1>${profileHtml}</div>${viewerOwns ? `<div class="yt-profile-actions">${youtubeImportControl(lang)}</div>` : ''}</section>
    ${viewBar(pageNav, rangeNav, dates ? h.custom : filters.range, lang)}<section class="hs-intro"><div class="hs-heading"><h2>${t.historyTitle}</h2><span class="hs-private">${viewerOwns ? (lang === 'zh' ? '私人，不會公開' : 'Private, never public') : h.private}</span></div><p>${h.description}</p></section>
    <form class="hs-form" action="${html(path)}" method="get" role="search" aria-label="${h.apply}">
      <input type="hidden" name="range" value="${filters.range}"><input type="hidden" name="lang" value="${lang}">
      ${error && error !== 'dates' ? alert : ''}
      <label class="hs-search" for="history-q">${h.search}<input type="search" id="history-q" name="q" value="${html(filters.q)}" placeholder="${h.placeholder}"${invalid('q')}></label>
      <button type="submit">${lang === 'zh' ? '搜尋' : 'Search'}</button>
      ${jump}<details class="hs-dates"${(dates && !month) || error === 'dates' ? ' open' : ''}><summary>${lang === 'zh' ? '自訂日期範圍' : 'Choose exact dates'}</summary><div class="hs-range">
      <label for="history-from">${h.from}<input type="date" id="history-from" name="from" value="${html(filters.from)}"${invalid('dates')}></label>
      <label for="history-to">${h.to}<input type="date" id="history-to" name="to" value="${html(filters.to)}"${invalid('dates')}></label>
      </div>${error === 'dates' ? alert + (reversed ? `<a class="btn" href="${html(historyHref(path, { ...filters, from: filters.to, to: filters.from }, lang))}">${zh ? '對調這兩個日期' : 'Swap the two dates'}</a>` : '') : ''}</details><p class="hs-hint" id="history-hint">${h.hint}</p>
    </form>${neighbours ? `<div class="hs-jump">${neighbours}</div>` : ''}${error ? (filters.q || dates ? `<div class="hs-summary"><a class="hs-reset" href="${reset}">${h.reset}</a></div>` : '') : `<div class="hs-summary"><p>${html(month ? monthName(month) : scope)} · ${h.pageCount(result.entries.length)}</p>${filters.q || dates ? `<a class="hs-reset" href="${reset}">${h.reset}</a>` : ''}<button type="button" class="btn" data-merge hidden aria-pressed="false">${zh ? '合併重複影片' : 'Group repeats'}</button></div>`}
    ${error ? '' : rows || emptyState}
    <nav class="hs-pages" aria-label="${h.pagination}">${result.newerCursor ? `<a rel="prev" href="${href({ cursor: result.newerCursor, direction: 'newer' })}">← ${h.newer}</a>` : ''}${result.olderCursor ? `<a rel="next" href="${href({ cursor: result.olderCursor, direction: 'older' })}">${h.older} →</a>` : ''}${options.hasCursor || error === 'cursor' ? `<a href="${href()}">${h.first}</a>` : ''}</nav>
    ${error ? '' : `<script>(()=>{const button=document.querySelector('[data-merge]'),seen=new Map(),rows=[...document.querySelectorAll('.hs-rows>li')];
      for(const row of rows){const key=row.querySelector('a.hs-row')?.href;if(key)seen.set(key,[...(seen.get(key)??[]),row])}
      const repeats=[...seen.values()].filter(list=>list.length>1);if(!button||!repeats.length)return;button.hidden=false;
      button.addEventListener('click',()=>{const on=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(on));
        for(const [first,...rest] of repeats){for(const row of rest)row.hidden=on;first.querySelector('.hs-times')?.remove();if(on){const note=document.createElement('span');note.className='hs-times';note.textContent=${JSON.stringify(zh ? '本頁 {n} 次' : '{n} times on this page')}.replace('{n}',rest.length+1);first.querySelector('.hs-copy').append(note)}}
        for(const day of document.querySelectorAll('.hs-day'))day.hidden=!day.querySelector('.hs-rows>li:not([hidden])')})})()</script>`}
    ${result.entries.some(entry => entry.precision === 'day') ? `<p class="hs-precision">${h.precision}</p>` : ''}`;
  return shell(`${ownerName} · ${t.historyTitle}`, body, options.nav, '', lang, path);
}
