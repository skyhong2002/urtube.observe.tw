import type { GuidedOnboardingState, GuidedScanStatus } from '../onboarding-flow.js';
import { scanAbandoned } from '../onboarding-flow.js';
import { DEFAULT_HANDLE, type User } from '../users.js';
import type { YoutubeImportResult } from '../youtube/types.js';
import type { YoutubeProcessingStatus } from '../youtube/processing.js';
import { messages, type Lang , WEB_STORE_URL } from './i18n.js';
import { html, primaryNav, shell } from './pages.js';
import { processingVisibilitySetting } from './processing-visibility.js';
import { v3ProcessingNotice, v3ProcessingStyles } from './v3-processing.js';
import type { V3ProcessingStatus } from '../youtube/v3-processing.js';
import { collectionBrief, collectionNotice, collectionStyles, discoveryExample, publicContents, sharingPreview, sharingPreviewScript, sharingPreviewStyles } from './sharing-preview.js';
import { config } from '../config.js';
import { archiveLimitLabel } from '../takeout-upload.js';
import { preferenceFeedbackScript, uploadFeedbackScript } from './form-feedback.js';

function publicContribution(lang: Lang): string {
  return lang === 'zh'
    ? '首頁會列出你的顯示名稱、帳號與頭像，未登入也看得到。觀看紀錄會計入總計與頻道排行。首頁也會概略顯示近 7 天匯入新觀看紀錄的公開成員比例。'
    : 'The home page shows your display name, handle and avatar even to signed-out visitors. Viewing contributes to totals and channel rankings. The home page also shows the approximate share of public members who imported new watch records in the last 7 days.';
}

export const formStyles = `
  .ob-intro{margin:14px auto 26px;max-width:560px}.ob-card{overflow-wrap:anywhere}.ob-form{min-width:0;grid-template-columns:minmax(0,1fr)}
  .ob-card .ob-error{color:#f5c95e}.ob-form [aria-invalid=true]{border-color:#f5c95e!important}
  .ob-form :is(input,textarea){min-width:0}.ob-form label:has(input[type=checkbox]){min-height:44px;align-content:center;cursor:pointer}
  .ob-card a:not(.btn),.go-card a:not(.btn),.st-page a:not(.btn),.ob-intro a{color:var(--ink)}
  .ob-profile{align-items:center;display:flex;gap:16px}.ob-profile .ob-avatar{border-radius:50%;flex:0 0 64px;height:64px;object-fit:cover;width:64px}.ob-profile h1{margin-top:3px}
  .ob-intro h1{font-size:clamp(28px,4vw,40px);letter-spacing:-.03em;line-height:1.08;margin:7px 0 10px}
  .ob-intro p{color:var(--ink-2);margin:0;max-width:640px}
  .ob-card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);margin:0 auto;max-width:560px;padding:28px}
  .ob-card h2{font-size:16px;margin:0 0 6px}
  .ob-card h2:not(:first-child){margin-top:34px}
  .ob-card details:not(:first-child){margin-top:26px}
  .ob-card p{color:var(--ink-2);font-size:14px;margin:0 0 16px}
  .ob-form{display:grid;gap:10px}
  .ob-form label{color:var(--ink-2);font-size:13px;font-weight:700;margin-top:6px}
  .ob-form input[type=text],.ob-form input[type=password],.ob-form select,.ob-form textarea{background:var(--raised);border:1px solid var(--line-strong);border-radius:8px;color:var(--ink);font:inherit;padding:11px 12px;width:100%}
  .ob-form textarea{min-height:82px;resize:vertical}
  .ob-drop{position:relative}.ob-drop>span{display:none}.ob-drop.is-drawn>span{align-items:center;background:var(--raised);border:1px dashed var(--muted);border-radius:10px;color:var(--ink-2);display:flex;flex-wrap:wrap;font-size:14px;gap:8px 14px;min-height:92px;padding:16px;overflow-wrap:anywhere}.ob-drop b{background:var(--ink);border-radius:999px;color:#111;padding:10px 18px}.ob-drop.is-drawn input[type=file]{cursor:pointer;height:100%;inset:0;margin:0;opacity:0;position:absolute;width:100%;z-index:1}.ob-drop:hover>span{border-color:var(--ink-2)}.ob-drop:focus-within>span{outline:2px solid var(--accent-text);outline-offset:3px}
  .ob-form input[type=file]{background:var(--raised);border:1px dashed var(--line-strong);border-radius:8px;color:var(--ink-2);font:inherit;font-size:14px;padding:14px 12px;width:100%}
  .ob-form input:focus{border-color:var(--ink);outline:2px solid var(--ink)}
  .ob-check{align-items:center;color:var(--ink-2);display:flex;font-size:14px;gap:8px;margin-top:6px;min-height:44px}
  .ob-check input,.ob-switch input{accent-color:var(--ink);width:18px;height:18px;flex-shrink:0}
  .ob-form button{min-height:44px}.ob-form button:disabled{cursor:not-allowed;color:var(--ink-2)}
  .ob-error{background:rgba(250,178,25,.08);border:1px solid rgba(250,178,25,.4);border-radius:10px;color:#f5c95e;font-size:14px;margin-bottom:14px;padding:10px 12px}
  .ob-token{background:var(--raised);border:1px solid var(--line);border-radius:8px;display:block;font-family:ui-monospace,monospace;font-size:13px;margin:6px 0 14px;overflow-wrap:anywhere;padding:10px 12px;user-select:all}
  .ob-warn{background:rgba(250,178,25,.1);border:1px solid rgba(250,178,25,.35);border-radius:10px;color:#f5c95e;font-size:14px;margin:14px 0;padding:10px 12px}
  .ob-steps{color:var(--ink-2);font-size:14px;line-height:1.7;padding-left:20px}
  .ob-steps strong{color:var(--ink)}
  .ob-google{align-items:center;background:var(--raised);border:1px solid var(--line-strong);border-radius:999px;color:var(--ink);display:inline-flex;font-size:14px;font-weight:700;gap:10px;padding:11px 20px;text-decoration:none}
  .ob-google:hover{border-color:var(--muted)}
  .ob-advanced{border-top:1px solid var(--line);padding-top:22px}
  .ob-success{background:rgba(94,182,125,.1);border:1px solid rgba(94,182,125,.35);border-radius:10px;color:#7ecf9d;font-size:14px;margin-bottom:14px;padding:10px 12px}.ob-help{color:var(--muted)!important;font-size:13px!important;margin:0!important}
  .ob-switches{display:grid;gap:8px;margin:4px 0 10px}.ob-switch{align-items:flex-start;background:var(--raised);border:1px solid var(--line);border-radius:10px;cursor:pointer;display:flex;gap:12px;padding:11px 12px}.ob-switch input{flex:0 0 auto;height:18px;margin:2px 0 0;width:18px}.ob-switch strong{color:var(--ink);display:block;font-size:14px}.ob-switch small{color:var(--ink-2);display:block;font-size:13px;line-height:1.5;margin-top:2px}
`;

function signupNav(lang: Lang) {
  return primaryNav(lang, {
    active: 'signup',
    exampleHref: `/${DEFAULT_HANDLE}`,
    languageHref: `/signup?lang=${lang === 'zh' ? 'en' : 'zh'}`,
  });
}

const googleButton = (label: string) => `
  <a class="ob-google btn" href="/auth/google"><svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg><span>${label}</span></a>`;

// Step 1: a verified Google identity is the only way in.
// Keep the store connection path prominent; manual installation remains available as advanced help.
function extensionInstallInstructions(lang: Lang): string {
  const t = messages(lang);
  const zh = lang === 'zh';
  return `<ol class="ob-steps"><li>${t.onboardingInstallSteps[0]}</li><li>${zh ? '安裝好後回到這一頁' : 'Return to this page once it is installed'}</li><li>${zh ? '按「連接擴充功能」，第一次同步就會開始' : 'Choose Connect extension, and the first sync starts'}</li></ol><details><summary>${lang === 'zh' ? '手動安裝說明' : 'Manual installation'}</summary><p>${t.onboardingInstallSteps[1]}</p></details>`;
}

const signupStartStyles = `
  .ob-start{margin:0 auto;max-width:760px}.ob-start .ob-intro{margin:6px 0 20px}
  .ob-start .ob-card{max-width:none}.ob-start .ob-google{min-height:52px;font-size:16px;background:var(--ink);color:var(--bg);width:100%}.ob-start .ob-google:hover{background:white}
  .ob-start .ob-card p.ob-google-note{font-size:14px;margin:14px 0 0}
  .ob-start .ob-card .ob-prep-summary{border-top:1px solid var(--line-strong);margin:18px 0 0;padding-top:16px}.ob-start .ob-card .ob-prep-summary p{color:var(--ink-2);font-size:14px;line-height:1.6;margin:0}.ob-start .ob-card .ob-prep-summary p.ob-prep-links{display:flex;flex-wrap:wrap;gap:0 18px}.ob-prep-links a{align-items:center;display:inline-flex;font-size:14px;font-weight:600;min-height:44px}.ob-inline-link{font-weight:600;padding-block:5px}
  .ob-prep{margin-top:28px;scroll-margin-top:16px}.ob-prep h2{font-size:20px;letter-spacing:-.01em;margin:0 0 4px}.ob-prep>p{color:var(--ink-2);font-size:14px;margin:0 0 14px}
  .ob-methods{display:grid;gap:12px;grid-template-columns:1fr 1fr}
  .ob-method{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px 18px}.ob-method h3{font-size:16px;margin:0}
  .ob-method-tag{color:#88d5b4;display:block;font-size:14px;font-weight:600;margin-top:2px}
  .ob-method ul,.ob-checklist{color:var(--ink-2);font-size:14px;line-height:1.6;margin:10px 0 0;padding-left:18px}.ob-method li+li,.ob-checklist li+li{margin-top:6px}
  .ob-checklist{list-style:none;margin-top:16px;padding:0}.ob-checklist li{display:flex;gap:10px}.ob-checklist li::before{color:#7ecf9d;content:"✓";flex:0 0 auto;font-weight:700}
  .ob-checklist strong{color:var(--ink)}.ob-prep p.ob-phone{color:var(--ink-2);font-size:14px;line-height:1.6;margin:14px 0 0}.ob-phone strong{color:var(--ink)}
  .ob-privacy-link{align-items:center;display:inline-flex;font-size:14px;margin-top:10px;min-height:44px}
  .ob-google svg{flex:0 0 auto}
  /* Phones: one centred line where it fits; a balanced, centred second line
     beside the logo where it does not. */
  @media(max-width:640px){.ob-methods{grid-template-columns:1fr}.ob-start .ob-card{padding:20px}.ob-start .ob-google{justify-content:center;padding-inline:14px;text-align:center;text-wrap:balance;width:100%}}
  @media(max-width:400px){.ob-start .ob-card{padding:16px}.ob-start .ob-google{font-size:14px;gap:8px}}
`;

