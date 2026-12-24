const $ = id => document.getElementById(id);
function useEnglish() {
  const preference = new URLSearchParams(location.search).get('lang')
    || document.cookie.match(/(?:^|; )urtube_lang=(zh|en)(?:;|$)/)?.[1];
  return preference ? preference === 'en' : !navigator.language.toLowerCase().startsWith('zh');
}
const en = document.documentElement && useEnglish();
if (en) {
  document.documentElement.lang = 'en';
  document.querySelector('main').replaceWith($('english').content);
  document.title = 'Processing monitor · urtube';
}
const t = (zh, english) => en ? english : zh;
const labels = en ? {
  gpt_classification: 'GPT classification', gemini_embedding: 'Gemini tag embeddings', channel_processing: 'Channel types',
  queued: 'Queued / resuming', running: 'Running', done: 'Done', failed: 'Failed', classification: 'Classification',
  embedding: 'Tag embeddings (batch)', channels: 'Channels', ready: 'Ready', empty: 'No interest', insufficient: 'Insufficient data',
  success: 'Successful', partial: 'Partial',
} : { gpt_classification: 'GPT 影片分類', gemini_embedding: 'Gemini tag 向量', channel_processing: '頻道類型處理', queued: '等待／續跑', running: '處理中', done: '工作完成', failed: '失敗', classification: '影片分類', embedding: 'tag 向量（本批）', channels: '頻道處理', ready: '可用', empty: '無此類興趣', insufficient: '資料不足', success: '成功', partial: '部分成功' };
const date = value => value ? new Date(value).toLocaleString(t('zh-TW', 'en-US'), { hour12: false }) : t('尚無紀錄', 'No records');
const number = value => Number(value || 0).toLocaleString(t('zh-TW', 'en-US'));
function node(tag, text, className) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; }
function row(body, cells) {
  const headers = body.closest('table').tHead.rows[0].cells;
  const tr = node('tr');
  cells.forEach((content, i) => {
    const td = node('td');
    td.dataset.label = headers[i].textContent;
    td.append(content instanceof Node ? content : node('span', String(content)));
    // On a phone each cell is a line; leave out the ones that say nothing.
    if (content === '–' || content?.dataset?.idle) td.dataset.idle = 'true';
    tr.append(td);
  });
  body.append(tr);
}
const needsAttention = user => user.job?.state === 'failed' || (user.job?.state === 'queued' && Boolean(user.job?.error));
// What may need a person first, finished work last.
const order = user => needsAttention(user) ? 0 : { running: 1, queued: 2 }[user.job?.state] ?? (user.job?.state === 'done' ? 4 : 3);
const REFRESH_INTERVAL = 30000, MAX_RETRY_INTERVAL = 120000;
let data, busy = false, timer, retryInterval = REFRESH_INTERVAL;
function renderUsers() {
  const genres = JSON.parse(document.querySelector('main').dataset.genres);
  const open = new Set([...$('users').querySelectorAll('details[open]')].map(detail => detail.dataset.account));
  const query = $('search').value.toLowerCase();
  const filter = $('state-filter')?.value || '';
  const users = data.users.filter(u => u.handle.toLowerCase().includes(query)
      && (!filter || (filter === 'active' ? ['running', 'queued', 'failed'].includes(u.job?.state) || Boolean(query) : filter === 'attention' ? needsAttention(u) : filter === 'none' ? !u.job : u.job?.state === filter)))
    .sort((a, b) => order(a) - order(b));
  $('users').replaceChildren();
  // Idle accounts are counted, not listed; searching still finds them.
  const idle = filter === 'active' && !query ? data.users.length - users.length : 0;
  $('folded').hidden = !idle;
  if (idle) {
    const done = data.users.filter(u => u.job?.state === 'done').length, all = node('button', t('列出所有帳號', 'List all accounts'));
    all.addEventListener('click', () => { $('state-filter').value = ''; renderUsers(); $('state-filter').focus(); });
    $('folded').replaceChildren(node('span', t(`另有 ${done} 個工作完成、${idle - done} 個尚未排程。`, `${done} finished and ${idle - done} unscheduled accounts are not listed. `)), all);
  }
  $('no-users').hidden = users.length > 0 || idle > 0;
  for (const user of users) {
    const job = user.job, p = job?.progress;
    const phase = node('div', p ? `${labels[p.phase] || p.phase} · ${number(p.processed)} / ${number(p.total)}`
      : job?.state === 'done' ? t('所有階段已完成', 'All stages complete')
      : job ? t('尚無階段進度', 'No progress reported') : t('尚未排程', 'Not scheduled'));
    if (p?.total) { const meter = node('progress'); meter.setAttribute('aria-label', phase.textContent); meter.max = p.total; meter.value = p.processed; phase.append(meter); }
    const profile = node('div', user.usable ? t('已有可用類別', 'Usable interests') : t('尚無可用類別', 'No usable interests'), user.usable ? 'good' : 'warn');
    if (user.profile) {
      const detail = node('details');
      (job?.state === 'done' ? detail : profile).append(node('small', `${number(user.profile.processedVideos)} / ${number(user.profile.totalVideos)} ${t('部影片', 'videos')} · ${user.currentVersion ? t('目前版本', 'current version') : t('舊版本', 'old version')}`));
      detail.dataset.account = user.handle; detail.open = open.has(user.handle);
      detail.prepend(node('summary', t('查看九類狀態', 'All nine interests')));
      for (const genre of data.genres) {
        const value = user.profile.genres[genre];
        const status = value?.status === 'partial' ? t('部分資料可用', 'Partial data') : labels[value?.status] || t('尚未建立', 'Unavailable');
        const coverage = Number.isFinite(value?.retainedCoverage) ? `${(100 * value.retainedCoverage).toFixed(1)}%` : t('尚無紀錄', 'No records');
        detail.append(node('small', `${genres[genre] || genre} · ${status} · ${value?.clusterCount ?? 0} ${t('個群集', 'clusters')} · ${genre === 'channel type' ? t('影片類型辨識率', 'Type recognition') : t('群集涵蓋標籤權重', 'Tag weight coverage')} ${coverage}`));
      }
      detail.append(node('small', t('有群集且覆蓋率達 50% 為可用。未達門檻仍可提供暫定分數。覆蓋率不代表所有影片皆已成功分類。','Clusters with at least 50% coverage are usable. Lower coverage can still yield provisional scores. Coverage does not mean all videos were classified.')));
      detail.append(node('small', `${t('建立於', 'Built')} ${date(user.profile.builtAt)}`));
      profile.append(detail);
    }
    if (!job || job.state === 'done') phase.dataset.idle = 'true';
    const error = node('div', `${job?.attempts || 0} ${t('次失敗', 'failures')}`);
    if (!job?.attempts && !job?.error) error.dataset.idle = 'true';
    if (job?.error) error.append(node('small', job.error));
    if (job?.state === 'queued' && job.retry_at > data.now) error.append(node('small', `${t('下次', 'Next')} ${date(job.retry_at)}`));
    const retry = node('button', t('重試', 'Retry')); retry.disabled = !job || job.state === 'running' || job.state === 'done';
    if (retry.disabled) retry.dataset.idle = 'true';
    retry.addEventListener('click', async () => { retry.disabled = true; try {
      const response = await fetch(`/api/matching-v3/admin/retry/${user.id}`, { method: 'POST' });
      if (!response.ok) throw new Error(t('重試未成功，請重新登入或更新狀態。', 'Retry failed. Sign in or refresh the status.'));
      $('feedback').textContent = `${user.handle} ${t('已重新排程，沿用成功快取。','rescheduled. Successful results are reused.')}`; await refresh();
    } catch (error) { $('feedback').textContent = error.message; } finally { retry.disabled = false; } });
    row($('users'), [user.handle, node('span', labels[job?.state] || t('尚未排程', 'Not scheduled'), needsAttention(user) ? 'warn' : ''), phase, profile, error, retry]);
  }
}
function render() {
  $('cards').replaceChildren();
  const fresh = data.heartbeat && data.now - data.heartbeat < 60000;
  const attention = data.users.filter(needsAttention).length;
  const failedCalls = data.recent.filter(row => row.status === 'failed').reduce((sum, row) => sum + row.calls, 0);
  // One verdict first; the reasons follow it.
  const trouble = !fresh || attention > 0 || failedCalls > 0;
  $('attention').textContent = [
    !fresh ? t('背景工作沒有回應', 'Worker not responding') : attention ? t(`${attention} 個帳號需要處理`, `${attention} accounts need attention`) : failedCalls ? t(`${failedCalls} 次操作失敗，沒有帳號受影響`, `${failedCalls} failed operations, no accounts affected`) : t('一切正常', 'All clear'),
    fresh ? t('背景工作有回應', 'worker responding') : t('尚無近期心跳，請檢查服務', 'no recent heartbeat, check the worker'),
  ].join(' · ');
  $('attention').className = trouble ? 'warn' : 'good';
  // The failure line below says it with a link; one banner is enough.
  $('attention').hidden = fresh && !attention && failedCalls > 0;
  $('failures').hidden = !failedCalls;
  if (failedCalls) {
    const latest = data.operations.find(event => event.status === 'failed');
    const link = node('a', t('查看該筆操作', 'See the operation')); link.href = latest ? '#failed-operation' : '#recent';
    $('failures').replaceChildren(node('span', t(`近 5 分鐘 ${failedCalls} 次操作失敗`, `${failedCalls} failed operations in 5 minutes`) + (latest ? ` · ${labels[latest.kind] || latest.kind}${latest.error ? ` · ${latest.error}` : ''} ` : ' ')), link);
  }
  for (const [label, value, note] of [
    [t('尚待完成工作', 'Pending jobs'), data.users.filter(u => u.job?.state !== 'done').length, t('含未排程、等待、處理中與失敗','Unscheduled, queued, running and failed')],
    [t('有可用類別的輪廓', 'Usable profiles'), data.users.filter(u => u.usable).length, t(`共 ${data.users.length} 個使用者`, `${data.users.length} accounts total`)],
    [t('影片分類快取', 'Classification cache'), data.cache.find(c => c.kind === 'classification')?.count, t('全站共用，跨帳號去重', 'Shared across accounts')],
    [t('Gemini 向量快取', 'Gemini cache'), data.cache.find(c => c.kind === 'embedding')?.count, t('已寫入資料庫的標籤向量', 'Stored tag vectors')],
  ]) { const card = node('div', label, 'card'); card.append(node('strong', number(value), 'value'), node('small', note)); $('cards').append(card); }
  const limit = number(data.backfillVideoLimit || 2000);
  $('worker').textContent = t(
    `最後心跳 ${date(data.heartbeat)} · ${data.concurrency} 個並行工作 · 每人補算最新 ${limit} 部 · 分類最多 ${data.batchSize} 部／批 · 請求模型 ${data.classificationModel} / effort ${data.reasoningEffort}`,
    `Last heartbeat ${date(data.heartbeat)} · ${data.concurrency} concurrent jobs · Latest ${limit} videos per account · Up to ${data.batchSize} videos per batch · Model ${data.classificationModel} / effort ${data.reasoningEffort}`);
  $('worker').className = fresh ? 'good' : 'warn';
  $('budget').textContent = t(
    `今日操作 ${number(data.budget.calls)} · ${data.dailyLimit ? `每日上限 ${number(data.dailyLimit)}` : '目前未設每日上限（暫時開放）'} · 日界線為台灣時間上午 8 點`,
    `${number(data.budget.calls)} operations today · ${data.dailyLimit ? `Daily limit ${number(data.dailyLimit)}` : 'Daily limit temporarily lifted'} · Resets at 08:00 Taiwan time`);
  $('providers').replaceChildren();
  for (const kind of ['gpt_classification', 'gemini_embedding', 'channel_processing']) {
    const stats = data.recent.filter(r => r.kind === kind), success = stats.find(r => r.status === 'success');
    const cacheKind = { gpt_classification: 'classification', gemini_embedding: 'embedding', channel_processing: 'channel' }[kind];
    row($('providers'), [labels[kind], number(stats.reduce((sum, s) => sum + s.calls, 0)), number(stats.reduce((n, r) => n + (r.valid_items ?? 0), 0)), `${number(stats.find(r => r.status === 'partial')?.calls)} / ${number(stats.find(r => r.status === 'failed')?.calls)}`, success?.average_ms != null ? `${(success.average_ms / 1000).toFixed(2)} ${t('秒', 's')}` : '–', date(data.cache.find(c => c.kind === cacheKind)?.latest)]);
  }
  renderUsers(); $('events').replaceChildren();
  for (const event of data.operations) row($('events'), [date(event.started_at), labels[event.kind] || event.kind, `${number(event.valid_items ?? (event.status === 'success' ? event.items : 0))} / ${number(event.items)}`, event.status === 'running' && data.now - event.started_at > 180000 ? t('中斷／逾時','Interrupted / timed out') : (labels[event.status] || event.status) + (event.error ? ` · ${event.error}` : ''), event.finished_at ? `${((event.finished_at - event.started_at) / 1000).toFixed(1)} ${t('秒', 's')}` : '–', tokenText(event), timingText(event), rateText(event)]);
  const failed = data.operations.findIndex(event => event.status === 'failed');
  if (failed >= 0) { $('events').rows[failed].id = 'failed-operation'; $('events').rows[failed].classList.add('failed'); }
}
function timingText(event) {
  const u = event.usage_json ? JSON.parse(event.usage_json) : null;
  return u?.requestMs !== undefined ? `${(u.queueMs / 1000).toFixed(2)} / ${(u.requestMs / 1000).toFixed(2)} ${t('秒', 's')}` : '–';
}
function rateText(event) {
  const u = event.usage_json ? JSON.parse(event.usage_json) : null;
  const tokens = u?.outputTokens ?? u?.estimatedOutputTokens;
  const ms = u ? u.queueMs + u.requestMs : 0;
  return tokens != null && ms > 0 ? `${u.outputTokens == null ? t('估算 ', 'Est. ') : ''}${(tokens * 1000 / ms).toFixed(1)}` : '–';
}
function tokenText(event) {
  if (!event.usage_json) return '–';
  const usage = JSON.parse(event.usage_json);
  if (usage.inputTokens !== null && usage.outputTokens !== null) return `${number(usage.inputTokens)} / ${number(usage.outputTokens)}`;
  if (usage.estimatedInputTokens != null) return `${t('估算', 'Est.')} ${number(usage.estimatedInputTokens)} / ${usage.estimatedOutputTokens == null ? '–' : number(usage.estimatedOutputTokens)} (o200k_base)`;
  return `${t('供應商未回傳，文字字元','Not reported. Characters')} ${number(usage.inputCharacters)} / ${number(usage.outputCharacters)}`;
}
async function refresh() {
  clearTimeout(timer);
  if (busy || document.hidden) return;
  busy = true;
  try {
    const response = await fetch('/api/matching-v3/admin', { cache: 'no-store', signal: AbortSignal.timeout(35000) });
    if (!response.ok) throw new Error(response.status === 401 ? t('登入已過期，請回配對頁重新登入。','Session expired. Sign in again from Matches.') : response.status === 403 ? t('此帳號沒有管理員權限。', 'Administrator access required.') : t('暫時無法取得資料', 'Data temporarily unavailable'));
    data = await response.json(); render(); $('connection').textContent = `${t('已連線 · 資料更新於', 'Connected · Updated')} ${date(data.sampledAt ?? data.now)}`;
    retryInterval = REFRESH_INTERVAL;
  } catch (error) {
    retryInterval = Math.min(retryInterval * 2, MAX_RETRY_INTERVAL);
    $('connection').textContent = `${error.message} · ${t('以下可能為上次資料，稍後自動重試。', 'Showing the last snapshot if available. Retrying automatically.')}`;
  } finally {
    busy = false;
    if (!document.hidden) timer = setTimeout(refresh, retryInterval);
  }
}
document.addEventListener('visibilitychange', () => {
  clearTimeout(timer);
  if (!document.hidden) refresh();
});
$('refresh').addEventListener('click', refresh); $('search').addEventListener('input', () => data && renderUsers()); refresh();
