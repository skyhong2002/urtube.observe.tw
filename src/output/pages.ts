import { config } from '../config.js';
import { messages, type Lang, type Messages } from './i18n.js';

import { queryNavigationScript } from './query-navigation.js';
import { processingVisibilityScript, processingVisibilityStyles } from './processing-visibility.js';

export function html(value: unknown): string {
  return String(value ?? '').replace(/[<>&'"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;' }[char]!));
}

// Imported history keeps whatever URL the archive contained. Only web URLs
// may become links; anything else (javascript:, data:, relative tricks)
// renders as an inert row instead of an executable href.
export function hrefAttribute(url: unknown): string {
  try {
    const parsed = new URL(String(url ?? ''));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? ` href="${html(parsed.href)}"` : '';
  } catch {
    return '';
  }
}

export function hours(seconds: number | null, t?: Messages): string {
  if (t?.htmlLang === 'zh-Hant') return hoursText(seconds, t);
  if (seconds === null) return '—';
  // A minute of Shorts is not nothing: below 0.1h, say minutes.
  if (seconds > 0 && seconds < 180) return `${Math.max(1, Math.round(seconds / 60))}m`;
  return `${Math.round(seconds / 360) / 10}h`;
}

// Sentences spell the unit out; tables and charts keep the short form.
export function hoursText(seconds: number | null, t: Messages): string {
  if (seconds === null) return '—';
  const zh = t.htmlLang === 'zh-Hant';
  if (seconds > 0 && seconds < 180) { const minutes = Math.max(1, Math.round(seconds / 60)); return zh ? `${minutes} 分鐘` : `${minutes} min`; }
  const value = Math.round(seconds / 360) / 10;
  return zh ? `${value} 小時` : `${value} ${value === 1 ? 'hour' : 'hours'}`;
}

export function duration(seconds: number | null, lang: Lang = 'en'): string {
  const t = messages(lang);
  if (seconds === null) return t.unknownLength;
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? t.minutes(minutes) : t.hoursMinutes(Math.floor(minutes / 60), minutes % 60);
}

// Tiered relative time for watch cards: minutes/hours/days/weeks ago, then a
// plain calendar date (Taipei time) once it is more than a month old.
export function timeAgo(iso: string, lang: Lang = 'en', now = Date.now()): string {
  const t = messages(lang);
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 60) return t.agoMinutes(Math.max(1, minutes));
  const hoursAgo = Math.floor(minutes / 60);
  if (hoursAgo < 24) return t.agoHours(hoursAgo);
  const days = Math.floor(hoursAgo / 24);
  if (days < 7) return t.agoDays(days);
  if (days < 31) return t.agoWeeks(Math.floor(days / 7));
  const taipei = new Date(then + 8 * 3600_000);
  const nowTaipei = new Date(now + 8 * 3600_000);
  const sameYear = taipei.getUTCFullYear() === nowTaipei.getUTCFullYear();
  return sameYear
    ? t.monthDay(taipei.getUTCMonth() + 1, taipei.getUTCDate())
    : t.fullDate(taipei.getUTCFullYear(), taipei.getUTCMonth() + 1, taipei.getUTCDate());
}

