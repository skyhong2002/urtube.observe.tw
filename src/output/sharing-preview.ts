import type { User } from '../users.js';
import type { Lang } from './i18n.js';
import { html } from './pages.js';

// Overview and Insights are page names; people decide on their contents. The
// political-channel split is named because it is the most sensitive part.
export function publicContents(lang: Lang): string {
  const zh = lang === 'zh';
  return `<div class="sp-contents"><div><strong>${zh ? '總覽與洞察會顯示' : 'Overview and Insights show'}</strong><ul>${(zh
    ? ['觀看時數、次數與時段', '最常看的頻道與影片名稱', '興趣主題與關鍵字', '頻道分類，包含政治標籤頻道的觀看分布']
    : ['Hours, watch counts and times of day', 'Names of your most watched channels and videos', 'Interest topics and keywords', 'Channel labels, including how viewing splits across politically labeled channels']).map(item => `<li>${item}</li>`).join('')}</ul></div>
    <div><strong>${zh ? '永遠不會顯示' : 'Never shown'}</strong><ul>${(zh ? ['逐筆觀看紀錄與最近觀看', '搜尋紀錄', '回顧與興趣演化史', '登入 Email'] : ['Individual watches or recent videos', 'Searches', 'Recap and Interest history', 'Your sign-in email']).map(item => `<li>${item}</li>`).join('')}</ul></div></div>`;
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
      : matching ? (zh ? '探索名單中的姓名、頭像、合拍度與共同興趣；可送好友邀請。頻道頁會顯示觀看排行及合計統計。'
        : 'Name, avatar, compatibility and shared interests in discovery; can send friend requests. Channel pages include viewing rankings and combined statistics.') : hidden;
    const friend = publicPage || matching ? `${profile}${zh ? '，並可查看合拍分析' : ', and can compare with you'}` : hidden;
    return `<div data-sharing-variant="${key}"${current ? '' : ' hidden'}>
      <p><strong>${matching || publicPage ? `${html(user.displayName)} · @${html(user.handle)}` : zh ? '你的檔案保持私人' : 'Your archive stays private'}</strong></p>
      <dl class="sp-audiences">
        <div><dt>${zh ? '未登入的訪客' : 'Signed-out visitors'}</dt><dd>${publicPage ? profile : hidden}</dd></div>
        <div><dt>${zh ? '其他成員（非好友）' : 'Other members (not friends)'}</dt><dd>${member}</dd></div>
        <div><dt>${zh ? '雙方同意的好友' : 'Mutual friends'}</dt><dd>${friend}</dd></div>
      </dl>
      ${matching && publicPage ? `<p>${zh ? '好友探索也會讓你出現在成員探索名單及頻道觀看排行與合計統計中。' : 'Discovery also includes you in member discovery, channel viewing rankings and combined statistics.'}</p>` : ''}
      ${!matching && user.matchingOptIn ? `<p class="sp-warning">${zh ? '儲存關閉好友探索後，現有好友關係與邀請會撤銷。' : 'Saving with discovery off removes existing friendships and requests.'}</p>` : ''}
    </div>`;
  })).join('');
  return `<section class="sharing-preview" aria-label="${zh ? '分享範圍預覽' : 'Sharing preview'}">
    <h3>${zh ? '別人會看到什麼？' : 'What will others see?'}</h3>
    <p>${zh ? '按下「完成設定」才會儲存。' : 'These choices take effect when you finish setup.'}</p>
    <div aria-live="polite" aria-atomic="true" data-sharing-preview>${variants}</div>
    ${publicContents(lang)}
    <p>${zh ? '觀看紀錄與回顧不會因以上選項而公開，仍限本人或持有私人存取金鑰的人查看。請勿分享金鑰。' : 'These choices never publish History or Recap. Access still requires your account or private access key. Do not share that key.'}</p>
    <details><summary>${zh ? '資料如何儲存與分析' : 'How storage and analysis work'}</summary>
    <p>${zh ? '配對內容取決於雙方的分享選擇與可用資料。' : 'Matching depends on both members’ sharing choices and available data.'}</p>
    <p>${zh ? '私人是對其他使用者的可見範圍：紀錄仍儲存在 urtube 伺服器，公開影片資訊會交由 AI 服務分析。' : 'Private describes visibility to other users: records are still stored on urtube servers, and public video information is processed by AI services.'} <a href="/privacy">${zh ? '資料與隱私說明' : 'Data and privacy'}</a></p></details>
    <noscript><p>${zh ? '即時預覽需要 JavaScript；目前顯示的是已儲存設定。' : 'Live preview requires JavaScript; the preview currently reflects saved settings.'}</p></noscript>
  </section>`;
}

export const sharingPreviewStyles = `
.sharing-preview{font-size:13px;border:1px solid var(--line);border-radius:12px;background:var(--raised);padding:14px;margin:4px 0}
.sp-contents{display:grid;gap:12px 24px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin:12px 0}.sp-contents strong{font-size:13px}.sp-contents ul{color:var(--ink-2);font-size:13px;line-height:1.6;margin:4px 0 0;padding-left:18px}
.sharing-preview h3{margin:0 0 8px;font-size:16px}.go-card .sharing-preview p{font-size:13px;line-height:1.5;margin:6px 0}
.sharing-preview [hidden]{display:none}.sp-audiences{margin:12px 0}.sp-audiences>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.8fr);gap:12px;padding:9px 0;border-top:1px solid var(--line-strong)}
.sp-audiences dt{font-size:13px;font-weight:700}.sp-audiences dd{margin:0;font-size:13px;color:var(--ink-2);line-height:1.7}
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
  };
  form.addEventListener('change',update);window.addEventListener('pageshow',update);update();
})();</script>`;