// Keep import requirements near the sign-in action.
function signupPrepSummary(lang: Lang): string {
  const t = messages(lang);
  const takeout = `<a class="ob-inline-link" href="https://takeout.google.com/" target="_blank" rel="noopener noreferrer" aria-label="${t.takeoutLinkAria}">${t.takeoutLink}</a>`;
  return `<div class="ob-prep-summary"><p>${t.importPrepSummary(takeout)}</p><p class="ob-prep-links"><a href="#import-methods">${lang === 'zh' ? '看兩種方式的準備 ↓' : 'What each method needs ↓'}</a></p></div>`;
}

// Files up to this size are posted in the form itself; larger ones are sent
// in chunks first (src/takeout-upload.ts), because Cloudflare refuses request
// bodies over 100 MB.
const DIRECT_UPLOAD_BYTES = 90 * 1024 * 1024;

// Preparation notes describe the existing flow; they do not change OAuth or
// the defaults it creates (private account, discovery off).
function signupPreparation(lang: Lang): string {
  const zh = lang === 'zh';
  const limit = archiveLimitLabel(config.takeout.maxArchiveBytes);
  const methods: Array<[string, string, string[]]> = zh ? [
    ['Chrome 擴充功能', '建議 · 會持續同步', ['需要桌機版 Chrome，並登入要分析的 YouTube 帳號。', '需開啟 YouTube 觀看紀錄。', '第一次掃描時，請保持 YouTube 紀錄分頁開啟直到完成。']],
    ['Google Takeout', '一次匯入 · 補齊舊紀錄', ['在 Google Takeout 只選 YouTube 紀錄，格式選 HTML、壓縮檔選 ZIP。', `Google 準備檔案可能需要數小時以上；之後上傳原始 ZIP（每個上限 ${limit}）。Google 分成多個 ZIP 時，可以逐一上傳；只有含觀看紀錄的那一個是必要的。`, '包含較舊的紀錄與確切觀看時間。']],
  ] : [
    ['Chrome extension', 'Recommended · keeps syncing', ['Needs desktop Chrome signed in to the YouTube account you want to analyze.', 'YouTube watch history must be turned on.', 'Keep the YouTube History tab open until the first scan finishes.']],
    ['Google Takeout', 'One-time import · older history', ['In Google Takeout, select only YouTube history, in HTML format, as a ZIP.', `Google can take hours or longer to prepare it. Upload the original ZIP (up to ${limit} each). If Google splits the export into several ZIPs, upload them one at a time; only the one with your watch history is needed.`, 'Adds older history with exact viewing times.']],
  ];
  const checklist = zh ? [
    '<strong>需要一點時間：</strong>擴充功能的第一次掃描，以及 Takeout ZIP 的上傳與匯入完成前，請保持該分頁開啟；匯入完成後，興趣分析會在背景進行，這時可以先離開，之後再回來。',
    '<strong>預設私人：</strong>新帳號不公開，好友探索關閉。',
    '<strong>不會自動公開：</strong>匯入資料或預覽分享畫面都不會改變設定，要分享時由你自己開啟。',
    '<strong>隨時帶走或刪除：</strong>可在設定下載 ZIP 匯出，或永久刪除帳號與紀錄。',
  ] : [
    '<strong>It takes a while:</strong> keep the tab open until the extension\'s first scan, or the Takeout upload and import, finishes. After that, interest analysis runs in the background, so you can leave and come back.',
    '<strong>Private by default:</strong> new accounts are not public, and friend discovery is off.',
    '<strong>Nothing goes public automatically:</strong> importing or previewing sharing never changes your settings. You decide when to share.',
    '<strong>Take it with you:</strong> download a ZIP export or permanently delete your account and history from Settings.',
  ];
  return `<section class="ob-prep" id="import-methods" aria-labelledby="signup-prep"><h2 id="signup-prep">${zh ? '開始前先知道' : 'Before you start'}</h2><p>${zh ? '登入後選一種方式匯入 YouTube 觀看紀錄，兩種都可以使用。' : 'After signing in, choose how to import your YouTube watch history. You can use both.'}</p>
    <div class="ob-methods">${methods.map(([title, tag, items]) => `<article class="ob-method"><h3>${title}</h3><span class="ob-method-tag">${tag}</span><ul>${items.map(item => `<li>${item}</li>`).join('')}</ul></article>`).join('')}</div>
    <p class="ob-phone">${zh ? '<strong>用手機？</strong>可以先在手機申請 Google Takeout 匯出，檔案準備好時 Google 會寄信通知。安裝擴充功能和上傳較大的 ZIP 在電腦上比較方便；之後在電腦用同一個 Google 帳號登入即可繼續。' : '<strong>On a phone?</strong> You can request your Google Takeout export now; Google emails you when the ZIP is ready. Installing the extension and uploading a large ZIP are easiest on a computer, where you can sign in later with the same Google account.'}</p>
    <details class="ob-more"><summary>${zh ? '匯入時間、隱私與刪除' : 'Import time, privacy and deletion'}</summary><ul class="ob-checklist">${checklist.map(item => `<li><span>${item}</span></li>`).join('')}</ul></details>
    <a class="ob-privacy-link" href="/privacy">${zh ? '閱讀資料與隱私說明 →' : 'Read how we handle your data →'}</a></section>`;
}

export function signupStartPage(error = '', lang: Lang = 'en'): string {
  const t = messages(lang);
  const note = lang === 'zh'
    ? '登入時 Google 只提供名稱、Email 與頭像。YouTube 紀錄要等你下一步自己匯入，才會讀取。'
    : 'Signing in shares only your name, email and picture. YouTube history is read only when you import it in the next step.';
  const body = `<style>${formStyles}${signupStartStyles}${collectionStyles}</style><div class="ob-start"><section class="ob-intro"><div class="eyebrow">${t.signupEyebrow}</div><h1>${t.signupTitle}</h1>
    <p>${t.signupStartPara}</p></section>
    <div class="ob-card">${error ? `<div class="ob-error" role="alert">${html(error)}</div>` : ''}
    ${googleButton(t.signinGoogle)}<p class="ob-google-note">${note}</p>${signupPrepSummary(lang)}${collectionBrief(lang)}</div>
    ${signupPreparation(lang)}</div>`;
  return shell(t.signupTitle, body, signupNav(lang), '', lang, '/signup');
}

// Step 2: Google identity verified, pick a handle (or claim a pre-Google
// account by proving ownership with its dashboard key).
export function signupCompletePage(
  pending: { email: string; suggestedHandle: string; handle?: string; displayName?: string; claimHandle?: string },
  error = '',
  lang: Lang = 'en',
  invalid?: 'handle' | 'displayName',
): string {
  const t = messages(lang);
  const claim = Boolean(pending.claimHandle?.trim());
  const feedback = error ? `<div class="ob-error" role="alert" tabindex="-1" id="signup-error">${html(error)}</div>` : '';
  const mark = (field: string) => invalid === field ? ' aria-invalid="true" aria-errormessage="signup-error" autofocus' : '';
  const body = `<style>${formStyles}</style><section class="ob-intro"><div class="eyebrow">${t.signupEyebrow}</div><h1>${t.signupCompleteTitle}</h1>
    <p>${t.signupCompletePara(html(pending.email))}</p></section>
    <div class="ob-card">${!invalid && !claim ? feedback : ''}
    <form class="ob-form" method="post" action="/signup">
      <label for="handle">${t.signupHandle}</label>
      <input id="handle" name="handle" type="text" required minlength="2" maxlength="32" pattern="[a-z0-9][a-z0-9.\\-]{1,31}" value="${html(pending.handle ?? pending.suggestedHandle)}" placeholder="alex" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="handle-hint"${mark('handle')}>
      ${invalid === 'handle' ? feedback : ''}
      <span id="handle-hint" role="status" aria-live="polite"></span>
      <label for="displayName">${t.signupName}</label>
      <input id="displayName" name="displayName" type="text" required maxlength="80" value="${html(pending.displayName ?? pending.email.split('@')[0] ?? '')}" placeholder="Alex"${mark('displayName')}>
      ${invalid === 'displayName' ? feedback : ''}
      <button class="btn btn-primary" type="submit">${t.signupSubmit}</button>
    </form>
    <details style="margin-top:18px"${claim ? ' open' : ''}><summary style="cursor:pointer;color:var(--ink-2);font-size:14px">${t.signupClaimSummary}</summary>
    <form class="ob-form" method="post" action="/signup" style="margin-top:10px">
      <p style="margin:0">${t.signupClaimPara}</p>
      <label for="claimHandle">${t.signupClaimHandle}</label>
      <input id="claimHandle" name="claimHandle" type="text" maxlength="32" placeholder="alex" value="${html(pending.claimHandle ?? '')}">
      ${claim ? feedback : ''}
      <label for="claimKey">${t.signupClaimKey}</label>
      <input id="claimKey" name="claimKey" type="password" maxlength="128" autocomplete="off" spellcheck="false">
      <button class="btn" type="submit">${t.signupClaimSubmit}</button>
    </form></details>
    <script>(() => {
      // Live availability check so a taken handle never survives to submit.
      const input = document.getElementById('handle');
      const hint = document.getElementById('handle-hint');
      const free = ${JSON.stringify(t.handleFree)};
      const taken = ${JSON.stringify(t.handleTakenHint)};
      let timer = 0;
      const check = async () => {
        const handle = input.value.trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9.-]{1,31}$/.test(handle)) { hint.textContent = ''; return; }
        try {
          const response = await fetch('/signup/handle-check?handle=' + encodeURIComponent(handle));
          if (!response.ok) return;
          const body = await response.json();
          if (input.value.trim().toLowerCase() !== handle) return;
          hint.textContent = body.available ? free : taken;
          hint.style.color = body.available ? '#7ecf9d' : '#f5c95e';
        } catch { /* advisory only */ }
      };
      const invalid = document.querySelector('form[action="/signup"] [aria-invalid=true]');
      const error = document.getElementById('signup-error');
      invalid?.addEventListener('input', () => {
        invalid.removeAttribute('aria-invalid');
        invalid.removeAttribute('aria-errormessage');
        error.hidden = true;
      }, { once: true });
      input.addEventListener('input', () => { hint.textContent = ''; clearTimeout(timer); timer = setTimeout(check, 300); });
      if (input.value && !error) check();
      (invalid || error)?.focus();
    })();</script></div>`;
  return shell(t.signupCompleteTitle, body, signupNav(lang), '', lang, '/signup');
}