// The screening room: a dark, cinematic surface where thumbnails glow and the
// data is the only loud thing. Chart ink is validated against #141412 (marks
// ≥3:1, text tokens ≥4.5:1; see the dataviz six checks).
const styles = `
  :root{color-scheme:dark;
    --bg:#0d0d0c;--surface:#141412;--raised:#1d1d1b;--line:#262624;--line-strong:#3a3a36;
    --ink:#f4f2ee;--ink-2:#b8b5ad;--muted:#8a877f;
    --accent:#d03b3b;--accent-text:#c6bcff;--data:#9b8df3;--data-hover:#b6abfa;--peer:#e6a35c;--peer-text:#f0b67f;--blue:#3987e5;--blue-text:#7fb2ef;--good:#0ca30c;
    --radius:14px;--shadow:0 1px 0 rgba(255,255,255,.03) inset,0 18px 40px -30px rgba(0,0,0,.9)}
  *{box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{background:var(--bg);background-image:radial-gradient(1100px 420px at 50% -180px,rgba(208,59,59,.09),transparent 70%);background-repeat:no-repeat;color:var(--ink);font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;min-height:100vh}
  /* Where system-ui resolves to a CJK font (some Linux and Android setups),
     English apostrophes render full-width; English pages try Latin UI fonts first. */
  html:lang(en) body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Noto Sans","Helvetica Neue",Arial,system-ui,sans-serif}
  a{color:var(--accent-text)}
  a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible,[tabindex]:focus-visible{border-radius:6px;outline:2px solid var(--accent-text);outline-offset:3px}
  /* Links in running text get a 24px tall hit area without changing line spacing. */
  .site-main :is(p,li,dd,td)>a:not([class]),.site-main :is(p,li)>strong>a:not([class]){padding-block:5px}
  /* One disclosure everywhere: the label, then a chevron that turns. */
  summary{align-items:center;cursor:pointer;display:flex;gap:10px;list-style:none;min-height:44px;padding-block:max(0px,calc((44px - 1lh) / 2))}
  summary::-webkit-details-marker{display:none}
  summary::after{border:solid currentColor;border-width:0 2px 2px 0;content:"";flex:none;height:7px;margin:-4px 3px 0 0;opacity:.75;transform:rotate(45deg);width:7px}
  details[open]>summary::after{margin-top:3px;transform:rotate(225deg)}
  /* A state is a label; what can be done about it is a menu next to it. */
  .menu{position:relative}.menu>summary{border:1px solid var(--line-strong);border-radius:50%;color:var(--ink-2);font-size:18px;font-weight:700;height:44px;justify-content:center;padding:0;width:44px}.menu>summary::after{display:none}.menu>summary:hover{color:var(--ink)}
  .menu>:not(summary){background:var(--raised);border:1px solid var(--line-strong);border-radius:12px;box-shadow:0 14px 34px #000a;padding:8px;position:absolute;right:0;top:50px;width:max-content;z-index:30}
  .skip-link{position:fixed;left:16px;top:12px;z-index:200;min-height:44px;padding:11px 16px;background:var(--ink);color:var(--bg);border-radius:6px;transform:translateY(-180%)}
  .skip-link:focus{transform:none}
  ::selection{background:rgba(208,59,59,.35)}
  h1,h2,h3,p{overflow-wrap:anywhere}
  .eyebrow{color:var(--muted);font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
  .muted{color:var(--ink-2)}
  .site-main[data-loading]{cursor:progress}
  .site-main[data-loading]::before{background:var(--accent);content:'';height:3px;left:0;position:fixed;right:0;top:0;z-index:100}
  [data-navigation-status]{position:fixed;right:12px;bottom:12px;background:var(--surface);border-radius:6px;color:var(--ink);font-size:13px;z-index:100}
  [data-navigation-status]:not(:empty){padding:8px 12px}
  code{background:var(--raised);border-radius:5px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:max(12px,.92em);padding:1px 5px}

  .site-header{align-items:center;display:flex;gap:24px;justify-content:space-between;padding:18px max(22px,calc((100% - 1180px)/2))}
  .site-brand{align-items:center;color:var(--ink);display:flex;flex:0 0 auto;gap:11px;min-height:44px;text-decoration:none}
  .site-brand svg{display:block;height:30px;width:30px}
  .site-brand strong{font-size:15px;letter-spacing:.01em}
  .site-brand small{color:var(--muted);display:block;font-size:13px;letter-spacing:.08em;text-transform:uppercase}
  .site-nav{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;max-width:100%}
  .site-nav a{align-items:center;border-radius:999px;color:var(--ink-2);display:inline-flex;flex:0 0 auto;font-size:14px;font-weight:600;justify-content:center;min-height:44px;min-width:44px;padding:7px 14px;text-decoration:none;white-space:nowrap}
  .site-nav a:hover{background:var(--raised);color:var(--ink)}
  .site-nav a[aria-current=page]{background:var(--ink);color:#111}
  .site-nav .nav-short,.nav-short{display:none}
  /* Signed-in phones move the four destinations to a thumb-reachable bar. */
  .site-tabs{display:none}
  .site-tabs a{align-items:center;color:var(--ink-2);display:flex;flex:1 1 0;min-width:0;flex-direction:column;font-size:13px;font-weight:600;gap:3px;justify-content:center;min-height:56px;min-width:44px;text-decoration:none}
  .site-tabs svg{display:block;fill:none;height:22px;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.7;width:22px}
  .site-tabs a[aria-current=page]{color:var(--ink)}
  .nav-count{background:#f5c95e;border-radius:99px;color:#191407;display:inline-block;font-size:13px;font-variant-numeric:tabular-nums;line-height:18px;margin-left:6px;min-width:18px;padding:0 5px;text-align:center}.site-tabs a{position:relative}.site-tabs .nav-count{left:calc(50% + 8px);margin:0;position:absolute;top:2px}.site-tabs a .sr-only{height:1px;width:1px}
  .site-tabs a span{border-radius:999px;display:grid;height:28px;place-items:center;width:52px}
  .site-tabs a[aria-current=page] span{background:var(--ink);color:#111}
  .site-main{margin:0 auto;max-width:1180px;padding:26px 22px 90px}
  .site-footer{border-top:1px solid var(--line);color:var(--muted);font-size:13px;margin:0 auto;max-width:1180px;padding:24px 22px 54px}
  .site-footer a{align-items:center;display:inline-flex;min-height:44px;min-width:44px;padding:0 4px;vertical-align:middle}

  .card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow)}
  .section{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);margin-top:18px;padding:22px 24px}
  .section-head{align-items:baseline;display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:space-between;margin-bottom:16px}
  .section-head h2{font-size:15px;letter-spacing:.01em;margin:0}
  .section-head span{color:var(--muted);font-size:13px}
  .section-head a{color:inherit}

  .viz-tip{background:#262623;border:1px solid var(--line-strong);border-radius:9px;box-shadow:0 10px 30px -10px rgba(0,0,0,.8);color:var(--ink-2);font-size:13px;left:0;line-height:1.5;padding:7px 10px;pointer-events:none;position:fixed;top:0;transform:translate(-50%,calc(-100% - 10px));visibility:hidden;white-space:nowrap;z-index:30}
  .viz-tip strong{color:var(--ink);display:block;font-size:14px}
  details.viz-table{color:var(--ink-2);font-size:13px;margin-top:12px}
  details.viz-table summary{color:var(--muted);cursor:pointer;font-size:13px}
  details.viz-table table{border-collapse:collapse;display:block;margin-top:8px;max-width:100%;overflow-x:auto}
  details.viz-table td,details.viz-table th{border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;padding:4px 14px 4px 0;text-align:left}

  .sr-only{clip-path:inset(50%);height:1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
  .yt-profile{align-items:flex-start;display:flex;gap:18px;margin:10px 0 18px;position:relative}
  .yt-avatar{background:var(--raised);border-radius:50%;display:block;flex:0 0 64px;height:64px;object-fit:cover;width:64px}
  .yt-profile:has(.profile-edit-button){padding-right:56px}.yt-profile .profile-edit-button{position:absolute;right:0;top:0}.yt-profile-copy{flex:1;min-width:0}
  .yt-profile .profile-details{align-items:center;display:flex;flex-wrap:wrap;gap:2px 14px;margin-top:2px}.yt-profile .profile-details p{margin:0}.yt-profile .profile-details p:nth-child(2){flex-basis:100%;order:3}.yt-profile .profile-action-row{margin:0}.yt-profile .profile-action-row:not(:has(.profile-social-buttons)){display:contents}.profile-details li{overflow-wrap:anywhere;max-width:100%}
  .yt-profile .profile-icon-button{background:none;border-color:transparent}.yt-profile .profile-social-buttons{gap:0}
  .yt-profile-actions{align-items:center;align-self:center;display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end}.yt-profile-actions:not(:has(>:not([hidden]))){display:none}
  /* Which page and which period, in one place on every personal page. */
  .yt-view-bar{align-items:center;background:var(--bg);border-bottom:1px solid var(--line);display:flex;flex-wrap:wrap;gap:0 24px;justify-content:space-between;margin-bottom:26px;padding-top:8px;position:sticky;top:0;z-index:40}.yt-period{display:none}.yt-view-bar .yt-range{margin:0 0 10px}
  .yt-page-nav{align-self:flex-end;display:flex;gap:4px}
  .yt-page-nav a{align-items:center;border-bottom:3px solid transparent;color:var(--ink-2);display:inline-flex;font-size:15px;font-weight:650;justify-content:center;min-height:48px;padding:6px 14px;text-decoration:none;white-space:nowrap}
  .yt-page-nav a:hover{color:var(--ink)}.yt-page-nav a[aria-current=page]{border-color:var(--accent);color:var(--ink)}
  .profile-action-row{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:16px 0}
  .profile-social-buttons{display:flex;flex-wrap:wrap;gap:10px;list-style:none;padding:0;margin:0}
  .profile-icon-button,.profile-edit-button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid var(--line-strong);background:var(--raised);color:var(--ink);text-decoration:none;transition:background .15s,border-color .15s}
  .profile-icon-button{width:44px;height:44px;border-radius:50%}.profile-edit-button{width:44px;height:44px;border-radius:50%;padding:0}
  .profile-icon-button:hover,.profile-edit-button:hover{border-color:var(--accent-text);background:var(--surface)}
  .site-nav a[href="/account/profile"]{border:1px solid var(--line-strong);background:var(--raised);color:var(--ink)}
  .site-nav a[href="/account/profile"][aria-current=page]{background:var(--ink);color:#111}

  .yt-profile-copy h1{font-size:clamp(24px,3vw,32px);letter-spacing:-.025em;line-height:1.15;margin:0}
  .yt-profile-meta{color:var(--muted);font-size:13px}.yt-profile-meta a{color:var(--ink-2);display:inline-flex;align-items:center;min-height:44px;padding:9px 16px;margin-top:8px;border:1px solid var(--line-strong);border-radius:999px;background:var(--raised);text-decoration:none;font-weight:600}
  h1 .h1-scope{color:var(--muted);font-size:.42em;font-style:normal;font-weight:600;letter-spacing:0;margin-left:8px;vertical-align:.22em;white-space:nowrap}
  /* Wrap rather than scroll sideways: on a phone every range stays in view. */
  .yt-range,.seg{background:var(--surface);border:1px solid var(--line);border-radius:12px;display:inline-flex;flex-wrap:wrap;gap:2px;margin-bottom:18px;padding:3px;max-width:100%}
  .yt-range a,.seg :is(a,button){align-items:center;background:none;border:0;border-radius:9px;color:var(--ink-2);cursor:pointer;display:inline-flex;flex:0 0 auto;font:inherit;font-size:14px;font-weight:600;justify-content:center;min-height:44px;min-width:44px;padding:7px 14px;text-decoration:none;white-space:nowrap}
  .yt-range a:hover,.seg :is(a,button):hover{background:var(--raised);color:var(--ink)}
  /* Selection is always light ink; red stays reserved for the main action. */
  .yt-range a[aria-current=page],.seg :is([aria-current=page],[aria-current=true],[aria-pressed=true]){background:var(--ink);color:#111}

  .visually-hidden{clip-path:inset(50%);height:1px;margin:-1px;overflow:hidden;position:absolute;white-space:nowrap;width:1px}
  .yt-profile.is-sub{align-items:center;gap:12px;margin:0 0 6px}.yt-profile.is-sub .yt-avatar{flex-basis:40px;height:40px;width:40px}.yt-profile.is-sub h1{font-size:20px;margin:0}.yt-profile.is-sub .profile-details{display:none}
  .btn[hidden],.btn-row[hidden]{display:none!important}
  .btn:disabled{background:var(--raised)!important;border-color:var(--line)!important;color:var(--ink-2)!important;cursor:not-allowed}
  .btn{align-items:center;background:var(--raised);border:1px solid var(--line-strong);border-radius:999px;color:var(--ink);cursor:pointer;display:inline-flex;font:inherit;font-size:14px;font-weight:700;gap:8px;justify-content:center;min-height:44px;padding:10px 20px;text-align:center;text-decoration:none}
  .btn:hover{border-color:var(--muted)}
  .btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}.btn-primary:hover{background:#b83232;border-color:#b83232}
  .btn-row{display:flex;flex-wrap:wrap;gap:10px}

  .msg{margin:9vh auto 8vh;max-width:560px}
  .msg h1{font-size:clamp(28px,4vw,38px);letter-spacing:-.03em;line-height:1.15;margin:8px 0 12px}
  .msg p{color:var(--ink-2);margin:0 0 12px}.msg .btn-row{margin-top:26px}
  .yt-stat strong{display:block;font-size:22px;font-weight:650;letter-spacing:-.02em}
  .yt-stat span{color:var(--muted);display:block;font-size:13px;font-weight:700;letter-spacing:.09em;margin-top:2px;text-transform:uppercase}

  @media(max-width:760px){.site-header{gap:8px;padding-block:6px}.site-nav{flex:1 1 auto;gap:2px}.site-main{padding-top:14px}.section{padding:16px}
    .has-tabs .site-nav a:not(.nav-lang){display:none}
    .site-tabs{background:#161614;border-top:1px solid var(--line-strong);bottom:0;display:flex;left:0;padding:2px max(8px,env(safe-area-inset-right)) env(safe-area-inset-bottom) max(8px,env(safe-area-inset-left));position:fixed;right:0;z-index:90}
    .has-tabs{scroll-padding-bottom:80px}.has-tabs body{padding-bottom:calc(60px + env(safe-area-inset-bottom))}.has-tabs [data-navigation-status]{bottom:calc(72px + env(safe-area-inset-bottom))}}
  @media(max-width:480px){.site-header{padding-inline:16px}.site-brand small{display:none}.site-nav a{font-size:14px;padding-inline:8px}.site-nav .nav-full,.nav-full{display:none}.site-nav .nav-short,.nav-short{display:inline}.site-main,.site-footer{padding-inline:16px}.site-main{padding-bottom:44px}.site-footer{padding-block:12px 24px}
    .yt-range{display:grid;grid-auto-columns:minmax(0,1fr);grid-auto-flow:column;width:100%}.yt-range a{padding-inline:4px}}
  @media(max-width:560px){.yt-profile{flex-wrap:wrap;gap:12px;margin:4px 0 8px}.yt-profile-copy{flex:1 1 calc(100% - 64px)}.yt-profile-actions{justify-content:flex-start;width:100%}.yt-avatar{flex-basis:52px;height:52px;width:52px}.yt-view-bar{flex-wrap:nowrap;gap:6px;margin:0 -16px 18px;padding:0 16px}.yt-view-bar:not(.has-period){flex-wrap:wrap}.yt-page-nav{flex:1 1 auto;gap:0}.yt-page-nav a{flex:1 1 0;font-size:14px;min-height:48px;padding-inline:4px}
    .yt-period:not([hidden]){align-items:center;background:var(--raised);border:1px solid var(--line-strong);border-radius:10px;color:var(--ink);cursor:pointer;display:inline-flex;flex:0 0 auto;font:inherit;font-size:14px;font-weight:650;gap:6px;min-height:44px;padding:0 10px}.yt-period::after{border:solid currentColor;border-width:0 2px 2px 0;content:"";height:6px;margin-top:-3px;transform:rotate(45deg);width:6px}
    .has-period .yt-range{display:none}.has-period.is-open .yt-range{background:var(--surface);border-color:var(--line-strong);box-shadow:0 14px 30px #000a;display:grid;left:16px;margin:0;position:absolute;right:16px;top:calc(100% + 6px);width:auto}
    /* Past Overview the reader knows whose archive this is. */
    .yt-profile.is-sub{align-items:center;flex-wrap:nowrap;gap:10px;margin:0 0 4px;padding-right:0}.yt-profile.is-sub .yt-avatar{flex-basis:32px;height:32px;width:32px}.yt-profile.is-sub h1{font-size:17px}.yt-profile.is-sub :is(.profile-details,.yt-friendship){display:none}.yt-profile.is-sub .yt-profile-actions{width:auto}}
  /* English tab names and the period button on the narrowest phones. */
  @media(max-width:374px){.yt-view-bar{gap:4px}.yt-page-nav a{font-size:14px;letter-spacing:-.01em;min-width:44px;padding-inline:1px}.yt-period:not([hidden]){gap:4px;padding:0 7px}}
  @media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}
`;

