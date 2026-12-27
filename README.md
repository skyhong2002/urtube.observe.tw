# urtube — 以真實行為資料找到長期同好的交友網站

**正式網址：[urtube.observe.tw](https://urtube.observe.tw)** · [原始碼](https://github.com/skyhong2002/urtube.observe.tw) · [第三方來源與授權](THIRD_PARTY_NOTICES.md)

urtube 是以 **behavioral matching** 為核心的 **data-driven 交友網站**，透過使用者授權的真實行為資料，協助人們找到長期具有共同興趣與喜好的朋友。目前從 YouTube 觀看紀錄出發，分析持續關注的主題、創作者與偏好變化，將這些線索轉化為同好探索與交流的起點。

[![urtube — 讓真實的喜好，成為相遇的起點。](og.png)](https://urtube.observe.tw)

## 問題與目標

認識一個人之後，如何知道彼此有哪些能持續交流的共同興趣？對於希望透過共同喜好建立友誼的人，個人介紹與自填標籤提供了初步線索；urtube 進一步從日常反覆觀看、學習與追蹤的行為，理解一個人持續投入的興趣，讓彼此的共同喜好有具體的生活依據。

urtube 希望以真實行為資料提升同好探索的準確度，找出長期具有共同興趣與喜好的族群，讓使用者更容易遇見有共同話題、值得持續認識的人。這是應用程式與網站的核心方向：從實際行為理解偏好，從共同偏好建立連結，再透過交流發展友誼。

日常累積的觀看紀錄，也保存了不同時間點的關注與探索。透過跨時間的興趣洞察，使用者可以回顧自己在不同年齡與人生階段接觸過的內容，重溫當時的經歷，理解喜好如何延續與改變。Legacy 配對投影使用最近 90 天的共通主題與頻道資料；v3 主題配對依已授權的最新 5,000 部不同影片建立語意輪廓，不跟隨儀表板日期範圍；私人興趣地圖協助使用者理解配對依據，長期興趣的穩定性則是後續配對方法的發展重點。

在 AI 與 Agent 日益融入生活的時代，urtube 希望讓這些真實行為資料成為認識彼此的起點：從回顧自己的經歷，到找到志同道合的夥伴，拓展原有生活圈之外的社交機會，建立能持續交流的友誼。後續將透過使用者對共同興趣推薦的回饋、好友邀請接受率，以及經同意回報的持續交流情形，評估配對品質與長期連結的價值。

## 核心功能

| 功能 | 使用者可以做什麼 |
| --- | --- |
| 授權匯入與進度 | Google 登入後，使用 Chrome 擴充功能或 Google Takeout ZIP 匯入紀錄，查看可持續更新的背景處理狀態。 |
| 私人興趣洞察 | 查看觀看時間、頻道與影片、影片內容關鍵字，以及不同時間範圍的主題趨勢，理解自己的偏好與配對依據；也能看到看過的影片在頻道訂閱數與影片觀看數上的分布。 |
| 興趣演化史 | 從自己的 Insights 選擇目前期間或全部紀錄，按主題回看最早收錄月份、連續觀看、升溫、高峰、沉寂與回歸。展開卡片可看每月占比、估計時間、代表頻道和影片。 |
| AI 興趣分類 | AI 依公開影片資訊將觀看內容整理為興趣主題；資訊不足時標示「無法判斷」，不強行歸類。 |
| 近期同好探索 | 以最近 90 天的共同主題與頻道喜好推薦同好，顯示整體契合度並提供比較；另可選擇音樂、運動、遊戲等內容類別，依語意興趣群的分布相似度找同好（主題合拍度）。資料不足、處理中或沒有候選人時顯示對應狀態。 |
| 好友與 Blend | 私人帳號接受好友邀請後，雙方可查看總覽、洞察與 Blend；登入使用者也可直接與公開帳號進行 Blend。 |
| 資料控制 | 關閉配對、撤回關係、設定儀表板公開性，以及匯出資料或自行刪除帳號與資料。 |

Overview呈現常看的主題、頻道與興趣變化，搭配可播放的排行動畫，幫助使用者回顧不同時期的關注。本人也可在頁面底部查看最近觀看紀錄。

### 最短使用流程

1. 開啟正式站，選擇 **Sign up / sign in** 並使用自己的 Google 帳號；若服務暫停註冊，先從導覽列查看 **Public member example**（公開成員實例）。
2. 依引導設定使用者名稱；安裝擴充功能同步，或在 **Account** 的 Takeout 匯入區上傳 ZIP。
3. 查看處理進度，再到私人儀表板確認洞察；公開影片資訊或模型尚未處理完時，結果可能不完整。
4. 依首次使用引導確認配對設定，進入 **Matches**。私人帳號先選擇「加好友」，對方接受後可看總覽、洞察與 Blend；公開帳號可直接進行 Blend。
5. 在 **Account** 管理資料與配對。新註冊帳號的儀表板預設私人，好友探索（配對）預設關閉；首次使用引導會先預覽開啟後他人可見的內容，儲存前不會公開任何資料。兩項設定彼此獨立，可隨時調整。

請使用自己的 Google 帳號登入。導覽列的 Public member example（公開成員實例）是實例擁有者允許公開的真實頁面；本機合成示範則使用虛構資料，見下方安裝指南。

## 系統架構

```mermaid
flowchart LR
    Ext[Chrome 擴充功能 / Takeout ZIP] --> Ingest[ingest 服務]
    Ingest --> Personal[(每人一個 SQLite 檔)]
    YT[YouTube Data API 公開影片資訊] --> Worker[worker：metadata、興趣整理、AI 分類]
    Personal --> Worker
    Worker --> Personal
    Worker --> Registry[(共用 registry：帳號、好友、90 天配對投影)]
    Personal --> V3[matching-worker：GPT genre 分類 + Gemini tag 向量]
    V3 --> Cache[(共用分類 / 向量快取與九類輪廓)]
    Cache --> Compute[matching-compute：compact medoid + optimal transport]
    App[app 網站] --> Personal
    App --> Registry
    App --> Compute
    App --> User[私人洞察 / Matches / Blend]
```

網站（app）負責登入、頁面與好友互動；ingest 接收擴充功能與 Takeout 匯入；worker 補齊公開影片資訊、整理興趣並執行私人 AI 分類；matching-worker 與 matching-compute 負責主題配對的分類、向量與數值計算。每位使用者的原始紀錄存在自己的 SQLite 檔；共用 registry 只保存帳號、好友關係與有界的配對投影；共用快取只存公開影片的分類與 tag 向量。正式站以 Docker Compose 執行以上服務，經 Cloudflare Tunnel 對外，由 CI 建置映像後以 Komodo 部署。

AI 分類使用公開影片資訊，例如標題、頻道名稱與描述；搜尋紀錄與觀看時間保留在個人資料中。資訊不足時顯示「無法判斷」。

私人帳號接受好友邀請後，雙方可看總覽、洞察與 Blend。公開帳號的總覽與洞察可供訪客閱讀，登入使用者可直接進行 Blend；詳細觀看紀錄與回顧由本人管理。切換為公開帳號後，既有好友邀請仍可接受、拒絕或撤回。配對參與、好友關係與頁面公開性可在帳號設定中調整。

| 誰 | 總覽、洞察 | 觀看紀錄、回顧 | Blend | 出現在 Matches 候選 |
| --- | --- | --- | --- | --- |
| 本人 | ✓ | ✓ | — | — |
| 好友（雙方開啟配對且已接受邀請） | ✓ | — | ✓ | — |
| 其他登入使用者，對方為公開帳號 | ✓ | — | ✓ | 僅在雙方都開啟配對時 |
| 其他登入使用者，對方為私人帳號 | — | — | — | 僅在雙方都開啟配對時，只顯示對方同意揭露的主題 |
| 未登入訪客 | 僅公開帳號 | — | — | — |

「興趣演化史」是 Insights 裡的本人專屬入口。即使儀表板公開、已成為好友或持有儀表板金鑰，也需要登入該帳號才能查看。最早紀錄限於所選期間已匯入且能辨識主題的觀看。補匯和分類更新可能改變結果，詳見[計算依據與限制](docs/interest-history.md)。

註冊預設由 `tests/onboarding.test.ts` 驗證；頁面存取規則改變時，請同步更新此表。

## 使用技術

| 類型 | 技術／服務 | 用途 |
| --- | --- | --- |
| Sponsor 技術 | OpenAI GPT | 共用 gateway 以 `sky-fast` 處理主題配對分類，以 `sky-quality` 整理個人興趣，實際模型由服務端決定。 |
| Sponsor 技術 | Google Gemini embedding | 進行語意分析，理解內容與興趣之間的關聯，支援同好探索。 |
| 前端 | HTML、CSS、JavaScript、SVG | 呈現興趣洞察、時間趨勢、好友頁面與互動圖表。 |
| 後端 | TypeScript、Node.js、Hono | 處理帳號、匯入、背景分析與好友互動。 |
| 資料庫 | SQLite | 分開保存個人紀錄，支援匯出與備份。 |
| 資料來源 | YouTube、Google Takeout、Chrome 擴充功能 | 匯入本人授權的觀看紀錄與取得公開影片資訊。 |
| 部署 | Docker Compose、Cloudflare Tunnel | 執行網站與背景服務，提供對外連線。 |

AI 協助整理興趣，行為資料支持同好探索，時間趨勢則讓使用者看見喜好的持續與改變。這些能力共同支援從理解自己、發現共同話題，到建立好友關係的交友體驗。

## 安裝與執行

需要 Git、Node.js 22.13 以上與 npm。以下指令適用於 macOS／Linux；完整自架方式見下方展開說明。

### 1. 取得專案與安裝依賴

```bash
git clone https://github.com/skyhong2002/urtube.observe.tw.git
cd urtube.observe.tw
npm ci
npm run check
```

`npm run check` 執行 TypeScript 檢查與測試。依賴確切版本由 `package-lock.json` 決定。`npm run test:layout` 另外在瀏覽器量測公開頁與已登入頁面的版面（需要 Chromium，見 CONTRIBUTING.md）。

### 2. 先體驗不需憑證的合成示範

以下使用 Python 3.12。2026-12-27 在全新 Linux x86-64 clone（`8c08901`，Node 24.15.0、npm 12.0.2、Python 3.12.16）實測，`npm run check` 通過 735 項，未連接數值服務時跳過 2 項整合測試。以 hash 鎖定依賴後，Python 測試 16 項通過。依 CI 設定接上本機數值服務重跑，Node 測試 737 項全過。啟動示範並使用 Alice 的本機連結，`/matches`、`/matches?view=topics` 與 Music、Education 配對請求均回傳 HTTP 200，取得 2 名合成候選人。

```bash
python3.12 -m venv /tmp/urtube-demo-venv
/tmp/urtube-demo-venv/bin/pip install --require-hashes -r services/matching-compute/requirements.txt
DEMO_PYTHON=/tmp/urtube-demo-venv/bin/python npm run demo:matching
```

終端會輸出 Alice、Bob、Carol、新成員、等待處理與失敗帳號的本機登入連結，預設 `http://127.0.0.1:4317`。用不同瀏覽器 profile 分別開啟，可操作候選、好友邀請、Blend 與撤回，以及 v3 主題配對（選擇主題 → 分數 → Blend）。v3 profile 由實際 worker 流程以確定性的替身分類器、替身 embedding，以及本機真正的 Python compact-medoid／精確 transport 服務產生，需先安裝上述鎖定依賴，不需任何 API key；Carol 的觀看紀錄未完整同步，用來展示暫定分數與資料狀態說明。連結只供本機示範，請勿公開；Ctrl-C 關閉，重啟會重設示範資料。此模式使用合成資料體驗配對流程；使用自己的帳號與觀看紀錄，請依下方指南設定。

<details>
<summary>完整自架指南：帳號設定、資料匯入、服務啟動與部署</summary>

### 3. 設定自己的本機實例

在新的 checkout 複製設定檔；已有 `.env` 時請直接編輯，勿覆蓋既有金鑰。

```bash
cp .env.example .env
node --input-type=module <<'JS'
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
let env = readFileSync('.env', 'utf8');
const values = {
  PUBLIC_BASE_URL: 'http://localhost:3000',
  OWNER_NAME: 'Local Example',
  OWNER_HANDLE: 'local-example',
  SIGNUP_ENABLED: 'true',
};
for (const key of ['INGEST_TOKEN', 'YOUTUBE_CAPTURE_TOKEN', 'YOUTUBE_PRIVATE_DATA_KEY']) {
  values[key] = randomBytes(48).toString('base64url');
}
for (const [key, value] of Object.entries(values)) {
  env = env.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);
}
writeFileSync('.env', env, { mode: 0o600 });
chmodSync('.env', 0o600);
JS
```

這段只適用於首次建立實例；既有資料的加密金鑰不能重新產生。它不會把金鑰印到終端。`.env` 已被 Git 忽略。

| 設定 | 何時需要／如何設定 |
| --- | --- |
| `PUBLIC_BASE_URL` | 本機使用 `http://localhost:3000`；正式部署填自己的 HTTPS origin，用來建立 callback 與 cookie 設定。 |
| 三個安全金鑰 | 上方指令會建立；各至少 32 字元，服務共用同一份設定。 |
| `GOOGLE_LOGIN_CLIENT_ID`、`GOOGLE_LOGIN_CLIENT_SECRET` | 真實帳號登入必填。在 [Google Cloud Console](https://console.cloud.google.com/) 建立專案、設定 OAuth 同意畫面／測試使用者，再建立 Web application OAuth client；Authorized redirect URI 填 `http://localhost:3000/auth/google/callback`。登入使用 `openid email profile` 取得帳號身分與頭像；既有帳號需重新登入以補齊頭像網址。 |
| `YOUTUBE_API_KEY` | 補齊公開影片／頻道 metadata 時需要；在同一控制台啟用 YouTube Data API v3 並建立適用伺服器呼叫的 API key。沒有 metadata 會限制分類與配對。 |
| `AI_CLASSIFICATION_ENABLED`、`AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL` | AI 分類需要全部設定；enabled 設為 `true`，base URL 指向服務的 `/v1` 根路徑，model 填該服務實際可用名稱。預設關閉。自架服務亦需符合程式要求的 API key 設定。 |
| `GOOGLE_DATA_PORTABILITY_CLIENT_ID`、`GOOGLE_DATA_PORTABILITY_CLIENT_SECRET` | 選用的定期匯入；callback 為 `<PUBLIC_BASE_URL>/api/ingest/youtube/oauth/callback`。需要 API 啟用、適用 scopes 與 Google 要求的驗證；現行實作僅供 instance owner 使用。 |
| `SIGNUP_ENABLED`、`MAX_USERS`、`MAX_USER_DATABASE_MB` | 範例預設關閉註冊、最多 25 人、每人 512 MiB；上方本機初始化開啟註冊。可依實例容量調整。 |
| `DATABASE_PATH`、`USERS_DATABASE_PATH` | 未設定時為 `./data/urtube.sqlite`、`./data/users.sqlite`，其他帳號資料在 `./data/users/`。各服務須從同一專案目錄啟動。 |
| `AI_TIMEOUT_MS`、`AI_CONCURRENCY` | 預設單次 60 秒、最多 4 個模型請求併發；依實際服務調整並留意用量。 |
| `TAKEOUT_MAX_ARCHIVE_MB`、`TAKEOUT_MAX_UNCOMPRESSED_MB`、`TAKEOUT_UPLOAD_CONCURRENCY`、`TAKEOUT_TEMP_DIR` | Takeout ZIP 上限預設 2048 MB，串流寫入暫存檔（預設系統暫存目錄，匯入後即刪除）；只解壓觀看／搜尋紀錄，解壓後上限 250 MB；每個程序同時 1 個上傳／匯入。暫存目錄需容得下最大的 ZIP。 |
| `URTUBE_REVISION` | 映像建置時注入的 commit SHA（CI 以 build-arg 傳入），`/healthz` 的 `version` 會回報；未注入時為 `unknown`。 |

完整設定見 [`.env.example`](.env.example)。Google 的設定步驟與條款見 [OAuth Web server 指南](https://developers.google.com/identity/protocols/oauth2/web-server)、[YouTube API 啟用指南](https://developers.google.com/youtube/v3/getting-started)及 [Data Portability 前置作業](https://developers.google.com/data-portability)。

### 4. 啟動 app、ingest 與 worker

在三個終端中，分別從專案根目錄執行：

```bash
# 終端一：網站
PORT=3000 node --env-file=.env --import tsx src/index.ts
```

```bash
# 終端二：擴充功能／API 匯入服務
PORT=3001 node --env-file=.env --import tsx src/ingest.ts
```

```bash
# 終端三：影片資訊、興趣整理與配對背景工作
node --env-file=.env --import tsx src/youtube-worker.ts
```

`--env-file` 明確載入設定；原始 npm scripts 不會自行讀取 `.env`。app 與 ingest 必須使用不同 port。開啟 [本機網站](http://localhost:3000)，用 Google 登入後，在 Account 上傳自己的 Takeout ZIP。取得 ZIP 時到 [Google Takeout](https://takeout.google.com/) 選擇 YouTube and YouTube Music 內的觀看歷史，匯出後保留 ZIP 結構。此瀏覽器匯入路徑直接使用 app，不需要將本機擴充功能改成其他網域。

正式版擴充功能連接 `urtube.observe.tw`。本機開發版支援 `http://localhost:19080`，由該網站的 `/extension.zip` 下載，操作見[本機擴充功能指南](docs/LOCAL_DEVELOPMENT.md#本機掃描資料)。獨立開發使用 `compose.local.yml` 與自己的 `.env.local`；`compose.production-data.yml` 用於共用正式資料。上述 `localhost:3000` 與下方 `localhost:18080` 流程使用 Account 的 Takeout 匯入。其他自訂網域需調整擴充功能權限與端點設定。Google OAuth、真實帳號匯入、Data Portability 與實際模型呼叫仍需具備相應憑證後驗證；本次已實測合成匯入、儀表板、雙帳號示範入口與四服務啟動。

**資料可見性：**首次啟動建立的 instance owner 是公開 Example dashboard；`youtube:import` CLI 寫入該 owner archive。私人歷史應使用 Google 登入後的 Account 匯入，避免誤放進公開示範帳號。

```bash
curl -fsS http://localhost:3000/healthz
curl -fsS http://localhost:3001/healthz
# 額外確認 worker、備份及各帳號資料狀態；不完整時可回傳 503
curl -sS http://localhost:3000/readyz
```

沒有啟動備份或尚未完成外部服務設定時，`/readyz` 不一定成功；`/healthz` 成功只表示存活。需要本機定時備份時另開終端：

```bash
URTUBE_BACKUP_DIRECTORY=./backups node --env-file=.env --import tsx scripts/backup-worker.ts
```

### 5. Docker Compose

先完成 `.env` 設定。本機 Compose 的 app 位址改為 `http://localhost:18080`，並將 Google OAuth callback 一併改成此 origin；ingest 使用 `http://localhost:18081`。正式站則使用自己的 HTTPS origin。

```bash
docker compose config --quiet
docker compose up -d --build
docker compose ps
curl -fsS http://localhost:18080/healthz
curl -fsS http://localhost:18081/healthz
docker compose logs --tail=50 app ingest worker backup
# 停止服務，保留資料 volume
docker compose down
```

Compose 會啟動四個服務，資料存於 `urtube-data` volume，備份預設在宿主機 `./backups`。正式對外服務仍需反向代理／Tunnel 設定；`/api/ingest/*` 應導向 `18081`，其餘導向 `18080`。本機模型若跑在宿主機，容器端的 `AI_BASE_URL` 須使用容器可達位址；app／worker 已設定 `host.docker.internal` 映射。

### 故障排除與維運

| 現象 | 檢查方式 |
| --- | --- |
| 無法 Google 登入／redirect mismatch | 比對 `.env` 的 origin、Google Console callback 與瀏覽器實際網址；確認測試帳號、client ID／secret 與註冊設定。 |
| `EADDRINUSE` | app／ingest 分別使用 3000／3001；Compose 使用 18080／18081。先確認連接埠沒有其他服務。 |
| AI／metadata 沒進度 | 確認 worker 運作、API key、模型名稱、endpoint、配額與 timeout；依畫面的失敗／重試狀態排查。 |
| Takeout 被拒絕 | 使用包含觀看歷史的原始 ZIP，每個上限 2 GB（`TAKEOUT_MAX_ARCHIVE_MB`）；超過 90 MB 的檔案由瀏覽器分段上傳。Google 分割成多個 ZIP 時逐一上傳，只有含 watch-history 的那個是必要的。依錯誤訊息檢查格式、帳號儲存容量與暫存空間；429 表示另一個匯入進行中。 |
| 看不到配對人選 | 檢查配對開關、匯入與處理進度，以及近期觀看資料是否充足；公開帳號可直接進行 Blend。 |
| readiness 503 | 查看 `/readyz` 的各項結果、worker heartbeat 與備份狀態，不只看網站是否能打開。 |

</details>

進一步設定見[部署與備份指南](CUTOVER_RUNBOOK.md)、[AI 服務設定](docs/ai-gateway.md)及[資料使用說明](YOUTUBE_BOUNDARY.md)。

## 作品展示

- **正式作品：[https://urtube.observe.tw](https://urtube.observe.tw)**。
- **評選影片：[觀看 Demo](https://youtu.be/DwJpR0RI4Vg)**。
- 不登入可由首頁導覽開啟 Public member example（公開成員實例，真實公開資料）；可重設的合成示範（含 v3 主題配對）使用 `npm run demo:matching`。
- 展示操作與證據整理見 [Demo runbook](docs/demo-runbook.md)。

## 限制與未來工作

- 洞察品質取決於匯入紀錄的完整程度，以及影片資訊的可取得性；觀看時間包含估計值。
- 頻道規模與影片熱門度分布使用最近一次的公開統計快照（觀看數最多每日更新一次，久未觀看的影片每季更新），不是觀看當時的熱門程度；隱藏或取不到的數字列為未知。
- 目前配對著重最近 90 天的興趣。資料不足或合適成員較少時，需要更多紀錄與參與者才能提供有用的推薦。
- Google 登入、影片資訊與 AI 分類需要外部服務設定。大量歷史資料的處理時間、成本與使用體驗仍待進一步實測。
- 後續將加強共同興趣的理解與呈現，探索長期喜好的穩定性，並透過使用者回饋改善配對品質。
- 配對效果與使用價值目前只有合成資料的可重跑評估（`npm run eval -- matching`、`npm run eval -- funnel`）；合成 relevance 不代表真實有用，人工標註與長期效果仍待驗證，見[評估說明](docs/evaluation.md)。
- 兩個發布映像都附 [SBOM 與來源證明](THIRD_PARTY_NOTICES.md#取得發布映像的-sbom-與來源證明)。舊 gateway shim 的來源、analysis.tw 資料授權與原始 OG 圖片渲染環境仍待確認。

## 隱私與資料管理

資料使用方式見[隱私權政策](https://urtube.observe.tw/privacy)。帳號與資料可在帳號設定頁自行刪除，確認時需輸入目前的影片數量；刪除前可先匯出自己的資料。若無法登入，請使用註冊帳號時的電子郵件，寄信至 [me@skyhong.tw](mailto:me@skyhong.tw) 由團隊協助處理。

自己的其他工具（例如跨平台時間統計）可以透過 `GET /u/<handle>/intervals.json` 取得每一筆觀看的時鐘區間：`watchedAt`、擴充功能實測的 `actualWatchedSeconds`、以及儀表板估計的 `estimatedWatchSeconds`。這個端點只接受 dashboard token（`?key=`、cookie 或 `Authorization: Bearer`），把儀表板設成公開並不會開放它；可用 `since` 與 `limit` 分頁，回應的 `nextSince` 是下一次的起點，因為最新幾筆的估計值會隨後續活動修正，建議每次從檢查點往前多拉一天再以 `eventId` 覆寫。

## 第三方服務、資料與素材

套件、AI 服務、Google／YouTube 資料、頻道標籤、頭像與專案素材的來源及授權，集中於 [第三方來源與授權聲明](THIRD_PARTY_NOTICES.md)。

使用者觀看歷史依本人授權使用，公開展示請使用合成資料。

## 團隊成員

| 姓名 | GitHub | 分工 |
| --- | --- | --- |
| Buffett Lin | [@Buffett111](https://github.com/Buffett111) | 前端互動、配對體驗與功能測試 |
| Takala | [@TakalaWang](https://github.com/TakalaWang) | AI 興趣分析、資料處理與配對功能 |
| Jacob | [@JacobLinCool](https://github.com/JacobLinCool) | 產品定位、技術文件與來源授權整理 |
| Hawks | [@Sean-Hawks](https://github.com/Sean-Hawks) | 專案協作流程與文件規範 |
| Sky Hong | [@skyhong2002](https://github.com/skyhong2002) | 全端開發、系統整合與服務部署 |

## License

專案程式與文件採用 [MIT License](LICENSE)，著作權聲明為 `Copyright (c) 2026 urtube contributors`。第三方套件、服務、資料與素材依各自授權或條款處理，請一併閱讀 [第三方來源與授權聲明](THIRD_PARTY_NOTICES.md)。