export interface AccountPageState {
  updated?: 'visibility' | 'matching' | 'reference';
  rotated?: { captureToken: string; dashboardToken: string };
  error?: string;
  extensionVersion?: string;
  // The account's own last import and scan, for the sync summary.
  lastImportAt?: string | null;
  lastScan?: { completedAt: string | null; endReason: string | null; observedAt?: string } | null;
  takeoutResult?: YoutubeImportResult;
  takeoutError?: string;
  // Background work still owed to this archive; shown right after an import
  // and on every later visit until the worker catches up.
  processing?: YoutubeProcessingStatus;
  v3Processing?: V3ProcessingStatus;
  // Distinct videos in the archive; the deletion form asks the user to retype
  // it as a GitHub-style guard against accidental clicks.
  videoCount?: number;
}

export function accountPage(user: User, state: AccountPageState = {}, lang: Lang = 'en'): string {
  const t = messages(lang);
  const dashboardHref = `/${user.handle}`;
  const videoCount = state.videoCount ?? 0;
  const currentSetting = state.updated === 'visibility'
    ? (lang === 'zh' ? (user.dashboardPublic ? '個人檔案目前公開。' : '個人檔案目前不公開。') : (user.dashboardPublic ? 'Your profile is currently public.' : 'Your profile is currently private.'))
    : state.updated === 'matching'
      ? (lang === 'zh' ? (user.matchingOptIn ? '目前已開啟好友探索。' : '目前已關閉好友探索。') : (user.matchingOptIn ? 'Friend discovery is currently on.' : 'Friend discovery is currently off.'))
      : state.updated === 'reference'
        ? (lang === 'zh' ? (user.referenceOptIn ? '目前已參與匿名整體統計。' : '目前未參與匿名整體統計。') : (user.referenceOptIn ? 'You currently contribute to anonymous community statistics.' : 'You currently do not contribute to anonymous community statistics.'))
        : '';
  // One saved switch never speaks for the other: name the one still sharing.
  const alsoOn = state.updated === 'visibility' && !user.dashboardPublic && user.matchingOptIn
    ? (lang === 'zh' ? '好友探索仍然開啟：其他成員看得到你的名字與頻道觀看時數。' : 'Discovery is still on: members can see your name and channel hours.')
    : state.updated === 'matching' && !user.matchingOptIn && user.dashboardPublic
      ? (lang === 'zh' ? '個人頁面仍然公開：任何人都能看總覽與洞察。' : 'Your profile is still public: anyone can see Overview and Insights.') : '';
  const settingsFeedback = currentSetting ? `<p class="${alsoOn ? 'ob-warn' : 'ob-success'}" id="settings-feedback" role="status" tabindex="-1">${currentSetting}${alsoOn ? ` ${alsoOn}` : ''}</p>` : '';
  const rotatedHtml = state.rotated ? `
      <div class="ob-warn">${t.accountRotated}</div>
      <p style="margin-bottom:2px">${t.accountCaptureToken}</p>
      <code class="ob-token">${html(state.rotated.captureToken)}</code>
      <p style="margin-bottom:2px">${t.accountDashboardKey}</p>
      <code class="ob-token">${html(state.rotated.dashboardToken)}</code>` : '';
  const processing = v3ProcessingNotice(state.v3Processing, lang, { dashboardHref, ownerDetails: true, alwaysShow: true });
  const takeoutFeedback = state.takeoutResult
    ? `<div class="ob-success" role="status">${t.accountTakeoutSuccess(
      state.takeoutResult.watchesSeen, state.takeoutResult.watchesInserted,
      state.takeoutResult.searchesSeen, state.takeoutResult.searchesInserted,
    )}</div>${processing ? `<p data-processing-status>${t.accountTakeoutNext}</p>${processing}` : ''}`
    : state.takeoutError
      ? `<div class="ob-error" role="alert">${t.accountTakeoutFailed(html(state.takeoutError))}</div>`
      : '';
  const takeout = `<section id="account-takeout">
      <h2>${t.accountTakeoutSummary}</h2>

      <p>${t.accountTakeoutPara}</p>

      <details class='st-how'><summary>${lang === 'zh' ? '如何取得 Google Takeout 檔案' : 'How to get your Takeout ZIP'}</summary>
      <ol class="ob-steps st-guide">${t.accountTakeoutSteps.map(step => `<li>${step}</li>`).join('')}</ol></details>
      ${takeoutFeedback}
      <form method="post" action="/account/takeout" enctype="multipart/form-data" class="ob-form" data-takeout-form data-max-bytes="${config.takeout.maxArchiveBytes}" data-direct-max="${Math.min(DIRECT_UPLOAD_BYTES, config.takeout.maxArchiveBytes)}" data-chunk-start="/account/takeout/upload" data-progress="${html(t.accountTakeoutUploadProgress)}" data-upload-failed="${html(t.accountTakeoutUploadFailed)}" data-invalid-file="${html(t.accountTakeoutChooseZip)}" data-too-large="${html(t.accountTakeoutTooLarge(archiveLimitLabel(config.takeout.maxArchiveBytes)))}" data-uploading="${lang === 'zh' ? '匯入中…' : 'Importing…'}" data-wait="${lang === 'zh' ? '正在上傳並匯入紀錄，請保持此頁開啟。完成後會顯示結果。' : 'Uploading and importing your history. Keep this page open until the result appears.'}">
        <label for="takeout">${lang === 'zh' ? '選擇或拖放 Google Takeout ZIP 檔案' : 'Choose or drop your Google Takeout ZIP'}</label>
        <div class="ob-drop" data-file-face><input id="takeout" name="takeout" type="file" accept=".zip,application/zip,application/x-zip-compressed" required aria-describedby="takeout-limit takeout-status" aria-errormessage="takeout-file-error"><span aria-hidden="true"><b>${lang === 'zh' ? '選擇 ZIP 檔案' : 'Choose ZIP'}</b><span data-file-name>${lang === 'zh' ? '尚未選擇檔案' : 'No file chosen'}</span></span></div>
        <script>(() => {
          // The browser labels its file button in its own language. Keep the real
          // input on top for clicks, drops, focus and the keyboard; draw the face.
          const face = document.currentScript.previousElementSibling, input = face.querySelector('input'), name = face.querySelector('[data-file-name]'), empty = name.textContent;
          face.classList.add('is-drawn');
          const show = () => { name.textContent = input.files?.[0]?.name || empty; };
          input.addEventListener('change', show); addEventListener('pageshow', show);
        })();</script>
        <span data-file-error id="takeout-file-error" role="alert"></span>
        <input type="hidden" name="upload" value="">
        <p class="ob-help" id="takeout-limit">${t.accountTakeoutLimit(archiveLimitLabel(config.takeout.maxArchiveBytes))}</p>
        ${collectionNotice(lang)}
        <button class="btn btn-primary" type="submit">${t.accountTakeoutSubmit}</button>
      </form>
      <p id="takeout-status" role="status" aria-live="polite"></p>
    </section>`;
  const matchingSettings = `
      <h2>${t.accountMatching}</h2>
      <p>${t.accountMatchingPara}</p>
      <form method="post" action="/account/matching" class="ob-form" data-on="${lang === 'zh' ? '開啟' : 'On'}" data-off="${lang === 'zh' ? '關閉' : 'Off'}">
        <div class="ob-switches">
          <label class="ob-switch"><input type="checkbox" name="matchingOptIn" value="1"${user.matchingOptIn ? ' checked' : ''}><span><strong>${t.accountMatchingOptIn}</strong></span></label>
        </div>
        ${user.matchingOptIn ? `<p class="st-revoke">${lang === 'zh' ? '關閉並儲存後，所有好友關係與邀請都會取消。再開啟也不會恢復，要重新邀請。' : 'Turning this off and saving ends every friendship and request. Turning it on again does not bring them back; you would have to invite people again.'}</p>` : ''}
        <p class="st-state" data-state role="status"></p>
        ${discoveryExample(user.displayName, lang)}
        <details><summary>${t.settingsSharingDetails}</summary><p>${t.accountMatchingOptInHelp}</p><p>${t.accountMatchingFriends}</p></details>
        <button class="btn" type="submit">${t.accountMatchingSave}</button>
      </form>`;
  const zh = lang === 'zh';
  const toggle = (enabled: boolean) => enabled ? (zh ? '開啟' : 'On') : (zh ? '關閉' : 'Off');
  const when = (iso: string) => new Intl.DateTimeFormat(zh ? 'zh-TW' : 'en', { timeZone: 'Asia/Taipei', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  const scan = state.lastScan;
  // The same outcomes guided setup treats as finished or as needing help.
  const scanProblem = Boolean(scan && scanAbandoned(scan)) || Boolean(scan?.completedAt && scan.endReason
    && ['history-paused', 'signed-out', 'time-limit', 'stalled', 'segment-limit', 'cancelled', 'error', 'no-receiver'].includes(scan.endReason));
  const syncSummary = state.lastImportAt === undefined ? undefined
    : scan && !scan.completedAt && !scanProblem ? (zh ? '正在掃描觀看紀錄' : 'Scanning your history now')
      : scanProblem ? (zh ? `上次掃描沒有完成${state.lastImportAt ? ` · 最後收到紀錄 ${when(state.lastImportAt)}` : ''}` : `Last scan did not finish${state.lastImportAt ? ` · last records ${when(state.lastImportAt)}` : ''}`)
        : state.lastImportAt ? (zh ? `最後收到紀錄 ${when(state.lastImportAt)}` : `Last records received ${when(state.lastImportAt)}`)
          // Live capture adds videos without an import to date them.
          : videoCount > 0 ? (zh ? '已收到觀看紀錄' : 'Receiving watch records')
          : (zh ? '還沒有收到任何紀錄' : 'No records received yet');
  const summaries = {
    'settings-profile': '@' + user.handle,
    'settings-privacy': '',
    'settings-sync': syncSummary ?? (state.extensionVersion ? (zh ? '最新版本 ' : 'Latest release ') + 'v' + state.extensionVersion : t.accountExtension),
    'settings-data': state.videoCount === undefined ? 'Google Takeout' : zh ? `已收錄 ${videoCount.toLocaleString('zh-TW')} 部影片` : `${videoCount.toLocaleString('en')} archived videos`,
    'settings-advanced': zh ? '重設金鑰或刪除帳號' : 'Reset keys or delete account',
  };
  // Marked up so a partly failed save can correct it in place.
  const savedState = (name: string, value: string) => `<em data-saved="${name}">${value}</em>`;
  const savedSharing = [
    (zh ? '好友探索 ' : 'Discovery ') + savedState('matchingOptIn', toggle(user.matchingOptIn)),
    (zh ? '個人頁面 ' : 'Profile ') + savedState('dashboardPublic', user.dashboardPublic ? (zh ? '公開' : 'Public') : zh ? '未公開' : 'Private'),
    (zh ? '匿名統計 ' : 'Statistics ') + savedState('referenceOptIn', toggle(user.referenceOptIn)),
  ].join(' · ');
  const group = (id: keyof typeof summaries, title: string, content: string, open = false) =>
    `<details class="st-group" id="${id}"${open ? ' open' : ''}><summary>${title}<span${id === 'settings-sync' && scanProblem ? ' class="st-warn"' : ''}>${id === 'settings-privacy' ? savedSharing : html(summaries[id])}</span></summary><div class="st-content">${content}</div></details>`;
  const body = `<style>${formStyles}${v3ProcessingStyles}${sharingPreviewStyles}
    .st-page{max-width:720px;margin:0 auto}.st-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:24px}.st-heading .ob-intro{margin:0}.st-heading a{align-items:center;display:inline-flex;font-size:14px;min-height:44px}
    .st-group{background:var(--surface);border:1px solid var(--line);border-radius:12px;margin-bottom:12px}.st-group>summary{border-radius:11px;cursor:pointer;font-size:15px;font-weight:700;padding:20px 24px}.st-group>summary:hover{background:var(--raised)}.st-group>summary:focus-visible{outline:2px solid var(--accent);outline-offset:-4px}.st-content{border-top:1px solid var(--line);padding:24px}.st-content h2{font-size:15px;margin:26px 0 8px}.st-content h2:first-child{margin-top:0}.st-content h3{color:var(--ink-2);font-size:14px;margin:0 0 6px}.st-content p{color:var(--ink-2);font-size:14px}.st-content .ob-advanced{margin-top:20px}.st-content .ob-form button{justify-self:start}.st-footer{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:24px}.st-footer>a{align-items:center;display:inline-flex;min-height:44px}.st-footer .ob-form button{margin:0;background:var(--raised);border-color:var(--line-strong);color:var(--ink)}
    .st-warn,.st-group>summary span.st-warn{color:#f5c95e}.st-sync strong{color:inherit;font-size:15px}.st-save{align-items:center;background:var(--raised);border:1px solid var(--line-strong);border-radius:12px;bottom:12px;display:flex;flex-wrap:wrap;gap:8px 16px;justify-content:space-between;margin-top:20px;padding:10px 14px;position:sticky}.st-save[hidden]{display:none}.st-save p{margin:0}.st-content .sp-contents{margin:0 0 12px}
    @media(max-width:760px){.st-save{bottom:calc(72px + env(safe-area-inset-bottom))}}
    .st-page{overflow-wrap:anywhere}.st-page .processing-display-setting input{accent-color:var(--ink)}
    .st-group>summary{display:grid;gap:2px 12px;grid-template-columns:minmax(0,1fr) auto}.st-group>summary::after{grid-column:2;grid-row:1/3;align-self:center}.st-group>summary span{display:block;grid-column:1;margin:0;font-size:14px;color:var(--ink-2);font-weight:400}
    /* No overflow on the group: it would become what the save bar sticks to. */
    .st-group[open]>summary{border-radius:11px 11px 0 0}.st-group>summary em{font-style:normal}
    html:has(.st-save:not([hidden])){scroll-padding-bottom:104px}@media(max-width:760px){html.has-tabs:has(.st-save:not([hidden])){scroll-padding-bottom:calc(190px + env(safe-area-inset-bottom))}}
    #settings-privacy .st-state,#settings-privacy .st-revoke{flex-basis:100%;margin:0}.st-state:empty{display:none}#settings-privacy .st-state{color:#ffd99c}#settings-privacy form:has(.st-revoke):has(input:not(:checked)) .st-revoke{color:#ffd99c}
    .st-group>summary{padding:14px 20px}.st-group[open]>summary span{display:none}
    #settings-privacy form{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between}
    #settings-privacy form details{order:1;width:100%;font-size:14px}
    #settings-privacy .ob-switch,#settings-privacy .ob-check,#settings-privacy .ob-switches{margin:0;padding:0;background:none;border:0;align-items:center;font-size:14px}
    #settings-privacy .ob-switch strong{font-size:14px}#settings-privacy button:disabled{color:var(--muted)}#settings-feedback{color:#88d5b4}#settings-feedback.ob-warn{color:#ffd99c}#settings-feedback:focus-visible{outline-color:#88d5b4}
    #settings-privacy h2:not(:first-child){padding-top:18px;border-top:1px solid var(--line)}
    #account-delete{border:1px solid #926939;border-radius:10px;padding:6px 14px 12px;background:#211b13}
    #account-delete summary,#account-delete button{color:#ffd99c;font-weight:700}#account-delete button{border-color:#926939}
    #account-takeout form{gap:8px;margin-bottom:18px}#account-takeout label{font-size:14px;color:var(--ink)}
    #takeout{padding:24px 12px;cursor:pointer;min-width:0;border-color:var(--muted)}
    #takeout::file-selector-button{color:var(--ink);background:var(--surface);border:1px solid var(--muted);border-radius:8px;min-height:44px;padding:8px 12px;margin-right:10px;cursor:pointer}
    #takeout-file-error{color:#ffd99c;font-size:14px}#takeout-file-error:empty,#takeout-status:empty{display:none}
    .st-guide{list-style:none;padding:0;counter-reset:guide}.st-guide li{position:relative;counter-increment:guide;padding-left:38px;margin:14px 0}
    .st-guide li::before{content:counter(guide);display:grid;place-items:center;position:absolute;left:0;width:26px;height:26px;color:var(--ink);background:var(--raised);border-radius:50%;font-weight:700}
    @media(max-width:480px){.st-content{padding:16px}.st-group>summary{padding:14px}.st-page .processing-display-setting{padding:10px 14px}}
    </style><div class="st-page"><header class="st-heading"><section class="ob-intro"><h1>${t.accountTitle}</h1><p>${t.settingsIntro}</p></section><a href="${dashboardHref}">${zh ? '看我的頁面' : 'View my page'} →</a></header>
      ${state.error ? `<div class="ob-error" role="alert" tabindex="-1" id="account-error">${html(state.error)}</div>` : ''}
      <div id="processing">${state.takeoutResult ? '' : processing}</div>
      ${group('settings-profile', t.settingsProfile, `
      <p>${t.accountSignedInAs(html(user.googleEmail ?? ''))}</p>
      <p><a class="ob-google" href="/account/profile">${lang === 'zh' ? '編輯個人檔案' : 'Edit profile'}</a></p>
      `)}
      ${group('settings-privacy', t.settingsPrivacy, `
      ${settingsFeedback}
      ${matchingSettings}
      <h2>${t.accountVisibility}</h2>
      <p>${t.accountVisibilityPara}</p>
      <details><summary>${zh ? '公開後別人會看到什麼' : 'What others will see'}</summary>${publicContents(lang)}</details>
      <form method="post" action="/account/visibility" class="ob-form" data-on="${zh ? '公開' : 'Public'}" data-off="${zh ? '未公開' : 'Private'}">
        <p>${publicContribution(lang)}</p>
        <label class="ob-check"><input type="checkbox" name="dashboardPublic" value="1"${user.dashboardPublic ? ' checked' : ''}> ${t.accountVisibilityToggle}</label>
        <p class="st-state" data-state role="status"></p>
        <button class="btn" type="submit">${t.accountVisibilitySave}</button>
      </form>
      <h2>${t.accountReferenceTitle}</h2>
      <p>${t.accountReferencePara}</p>
      <form method="post" action="/account/reference-population" class="ob-form" data-on="${zh ? '開啟' : 'On'}" data-off="${zh ? '關閉' : 'Off'}">
        <label class="ob-check"><input type="checkbox" name="referenceOptIn" value="1"${user.referenceOptIn ? ' checked' : ''}> ${t.accountReferenceOptIn}</label>
        <p class="st-state" data-state role="status"></p>
        <button class="btn" type="submit">${t.accountReferenceSave}</button>
      </form>
      <div class="st-save" data-save-all data-text="${html(JSON.stringify(zh ? {
        unsaved: '還沒儲存，目前仍是「{saved}」。', sending: '正在儲存「{sent}」…', sendingEdited: '正在儲存「{sent}」。你後來改的「{now}」還沒儲存。',
        unsure: '這項沒有確認存到，目前狀態不確定。請再按一次「儲存變更」。', saved: '已儲存，目前是「{saved}」。', unknown: '未確認',
      } : {
        unsaved: 'Not saved yet. It is still “{saved}”.', sending: 'Saving “{sent}”…', sendingEdited: 'Saving “{sent}”. Your later change to “{now}” is not saved yet.',
        unsure: 'We could not confirm this was saved, so its current state is unknown. Choose Save changes again.', saved: 'Saved. It is now “{saved}”.', unknown: 'unconfirmed',
      }))}" hidden><p role="status" data-save-note>${zh ? '變更尚未儲存' : 'Changes are not saved yet'}</p><button class="btn btn-primary" type="button" data-failed="${zh ? '沒有全部儲存' : 'Not everything was saved'}" data-edited="${zh ? '後來改的還沒儲存' : 'Your later change is not saved yet'}" data-saving="${zh ? '儲存中…' : 'Saving…'}">${zh ? '儲存變更' : 'Save changes'}</button></div>
      `, Boolean(currentSetting))}
      ${group('settings-sync', t.settingsSync, `
      ${syncSummary ? `<p class="st-sync${scanProblem ? ' st-warn' : ''}"><strong>${html(syncSummary)}</strong>${scanProblem ? `<br>${zh ? '打開擴充功能視窗查看原因，再按「立即同步」。已收到的紀錄都會保留。' : 'Open the extension popup to see why, then press Sync now. Records already received are kept.'}` : ''}</p>` : ''}
      <h2>${t.accountExtension}</h2>
      <p>${t.accountExtensionPara(html(state.extensionVersion ?? '?'))}</p>
      <a class="btn" href="/extension-setup">${t.onboardingSetupCta}</a>
      <details><summary>${lang === 'zh' ? '手動安裝版本的更新方式' : 'Update a manually installed extension'}</summary><ol class="ob-steps">
        ${t.accountExtensionSteps.map((step) => `<li>${step}</li>`).join('\n        ')}
      </ol></details>

      ${processingVisibilitySetting(lang)}
      `)}
      ${group('settings-data', t.settingsData, `
      ${takeout}
      <section class="ob-advanced" id="account-export">
        <h2>${t.accountExportTitle}</h2>
        <p>${t.accountExportPara}</p>
        <form method="post" action="/account/export" class="ob-form">
          <label class="ob-check"><input type="checkbox" name="confirmExport" value="1" required> ${t.accountExportConfirm}</label>
          <button class="btn" type="submit">${t.accountExportButton}</button>
        </form>
      </section>
      `, !!takeoutFeedback)}
      ${group('settings-advanced', t.settingsAdvanced, `
      ${rotatedHtml}
      <h2>${t.accountRotate}</h2>
      <p>${t.accountRotatePara}</p>
      <form method="post" action="/account/rotate" class="ob-form"><button class="btn" type="submit">${t.accountRotate}</button></form>
      <details id="account-delete" style="margin-top:26px"><summary>${t.accountDelete}</summary>
      <form method="post" action="/account/delete" class="ob-form" style="margin-top:10px" data-delete-form>
        <p style="margin:0">${t.accountDeletePara}</p>
        <label for="confirm-videos">${t.accountDeleteConfirm(videoCount)}</label>
        <input id="confirm-videos" name="confirmVideos" type="text" inputmode="numeric" autocomplete="off" required data-expected="${videoCount}">
        <button class="btn" type="submit">${t.accountDeleteButton}</button>
        <p class="ob-help">${t.accountDeleteContact}</p>
      </form></details>
      `, !!state.rotated || !!state.error)}
      <div class="st-footer"><a href="/privacy">${t.privacyLink}</a><form method="post" action="/logout" class="ob-form"><button class="btn" type="submit">${t.accountLogout}</button></form></div>
    </div>
    <script>(() => {
      const revealTarget = () => {
        const target = document.getElementById(location.hash.slice(1));
        if (!target) return;
        for (let element = target; element; element = element.parentElement) {
          if (element instanceof HTMLDetailsElement) element.open = true;
        }
        target.scrollIntoView();
      };
      addEventListener('hashchange', revealTarget);
      revealTarget();
      const feedback = document.querySelector('#account-error, #account-takeout .ob-error, #settings-feedback');
      const focusFeedback = () => { if (feedback) { feedback.tabIndex = -1; feedback.focus(); } };
      if (document.readyState === 'loading') addEventListener('pageshow', focusFeedback, { once: true });
      else focusFeedback();
      // GitHub-style guard: the delete button only enables once the typed
      // number matches the count shown. The server re-checks on submit.
      const form = document.querySelector('[data-delete-form]');
      if (form) {
        const input = form.querySelector('input[name=confirmVideos]');
        const button = form.querySelector('button');
        const sync = () => { button.disabled = input.value.trim() !== input.dataset.expected; };
        input.addEventListener('input', sync);
        sync();
      }
    })();${preferenceFeedbackScript}${uploadFeedbackScript}</script>`;
  return shell(t.accountTitle, body, primaryNav(lang, {
    active: 'account', dashboardHref,
    languageHref: `/account?lang=${lang === 'zh' ? 'en' : 'zh'}`,
  }), '', lang, '/account');
}