// One floating tooltip for every chart on the page: any element carrying
// data-tip (value) / data-tip-label shows it on hover, and on keyboard focus
// where the element is itself focusable. Tooltips enhance — every value they
// show is also in text or a table view, so individual bars and sectors are
// not tab stops: keyboard and screen-reader users read the table instead.
const tooltipScript = `(()=>{
  const tip=document.createElement('div');tip.className='viz-tip';tip.setAttribute('role','status');document.body.append(tip);
  let current=null;
  const show=(el)=>{current=el;
    tip.replaceChildren();
    const strong=document.createElement('strong');strong.textContent=el.dataset.tip||'';tip.append(strong);
    if(el.dataset.tipLabel)tip.append(document.createTextNode(el.dataset.tipLabel));
    const r=el.getBoundingClientRect();
    tip.style.visibility='visible';
    const w=tip.offsetWidth,x=Math.min(Math.max(r.left+r.width/2,w/2+8),innerWidth-w/2-8);
    tip.style.left=x+'px';tip.style.top=Math.max(r.top,44)+'px';};
  const hide=(el)=>{if(current===el){tip.style.visibility='hidden';current=null;}};
  for(const [enter,leave] of [['pointerover','pointerout'],['focusin','focusout']]){
    document.addEventListener(enter,event=>{const el=event.target.closest?.('[data-tip]');if(el)show(el)});
    document.addEventListener(leave,event=>{const el=event.target.closest?.('[data-tip]');if(el)hide(el)});
  }
  addEventListener('urtube:page-updated',()=>{if(current)hide(current)});
  addEventListener('scroll',()=>{if(current)hide(current)},{passive:true});
})();`;

