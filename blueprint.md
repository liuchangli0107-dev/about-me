# Project Blueprint: 劉長利個人門戶與跨設備 DNS 監控系統

> 最後同步日期：2026-12-17（依目前程式碼現況更新）

## 1. 專案概述 (Overview)
本專案整合**個人履歷門戶網站**、**本地待辦事項工具**與**跨設備 DNS 統計監控系統（Dns-Monitor）**。前端採用 React + TypeScript + Vite 建置並部署於 Firebase Hosting（亦支援 Docker/Nginx）；後端採用 Laravel 11 + SQLite，提供 RSA-2048 非對稱加密資料接收與 Token 保護的查詢 API。

---

## 2. 系統架構與現況 (Current Implementation)

### 2.1 技術棧與環境
- **開發環境**：Google Antigravity（macOS 本機），Node.js 22+、PHP 8.3.32（`~/.local/bin/php`）、Composer 2.11.4、SQLite、Firebase CLI。
- **前端（根目錄）**：React 19、TypeScript 5.9、Vite 7、Tailwind CSS v4、`lucide-react`、`react-icons`、`date-fns`。
  - 開發伺服器透過 [vite.config.ts](vite.config.ts) 將 `/api` 代理至 `http://localhost:8000`。
  - 部署腳本（[package.json](package.json)）：`npm run deploy:about`、`npm run deploy:dns`、`npm run deploy`；另有前端容器檔 [Dockerfile](Dockerfile)。
- **後端（`api-backend/`）**：Laravel 11、PHP 8.3、SQLite（`api-backend/database/database.sqlite`）。
  - CI：[.github/workflows/laravel.yml](.github/workflows/laravel.yml) 於 `main` push / PR 自動執行 PHPUnit。
  - 容器部署：[api-backend/Dockerfile](api-backend/Dockerfile)（PHP 8.3-FPM + Nginx + SQLite，監聽 8080）。

### 2.2 前端設計與已實作功能
- **視覺風格**：整體採用象牙白背景（`bg-ivory`）、深灰文字（`slate-800`）與天空藍主強調色（`sky-500`）；`DnsMonitor` 區塊採深色卡片風格（`slate-900`）。導覽列為固定頂部半透明毛玻璃樣式，含行動版漢堡選單。
- **頁面分頁（[src/App.tsx](src/App.tsx)）**：
  1. **關於我（`about`）**：個人照、資歷標籤、核心技術領域、AI 協作理念與遠端工作期望。
  2. **框架與技術（`skills`）**：技術棧卡片網格（資料位於 [src/data.ts](src/data.ts)，圖示由 [src/components/Icon.tsx](src/components/Icon.tsx) 渲染）。
  3. **工作經歷（`experience`）**：經歷列表（由 [src/components/ExperienceCard.tsx](src/components/ExperienceCard.tsx) 渲染）。
  4. **背景與理念（`philosophy`）**：教育背景與核心理念卡片。
  5. **待辦事項（`todo`）**：[src/components/TodoList.tsx](src/components/TodoList.tsx) — 支援新增、內嵌編輯文字與日期、完成狀態切換、刪除、狀態篩選（全部／待辦／完成）及 `localStorage` 持久化。
  6. **DNS 狀態（`dns-monitor`）**：[src/components/DnsMonitor.tsx](src/components/DnsMonitor.tsx) + [src/components/TimeAgo.tsx](src/components/TimeAgo.tsx) — 使用 `X-Monitor-Token` 鎖定介面（`localStorage` 記錄 1 小時效期），登入後每 10 秒輪詢 `GET /api/dns` 並以相對時間顯示最後紀錄。
- **註記**：目前程式碼中無 `Weather` 元件；根目錄另存在舊版純靜態 `to-do-list/` 目錄（未納入 Git 追蹤）。

### 2.3 後端 API 與資料庫現況
- **路由（[api-backend/routes/api.php](api-backend/routes/api.php)）**：
  - `GET /api/debug-php`：PHP 存活健康檢查。
  - `GET /api/dns`（`DnsController@index`）：比對 `X-Monitor-Token` Header 後，依 `device_name` 分組回傳最新一筆 `dns_logs`。
  - `POST /api/dns`（`DnsController@store`）：接收 `device_id`、`report_type`（預設 `schedule_event`，另有 `daily_report` 等每日統計模式）、`recorded_at`、`data`（Base64 + RSA-OAEP 加密的 JSON 陣列；`testing` 環境允許直接傳陣列）。