const guidedStyles = `
  .go-page{margin:0 auto;max-width:700px}.go-page .ob-intro{margin:4px 0 20px;max-width:none}
  .go-progress{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:0 0 18px;padding:0}
  .go-progress li{list-style:none;min-height:36px;padding:7px 2px;border-radius:7px;background:var(--raised);color:var(--ink-2);font-size:13px;text-align:center;overflow-wrap:anywhere}
  .go-progress .done{color:#88d5b4}.go-progress .done::before{content:'✓ ';font-weight:700}.go-progress .current{background:var(--ink);color:var(--bg);font-weight:750}
  .go-card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:24px;overflow-wrap:anywhere}
  .go-card h2{font-size:21px;margin:0 0 8px}.go-card h3{margin:0 0 6px;font-size:16px}.go-card p{color:var(--ink-2);font-size:14px;line-height:1.6;margin:8px 0 14px}
  .go-card .btn-row{margin-top:14px}.go-note{background:var(--raised);border-radius:10px;color:var(--ink-2);font-size:14px;margin:0 0 18px;padding:14px}.go-note.warn{color:#f5c95e}
  .go-live progress{accent-color:var(--ink);display:block;height:8px;width:100%}.go-live p{font-size:16px;margin:10px 0 16px}.go-live strong{color:var(--ink);font-variant-numeric:tabular-nums}.go-saved{list-style:none;margin:0 0 18px;padding:0}.go-saved li{border-top:1px solid var(--line);display:flex;flex-wrap:wrap;gap:4px 18px;padding:12px 0}.go-saved strong{flex:0 0 96px}.go-saved span{color:var(--ink-2)}
  .go-narrow{display:none}@media(max-width:600px){.go-wide{display:none}.go-narrow{display:inline}}
  @media(max-width:600px){.go-phone~.go-other{display:none}}
  .go-takeout .btn+.btn{margin-top:10px}
  .go-phone{display:none}@media(max-width:600px){.go-phone{background:var(--raised);border-radius:12px;display:grid;gap:10px;padding:14px}.go-phone~.btn-row .btn-primary{background:var(--raised);border-color:var(--line-strong)}.go-phone .btn{background:var(--accent);border-color:var(--accent);color:#fff;justify-self:start}}
  .go-status .yt-v3-processing{background:none;border:0;margin:10px 0 0;padding:0}.go-status .yt-v3-processing header strong{display:none}
  .go-status{list-style:none;margin:16px 0;padding:0}.go-status li{display:grid;gap:14px;grid-template-columns:28px minmax(0,1fr);padding-bottom:20px;position:relative}.go-status li::before{background:var(--raised);border:2px solid var(--line-strong);border-radius:50%;content:'';height:24px;width:24px;z-index:1}.go-status li:not(:last-child)::after{background:var(--line-strong);bottom:0;content:'';left:13px;position:absolute;top:26px;width:2px}.go-status .done::before{align-content:center;background:#1c3a2b;border-color:#4f9c78;color:#a5e3c6;content:'✓';font-size:14px;font-weight:700;text-align:center}.go-status .stopped::before{align-content:center;border-color:#d9a441;color:#f5c95e;content:'!';font-size:13px;font-weight:700;text-align:center}.go-status .current::before{border-color:var(--data);border-top-color:transparent;animation:go-turn 1.2s linear infinite}.go-status strong{font-size:16px}.go-status p{color:var(--ink-2);margin:3px 0 0}.go-status p strong{color:var(--ink);font-size:inherit}.go-status .next strong{color:var(--ink-2);font-weight:600}@keyframes go-turn{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){.go-status .current::before{animation:none;border-top-color:var(--data)}}
  .go-methods{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .go-methods article{border:1px solid var(--line-strong);border-radius:12px;padding:16px;display:flex;flex-direction:column;align-items:start}
  .go-methods h3{align-items:center;display:flex;gap:10px;justify-content:space-between;width:100%}.go-methods h3 span{border:1px solid var(--line-strong);border-radius:99px;color:#88d5b4;font-size:13px;font-weight:600;padding:2px 10px}.go-methods dl{display:grid;gap:6px;margin:12px 0 16px}.go-methods dl>div{display:grid;gap:10px;grid-template-columns:52px minmax(0,1fr)}.go-methods dt{color:var(--ink-2);font-size:14px}.go-methods dd{font-size:14px;margin:0}
  .go-methods article .btn{margin-top:0}.go-methods .go-takeout .go-request{margin:10px 0}.go-methods .go-help{font-size:14px;margin-top:0}
  .go-card>p:last-child{margin-bottom:0}.go-card .ob-switches{gap:6px;margin:0}.go-card .ob-switch{margin:0;align-items:center}
  .go-card .ob-switch:has(:checked){border-color:var(--ink)}
  /* The extension needs a computer, so on phones Takeout is the main action. */
  @media(max-width:600px){.go-methods{grid-template-columns:1fr}.go-methods .go-takeout{order:-1}.go-methods article .btn-primary{background:var(--raised);border-color:var(--line-strong)}.go-methods .go-takeout .go-request{background:var(--accent);border-color:var(--accent);color:#fff}.go-card{padding:16px}.go-page .ob-intro h1{font-size:26px}.go-progress{gap:4px}.go-methods article{padding:12px}}
`;