export const brandMark = `<svg viewBox="0 0 128 128" aria-hidden="true"><rect width="128" height="128" rx="28" fill="#d03b3b"/><ellipse cx="64" cy="64" rx="46" ry="16" fill="none" stroke="#fcfcfb" stroke-width="6" transform="rotate(-24 64 64)"/><path d="M52 40 L90 64 L52 88 Z" fill="#c23535" stroke="#c23535" stroke-width="14" stroke-linejoin="round"/><path d="M52 40 L90 64 L52 88 Z" fill="#fcfcfb" stroke="#fcfcfb" stroke-width="4" stroke-linejoin="round"/></svg>`;

export interface ShellNavItem {
  // Trusted markup placed after the label.
  mark?: string;
  label: string;
  href: string;
  active?: boolean;
  // Accessible name when the visible label needs more context.
  ariaLabel?: string;
  // Visible label on phones when the full label would not fit. Only used
  // together with ariaLabel, so the accessible name stays complete.
  shortLabel?: string;
  // The language switch: always the last item, so keyboard order matches its
  // position (end of the menu row) at every width.
  language?: boolean;
}

// Range names repeat "Last … days" five times; phones show only the part that
// differs, and the full name stays in the accessible label.
const SHORT_RANGES: Record<Lang, Record<string, string>> = {
  en: { '7d': '7 days', '28d': '28 days', '90d': '90 days', '365d': '1 year', all: 'All' },
  zh: { '7d': '7 天', '28d': '28 天', '90d': '90 天', '365d': '1 年', all: '全部' },
};
export function rangeLabel(range: string, lang: Lang): string {
  const full = messages(lang).ranges[range] ?? range;
  return `<span class="nav-full">${html(full)}</span><span class="nav-short">${html(SHORT_RANGES[lang][range] ?? full)}</span>`;
}

