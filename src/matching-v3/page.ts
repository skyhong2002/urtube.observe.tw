import { genreLabels } from '../output/genre-labels.js';
import { html } from '../output/pages.js';
import type { Lang } from '../output/i18n.js';
import { friendshipShares } from '../output/matches.js';

export function matchingWorkspace(directory: string, invitations: string, admin: boolean, lang: Lang): string {
  const zh = lang === 'zh';
  const count = invitations.match(/<article class="mt-card"/g)?.length ?? 0;
  const search = zh ? '搜尋主題' : 'Search topics';
  return `<style>
.mv-workspace [hidden],.mv-editor .hidden{display:none!important}
.mv-switch,.mv-detail .detail-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.mv-switch .seg{margin:0}.mv-switch .seg button{gap:7px}.mv-switch #interests{margin-left:auto}
#mv-count:not(:empty){border-radius:100px;padding:1px 7px;background:#f5c95e;color:#191407;font-variant-numeric:tabular-nums}
.mv-sidebar{margin:0 0 16px}.mv-switch #interests{background:none;border-color:transparent;color:var(--ink-2);text-decoration:underline;text-underline-offset:4px}
.mv-topics{margin-top:10px}.mv-topics>summary{align-items:center;background:var(--raised);border:1px solid var(--line-strong);border-radius:999px;cursor:pointer;display:inline-flex;gap:8px;list-style:none;min-height:44px;padding:8px 16px;font-size:14px;color:var(--ink-2)}.mv-topics>summary b{color:var(--ink)}
.mv-topics>div{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;padding:12px}.mv-topics #topics{display:contents}
.mv-workspace .btn{padding:7px 14px;font-size:14px;overflow-wrap:anywhere}
.mv-topics button[aria-current=true]{background:var(--ink);color:var(--bg)}
.mv-shares{color:var(--ink-2);font-size:14px;margin:4px 0 14px}.mv-topics #search{flex:1 1 180px}
.mv-workspace input,.mv-editor input[type=text]{background:var(--raised);border:1px solid var(--line-strong);border-radius:8px;color:var(--ink);font:inherit;min-height:44px;padding:9px 12px;width:100%}
.mv-detail .detail-top{justify-content:space-between}.mv-detail h2{font-size:21px;margin:0}
.mv-detail .chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.mv-detail .chip{background:var(--raised);border-radius:999px;font-size:13px;padding:5px 12px}
.mv-detail .notice,.mv-workspace .error{background:var(--raised);border-radius:12px;font-size:14px;margin-bottom:14px;padding:14px}
.mv-detail .notice p,#detail>p{margin:4px 0 12px;font-size:14px}.mv-availability ul{line-height:1.6;margin:8px 0 0;padding-left:18px}
.mv-detail .error,.mv-editor .error{color:#f5c95e}.mv-workspace p:empty,.mv-editor p:empty{display:none}
.mv-editor{background:var(--surface);border:1px solid var(--line);border-radius:16px;color:var(--ink);max-height:90dvh;padding:0;width:min(540px,calc(100% - 28px));overflow:hidden}
.mv-editor::backdrop{background:#000b}.mv-editor form{display:flex;flex-direction:column;max-height:calc(90dvh - 2px)}
.mv-editor-body{overflow:auto;padding:20px 20px 4px}.mv-editor h2{font-size:21px;margin:0 0 12px}
.mv-editor .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:14px 0}
.mv-editor .choices label{align-items:center;border:1px solid var(--line-strong);border-radius:10px;display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;min-height:48px;padding:10px;overflow-wrap:anywhere;cursor:pointer}
.mv-editor .choices .choice-group{color:var(--ink-2);font-size:14px;font-weight:650;grid-column:1/-1;margin:4px 0 0}
.mv-editor .choices label:has(:checked){background:var(--ink);color:var(--bg)}.mv-editor input[type=checkbox]{accent-color:var(--bg);width:18px;height:18px;margin:0}
.mv-editor .actions{border-top:1px solid var(--line);padding:12px 16px max(12px,env(safe-area-inset-bottom));justify-content:flex-end;align-items:center}
.mv-editor #selection-count{margin:0 auto 0 0;font-size:14px}.mv-editor .small{font-size:14px;overflow-wrap:anywhere}.mv-editor .choices small{grid-column:1/-1;font-size:13px}
@media(max-width:600px){
.mv-editor{margin:auto 0 0;border-radius:16px 16px 0 0;width:100%;max-width:none}.mv-editor-body{padding:16px 14px 4px}.mv-editor .choices{font-size:14px}
.mv-switch .seg button,.mv-workspace .btn{font-size:14px;padding-inline:10px}.mv-sidebar{margin-bottom:10px}
.mv-switch .seg{flex:1}.mv-switch .seg button{flex:1 1 auto;padding-inline:6px}
}
</style>
<div class="mv-workspace" data-genre-labels="${html(JSON.stringify(genreLabels(lang)))}">
  <div class="mv-sidebar">
    <div class="mv-switch">
      <div class="seg"><button id="mv-all" aria-current="true">${zh ? '所有成員' : 'Members'}</button><button id="mv-invites" aria-current="false">${zh ? '好友邀請' : 'Requests'} <span id="mv-count">${count || ''}</span></button></div>
      <button class="btn" id="interests" disabled>${zh ? '我的配對興趣' : 'My interests'}</button>
    </div>
    <details id="topic-tools" class="mv-topics" hidden>
      <summary>${zh ? '比較範圍' : 'Compare by'} <b id="topic-current">${zh ? '所有配對興趣' : 'All my interests'}</b></summary>
      <div><button class="btn" id="topic-all">${zh ? '所有配對興趣' : 'All my interests'}</button><div id="topics"></div><button class="btn" id="add">＋ ${zh ? '新增主題' : 'New topic'}</button><input id="search" type="search" placeholder="${search}" aria-label="${search}" hidden></div>
    </details>
    <p id="message" role="alert"></p>
  </div>
  <div class="mv-detail">
    <div id="mv-directory">${directory}</div>
    <section id="mv-invitations" hidden aria-label="${zh ? '好友邀請' : 'Friend requests'}">${count ? `<p class="mv-shares">${friendshipShares(lang)}</p>${invitations}` : `<p class="muted">${zh ? '目前沒有待處理的好友邀請。可以從所有成員中找人加好友。' : 'No pending friend requests. Browse members to send one.'}</p>`}</section>
    <section id="mv-topic" hidden><p class="mv-shares">${friendshipShares(lang)}</p><div class="notice" id="status" role="status">${zh ? '正在載入主題資料，請稍候。' : 'Loading your topics. Please wait.'}</div><section id="detail"></section></section>
  </div>
</div>
<dialog class="mv-editor" id="editor" aria-labelledby="editor-title">
<form id="editor-form">
  <div class="mv-editor-body">
    <h2 id="editor-title"></h2>
    <label id="name-label">${zh ? '主題名稱' : 'Topic name'}<input type="text" id="topic-name" maxlength="60" autocomplete="off"></label>
    <p id="consent" class="muted small hidden">${zh ? '這些興趣決定合拍度怎麼算，其他參與者也能依它們找到你。' : 'These interests decide how matches are scored, and let other participants find you.'}</p>
    <div class="choices" id="choices"></div>
    <p id="selection-impact" class="small" role="status"></p><p id="form-error" role="alert" tabindex="-1" class="error"></p>
  </div>
  <div class="btn-row actions"><p id="selection-count" class="muted"></p><button type="button" class="btn" id="cancel">${zh ? '取消' : 'Cancel'}</button><button type="submit" class="btn btn-primary">${zh ? '儲存' : 'Save'}</button></div>
</form></dialog><script src="/matching-v3/client.js?lang=${html(lang)}" defer></script>`;
}