function scanStopped(reason: string | null | undefined, lang: Lang): string {
  const zh = lang === 'zh';
  switch (reason) {
    case 'time-limit': return zh ? '紀錄很多，這次讀到時間上限還沒讀完。' : 'There is a lot of history, and this read reached its time limit.';
    case 'stalled': return zh ? 'YouTube 停止載入，但後面還有紀錄。' : 'YouTube stopped loading while more history was available.';
    case 'segment-limit': return zh ? '紀錄很多，這次先讀完較新的部分。' : 'There is a lot of history; this read covered the newer part.';
    case 'cancelled': return zh ? '這次讀取被停止了。' : 'This read was stopped.';
    case 'no-receiver': return zh ? 'YouTube 紀錄分頁沒有回應，可能被關掉了。' : 'The YouTube History tab did not respond; it may have been closed.';
    case 'abandoned': return zh ? '這次讀取開始超過一小時，還沒有回報完成。瀏覽器或分頁可能關掉了。' : 'This read started over an hour ago and has not reported finishing. The browser or tab may have been closed.';
    default: return zh ? '讀取時發生錯誤。' : 'Something went wrong while reading.';
  }
}

// What to press in the extension's own window. Its Sync now works after every
// ending but two: a sync cut off by closing the browser still counts as running
// there, and a history past the scan limit needs the full rescan.
function scanWayOn(reason: string | null | undefined, lang: Lang): string {
  const zh = lang === 'zh';
  if (reason === 'abandoned') return zh ? '看到「停止同步新紀錄」（舊版是「取消同步」）就先按它，再按「立即同步」' : 'If you see Stop syncing new records (Cancel sync in older versions), choose it first, then Sync now';
  if (reason === 'segment-limit') return zh ? '按「重新掃描全部紀錄」匯入更早的紀錄，全部掃完後這裡才會更新' : 'Choose Rescan all history to import the older records; this page updates once it has finished';
  return zh ? '按「立即同步」，再讀一次' : 'Choose Sync now to read it again';
}

