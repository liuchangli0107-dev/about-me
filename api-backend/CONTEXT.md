# 後端專案背景：跨設備 DNS 統計與監控 API (api-backend)

> 最後同步日期：2026-12-17（依目前程式碼現況更新）

## 1. 核心目標
接收分佈於各地的設備（如 `iMac 5K`、`Mac mini`、`Olivia-Macbook`）以 RSA-2048 加密上傳的 DNS 查詢統計紀錄，寫入 SQLite 資料庫，並透過 Token 保護的 API 提供前端儀表板查詢。

## 2. 技術棧與執行環境 (Stack)
- **後端框架**：Laravel 11（PHP 8.3）
- **資料庫**：SQLite（本機路徑 `api-backend/database/database.sqlite`）
- **開發環境**：Google Antigravity（macOS 本機，PHP 8.3.32 + Composer 2.11.4 位於 `~/.local/bin`）
- **部署與 CI**：
  - Cloud Run 容器化：[Dockerfile](Dockerfile)（`php:8.3-fpm` + Nginx + `pdo_sqlite`，監聽 8080）。
  - GitHub Actions：[../.github/workflows/laravel.yml](../.github/workflows/laravel.yml)（PHP 8.3 + SQLite 執行 PHPUnit）。

## 3. API 端點與安全機制
路由定義於 [routes/api.php](routes/api.php)，核心實作位於 [app/Http/Controllers/Api/DnsController.php](app/Http/Controllers/Api/DnsController.php)：

| Method | Path | Controller | 驗證與行為 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/debug-php` | Closure | 健康檢查，回傳 JSON 狀態 |
| `GET` | `/api/dns` | `DnsController@index` | 檢查 `X-Monitor-Token` Header，依 `device_name` 分組回傳最新一筆 `dns_logs` |
| `POST` | `/api/dns` | `DnsController@store` | 接收 `device_id`、`report_type`、`recorded_at`、`data`（Base64 + RSA-OAEP 加密之 JSON 陣列），解密後同步寫入 SQLite |

### RSA-2048 解密規格
- **私鑰路徑**：`storage/app/keys/private.pem`（不入版控）。
- **解密方式**：`openssl_private_decrypt(base64_decode($encryptedData), ..., OPENSSL_PKCS1_OAEP_PADDING)`。
- **測試特例**：`app()->environment('testing')` 且 `data` 非字串時，允許直接傳入明文陣列以利功能測試。

## 4. 資料庫結構與寫入邏輯
### Table: `dns_logs`（[DnsLog](app/Models/DnsLog.php)）
經 [2026_05_05_121436_simplify_dns_logs_table.php](database/migrations/2026_05_05_121436_simplify_dns_logs_table.php) 簡化後的現行欄位：
- `id`: 主鍵
- `device_name`: 設備名稱
- `domain`: 網域名稱（預設 `unknown`）
- `count`: 查詢統計次數（預設 `0`）
- `recorded_at`: 設備端真實記錄時間（`datetime`，格式化為 `Y-m-d H:i:s`）
- `created_at` / `updated_at`: 伺服器入庫與更新時間
- **索引**：複合索引 `idx_device_domain_time (device_name, domain, recorded_at)`
- **已移除欄位**：舊版 `latency`、`local_uuid`、`status` 已於上述 migration 移除。

### 寫入策略（`DnsController::processAndSaveLogs`）
- `report_type === 'schedule_event'`：使用 `DnsLog::firstOrCreate`，紀錄已存在時保留既有 `count`，不存在才以 `count = 0` 建立。
- 其他類型（如 `daily_report`）：視為每日彙總 Source of Truth，使用 `DnsLog::updateOrCreate` 直接更新 `count`。
- **歷史遺留提醒**：[app/Jobs/ProcessDnsUpload.php](app/Jobs/ProcessDnsUpload.php) 目前未被呼叫，且內容仍寫入已刪除的舊欄位（`local_uuid`、`status`、`latency`），待清理或重寫。

## 5. 測試現況
執行 `php artisan test`：
- `Tests\Unit\ExampleTest`：通過
- `Tests\Feature\ExampleTest`：通過
- `Tests\Feature\DnsLogicTest`：驗證 `processAndSaveLogs()` 寫入邏輯（通過）
- `Tests\Feature\DnsFullFlowTest`：驗證 `POST /api/dns` 流程（通過）
- `Tests\Feature\DnsUploadTest`：驗證 RSA 加密上傳（缺少測試公鑰時自動跳過）

## 6. 已知問題與待辦事項 (Pending)
- [ ] **修復安全漏洞**：`DnsController@index` 改用 `config(...)` + 非空檢查 + `hash_equals()` 取代 `$token !== env('MONITOR_VIEW_TOKEN')`，避免空環境變數或 `config:cache` 時繞過驗證。
- [ ] **對齊前後端欄位契約**：`GET /api/dns` 目前回傳 `device_name / domain / count / recorded_at`，與前端 `DnsMonitor.tsx` 預期的 `status / latency` 不一致，需確認並統一規格。
- [ ] 清理或重構已廢棄的 `ProcessDnsUpload` Job。
- [ ] 補齊 `DnsFullFlowTest` 對 `GET /api/dns` 的驗證與 401 權限測試。
- [ ] 撰寫設備端 Python 批次加密同步腳本並整合 Olivia 課表（`schedule`）邏輯。
- [ ] 整合 Telegram Bot 異常通知。
