# 劉長利個人門戶、DNS 監控控管與六角戰棋平台 (`about-me`)

本專案整合 **個人履歷門戶網站**、**會員與後台權限管理系統**、**跨設備 DNS 監控與本機域名時間控管中心**，以及 **魔獸世界紀元六角戰棋（Wesnoth Web）**。前端採用 React 19 + TypeScript + Vite 建置並部署於 Firebase Hosting 雙站點；後端採用 Laravel 11 + SQLite，部署於 Google Cloud Run（`asia-east1`，透過 GCS Fuse 持久化資料庫）。

---

## 🌟 核心功能模組

### 1. 個人履歷門戶與待辦事項
- **分頁導覽**：關於我、框架與技術、工作經歷、背景與理念、本機待辦事項（支援新增、內嵌編輯、日期、篩選與 `localStorage` 持久化）。

### 2. 統一會員與管理後台（Laravel Sanctum）
- **封閉式帳號管理**：不開放外部自助註冊，由管理員於後台建立與管理會員帳號（系統啟動時自動依 `.env` 引導預設管理員）。
- **安全與權限控制**：
  - Bearer Token 認證＋前後端雙重 **1 小時閒置自動登出**與跨分頁同步。
  - 三項獨立功能權限即時開關：`can_access_dns`（DNS 狀態）、`can_access_quota`（本機時間控管）、`can_access_wesnoth`（六角戰棋）。
  - 「六角戰棋」與「⏱️ 時間控管」頁籤皆於具備權限時才顯示。