function guidedScanMessage(status: GuidedScanStatus, lang: Lang, reason?: string | null): string {
  const t = messages(lang);
  if (status === 'running') return t.onboardingScanRunning;
  if (status === 'history-paused') return t.onboardingScanPaused;
  if (status === 'signed-out') return t.onboardingScanSignedOut;
  if (status === 'empty') return t.onboardingScanEmpty;
  if (status === 'retry') return `${scanStopped(reason, lang)}${lang === 'zh' ? '' : ' '}${t.onboardingScanRetry}`;
  return '';
}

// The four steps, shown on every page of the import, wherever its link leads.
function journeySteps(active: number, lang: Lang): string {
  return `<ol class="go-progress">${messages(lang).onboardingSteps.map((label, index) => {
    const step = index + 1;
    const status = active > step ? 'done' : active === step ? 'current' : '';
    return `<li class="${status}"${status === 'current' ? ' aria-current="step"' : ''}>${html(label)}</li>`;
  }).join('')}</ol>`;
}

// The last scan ended without reading what it set out to read.
const scanFailed = (state: GuidedOnboardingState): boolean =>
  state.scanStatus !== null && state.scanStatus !== 'running';
// A failed update leaves the history that was already imported.
const importUnfinished = (state: GuidedOnboardingState): boolean => scanFailed(state) && !state.scan?.update;
// Only a first import holds up the rest of the journey.
const importRunning = (state: GuidedOnboardingState): boolean => state.scanStatus === 'running' && !state.scan?.update;

// Said once for the heading and the list. Only a finished scan can call the
// history imported: a Takeout upload may be one of several, and the extension
// sends activity before it opens its first scan.
function unverifiedHistory(state: GuidedOnboardingState): boolean {
  return state.scan?.reason === 'end-of-history' && !state.scan.update;
}

function importTitle(state: GuidedOnboardingState, lang: Lang): string {
  const zh = lang === 'zh';
  if (importRunning(state)) return zh ? '正在匯入觀看紀錄' : 'Importing your watch history';
  if (importUnfinished(state)) return zh ? '匯入還沒完成' : 'The import has not finished';
  return state.scan && !unverifiedHistory(state) ? messages(lang).onboardingProcessingTitle : zh ? '已收到觀看紀錄' : 'Watch history received';
}

// One list answers "is it working, how far, what next" from the first scan to
// the finished analysis, using only what this account has already stored.
function journeyStatus(state: GuidedOnboardingState, lang: Lang, analysis = '', analysed = false): string {
  const zh = lang === 'zh';
  const number = (value: number) => value.toLocaleString(zh ? 'zh-TW' : 'en');
  const running = importRunning(state);
  const received = state.received ?? 0;
  const minutes = state.scan ? Math.max(0, Math.floor((Date.now() - Date.parse(state.scan.startedAt)) / 60_000)) : 0;
  const count = received ? (zh ? `帳號裡目前有 <strong>${number(received)}</strong> 筆觀看` : `<strong>${number(received)}</strong> watches in your account so far`)
    : zh ? '還沒收到第一批紀錄' : 'No records received yet';
  const item = (status: 'done' | 'current' | 'next' | 'stopped', title: string, note: string, more = '') => `<li class="${status}"><div><strong>${title}</strong>${note ? `<p>${note}</p>` : ''}${more}</div></li>`;
  const wayOn = state.scanStatus !== 'retry' ? '' : `<br>${zh ? '在電腦版 Chrome 打開 urtube 小視窗，' : 'Open the urtube window in desktop Chrome. '}${scanWayOn(state.scan?.reason, lang)}${zh ? '。' : '.'}`;
  // A Takeout upload has no extension behind it, so none is claimed.
  return `<ol class="go-status">${state.scan ? item('done', zh ? '擴充功能已連接' : 'Extension connected', zh ? '紀錄會傳到你的帳號，分享設定不變。' : 'Records go to your account. Your sharing settings stay as they are.') : ''}
    ${running
      ? item('current', zh ? '正在讀取 YouTube 紀錄' : 'Reading your YouTube history', `${count} · ${minutes < 1 ? (zh ? '剛開始' : 'just started') : zh ? `已進行 ${number(minutes)} 分鐘` : `${number(minutes)} min so far`}<br>${zh ? '紀錄多時可能要一小時。請讓電腦上的 YouTube 紀錄分頁開著。太久沒完成時，這裡會說明怎麼繼續。' : 'A long history can take up to an hour. Keep the YouTube History tab open on your computer. If it takes too long, this page explains how to continue.'}`)
      : importUnfinished(state)
        ? item('stopped', zh ? '上次讀取沒有完成' : 'The last read did not finish', `${count}<br>${guidedScanMessage(state.scanStatus, lang, state.scan?.reason)}${wayOn}`)
        : unverifiedHistory(state) ? item('done', importTitle(state, lang), `${count}<br>${zh ? '舊版擴充功能無法確認是否已讀完整份紀錄。' : 'The older extension could not verify that it read your entire history.'}`)
        : state.scan ? item('done', zh ? '觀看紀錄已匯入' : 'History imported', count)
            + (state.scanStatus === 'running' ? item('current', zh ? '正在更新最近的紀錄' : 'Adding recent records', `${minutes < 1 ? (zh ? '剛開始' : 'Just started') : zh ? `已進行 ${number(minutes)} 分鐘` : `${number(minutes)} min so far`}`) : '')
            + (scanFailed(state) ? item('stopped', zh ? '最近一次更新沒有完成' : 'The latest update did not finish', guidedScanMessage(state.scanStatus, lang, state.scan?.reason) + wayOn) : '')
          : item('done', zh ? '已收到觀看紀錄' : 'History received', `${count}<br>${zh ? '如果還在匯入，新的紀錄會繼續加進來。' : 'If an import is still going, new records keep arriving.'}`)}
    ${analysed && !running ? item('done', zh ? '興趣分析已完成' : 'Interest analysis ready', messages(lang).onboardingMoreData, analysis) : item(running ? 'next' : 'current', zh ? '分析主題與配對' : 'Analyzing topics and matches', !received ? (zh ? '收到紀錄後自動開始。' : 'Starts on its own once records arrive.') : analysis.includes('yt-v3-summary') ? '' : zh ? '自動進行，可以離開這個頁面。時數、頻道與歷史不用等，現在就能看。' : 'Runs on its own; you can leave this page. Hours, channels and history are ready without it.', analysis)}</ol>`;
}

