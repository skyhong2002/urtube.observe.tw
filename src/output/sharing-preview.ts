import type { User } from '../users.js';
import type { Lang } from './i18n.js';
import { html } from './pages.js';

// Overview and Insights are page names; people decide on their contents. The
// political-channel split is named because it is the most sensitive part.
export function publicContents(lang: Lang): string {
  const zh = lang === 'zh';
  const list = (title: string, items: string[]) => `<div><strong>${title}</strong><ul>${items.map(item => `<li>${item}</li>`).join('')}</ul></div>`;
  return `<div class="sp-contents">${list(zh ? '總覽與洞察會顯示' : 'Overview and Insights show', zh
    ? ['觀看時數、次數與時段', '最常看的頻道與影片名稱', '興趣主題與關鍵字', '頻道分類，包含政治標籤頻道的觀看分布']
    : ['Hours, watch counts and times of day', 'Names of your most watched channels and videos', 'Interest topics and keywords', 'Channel labels, including how viewing splits across politically labeled channels'])}
    ${list(zh ? '能看合拍分析的成員還會看到' : 'Members who can compare with you also see', zh
    ? ['你們都看過的頻道與影片，以及各自的時數與次數', '你第一部和最近一部觀看的影片名稱與日期']
    : ['Channels and videos you both watched, with each person’s hours and counts', 'The title and date of your first and most recent watch'])}
    ${list(zh ? '永遠不會顯示' : 'Never shown', zh ? ['歷史頁的完整觀看紀錄', '搜尋紀錄', '回顧與興趣演化史', '登入 Email'] : ['Your full watch history', 'Searches', 'Recap and Interest history', 'Your sign-in email'])}</div>`;
}

// Said before anything is read, next to the button that starts it: searches
// are more personal than watches, and "history" alone does not name them.
// The full notice stands where records are handed over. Earlier steps say it in
// one line, with the rest a tap away.
export function collectionBrief(lang: Lang): string {
  const zh = lang === 'zh';
  return `<details class="sp-brief"><summary><span>${zh ? '會讀取<strong>觀看與搜尋紀錄</strong>，搜尋詞加密保存' : 'Reads <strong>watch and search history</strong>; search terms are encrypted'}</span></summary>${collectionNotice(lang)}</details>`;
}

export function collectionNotice(lang: Lang): string {
  const zh = lang === 'zh';
  return `<ul class="sp-collect"><li>${zh ? '會讀取你的 YouTube <strong>觀看紀錄與搜尋紀錄</strong>。' : 'urtube reads your YouTube <strong>watch history and search history</strong>.'}</li>
    <li>${zh ? '搜尋詞加密保存，不會給其他成員看，也不會送交 AI。' : 'Search terms are stored encrypted, never shown to other members and never sent to AI.'}</li>
    <li>${zh ? '匯入不會改變你的分享設定；已經分享的頁面會包含新紀錄。可以隨時匯出或刪除。' : 'Importing does not change what you share; pages you already share will include the new records. Export or delete it at any time.'}</li></ul>`;
}

// What a stranger actually sees on a channel page, drawn rather than described.
export function discoveryExample(name: string, lang: Lang): string {
  const zh = lang === 'zh';
  return `<div class="sp-example"><small>${zh ? '例如，頻道頁會這樣列出你' : 'For example, a channel page would list you like this'}</small><div><span aria-hidden="true">${html([...name][0] ?? '?')}</span><strong>${html(name)}</strong><span>${zh ? '12.4 小時 · 31 次 · 你的第 2 名頻道' : '12.4 hours · 31 watches · your no. 2 channel'}</span></div></div>`;
}