// A whole-page message with a way forward: not found, interrupted sign-in,
// an expired action. Never pass a raw error here.
export function messagePage(input: { eyebrow?: string; title: string; paragraphs: string[]; actions: { label: string; href: string; primary?: boolean }[] }): string {
  return `<section class="msg">${input.eyebrow ? `<div class="eyebrow">${html(input.eyebrow)}</div>` : ''}<h1>${html(input.title)}</h1>${input.paragraphs.map(text => `<p>${html(text)}</p>`).join('')}
    <div class="btn-row">${input.actions.map(action => `<a class="btn${action.primary ? ' btn-primary' : ''}" href="${html(action.href)}">${html(action.label)}</a>`).join('')}</div></section>`;
}

const tabIcons: Record<string, string> = {
  dashboard: '<path d="M4 20V11M10 20V4M16 20v-6M21 20H3"/>',
  channels: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10.5 9.5 4 2.5-4 2.5z"/>',
  matches: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.4a3.5 3.5 0 0 1 0 6.2M18 14.4a6.5 6.5 0 0 1 3.5 5.6"/>',
  account: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
};
function bottomTabs(nav: ShellNavItem[], label: string): string {
  const icon = (href: string) => tabIcons[href === '/account' ? 'account' : href === '/matches' ? 'matches' : href === '/channel/' ? 'channels' : 'dashboard'];
  return `<nav class="site-tabs" aria-label="${html(label)}">${nav.filter(item => !item.language).map(item =>
    `<a href="${html(item.href)}"${item.active ? ' aria-current="page"' : ''}${item.ariaLabel ? ` aria-label="${html(item.ariaLabel)}"` : ''}><span aria-hidden="true"><svg viewBox="0 0 24 24">${icon(item.href)}</svg></span>${html(item.label)}${item.mark ?? ''}</a>`).join('')}</nav>`;
}

