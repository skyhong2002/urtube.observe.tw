import type { CrystalComparison, CrystalShift, YoutubeCrystal, YoutubeCrystalShiftSection } from '../youtube/crystal.js';
import { matchingSimilarityBand } from '../youtube/matching.js';
import { messages, type Lang, type Messages } from './i18n.js';
import { PERSONAL_TOPICS } from '../youtube/personal-taxonomy.js';
import { topicName } from './matches.js';
import { html, primaryNav, shell, type ShellNavItem } from './pages.js';

// Shifts are polarity, so they wear the diverging pair: violet up, amber
// down (never good/bad status colors — more attention isn't "good").
const crystalStyles = `
  .cx-json{display:inline-block;line-height:24px}
  .cx-shifts{display:grid;gap:0 32px;grid-template-columns:minmax(0,1fr)}
  .cx-shift{align-items:center;background:var(--raised);border:1px solid var(--line);border-radius:11px;display:flex;gap:12px;padding:10px 12px}
  .cx-shift-delta{font-size:13px;font-variant-numeric:tabular-nums;font-weight:700;flex:0 0 auto;min-width:74px}
  .cx-up{color:var(--accent-text)}.cx-down{color:var(--peer-text)}
  .cx-shift-copy{min-width:0}
  .cx-shift-copy strong{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .cx-shift-copy span{color:var(--ink-2);font-size:13px}.cx-shift-copy b{color:var(--ink);font-weight:650}
  .cx-sim{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:22px}
  .cx-sim div{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:18px 20px}
  .cx-sim strong{display:block;font-size:34px;font-weight:750;letter-spacing:-.03em}
  .cx-sim strong small{color:var(--muted);font-size:13px;font-weight:600;letter-spacing:0;margin-left:10px}.cx-intro h1 a{color:var(--ink);text-decoration-color:var(--line-strong);text-underline-offset:8px}.cx-intro .btn-row{margin-top:18px}.cx-legend{display:flex;gap:18px;padding:10px 2px}.cx-legend span{align-items:center;display:flex;font-size:13px;font-weight:650;gap:8px}.cx-legend span::before{background:var(--data);border-radius:3px;content:"";height:12px;width:12px}.cx-legend span+span::before{background:var(--peer)}
  .cx-row.cx-both{gap:4px 12px;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr)}.cx-side{align-items:center;display:grid;gap:8px;grid-template-columns:minmax(0,1fr) 46px}.cx-side i{background:var(--data);border-radius:4px;display:block;height:12px;min-width:2px}.cx-side-b i{background:var(--peer)}.cx-side em{color:var(--ink-2)}
  .cx-sim span{color:var(--muted);font-size:12px;font-weight:700;letter-spacing:.09em;text-transform:uppercase}
  .cx-columns{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
  .cx-none{margin-top:18px}.cx-more>summary{color:var(--ink-2);font-size:14px}
  .cx-columns>div{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);padding:20px 22px}
  .cx-list{border-top:1px solid var(--line)}
  .cx-row{align-items:center;border-bottom:1px solid var(--line);display:grid;font-size:13px;gap:10px;grid-template-columns:minmax(0,1fr) auto;padding:8px 2px}
  .cx-row em{color:var(--muted);font-size:12px;font-style:normal;font-variant-numeric:tabular-nums}
  .cx-tag{border:1px solid var(--line-strong);border-radius:999px;color:var(--muted);font-size:12px;letter-spacing:.06em;padding:1px 7px;text-transform:uppercase}
  .cx-intro{margin:14px 0 24px}
  .cx-intro h1{font-size:clamp(28px,4vw,40px);letter-spacing:-.03em;line-height:1.08;margin:7px 0 10px}
  .cx-intro p{color:var(--ink-2);margin:0;max-width:640px}
  .cx-ready{background:var(--raised);border:1px solid var(--line);border-radius:var(--radius);color:var(--ink-2);margin:0 0 22px;padding:14px 16px}
  @media(min-width:900px){.cx-shifts{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

function sharePct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function shiftRow(shift: CrystalShift, t: Messages): string {
  const topic = shift.kind === 'topic' ? PERSONAL_TOPICS.find((candidate) => candidate.slug === shift.key) : undefined;
  const name = topic ? t.htmlLang === 'zh-Hant' ? topic.nameZh : topic.name : shift.name;
  const arrow = shift.delta > 0 ? '▲' : '▼';
  const label = shift.status === 'new'
    ? t.shiftNew
    : shift.status === 'gone'
      ? t.shiftGone
      : shift.kind === 'topic' ? t.shiftTopic : t.shiftChannel;
  return `<div class="cx-shift"><span class="cx-shift-delta ${shift.delta > 0 ? 'cx-up' : 'cx-down'}"><span aria-hidden="true">${arrow}</span> ${t.htmlLang === 'zh-Hant' ? shift.delta > 0 ? '變多' : '變少' : shift.delta > 0 ? 'More' : 'Less'}</span>
    <div class="cx-shift-copy"><strong>${html(name)}</strong><span>${html(label)} · ${t.htmlLang === 'zh-Hant' ? '觀看時間占比' : 'share of time'} ${sharePct(shift.priorShare)} → <b>${sharePct(shift.recentShare)}</b></span></div></div>`;
}

// The "what changed" section injected into a dashboard: recent window vs the
// one before it. This is the single-user difference question the crystal
// design starts from.
export function shiftsSection(crystal: YoutubeCrystalShiftSection & Pick<YoutubeCrystal, 'handle'>, lang: Lang = 'en'): string {
  const t = messages(lang);
  if (!crystal.shifts.length && crystal.volumeChange === null) return '';
  const volume = crystal.volumeChange === null
    ? ''
    : t.changedVolume(`${crystal.volumeChange >= 0 ? '+' : ''}${Math.round(crystal.volumeChange * 100)}%`, crystal.windowDays);
  const zh = lang === 'zh';
  // Largest first, so the list opens with the change the highlight names.
  const all = [...crystal.shifts].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 12).map((shift) => shiftRow(shift, t));
  const rows = `<div class="cx-shifts">${all.slice(0, 6).join('')}</div>${all.length > 6 ? `<details class="cx-more"><summary>${zh ? `再看 ${all.length - 6} 項變化` : `${all.length - 6} more changes`}</summary><div class="cx-shifts">${all.slice(6).join('')}</div></details>` : ''}`;
  return `<style>${crystalStyles}</style>
    <section class="section"><div class="section-head"><h2>${t.whatChanged}</h2>
    <span>${t.changedSub(crystal.windowDays)}${volume} · <a class="cx-json" href="/u/${html(crystal.handle)}/crystal.json">${zh ? '下載資料' : 'Download data'}</a></span></div>
    ${all.length ? rows : `<p class="muted">${t.noShifts}</p>`}</section>`;
}

export function comparePage(
  comparison: CrystalComparison,
  requesterPath: string,
  lang: Lang = 'en',
  nav: ShellNavItem[] = primaryNav(lang, { exampleHref: requesterPath }),
  signedIn = false,
): string {
  const t = messages(lang);
  const zh = lang === 'zh';
  const pair = `<div class="cx-legend"><span>${html(comparison.a.displayName)}</span><span>${html(comparison.b.displayName)}</span></div>`;
  const list = (
    title: string,
    rows: Array<{ name: string; aShare?: number; bShare?: number; share?: number; kind?: string }>,
    render: (row: any) => string,
  ) => {
    if (!rows.length) return '';
    return `<div><div class="section-head"><h2>${html(title)}</h2></div><div class="cx-list">${render === sharedRow ? pair : ''}${rows.map(render).join('')}</div></div>`;
  };
  // Both people on one scale, as on the members' comparison page.
  const top = Math.max(0.0001, ...[...comparison.sharedChannels, ...comparison.sharedTopics].flatMap((row) => [row.aShare, row.bShare]));
  const bar = (side: 'a' | 'b', share: number) => `<span class="cx-side cx-side-${side}"><i style="width:${(share / top * 100).toFixed(1)}%"></i><em>${sharePct(share)}</em></span>`;
  const sharedRow = (row: { name: string; aShare: number; bShare: number }) =>
    `<div class="cx-row cx-both"><span>${html(topicName(row.name, lang))}</span>${bar('a', row.aShare)}${bar('b', row.bShare)}</div>`;
  const onlyRow = (row: { name: string; kind: string; share: number }) =>
    `<div class="cx-row"><span>${html(topicName(row.name, lang))} <span class="cx-tag">${html(row.kind === 'topic' ? t.shiftTopic : t.shiftChannel)}</span></span><em>${sharePct(row.share)}</em></div>`;
  const provisional = comparison.matchingReady.a && comparison.matchingReady.b ? '' : `<small>${t.provisional}</small>`;
  const strength = (score: number) => html(t.matchStrength(matchingSimilarityBand(score))) + provisional;
  const topicSimilarity = comparison.topicSimilarity === null
    ? `<strong>—</strong><span>${t.topicSimilarityFallback}</span>`
    : `<strong>${strength(comparison.topicSimilarity)}</strong><span>${t.topicSimilarity}</span>`;
  const notReady = [
    comparison.matchingReady.a ? '' : comparison.a.displayName,
    comparison.matchingReady.b ? '' : comparison.b.displayName,
  ].filter(Boolean).join(zh ? '、' : ' & ');
  const readiness = notReady
    ? `<div class="cx-ready">${html(t.matchingNeedsMoreData(notReady))}</div>`
    : '';
  const columns = `<div class="cx-columns">
      ${list(t.sharedChannels, comparison.sharedChannels, sharedRow)}
      ${list(t.sharedTopics, comparison.sharedTopics.filter((row) => row.aShare >= 0.0005 || row.bShare >= 0.0005), sharedRow)}
      ${list(t.onlyList(comparison.a.displayName), comparison.onlyA, onlyRow)}
      ${list(t.onlyList(comparison.b.displayName), comparison.onlyB, onlyRow)}
    </div>${comparison.onlyA.length || comparison.onlyB.length ? '' : `<p class="muted cx-none">${zh ? '近期常看的內容，兩人都看過。' : 'Neither has a recent favorite the other has not watched.'}</p>`}`;
  const body = `<style>${crystalStyles}</style>
    <section class="cx-intro">
    <h1><a href="/${html(comparison.a.handle)}">${html(comparison.a.displayName)}</a> × <a href="/${html(comparison.b.handle)}">${html(comparison.b.displayName)}</a><em class="h1-scope">${t.crystalCompare}</em></h1>
    <p>${t.comparePara}</p>
    <div class="btn-row">${signedIn ? `<a class="btn btn-primary" href="/matches">${zh ? '看我和其他成員的合拍度' : 'See my own matches'}</a>` : `<a class="btn btn-primary" href="/signup">${zh ? '看看你和他們有多合拍' : 'See how you match with them'}</a>`}</div></section>
    ${readiness}
    <div class="cx-sim">
      <div><strong>${strength(comparison.channelSimilarity)}</strong><span>${t.channelSimilarity}</span></div>
      <div>${topicSimilarity}</div>
    </div>
    ${columns}`;
  return shell(
    `${comparison.a.displayName} × ${comparison.b.displayName} · ${t.crystalCompare}`,
    body,
    nav,
    '',
    lang,
    '/compare',
  );
}