- **加解密與寫入邏輯（[api-backend/app/Http/Controllers/Api/DnsController.php](api-backend/app/Http/Controllers/Api/DnsController.php)）**：
  - 使用雲端私鑰 `storage/app/keys/private.pem` 以 `OPENSSL_PKCS1_OAEP_PADDING` 解密。
  - 解密後直接同步呼叫 `processAndSaveLogs()` 寫入 SQLite：
    - `schedule_event`：使用 `DnsLog::firstOrCreate`，存在則保留原有 `count`，不存在才以 `count = 0` 建立。
    - 其他類型（如 `daily_report`）：使用 `DnsLog::updateOrCreate`，直接更新 `count`。
  - 舊版非同步 Job [api-backend/app/Jobs/ProcessDnsUpload.php](api-backend/app/Jobs/ProcessDnsUpload.php) 仍保留於檔案中，但目前未被呼叫且其欄位已過時。
- **資料庫結構（`dns_logs`）**：
  - 經 [2026_05_05_121436_simplify_dns_logs_table.php](api-backend/database/migrations/2026_05_05_121436_simplify_dns_logs_table.php) 簡化後，目前欄位為：`id`、`device_name`、`domain`、`count`、`recorded_at`（`datetime`）、`created_at`、`updated_at`，並建立複合索引 `idx_device_domain_time (device_name, domain, recorded_at)`。
  - 舊欄位 `latency`、`local_uuid`、`status` **已移除**。
- **現有測試**：`Unit/ExampleTest`、`Feature/ExampleTest`、`Feature/DnsLogicTest`、`Feature/DnsFullFlowTest`、`Feature/DnsUploadTest`（缺少 RSA 測試公鑰時自動跳過）。

---

## 3. 已知技術債與待修正項目 (Known Issues & Current Plan)

### 3.1 高優先修正（來自最新 Code Review）
1. **後端驗證安全漏洞（[DnsController.php](api-backend/app/Http/Controllers/Api/DnsController.php)）**：
   - `index()` 使用 `$token !== env('MONITOR_VIEW_TOKEN')`，在環境變數未設或 `config:cache` 後 `env()` 回傳 `null` 時，未帶 Header 會繞過驗證；需改用 `config(...)` + 非空檢查 + `hash_equals()`。
2. **前後端資料契約對齊**：
   - `dns_logs` 已改為網域統計結構（`device_name`, `domain`, `count`, `recorded_at`），但 [DnsMonitor.tsx](src/components/DnsMonitor.tsx) 仍預期 `status` 與 `latency` 欄位（[ProcessDnsUpload.php](api-backend/app/Jobs/ProcessDnsUpload.php) 亦同）；需對齊 API 回傳格式與前端顯示，並清理廢棄的 `ProcessDnsUpload`。
3. **前端 `DnsMonitor.tsx` 健壯性補強**：
   - 補上 `!response.ok` 與 `Array.isArray(data)` 檢查避免錯誤物件汙染狀態。
   - 抽出共用 `readValidToken()` 同時驗證欄位型別與 1 小時過期（讓輪詢期間也能自動過期登出）。
   - `handleLogin` 對密碼做 `trim()`，401 強制登出時顯示明確錯誤訊息，並搭配 `AbortController` 取消過期請求。
4. **未追蹤舊版原型目錄**：
   - 根目錄留有舊版純靜態 `to-do-list/`（未納入 Git），待確認保留備份或移除（`.firebase/` 快取與 `package-lock.json` 雜訊已於遷移 commit 清理完畢）。

### 3.2 中長期功能規劃 (Backlog)
- **設備端 Python 同步腳本**：整合 RSA-OAEP 加密批次同步、斷網續傳與 Olivia 課表（`schedule`）頻率邏輯。
- **異常通知系統**：整合 Telegram Bot，監控異常時主動通知。
- **雲端與本機密鑰整備**：設定本機與雲端 `MONITOR_VIEW_TOKEN` 及 `api-backend/storage/app/keys/private.pem`。

---

## 4. Firebase Studio → Antigravity 遷移紀錄 (2026-12-17)
- **開發環境轉換**：移除 Firebase Studio / IDX 專用目錄 `.idx/`（`dev.nix`、`mcp.json`、`icon.png`），更新 `GEMINI.md`、`api-backend/CONTEXT.md` 與 `blueprint.md` 為 Antigravity 本機開發與官方 Firebase 插件規範。
- **前端品質修正**：重構 `src/components/DnsMonitor.tsx` 解決 React Hooks / ESLint 錯誤，`npm run lint` 與 `npm run build` 皆通過。
- **本機後端環境**：於 `~/.local/bin` 安裝預編譯 PHP 8.3.32 與 Composer 2.11.4，改用本機 `api-backend/database/database.sqlite` 完成 `.env`、`composer install`、9 個資料庫遷移與 `php artisan test`（4 passed, 1 skipped），並完成本機前後端開發伺服器預覽驗證。