// Page tabs and period in one sticky row. Phones fold the five periods behind
// a button that names the current one; without scripts they stay in view.
export function viewBar(pageNav: string, rangeNav: string, range: string, lang: Lang): string {
  if (!rangeNav) return `<div class="yt-view-bar">${pageNav}</div>`;
  const label = SHORT_RANGES[lang][range] ?? messages(lang).ranges[range] ?? range;
  return `<div class="yt-view-bar">${pageNav}<button type="button" class="yt-period" aria-expanded="false" hidden><span class="sr-only">${lang === 'zh' ? '觀看期間：' : 'Period: '}</span>${html(label)}</button>${rangeNav}</div><script>(()=>{
    const bar=document.currentScript.previousElementSibling,button=bar.querySelector('.yt-period');
    const set=open=>{bar.classList.toggle('is-open',open);button.setAttribute('aria-expanded',String(open))};
    button.hidden=false;bar.classList.add('has-period');
    button.addEventListener('click',()=>{const open=!bar.classList.contains('is-open');set(open);if(open)bar.querySelector('.yt-range [aria-current]')?.focus()});
    bar.addEventListener('keydown',event=>{if(event.key==='Escape'&&bar.classList.contains('is-open')){set(false);button.focus()}});
  })();</script>`;
}

export type PrimaryNavActive = 'signup' | 'example' | 'dashboard' | 'channels' | 'matches' | 'account';