export function guidedOnboardingPage(
  user: User,
  state: GuidedOnboardingState,
  lang: Lang = 'en',
  processingStatus?: V3ProcessingStatus,
): string {
  const t = messages(lang);
  const dashboardHref = `/${user.handle}`;
  // Records may already be arriving, but importing is not done while a scan runs.
  const progress = journeySteps(state.step === 'processing' && (importRunning(state) || importUnfinished(state)) ? 2 : state.activeStep, lang);
  const provisional = state.provisional
    ? `<div class="go-note warn" data-processing-status>${t.onboardingProvisional}</div>` : '';
  let content: string;
  if (state.step === 'setup') {
    const scan = guidedScanMessage(state.scanStatus, lang, state.scan?.reason);
    const zh = lang === 'zh';
    const history = state.scanStatus === 'history-paused' || state.scanStatus === 'signed-out' || state.scanStatus === 'empty';
    const fix = history ? `<a class="btn btn-primary" href="https://www.youtube.com/feed/history" target="_blank" rel="noopener noreferrer">${zh ? '開啟 YouTube 觀看紀錄' : 'Open YouTube History'}</a>` : '';
    const refresh = `<a class="btn" href="/onboarding">${t.onboardingRefresh}</a>`;
    const facts = (rows: string[][]) => `<dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
    const methods = `<div class="go-methods">
      <article><h3>${zh ? 'Chrome 擴充功能' : 'Chrome extension'}<span class="go-wide">${zh ? '建議' : 'Recommended'}</span><span class="go-narrow">${zh ? '需要電腦' : 'Needs a computer'}</span></h3>
        ${facts(zh ? [['適合', '手邊有電腦版 Chrome'], ['需要', '第一次掃描，分頁要開著'], ['會得到', '現有紀錄，之後自動更新']] : [['Best if', 'You have desktop Chrome at hand'], ['Takes', 'One first scan with the tab open'], ['You get', 'Current history, then automatic updates']])}
        <a class="btn btn-primary" href="/extension-setup">${zh ? '安裝並連接' : 'Install and connect'}</a>
        <details><summary>${zh ? '怎麼安裝' : 'How to install'}</summary>
      <p>${t.onboardingDesktopOnly}</p>${extensionInstallInstructions(lang)}
    </details>
      </article>
      <article class="go-takeout"><h3>Google Takeout<span class="go-wide">${zh ? '一次匯入' : 'One time'}</span><span class="go-narrow">${zh ? '手機建議' : 'Best on a phone'}</span></h3>
        ${facts(zh ? [['適合', '用手機開始，或想補齊舊紀錄'], ['需要', '等 Google 準備檔案，數小時以上'], ['會得到', '較舊的紀錄與確切時間']] : [['Best if', 'You start on a phone or want older history'], ['Takes', 'Hours or longer for Google to prepare it'], ['You get', 'Older history with exact times']])}
        <a class="btn go-request" href="https://takeout.google.com/" target="_blank" rel="noopener noreferrer">${zh ? '向 Google 申請匯出 ↗' : 'Request your export from Google ↗'}</a>
        <p class="go-help">${zh ? '手機也能申請。只選 YouTube 歷史記錄，格式選 HTML，壓縮檔選 ZIP。收到通知後，在電腦用同一帳號登入，上傳原始 ZIP。' : 'You can start on your phone. Choose only YouTube history in HTML format and select ZIP. When Google emails you, sign in on a computer with the same account and upload the original ZIP.'}</p>
        <a class="btn" href="/account#account-takeout">${zh ? '查看步驟與上傳 ZIP' : 'See steps and upload ZIP'}</a>
        <button class="btn go-carry" type="button" hidden>${zh ? '把上傳連結帶到電腦' : 'Take the upload link to a computer'}</button><p class="go-help" data-carried role="status"></p>
        <script>(()=>{const button=document.currentScript.parentElement.querySelector('.go-carry'),note=document.currentScript.parentElement.querySelector('[data-carried]'),url=location.origin+'/auth/google?next='+encodeURIComponent('/account#account-takeout');if(!matchMedia('(pointer:coarse),(max-width:600px)').matches||!navigator.share&&!navigator.clipboard)return;button.hidden=false;button.addEventListener('click',async()=>{try{if(navigator.share)await navigator.share({title:'urtube',url});else{await navigator.clipboard.writeText(url);note.textContent=${JSON.stringify(zh ? '已複製。Google 寄信通知後，在電腦打開這個連結，用同一個 Google 帳號登入，就能上傳 ZIP。' : 'Copied. When Google emails you, open this link on a computer, sign in with the same Google account and upload the ZIP.')}}}catch(error){if(error?.name!=='AbortError')note.textContent=${JSON.stringify(zh ? '沒辦法複製。請在電腦打開：' : 'Could not copy. On a computer, open: ')}+url}})})()</script>
      </article>
    </div>${collectionBrief(lang)}`;
    const running = state.scanStatus === 'running';
    const progressNote = running ? `<h2>${zh ? '正在匯入觀看紀錄' : 'Importing your watch history'}</h2>${journeyStatus(state, lang)}` : '';
    content = scan
      ? `${progressNote || `<h2>${state.scanStatus === 'history-paused' ? (zh ? 'YouTube 觀看紀錄已暫停' : 'YouTube history is paused') : state.scanStatus === 'signed-out' ? (zh ? 'YouTube 尚未登入' : 'Not signed in to YouTube') : state.scanStatus === 'retry' ? (zh ? '上次匯入中斷了' : 'The last import stopped') : (zh ? '還沒有找到紀錄' : 'No history found yet')}</h2>`}${running ? '' : `<div class="go-note warn" role="status">${scan}</div>`}
          ${running ? '' : `<p class="go-phone">${zh ? '這些步驟要在裝了擴充功能的電腦上完成。用手機的話，可以改用 Google Takeout。' : 'These steps need the computer with the extension. On a phone, use Google Takeout instead.'} <a class="btn" href="/account#account-takeout">${zh ? '改用 Takeout' : 'Use Takeout'}</a></p>`}${running ? '' : `<details class="go-steps" open><summary>${zh ? '在電腦上繼續的步驟' : 'Steps to continue on a computer'}</summary><ol class="ob-steps">${history ? `<li>${state.scanStatus === 'history-paused' ? (zh ? '在 YouTube 紀錄頁開啟觀看紀錄' : 'Turn watch history on in YouTube History') : (zh ? '在 YouTube 登入要分析的 Google 帳號' : 'Sign in to YouTube with the account to analyze')}</li>` : ''}<li>${zh ? '在電腦版 Chrome 點工具列上的 urtube 圖示' : 'In desktop Chrome, click the urtube icon in the toolbar'}</li><li>${scanWayOn(state.scan?.reason, lang)}</li><li>${zh ? '擴充功能打開的分頁保持開著，直到完成' : 'Keep the tab the extension opens until it is done'}</li></ol></details><script>if(matchMedia('(max-width:600px)').matches)document.currentScript.previousElementSibling.open=false</script>`}<div class="btn-row">${running ? '' : fix}${refresh}${running ? '' : `<a class="btn" href="/extension-setup">${zh ? '重新連接擴充功能' : 'Reconnect the extension'}</a>`}</div>
          <details class="go-other"><summary>${zh ? '其他匯入方式' : 'Other ways to import'}</summary>${methods}</details>`
      : `<h2>${zh ? '選擇觀看紀錄匯入方式' : 'Import your watch history'}</h2>
         <p>${zh ? '兩種方式都可以用。匯入不會改變你的分享設定。' : 'You can use both methods. Importing does not change what you share.'}</p>
         ${methods}<div class="btn-row">${refresh}</div>`;
  } else if (state.step === 'processing') {
    const notice = v3ProcessingNotice(processingStatus, lang, { ownerDetails: true, alwaysShow: true });
    // Hiding processing notes must not hide what someone has to fix.
    content = `<div${scanFailed(state) || unverifiedHistory(state) ? '' : ' data-processing-status'}><h2>${importTitle(state, lang)}</h2>${journeyStatus(state, lang, notice || `<div class="go-note" data-processing-status>${t.onboardingMoreData}</div>`, processingStatus?.state === 'done')}</div>
      <div class="btn-row"><a class="btn btn-primary" href="${dashboardHref}">${t.onboardingOpenDashboard}</a></div>
      <details><summary>${lang === 'zh' ? '再匯入更多紀錄' : 'Import more history'}</summary><div class="btn-row"><a class="btn" href="/extension-setup">${t.onboardingSetupCta}</a><a class="btn" href="/account#account-takeout">${lang === 'zh' ? '上傳 Takeout ZIP' : 'Upload a Takeout ZIP'}</a></div></details>`;
  } else if (state.step === 'consent') {
    content = `<h2>${t.onboardingConsentTitle}</h2><p>${t.onboardingConsentPara}</p>${provisional}${importUnfinished(state) ? `<div class="go-note" role="status">${lang === 'zh' ? '上次讀取沒有完成，已收到的紀錄都會保留。這一步可以先做，之後再同步。' : 'The last read did not finish; records already received are kept. You can do this step now and sync again later.'}</div>` : importRunning(state) ? `<div class="go-note" role="status">${lang === 'zh' ? '擴充功能還在讀取紀錄，請讓 YouTube 紀錄分頁開著。這一步可以先做。' : 'The extension is still reading your history, so keep the YouTube History tab open. You can do this step meanwhile.'}</div>` : ''}
      <p><a href="${dashboardHref}">${lang === 'zh' ? '先查看我的分析結果，再決定分享' : 'Review my results before choosing what to share'}</a></p>
      <form method="post" action="/onboarding/finish" class="ob-form">
        <input type="hidden" name="preferencesSubmitted" value="1">
        <div class="ob-switches">
          <label class="ob-switch"><input type="checkbox" name="matchingOptIn" value="1"${user.matchingOptIn ? ' checked' : ''}><span><strong>${t.accountMatchingOptIn}</strong><small>${lang === 'zh' ? '其他成員能找到你並送邀請。頻道頁會列出你的名字、觀看時數與次數，以及成員看過的影片；如果只有你看過，等於顯示你看了什麼。' : 'Members can find you and send requests. Channel pages list your name, hours and watches, and the videos members watched; if only you watched, that shows what you watched.'}</small></span></label>
          <label class="ob-switch"><input type="checkbox" name="dashboardPublic" value="1"${user.dashboardPublic ? ' checked' : ''}><span><strong>${t.accountVisibilityToggle}</strong><small>${lang === 'zh' ? '任何人都能看到你的總覽與洞察，包含頻道分類。勾選後會在下方列出內容。' : 'Anyone can see your Overview and Insights, including channel labels. The contents are listed below once chosen.'} ${publicContribution(lang)}</small></span></label>
        </div>
        ${sharingPreview(user, lang)}
        <button class="btn btn-primary" type="submit">${t.onboardingFinish}</button>
      </form>${sharingPreviewScript}`;
  } else {
    const zh = lang === 'zh';
    const saved = (label: string, on: boolean, yes: string, no: string) => `<li><strong>${label}</strong><span>${on ? yes : no}</span></li>`;
    content = `<p>${t.onboardingCompletePara}</p>
      <ul class="go-saved">${saved(zh ? '個人頁面' : 'Profile', user.dashboardPublic, zh ? '公開，任何人都能看總覽與洞察' : 'Public: anyone can see Overview and Insights', zh ? '私人' : 'Private')}
        ${saved(zh ? '好友探索' : 'Friend discovery', user.matchingOptIn, zh ? '開啟，其他成員可以找到你' : 'On: members can find you', zh ? '關閉，其他成員找不到你' : 'Off: members cannot find you')}</ul>
      <div class="btn-row">${user.matchingOptIn ? `<a class="btn btn-primary" href="/matches">${t.onboardingOpenMatches}</a>` : ''}<a class="btn${user.matchingOptIn ? '' : ' btn-primary'}" href="${dashboardHref}">${t.onboardingOpenDashboard}</a><a class="btn" href="/account#settings-privacy">${zh ? '調整分享設定' : 'Change sharing'}</a></div>`;
  }
  const refresh = state.step === 'processing' || (state.step === 'setup' && state.scanStatus === 'running')
    ? '<script>setTimeout(()=>location.reload(),15000)</script>' : '';
  const body = `<style>${formStyles}${v3ProcessingStyles}${guidedStyles}${sharingPreviewStyles}</style><div class="go-page"><section class="ob-intro"><h1>${state.step === 'complete' ? t.onboardingCompleteTitle : t.onboardingTitle}</h1>${state.step === 'complete' ? '' : `<p>${t.onboardingPara}</p>`}</section>${progress}<section class="go-card">${content}${state.step === 'setup' || state.step === 'processing' ? `<p><a href="/account#settings-privacy">${t.onboardingSharingSettings}</a></p>` : ''}</section></div>${refresh}`;
  return shell(t.onboardingTitle, body, primaryNav(lang, {
    dashboardHref,
    languageHref: `/onboarding?lang=${lang === 'zh' ? 'en' : 'zh'}`,
  }), '', lang, '/onboarding');
}

// The page the extension opens right after install (and the target of the
// guided setup). Talks to the provision content script through DOM
// dataset attributes + events — the same bridge pattern dashboard.js uses.
export function extensionSetupPage(user: User, lang: Lang = 'en'): string {
  const t = messages(lang);
  const journey = !user.onboardingCompletedAt;
  const body = `<style>${formStyles}${collectionStyles}${guidedStyles}</style><div class="${journey ? 'go-page' : ''}"><section class="ob-intro"><h1>${t.esTitle}</h1>
    <p>${t.esPara(html(user.googleEmail ?? user.handle))}</p></section>
    ${journey ? journeySteps(2, lang) : ''}<div class="ob-card" data-urtube-provision>
      <div id="es-waiting">
        <p>${t.esWaiting}</p>
        ${extensionInstallInstructions(lang)}
        <div class="btn-row"><a class="btn btn-primary" href="${WEB_STORE_URL}" target="_blank" rel="noopener noreferrer">${lang === 'zh' ? '到 Chrome 商店安裝 ↗' : 'Install from the Chrome Web Store ↗'}</a><a class="btn" href="/extension-setup">${lang === 'zh' ? '我裝好了，重新檢查' : 'Installed, check again'}</a></div>
        <p><a href="/account#account-takeout">${t.matchesClockImport}</a></p>
      </div>
      <div id="es-ready" hidden>
        <p>${t.esAuthorizePara}</p>
        ${collectionNotice(lang)}
        <p id="es-error" class="ob-error" role="alert" hidden>${t.esError} <a href="/account#settings-advanced">${lang === 'zh' ? '取得新的連線碼' : 'Get a new connection code'}</a></p>
        <form class="ob-form"><button class="btn btn-primary" id="es-authorize" type="button">${t.esAuthorize}</button></form>
      </div>
      <div id="es-done" hidden>
        <div class="ob-warn" style="border-color:rgba(94,182,125,.4);background:rgba(94,182,125,.1);color:#7ecf9d">${t.esDone}</div>
        <p>${t.esDonePara}</p>
        <p><a class="btn btn-primary" href="/onboarding">${t.esContinue}</a></p>
      </div>

    </div>
</div>
    <script>(() => {
      const root = document.querySelector('[data-urtube-provision]');
      const show = (id) => {
        for (const section of ['es-waiting', 'es-ready', 'es-done']) {
          document.getElementById(section).hidden = section !== id;
        }
      };
      const refresh = () => {
        if (root.dataset.provisioned === '1') { show('es-done'); document.querySelector('.ob-intro h1').textContent = ${JSON.stringify(lang === 'zh' ? '擴充功能已連接' : 'Extension connected')}; }
        else if (root.dataset.extensionReady === '1') show('es-ready');
      };
      window.addEventListener('urtube-extension-ready', refresh);
      window.addEventListener('urtube-provision-done', refresh);
      const button = document.getElementById('es-authorize');
      const failed = () => {
        document.getElementById('es-error').hidden = false;
        button.disabled = false;
        button.textContent = ${JSON.stringify(lang === 'zh' ? '重新連接' : 'Try connecting again')};
      };
      window.addEventListener('urtube-provision-error', failed);
      // The content script may have run before our listeners attached.
      setInterval(refresh, 800);
      refresh();
      button.addEventListener('click', async () => {
        document.getElementById('es-error').hidden = true;
        button.disabled = true;
        button.textContent = ${JSON.stringify(lang === 'zh' ? '連接中…' : 'Connecting…')};
        try {
          const response = await fetch('/extension-setup/token', { method: 'POST' });
          if (!response.ok) throw new Error('token request failed');
          root.dataset.provisionPayload = JSON.stringify(await response.json());
          window.dispatchEvent(new Event('urtube-provision-request'));
        } catch {
          failed();
        }
      });
    })();</script>`;
  return shell(t.esTitle, body, primaryNav(lang, {
    active: journey ? undefined : 'account', dashboardHref: `/${user.handle}`,
    languageHref: `/extension-setup?lang=${lang === 'zh' ? 'en' : 'zh'}`,
  }), '', lang, '/extension-setup');
}

export function dashboardSetupSection(user: User, hasData: boolean, lang: Lang = 'en'): string {
  if (hasData) return '';
  const t = messages(lang);
  const steps = t.setupSteps().map((step) => `<li>${step}</li>`).join('\n      ');
  const zh = lang === 'zh';
  return `<style>${formStyles}
    .su{max-width:760px}.su h2{font-size:clamp(24px,3.4vw,32px);letter-spacing:-.025em;line-height:1.2;margin:0 0 8px}.su>p{color:var(--ink-2);margin:0 0 20px}.su .btn-row{margin:0 0 22px}.su details{border-top:1px solid var(--line)}.su details>summary{font-size:14px;font-weight:600}</style><div class="ob-card su">
    <h2>${t.setupTitle}</h2>
    <p>${zh ? '會看到觀看時數、常看的頻道、興趣和回顧。匯入不會改變你的分享設定。' : 'You will see your hours, top channels, interests and a recap. Importing does not change what you share.'}</p>
    <div class="btn-row"><a class="btn btn-primary" href="/onboarding">${zh ? '選擇匯入方式' : 'Choose how to import'}</a><a class="btn" href="/account#account-takeout">${zh ? '我有 Takeout ZIP' : 'I have a Takeout ZIP'}</a></div>
    <details><summary>${zh ? '用 Chrome 擴充功能匯入的步驟' : 'Steps with the Chrome extension'}</summary><ol class="ob-steps">
      ${steps}
    </ol></details>
    <p id="setup-ext-status" hidden style="color:#7ecf9d;font-weight:600;margin:14px 0 0"></p>
    <script>(() => {
      // Closes the loop: when the extension's dashboard bridge reports in,
      // the static install steps gain a live "connected / syncing" line.
      const badge = document.getElementById('setup-ext-status');
      const control = document.querySelector('[data-youtube-import-control]');
      if (!badge || !control) return;
      const connected = ${JSON.stringify(t.setupConnected)};
      const syncingTemplate = ${JSON.stringify(t.setupSyncing(-1))};
      const syncing = (n) => syncingTemplate.replace('-1', String(n));
      const update = () => {
        let status;
        try { status = JSON.parse(control.dataset.extensionStatus || ''); } catch { return; }
        if (!status || !status.extensionReady) return;
        badge.hidden = false;
        badge.textContent = status.state === 'running' ? syncing(status.events ?? 0) : connected;
      };
      window.addEventListener('urtube-youtube-import-status', update, { signal: window.urtubePageController.signal });
      update();
    })();</script>
  </div>`;
}