// A disclosure preview, not an authorization check. Actual routes still enforce
// current consent, relationships and genre selections on every request.
export function sharingPreview(user: Pick<User, 'displayName' | 'handle' | 'matchingOptIn' | 'dashboardPublic'>, lang: Lang): string {
  const zh = lang === 'zh';
  const variants = [false, true].flatMap(matching => [false, true].map(publicPage => {
    const key = `${Number(matching)}${Number(publicPage)}`;
    const current = matching === user.matchingOptIn && publicPage === user.dashboardPublic;
    const profile = zh ? '姓名、頭像、個人簡介、總覽與洞察' : 'Name, avatar, bio, Overview and Insights';
    const hidden = zh ? '看不到你的個人頁面' : 'Cannot view your profile';
    const member = publicPage ? `${profile}${zh ? '，並可查看合拍分析' : ', and can compare with you'}`
      : matching ? (zh ? '探索名單中的姓名、頭像、合拍度與共同興趣，並可送好友邀請。頻道頁的觀看排行會列出你的姓名、時數、次數與名次，也會列出成員看過的影片與合計次數；如果只有你看過，等於顯示你看了哪些影片。'
        : 'Name, avatar, match and shared interests in discovery, and can send friend requests. Channel pages show your name, hours and watches in their viewing rankings, and list the videos members watched with combined counts; if only you watched, that shows which videos you watched.') : hidden;
    const friend = publicPage || matching ? `${profile}${zh ? '，並可查看合拍分析' : ', and can compare with you'}` : hidden;
    return `<div data-sharing-variant="${key}"${current ? '' : ' hidden'}>
      <p><strong>${matching || publicPage ? `${html(user.displayName)} · @${html(user.handle)}` : zh ? '你的檔案保持私人' : 'Your archive stays private'}</strong></p>
      <dl class="sp-audiences">
        <div><dt>${zh ? '未登入的訪客' : 'Signed-out visitors'}</dt><dd>${publicPage ? profile : hidden}</dd></div>
        <div><dt>${zh ? '其他成員（非好友）' : 'Other members (not friends)'}</dt><dd>${member}</dd></div>
        <div><dt>${zh ? '雙方同意的好友' : 'Mutual friends'}</dt><dd>${friend}</dd></div>
      </dl>
      ${matching ? discoveryExample(user.displayName, lang) : ''}
      ${matching && publicPage ? `<p>${zh ? '好友探索也會讓你出現在成員探索名單；頻道頁會列出你的姓名、時數、次數與排名，以及成員看過的影片。如果只有你看過，等於顯示你看了哪些影片。' : 'Discovery also lists you to members. Channel pages show your name, hours, watches and rank, and the videos members watched; if only you watched, that shows which videos you watched.'}</p>` : ''}
      ${!matching && user.matchingOptIn ? `<p class="sp-warning">${zh ? '儲存關閉好友探索後，現有好友關係與邀請會撤銷。' : 'Saving with discovery off removes existing friendships and requests.'}</p>` : ''}
    </div>`;
  })).join('');
  return `<section class="sharing-preview" aria-label="${zh ? '分享範圍預覽' : 'Sharing preview'}">
    <h3>${zh ? '別人會看到什麼？' : 'What will others see?'}</h3>
    <p>${zh ? '按下「完成設定」才會儲存。' : 'These choices take effect when you finish setup.'}</p>
    <div aria-live="polite" aria-atomic="true" data-sharing-preview>${variants}</div>
    <div data-sharing-contents>${publicContents(lang)}</div>
    <p>${zh ? '歷史頁與回顧不會因以上選項而公開，仍限本人或持有私人存取金鑰的人查看。請勿分享金鑰。' : 'These choices never publish History or Recap. Access still requires your account or private access key. Do not share that key.'}</p>
    <details><summary>${zh ? '資料如何儲存與分析' : 'How storage and analysis work'}</summary>
    <p>${zh ? '配對內容取決於雙方的分享選擇與可用資料。' : 'Matching depends on both members’ sharing choices and available data.'}</p>
    <p>${zh ? '私人是對其他使用者的可見範圍：紀錄仍儲存在 urtube 伺服器，公開影片資訊會交由 AI 服務分析。' : 'Private describes visibility to other users: records are still stored on urtube servers, and public video information is processed by AI services.'} <a href="/privacy">${zh ? '資料與隱私說明' : 'Data and privacy'}</a></p></details>
    <noscript><p>${zh ? '即時預覽需要 JavaScript；目前顯示的是已儲存設定。' : 'Live preview requires JavaScript; the preview currently reflects saved settings.'}</p></noscript>
  </section>`;
}

export const collectionStyles = `
.sp-collect{background:var(--raised);border-radius:12px;color:var(--ink);font-size:14px;line-height:1.6;list-style:none;margin:14px 0;padding:12px 16px}.sp-collect li{padding:3px 0 3px 22px;position:relative}.sp-collect li::before{color:var(--ink-2);content:"•";left:6px;position:absolute}.sp-brief{margin:14px 0}.sp-brief>summary{color:var(--ink-2);font-size:14px}.sp-brief>summary strong{color:var(--ink)}
.sp-example{margin:10px 0}.sp-example small{color:var(--ink-2);display:block;font-size:13px;margin-bottom:6px}.sp-example>div{align-items:center;background:var(--surface);border:1px dashed var(--line-strong);border-radius:10px;display:flex;flex-wrap:wrap;gap:4px 10px;padding:8px 12px}.sp-example>div>span:first-child{background:#5b4da8;border-radius:50%;color:#fff;display:grid;font-weight:700;height:30px;place-items:center;width:30px}.sp-example>div>span:last-child{color:var(--ink-2);font-size:14px}
`;
export const sharingPreviewStyles = `${collectionStyles}
.sharing-preview{font-size:14px;border:1px solid var(--line);border-radius:12px;background:var(--raised);padding:14px;margin:4px 0}
.sp-contents{display:grid;gap:12px 24px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin:12px 0}.sp-contents strong{font-size:14px}.sp-contents ul{color:var(--ink-2);font-size:14px;line-height:1.6;margin:4px 0 0;padding-left:18px}
.sharing-preview h3{margin:0 0 8px;font-size:16px}.go-card .sharing-preview p{font-size:14px;line-height:1.5;margin:6px 0}
.sharing-preview [hidden]{display:none}.sp-audiences{margin:12px 0}.sp-audiences>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.8fr);gap:12px;padding:9px 0;border-top:1px solid var(--line-strong)}
.sp-audiences dt{font-size:14px;font-weight:700}.sp-audiences dd{margin:0;font-size:14px;color:var(--ink-2);line-height:1.7}
.go-card .sharing-preview .sp-warning{color:#f5c95e}
`;

export const sharingPreviewScript = `<script>(()=>{
  const preview=document.querySelector('[data-sharing-preview]');
  const form=preview?.closest('form');
  if(!form)return;
  const matching=form.elements.namedItem('matchingOptIn');
  const publicPage=form.elements.namedItem('dashboardPublic');
  const update=()=>{
    const key=String(Number(matching.checked))+String(Number(publicPage.checked));
    preview.querySelectorAll('[data-sharing-variant]').forEach(panel=>{panel.hidden=panel.dataset.sharingVariant!==key;});
    // Nothing chosen, nothing listed. Without scripts the list always shows.
    const contents=document.querySelector?.('[data-sharing-contents]');if(contents)contents.hidden=key==='00';
  };
  form.addEventListener('change',update);window.addEventListener('pageshow',update);update();
})();</script>`;