export interface PrimaryNavOptions {
  active?: PrimaryNavActive;
  dashboardHref?: string;
  exampleHref?: string;
  languageHref?: string;
}

// One navigation contract for the whole site. Supplying dashboardHref means
// the viewer is signed in; anonymous viewers get the combined account entry
// and a safe public example instead. The brand already links home, so the
// menu does not spend scarce mobile space on a duplicate Home item.
// Replaced with the number of waiting friend requests just before the page is
// sent (src/index.ts), so page templates need not know the viewer's inbox.
export const NAV_REQUESTS = '<!--requests-->';
export function withRequestCount(page: string, count: number): string {
  const lang = /<html lang="zh/.test(page) ? 'zh' : 'en';
  return page.replaceAll(NAV_REQUESTS, count > 0 ? `<b class="nav-count" aria-hidden="true">${count}</b><span class="sr-only">${lang === 'zh' ? `，${count} 個好友邀請` : `, ${count} friend ${count === 1 ? 'request' : 'requests'}`}</span>` : '');
}

export function primaryNav(lang: Lang, options: PrimaryNavOptions = {}): ShellNavItem[] {
  const t = messages(lang);
  const language = {
    label: t.langToggle,
    href: options.languageHref ?? `?lang=${lang === 'zh' ? 'en' : 'zh'}`,
    language: true,
  };
  if (options.dashboardHref) {
    return [
      { label: t.navDashboard, shortLabel: t.navDashboardShort, ariaLabel: t.navDashboardAria, href: options.dashboardHref, active: options.active === 'dashboard' },
      { label: t.channelDirectory, href: '/channel/', active: options.active === 'channels' },
      { label: t.navMatches, href: '/matches', active: options.active === 'matches', mark: NAV_REQUESTS },
      { label: t.navAccount, href: '/account', active: options.active === 'account' },
      language,
    ];
  }
  return [
    { label: t.navSignup, shortLabel: t.navSignupShort, ariaLabel: t.navSignup, href: '/signup', active: options.active === 'signup' },
    { label: t.navExample, shortLabel: t.navExampleShort, href: options.exampleHref ?? '/', active: options.active === 'example', ariaLabel: t.navExampleAria },
    language,
  ];
}

