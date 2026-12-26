import { genreLabels } from '../output/genre-labels.js';
import { html } from '../output/pages.js';
import type { Lang } from '../output/i18n.js';

function monitor(lang: Lang) {
  const zh = lang === 'zh';
  const search = zh ? '搜尋帳號' : 'Search accounts';
  const table = (id: string, columns: string[]) => `<table><thead><tr>${columns.map(label =>
    `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody id="${id}"></tbody></table>`;
  return `<main data-genres="${html(JSON.stringify(genreLabels(lang)))}">
    <nav><a href="/matches">← ${zh ? '回配對' : 'Matches'}</a><a href="?lang=${zh ? 'en' : 'zh'}">${zh ? 'EN' : '中文'}</a></nav>
    <header><h1>${zh ? '資料處理監控' : 'Processing monitor'}</h1><button id="refresh">${zh ? '立即更新' : 'Refresh'}</button></header>
    <p>${zh ? '全站九類預先計算 · 每 30 秒自動更新' : 'Sitewide processing for nine interests · Refreshes every 30 seconds'}</p>
    <div id="connection" role="status">${zh ? '正在載入…' : 'Loading…'}</div>
    <div id="feedback" role="alert"></div>
    <p id="attention" role="status"></p><p id="failures" class="warn" role="status" hidden></p>
    <div class="cards" id="cards"></div>
    <nav class="jump" aria-label="${zh ? '監控項目' : 'Monitor sections'}">
      <a href="#accounts">${zh ? '帳號進度' : 'Accounts'}</a><a href="#activity">${zh ? '背景工作與 API' : 'Worker and API'}</a><a href="#recent">${zh ? '最近操作' : 'Operations'}</a>
    </nav>
    <section id="accounts"><header><h2>${zh ? '使用者處理進度' : 'Account progress'}</h2><div class="filters"><select id="state-filter" aria-label="${zh ? '依狀態篩選' : 'Filter by status'}"><option value="active">${zh ? '進行中與需要注意' : 'Active and needing attention'}</option><option value="">${zh ? '所有帳號' : 'All accounts'}</option><option value="attention">${zh ? '失敗或等待重試' : 'Failed or retrying'}</option><option value="running">${zh ? '處理中' : 'Running'}</option><option value="queued">${zh ? '等待／續跑' : 'Queued'}</option><option value="none">${zh ? '尚未排程' : 'Not scheduled'}</option><option value="done">${zh ? '工作完成' : 'Done'}</option></select><input id="search" type="search" placeholder="${search}" aria-label="${search}"></div></header>
      ${table('users', zh ? ['帳號','工作狀態','目前階段進度','輪廓與九類狀態','重試／錯誤','操作'] : ['Account','Job','Current stage','Profile and interests','Retries / errors','Action'])}
      <p id="folded" hidden></p>
      <p id="no-users" hidden>${zh ? '找不到符合的帳號。' : 'No matching accounts.'}</p>
      <small>${zh ? '向量進度只計本批標籤。工作完成後，資料仍可能不足以配對，請另看可用輪廓數。' : 'Embedding progress covers only this batch of tags. Completed jobs can still lack comparable data. Check the usable profile count separately.'}</small>
    </section>
    <section id="activity"><h2>${zh ? '背景工作與 API 活動' : 'Worker and API activity'}</h2><p id="worker"></p><p id="budget"></p>
      ${table('providers', zh ? ['處理管線','近 5 分鐘開始的操作','通過驗證項目','部分成功／失敗','成功平均耗時','最近成功'] : ['Pipeline','Started in last 5 min','Validated items','Partial / failed','Avg. successful duration','Last success'])}
      <small>${zh ? '操作數依監控啟用後的紀錄計算。Gemini 一批可包含多個標籤。頻道處理可能含 YouTube 查詢，不能視為 GPT 請求數。此處不估算費用。' : 'Counts start when monitoring was enabled. One Gemini batch can contain multiple tags. Channel processing can include YouTube lookups, so it does not measure GPT requests. Costs are not estimated.'}</small>
    </section>
    <section id="recent"><h2>${zh ? '最近 50 次操作' : 'Last 50 operations'}</h2>
      ${table('events', zh ? ['開始時間','類型','通過／送出項目','結果','耗時','輸入／輸出 tokens','本機排隊 / HTTP','輸出 tok/s（全程）'] : ['Start','Type','Valid / sent','Result','Duration','Input / output tokens','Local queue / HTTP','Output tok/s (total)'])}
      <small>${zh ? 'tok/s = 輸出 tokens ÷（本機排隊＋HTTP 耗時）。非串流無法分離首 token 等待與純生成速度。o200k_base 僅估算可見文字，不含隱藏推理或訊息封裝。僅顯示處理統計及安全錯誤碼，不包含 API key、影片內容或向量。若工作程序重啟，未完成的操作會標為中斷／逾時。' : 'Output tok/s divides output tokens by queue and HTTP time. Non-streaming requests include time to first token. o200k_base estimates visible text only, excluding hidden reasoning and message framing. Statistics and safe error codes exclude keys, video content and vectors. Interrupted operations after a worker restart are marked as timed out.'}</small>
    </section>
  </main>`;
}

// The admin endpoint serves one static document in both languages.
export const adminPage = () => `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>資料處理監控 · urtube</title><style>
:root{color-scheme:dark;--bg:#0d0d0c;--surface:#141412;--raised:#1d1d1b;--line:#262624;--line-strong:#3a3a36;--ink:#f4f2ee;--ink-2:#b8b5ad}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:1400px;margin:auto;padding:18px 22px 56px}a{display:inline-flex;align-items:center;min-height:44px;color:var(--ink)}
nav,header{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.jump{justify-content:flex-start;gap:0 18px;font-size:13px}section{scroll-margin-top:10px}
h1{font-size:clamp(24px,4vw,34px);margin:4px 0}h2{font-size:19px;margin:4px 0}
p,small,#connection{color:var(--ink-2);margin:6px 0;font-size:13px}small{display:block}section>small{margin-top:14px}
.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0}
.card,section{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:18px}
.value{font-size:28px;display:block;font-variant-numeric:tabular-nums}.good{color:#91d9a8}.warn,#feedback{color:#ffd197}
select{background:var(--raised);border:1px solid var(--line-strong);border-radius:10px;color:var(--ink);font:inherit;min-height:44px;padding:8px 12px}.filters{display:flex;flex-wrap:wrap;gap:8px}
#attention,#failures:not([hidden]){padding:12px 14px;background:var(--raised);border-radius:10px;font-size:15px}#attention:empty{display:none}
section{margin:16px 0}#folded{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px}#folded[hidden]{display:none}tr.failed td{background:#2a2113}tr:target td{outline:1px solid #ffd197}table{border-collapse:collapse;width:100%;font-size:14px;margin:12px 0;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:10px;border-bottom:1px solid var(--line);max-width:260px}th{color:var(--ink-2);background:var(--raised);font-weight:600}
button,input{min-height:44px;max-width:100%;font:inherit;color:inherit;background:var(--raised);border:1px solid var(--line-strong);border-radius:9px;padding:8px 12px}
button,summary{cursor:pointer}button:disabled{color:var(--ink-2);cursor:default}button{border-radius:999px;white-space:nowrap}#refresh{background:#c93535;color:white;border-color:#c93535}
summary{align-items:center;display:flex;gap:10px;list-style:none;min-height:44px;color:var(--ink)}summary::-webkit-details-marker{display:none}summary::after{border:solid;border-width:0 2px 2px 0;content:"";height:7px;margin-top:-4px;transform:rotate(45deg);width:7px}details[open]>summary::after{margin-top:4px;transform:rotate(225deg)}progress{display:block;max-width:100%;width:132px;accent-color:#91d9a8}
:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
@media(max-width:940px){
  main{padding:10px 14px}section{padding:14px}.card{padding:12px;font-size:14px}.value{font-size:24px}
  .cards{grid-template-columns:repeat(2,minmax(0,1fr))}
  thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  table,tbody,tr{display:block}tr{padding:12px 0;border-top:1px solid var(--line-strong)}
  td{display:grid;grid-template-columns:34% minmax(0,1fr);gap:10px;max-width:none;padding:4px 0;border:0}
  td[data-idle]{display:none}
  td::before{content:attr(data-label);font-size:13px;color:var(--ink-2)}
  td:first-child{font-weight:700}td button{justify-self:start}input{width:100%}
}
</style></head><body>${monitor('zh')}<template id="english">${monitor('en')}</template><script src="/matching-v3/admin.js" defer></script></body></html>`;