### 3. 跨設備 DNS 監控面板（`DNS 狀態`）
- **遠端設備安全上傳**：`POST /api/dns` 支援 RSA-2048（OAEP）加密傳輸，搭配 [liuchangli0107-dev/dns-monitor](https://github.com/liuchangli0107-dev/dns-monitor) 採集端定期回報。
- **即時與明細查詢**：
  - 每 10 秒輪詢 `GET /api/dns` 顯示各設備最新狀態。
  - 支援可展開明細表（`GET /api/dns/logs`），提供設備、網域關鍵字、日期篩選、多欄位排序與每頁 `25 / 50 / 100` 筆切換。
  - 支援篩選結果 **UTF-8 BOM CSV 匯出**（`GET /api/dns/logs/export`）。
- **本機直讀整合**：於本機環境（`local`）自動偵測並讀取 `~/dns-monitor/dns_monitor.db`（優先 `dns_10m_stats`，無資料時回退 `dns_logs`，缺失欄位補 `-`），雲端正式環境則維持原有資料庫邏輯。

### 4. 本機域名使用時間控管中心（`⏱️ 時間控管`，僅本機顯示）
- 僅於 `localhost` / `127.0.0.1` 且具 `can_access_quota` 權限時顯示；後端 API（`/api/local/dns-quota/**`）嚴格限制本機環境存取。
- 透過 [LocalDnsMonitorPath.php](api-backend/app/Support/LocalDnsMonitorPath.php) 動態展開 `~`／同層目錄，直接共享讀寫 `~/dns-monitor/dns_monitor.db`（SQLite WAL 模式，無寫死帳號路徑，支援多台 Mac 同步）。
- 視覺化控制：全域總開關、Telegram 超時通知開關、群組開關 Toggle、三種模式切換（`自動計時` / `立即封鎖` / `今日放行`）、當日快速加時（`+10 / +30 / +60 / -15 / 歸零`）、規則 CRUD 與 `active_block.hosts` 預覽，變更後即時觸發 `quota_enforcer.py` 生效。

### 5. 魔獸世界紀元六角戰棋（`六角戰棋` / Wesnoth Web）
- **架構分離**：純 TypeScript 遊戲核心位於 `src/core/`（零 DOM／`localStorage` 相依，完整以 Vitest 驗證），HTML5 Canvas 2D 渲染位於 `src/renderer/`，介面以 `React.lazy` 懶加載。
- **遊戲特色**：
  - 聯盟 8／部落 8／中立 5 共 **21 大可玩種族**（含半龍人與食人魔）、兵種最高 Lv9 與 Lv5 金幣轉職（24 支專精＋雙頭食人魔隨機 3 技能）、**27 位不可轉職 Lv99 英雄**（含 4 位混血英雄與特殊野怪英雄「巨龍」）。
  - **8 大中立傭兵營地**（20 種傭兵與種族守衛）、不可佔領野怪巢穴與領域擴張、好感度／仇恨外交與商隊貿易路線。
  - **14 種戰術地形**、**12 張地圖預設**（支援 2～21 人混戰，含 56×38 21 城全族大戰）、建築血量／回復與升級、戰爭迷霧、自訂地圖編輯器、動畫與 Web Audio 音效、按鈕縮放與右鍵平移、會員雲端存讀檔（`/api/wesnoth/saves`）。

---

## 🏗️ 技術棧

| 層級 | 技術 |
| :--- | :--- |
| **Frontend** | React 19、TypeScript 5.9、Vite 7、Tailwind CSS v4、`lucide-react`、`date-fns` |
| **Backend** | Laravel 11、PHP 8.3、Laravel Sanctum、SQLite（WAL） |
| **Testing** | Vitest（前端核心邏輯）、PHPUnit（後端 Feature / Unit） |
| **Hosting / Cloud** | Firebase Hosting（雙站點）、Google Cloud Run（`asia-east1`、GCS Fuse） |

---

## 📂 專案結構

```text
about-me/
├── src/
│   ├── core/            # 六角戰棋純邏輯核心（六角座標、尋路、戰鬥、AI、迷霧、存檔、地圖編輯）
│   ├── data/            # 戰棋 JSON 資料（種族、兵種、轉職、英雄、傭兵、地形）
│   ├── renderer/        # HTML5 Canvas 2D 渲染器、鏡頭與動畫
│   ├── ui/              # 六角戰棋介面與各類彈窗
│   ├── components/      # 門戶頁籤、TodoList、DnsMonitor、LocalDnsQuotaManager、AdminPortal
│   ├── context/         # AuthContext（Sanctum 狀態與 1 小時閒置自動登出）
│   └── utils/           # API 請求、本機配額 API、音效與存檔儲存工具
├── tests/               # Vitest 單元測試
├── api-backend/         # Laravel 11 後端 API、Migration、PHPUnit 測試與 Dockerfile
├── scripts/
│   ├── sync-mac-node.sh         # 跨 Mac（Intel / Apple Silicon）一鍵同步、補齊規則與常駐註冊
│   ├── seed-quota-presets.py    # 常用網站預設時間控管群組種入工具（冪等）
│   ├── setup-local-daemons.sh   # 註冊 macOS launchd 常駐服務（API :8000 / Web :5173 / 配額排程）
│   ├── stop-local-daemons.sh    # 停止並移除本機 launchd 常駐服務
│   ├── deploy-frontend.sh       # 前端測試、建置與 Firebase Hosting 雙站點部署
│   └── deploy-backend.sh        # 後端測試與 Google Cloud Run 部署
└── package.json
```

---

## 🛠️ 本機開發與跨 Mac 同步

### 單次手動啟動開發伺服器
```bash
# 前端（http://localhost:5173，自動將 /api 代理至 http://localhost:8000）
npm install
npm run dev

# 後端（http://127.0.0.1:8000）
cd api-backend
composer install
php artisan migrate --force
php artisan serve --host=127.0.0.1 --port=8000
```

### macOS 常駐服務與多台 MacBook 一鍵同步
```bash
# 完整同步（git pull、檢查架構、artisan migrate、種入常用網站預設、檢查 Corefile 與註冊 launchd 常駐）
bash scripts/sync-mac-node.sh

# 若需一併以 sudo 修正網路介面 DNS（只留 127.0.0.1）並清除 DNS 快取
bash scripts/sync-mac-node.sh --fix-dns

# 僅管理本機 launchd 常駐服務
bash scripts/setup-local-daemons.sh
bash scripts/stop-local-daemons.sh
```

---

## ✅ 測試與品質驗證

```bash
# 前端核心測試、Lint 與正式建置
npm test
npm run lint
npm run build

# 後端 PHPUnit 測試
cd api-backend && php artisan test
```

---

## 🚀 正式環境部署

### 部署前端（Firebase Hosting 雙站點）
```bash
bash scripts/deploy-frontend.sh                # 測試 + Lint + Build + 部署雙站點
bash scripts/deploy-frontend.sh --skip-checks  # 略過 test/lint，直接 Build 並部署
bash scripts/deploy-frontend.sh --only about   # 僅部署 about-me-90967468-c73aa
bash scripts/deploy-frontend.sh --only dns     # 僅部署 home-dns-manager
```

### 部署後端（Google Cloud Run）
```bash
bash scripts/deploy-backend.sh               # 執行 PHPUnit 後部署至 asia-east1 並健康檢查
bash scripts/deploy-backend.sh --skip-tests  # 略過測試直接部署
bash scripts/deploy-backend.sh --dry-run     # 僅預覽將執行的 gcloud 指令
```
*(後端部署使用 `--update-env-vars` 與 `--max-instances 1`，自動保留雲端既有加密環境變數與 GCS Fuse SQLite 掛載。)*

---

## 🛰️ 關聯專案
- **本機 DNS 採集與封鎖端**：[liuchangli0107-dev/dns-monitor](https://github.com/liuchangli0107-dev/dns-monitor)

---

**Maintainer**: Charlie Liu  
**Last Updated**: 2026-12-23