export function shell(rawTitle: string, body: string, nav: ShellNavItem[] = [], extraStyles = '', lang: Lang = 'en', canonicalPath = ''): string {
  // An empty title means brand-only (the landing page).
  const title = rawTitle ? `${rawTitle} · urtube` : 'urtube';
  const t = messages(lang);
  const signedIn = nav.some(item => item.href === '/account');
  const processingAccount = signedIn
    ? nav.find(item => item.label === t.navDashboard)?.href.split('?')[0] ?? '' : '';
  // Every item stays visible: the menu wraps instead of scrolling, and long
  // labels swap to a short visible form on phones (full name in aria-label).
  const links = nav.map((item) => {
    const label = item.shortLabel && item.ariaLabel && item.shortLabel !== item.label
      ? `<span class="nav-full">${html(item.label)}</span><span class="nav-short">${html(item.shortLabel)}</span>`
      : html(item.label) + (item.mark ?? '');
    return `<a href="${html(item.href)}"${item.language ? ' class="nav-lang"' : ''}${item.active ? ' aria-current="page"' : ''}${item.ariaLabel ? ` aria-label="${html(item.ariaLabel)}"` : ''}>${label}</a>`;
  }).join('');
  // Query-free canonical (?range/?sort/?lang/?key variants all collapse onto
  // the bare path). Error pages pass nothing and get no canonical.
  const canonical = canonicalPath
    ? `<link rel="canonical" href="${html(config.publicBaseUrl + canonicalPath)}">\n  ` : '';
  const ogUrl = canonicalPath
    ? `<meta property="og:url" content="${html(config.publicBaseUrl + canonicalPath)}">` : '';
  return `<!doctype html><html lang="${t.htmlLang}" data-processing-account="${html(processingAccount)}"${signedIn ? ' class="has-tabs"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="description" content="${t.description}">
  ${canonical}<meta property="og:type" content="website"><meta property="og:title" content="${html(title)}"><meta property="og:description" content="${t.description}">${ogUrl}
  <meta property="og:image" content="${html(config.publicBaseUrl)}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${t.landingDocTitle}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#0d0d0c"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <title>${html(title)}</title><style>${styles}${extraStyles}${processingVisibilityStyles}</style><script>${processingVisibilityScript}</script><script>${queryNavigationScript}</script></head><body>
  <a class="skip-link" href="#main-content">${lang === 'zh' ? '跳到主要內容' : 'Skip to main content'}</a>
  <header class="site-header"><a class="site-brand" href="/">${brandMark}<span><strong>urtube</strong><small>${t.tagline}</small></span></a><nav class="site-nav" aria-label="${html(t.navLabel)}">${links}</nav></header>
  <main class="site-main" id="main-content" tabindex="-1">${body}</main>
  <div data-navigation-status role="status" aria-live="polite"></div>
  <footer class="site-footer">${t.footer()} · <a href="/privacy" style="color:inherit">${t.privacyLink}</a></footer>
  ${signedIn ? bottomTabs(nav, t.navLabel) : ''}
  <script>${tooltipScript}</script>
  </body></html>`;
}
