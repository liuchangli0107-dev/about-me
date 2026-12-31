<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\LocalDnsMonitorPath;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use PDO;
use Symfony\Component\Process\Process;
use Throwable;

class LocalDnsQuotaController extends Controller
{
    private const DEFAULT_GAP_THRESHOLD = 10;
    private const MIN_SESSION_MINUTES = 1.0;

    private function guardLocalAndAuthorized(Request $request): ?JsonResponse
    {
        if (!app()->environment(['local', 'testing'])) {
            return response()->json(['error' => '此功能僅限本機環境使用'], 403);
        }

        $ip = (string) $request->ip();
        if (!app()->runningUnitTests() && !in_array($ip, ['127.0.0.1', '::1'], true)) {
            return response()->json(['error' => '僅允許本機（127.0.0.1）存取此管理介面'], 403);
        }

        $user = $request->user('sanctum');
        if (!$user || !$user->is_active) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }
        if (!$user->canAccessQuota()) {
            return response()->json(['error' => '您尚未獲得時間控管權限，請聯繫管理員'], 403);
        }

        $dbPath = $this->resolveDbPath();
        if ($dbPath === '' || !file_exists($dbPath)) {
            return response()->json([
                'error' => '找不到本機 dns_monitor.db 資料庫，請確認 DNS_MONITOR_DB_PATH 設定',
            ], 503);
        }

        return null;
    }

    private function resolveLocalFilePath(string $configKey, string $defaultFilename): string
    {
        return LocalDnsMonitorPath::resolveFile($configKey, $defaultFilename);
    }

    private function resolveDbPath(): string
    {
        return LocalDnsMonitorPath::resolveDbPath();
    }

    private function connectDnsMonitorDb(): PDO
    {
        $dbPath = $this->resolveDbPath();
        $pdo = new PDO('sqlite:' . $dbPath, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $pdo->exec('PRAGMA busy_timeout = 15000');
        $this->ensureQuotaSchema($pdo);
        return $pdo;
    }

    private function ensureQuotaSchema(PDO $pdo): void
    {
        // 快速唯讀檢查：若最新版欄位已存在，略過所有 DDL / WAL 寫鎖
        $cols = array_column($pdo->query('PRAGMA table_info(quota_groups)')->fetchAll(), 'name');
        if ($cols !== [] && in_array('force_mode_date', $cols, true)) {
            return;
        }

        $pdo->exec('PRAGMA journal_mode = WAL');
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS quota_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ");

        $defaults = [
            'global_enabled' => '1',
            'default_gap_threshold' => (string) self::DEFAULT_GAP_THRESHOLD,
            'telegram_notify_enabled' => '1',
        ];
        $stmt = $pdo->prepare('INSERT OR IGNORE INTO quota_settings (key, value) VALUES (?, ?)');
        foreach ($defaults as $k => $v) {
            $stmt->execute([$k, $v]);
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS quota_groups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_name TEXT UNIQUE NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 1,
                weekday_limit INTEGER NOT NULL DEFAULT 60,
                weekend_limit INTEGER NOT NULL DEFAULT 120,
                gap_threshold INTEGER NOT NULL DEFAULT 10,
                domains_json TEXT NOT NULL DEFAULT '[]',
                force_mode TEXT NOT NULL DEFAULT 'auto',
                force_mode_date TEXT DEFAULT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ");

        $cols = array_column($pdo->query('PRAGMA table_info(quota_groups)')->fetchAll(), 'name');
        if ($cols !== [] && !in_array('force_mode_date', $cols, true)) {
            $pdo->exec('ALTER TABLE quota_groups ADD COLUMN force_mode_date TEXT DEFAULT NULL');
            $pdo->exec("
                UPDATE quota_groups
                SET force_mode_date = date(updated_at, 'localtime')
                WHERE force_mode = 'force_allow'
                  AND force_mode_date IS NULL
                  AND updated_at IS NOT NULL
            ");
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS quota_extensions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date_str TEXT NOT NULL,
                group_name TEXT NOT NULL,
                extra_minutes INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS quota_notifications (
                date_str TEXT NOT NULL,
                group_name TEXT NOT NULL,
                notified_limit INTEGER NOT NULL,
                PRIMARY KEY (date_str, group_name, notified_limit)
            )
        ");
    }

    private function loadSettings(PDO $pdo): array
    {
        $rows = $pdo->query('SELECT key, value FROM quota_settings')->fetchAll();
        $map = [];
        foreach ($rows as $row) {
            $map[$row['key']] = $row['value'];
        }
        return [
            'global_enabled' => ($map['global_enabled'] ?? '1') === '1',
            'default_gap_threshold' => max(1, (int) ($map['default_gap_threshold'] ?? self::DEFAULT_GAP_THRESHOLD)),
            'telegram_notify_enabled' => ($map['telegram_notify_enabled'] ?? '1') === '1',
        ];
    }

    /**
     * @param array<int, string> $patterns
     */
    private function calculateGroupUsedMinutes(PDO $pdo, array $patterns, string $todayStart, int $gapThreshold): float
    {
        $conditions = [];
        $params = [];
        foreach ($patterns as $raw) {
            $p = strtolower(trim($raw));
            if ($p === '') {
                continue;
            }
            if (str_starts_with($p, '*.')) {
                $base = substr($p, 2);
                $conditions[] = '(LOWER(domain) = ? OR LOWER(domain) LIKE ?)';
                $params[] = $base;
                $params[] = '%.' . $base;
            } else {
                $conditions[] = 'LOWER(domain) = ?';
                $params[] = $p;
            }
        }

        if ($conditions === []) {
            return 0.0;
        }

        // 確認 dns_logs 表是否存在（測試環境若無 dns_logs 則回傳 0）
        $tableCheck = $pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name='dns_logs'")->fetch();
        if (!$tableCheck) {
            return 0.0;
        }

        $whereSql = implode(' OR ', $conditions);
        $params[] = $todayStart;
        $stmt = $pdo->prepare("
            SELECT timestamp FROM dns_logs
            WHERE ({$whereSql}) AND timestamp >= ?
            ORDER BY timestamp ASC
        ");
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        if ($rows === []) {
            return 0.0;
        }

        $timestamps = [];
        foreach ($rows as $row) {
            $ts = $this->parseTimestamp((string) $row['timestamp']);
            if ($ts !== null) {
                $timestamps[] = $ts;
            }
        }

        if ($timestamps === []) {
            return 0.0;
        }

        $totalMinutes = self::MIN_SESSION_MINUTES;
        for ($i = 1, $len = count($timestamps); $i < $len; $i++) {
            $gapMinutes = ($timestamps[$i] - $timestamps[$i - 1]) / 60.0;
            if ($gapMinutes <= $gapThreshold) {
                $totalMinutes += max(0.0, $gapMinutes);
            } else {
                $totalMinutes += self::MIN_SESSION_MINUTES;
            }
        }

        return round($totalMinutes, 1);
    }

    private function parseTimestamp(string $tsStr): ?float
    {
        $tsStr = trim($tsStr);
        if ($tsStr === '') {
            return null;
        }
        try {
            return (float) Carbon::parse($tsStr)->format('U.u');
        } catch (Throwable) {
            return null;
        }
    }

    private function getExtraMinutesToday(PDO $pdo, string $groupName, string $todayStr): int
    {
        $stmt = $pdo->prepare(
            'SELECT COALESCE(SUM(extra_minutes), 0) AS total FROM quota_extensions WHERE date_str = ? AND group_name = ?'
        );
        $stmt->execute([$todayStr, $groupName]);
        $row = $stmt->fetch();
        return (int) ($row['total'] ?? 0);
    }

    private function readBlockStatus(): array
    {
        $blockFile = $this->resolveLocalFilePath('block_file', 'active_block.hosts');
        $corefilePath = $this->resolveLocalFilePath('corefile_path', 'Corefile');

        $domains = [];
        $header = null;
        $exists = $blockFile !== '' && is_file($blockFile);

        if ($exists) {
            $lines = @file($blockFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
            foreach ($lines as $line) {
                $trimmed = trim($line);
                if (str_starts_with($trimmed, '#')) {
                    if ($header === null) {
                        $header = ltrim($trimmed, "# \t");
                    }
                    continue;
                }
                $parts = preg_split('/\s+/', $trimmed);
                if ($parts && count($parts) >= 2) {
                    $domains[$parts[1]] = $parts[1];
                }
            }
        }
        $domainList = array_values($domains);

        $corefileMounted = false;
        if ($corefilePath !== '' && is_file($corefilePath)) {
            $content = @file_get_contents($corefilePath) ?: '';
            $corefileMounted = str_contains($content, 'active_block.hosts');
        }

        return [
            'exists' => $exists,
            'path' => $blockFile !== '' ? $blockFile : '~/dns-monitor/active_block.hosts',
            'count' => count($domainList),
            'header' => $header,
            'domains' => array_slice($domainList, 0, 200),
            'corefile_mounted' => $corefileMounted,
        ];
    }

    private function markLocalDirty(PDO $pdo): void
    {
        $pdo->exec("
            INSERT INTO quota_settings (key, value, updated_at)
            VALUES ('local_dirty', '1', CURRENT_TIMESTAMP)
            ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = CURRENT_TIMESTAMP
        ");
    }

    private function runEnforcerSync(bool $async = true): array
    {
        $script = $this->resolveLocalFilePath('enforcer_script', 'quota_enforcer.py');
        $python = (string) config('services.dns_monitor_local.python_bin', '/usr/bin/python3');

        if (app()->runningUnitTests() || $script === '' || !is_file($script)) {
            return [
                'ran' => false,
                'ok' => true,
                'async' => $async,
                'output' => '',
            ];
        }

        try {
            if ($async) {
                // 非同步背景觸發 --local-only 快速路徑，避免阻塞 HTTP 請求（遠端同步交由排程執行）
                $cmd = sprintf(
                    'nohup %s -W ignore %s --local-only >/dev/null 2>&1 &',
                    escapeshellarg($python),
                    escapeshellarg($script)
                );
                $process = Process::fromShellCommandline($cmd, dirname($script));
                $process->setTimeout(5);
                $process->run();

                return [
                    'ran' => true,
                    'ok' => $process->isSuccessful(),
                    'async' => true,
                    'output' => '',
                ];
            }

            $process = new Process([$python, '-W', 'ignore', $script], dirname($script));
            $process->setTimeout(15);
            $process->run();

            return [
                'ran' => true,
                'ok' => $process->isSuccessful(),
                'async' => false,
                'output' => trim($process->getOutput() . "\n" . $process->getErrorOutput()),
            ];
        } catch (Throwable $e) {
            Log::warning('LocalDnsQuota enforcer sync failed: ' . $e->getMessage());
            return [
                'ran' => true,
                'ok' => false,
                'async' => $async,
                'output' => $e->getMessage(),
            ];
        }
    }

    private function resetExpiredForceAllow(PDO $pdo, string $todayStr): void
    {
        $check = $pdo->prepare("
            SELECT 1 FROM quota_groups
            WHERE force_mode = 'force_allow'
              AND (force_mode_date IS NULL OR force_mode_date != ?)
            LIMIT 1
        ");
        $check->execute([$todayStr]);
        if (!$check->fetch()) {
            return;
        }

        $stmt = $pdo->prepare("
            UPDATE quota_groups
            SET force_mode = 'auto',
                force_mode_date = NULL,
                updated_at = CURRENT_TIMESTAMP
            WHERE force_mode = 'force_allow'
              AND (force_mode_date IS NULL OR force_mode_date != ?)
        ");
        $stmt->execute([$todayStr]);
    }

    private function buildStatePayload(PDO $pdo, ?array $syncResult = null): array
    {
        $now = Carbon::now();
        $todayStr = $now->format('Y-m-d');
        $todayStart = $todayStr . ' 00:00:00';
        $isWeekend = $now->isWeekend();

        $this->resetExpiredForceAllow($pdo, $todayStr);

        $settings = $this->loadSettings($pdo);
        $rows = $pdo->query('
            SELECT id, group_name, enabled, weekday_limit, weekend_limit,
                   gap_threshold, domains_json, force_mode, force_mode_date, sort_order, updated_at
            FROM quota_groups
            ORDER BY sort_order ASC, id ASC
        ')->fetchAll();

        $groups = [];
        foreach ($rows as $row) {
            $decoded = json_decode((string) ($row['domains_json'] ?? '[]'), true);
            $domains = is_array($decoded)
                ? array_values(array_filter(array_map(fn ($d) => strtolower(trim((string) $d)), $decoded)))
                : [];

            $enabled = ((int) $row['enabled']) === 1;
            $weekdayLimit = max(0, (int) $row['weekday_limit']);
            $weekendLimit = max(0, (int) $row['weekend_limit']);
            $baseLimit = $isWeekend ? $weekendLimit : $weekdayLimit;
            $gapThreshold = max(1, (int) ($row['gap_threshold'] ?: $settings['default_gap_threshold']));
            $forceMode = in_array($row['force_mode'], ['auto', 'force_block', 'force_allow'], true)
                ? $row['force_mode']
                : 'auto';
            $forceModeDate = $row['force_mode_date'] ?? null;
            if ($forceMode === 'force_allow' && $forceModeDate !== $todayStr) {
                $forceMode = 'auto';
                $forceModeDate = null;
            }

            $usedMinutes = $this->calculateGroupUsedMinutes($pdo, $domains, $todayStart, $gapThreshold);
            $extraMinutes = $this->getExtraMinutesToday($pdo, (string) $row['group_name'], $todayStr);
            $totalLimit = max(0, $baseLimit + $extraMinutes);
            $remainingMinutes = round(max(0.0, $totalLimit - $usedMinutes), 1);

            $isBlocked = false;
            $status = 'active';
            if (!$settings['global_enabled'] || !$enabled) {
                $status = 'disabled';
            } elseif ($forceMode === 'force_block') {
                $isBlocked = true;
                $status = 'force_block';
            } elseif ($forceMode === 'force_allow') {
                $status = 'force_allow';
            } elseif ($usedMinutes >= $totalLimit) {
                $isBlocked = true;
                $status = 'blocked';
            }

            $groups[] = [
                'id' => (int) $row['id'],
                'group_name' => (string) $row['group_name'],
                'enabled' => $enabled,
                'weekday_limit' => $weekdayLimit,
                'weekend_limit' => $weekendLimit,
                'base_limit' => $baseLimit,
                'extra_minutes' => $extraMinutes,
                'total_limit' => $totalLimit,
                'used_minutes' => $usedMinutes,
                'remaining_minutes' => $remainingMinutes,
                'gap_threshold' => $gapThreshold,
                'domains' => $domains,
                'force_mode' => $forceMode,
                'force_mode_date' => $forceModeDate,
                'is_blocked' => $isBlocked,
                'status' => $status,
                'sort_order' => (int) $row['sort_order'],
                'updated_at' => $row['updated_at'],
            ];
        }

        return [
            'date' => $todayStr,
            'is_weekend' => $isWeekend,
            'settings' => $settings,
            'groups' => $groups,
            'block_file' => $this->readBlockStatus(),
            'sync' => $syncResult,
        ];
    }

    /**
     * @param mixed $rawDomains
     * @return array<int, string>
     */
    private function normalizeDomains(mixed $rawDomains): array
    {
        if (is_string($rawDomains)) {
            $rawDomains = preg_split('/[\r\n,]+/', $rawDomains) ?: [];
        }
        if (!is_array($rawDomains)) {
            return [];
        }
        $normalized = [];
        foreach ($rawDomains as $d) {
            $clean = strtolower(trim((string) $d));
            if ($clean !== '' && !in_array($clean, $normalized, true)) {
                $normalized[] = $clean;
            }
        }
        return $normalized;
    }

    public function index(Request $request): JsonResponse
    {
        if ($error = $this->guardLocalAndAuthorized($request)) {
            return $error;
        }

        try {
            $pdo = $this->connectDnsMonitorDb();
            return response()->json($this->buildStatePayload($pdo));
        } catch (Throwable $e) {
            Log::error('LocalDnsQuota index error: ' . $e->getMessage());
            return response()->json(['error' => '讀取本機配額設定失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function updateSettings(Request $request): JsonResponse
    {
        if ($error = $this->guardLocalAndAuthorized($request)) {
            return $error;
        }

        $validated = $request->validate([
            'global_enabled' => ['sometimes', 'boolean'],
            'default_gap_threshold' => ['sometimes', 'integer', 'min:1', 'max:120'],
            'telegram_notify_enabled' => ['sometimes', 'boolean'],
        ]);

        try {
            $pdo = $this->connectDnsMonitorDb();
            $stmt = $pdo->prepare('
                INSERT INTO quota_settings (key, value, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
            ');

            if (array_key_exists('global_enabled', $validated)) {
                $stmt->execute(['global_enabled', $validated['global_enabled'] ? '1' : '0']);
            }
            if (array_key_exists('default_gap_threshold', $validated)) {
                $stmt->execute(['default_gap_threshold', (string) $validated['default_gap_threshold']]);
            }
            if (array_key_exists('telegram_notify_enabled', $validated)) {
                $stmt->execute(['telegram_notify_enabled', $validated['telegram_notify_enabled'] ? '1' : '0']);
            }

            $this->markLocalDirty($pdo);
            $sync = $this->runEnforcerSync();
            return response()->json($this->buildStatePayload($pdo, $sync));
        } catch (Throwable $e) {
            Log::error('LocalDnsQuota updateSettings error: ' . $e->getMessage());
            return response()->json(['error' => '更新全域設定失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function storeGroup(Request $request): JsonResponse
    {
        if ($error = $this->guardLocalAndAuthorized($request)) {
            return $error;
        }

        $validated = $request->validate([
            'group_name' => ['required', 'string', 'min:1', 'max:60'],
            'enabled' => ['sometimes', 'boolean'],
            'weekday_limit' => ['required', 'integer', 'min:0', 'max:1440'],
            'weekend_limit' => ['required', 'integer', 'min:0', 'max:1440'],
            'gap_threshold' => ['sometimes', 'integer', 'min:1', 'max:120'],
            'domains' => ['required'],
            'force_mode' => ['sometimes', 'in:auto,force_block,force_allow'],
        ]);

        $domains = $this->normalizeDomains($validated['domains']);
        if ($domains === []) {
            return response()->json(['error' => '請至少輸入一個有效域名（例如 *.youtube.com）'], 422);
        }

        $groupName = trim($validated['group_name']);

        try {
            $pdo = $this->connectDnsMonitorDb();

            $dup = $pdo->prepare('SELECT id FROM quota_groups WHERE LOWER(group_name) = LOWER(?)');
            $dup->execute([$groupName]);
            if ($dup->fetch()) {
                return response()->json(['error' => "群組名稱「{$groupName}」已存在"], 422);
            }

            $forceMode = $validated['force_mode'] ?? 'auto';
            $forceModeDate = $forceMode === 'force_allow' ? Carbon::now()->format('Y-m-d') : null;
            $maxSort = (int) ($pdo->query('SELECT COALESCE(MAX(sort_order), -1) FROM quota_groups')->fetchColumn() ?? -1);
            $stmt = $pdo->prepare('
                INSERT INTO quota_groups (
                    group_name, enabled, weekday_limit, weekend_limit,
                    gap_threshold, domains_json, force_mode, force_mode_date, sort_order, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ');
            $stmt->execute([
                $groupName,
                ($validated['enabled'] ?? true) ? 1 : 0,
                (int) $validated['weekday_limit'],
                (int) $validated['weekend_limit'],
                (int) ($validated['gap_threshold'] ?? self::DEFAULT_GAP_THRESHOLD),
                json_encode($domains, JSON_UNESCAPED_UNICODE),
                $forceMode,
                $forceModeDate,
                $maxSort + 1,
            ]);

            $this->markLocalDirty($pdo);
            $sync = $this->runEnforcerSync();
            return response()->json($this->buildStatePayload($pdo, $sync), 201);
        } catch (Throwable $e) {
            Log::error('LocalDnsQuota storeGroup error: ' . $e->getMessage());
            return response()->json(['error' => '新增域名群組失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function updateGroup(Request $request, int $id): JsonResponse
    {
        if ($error = $this->guardLocalAndAuthorized($request)) {
            return $error;
        }

        $validated = $request->validate([
            'group_name' => ['sometimes', 'string', 'min:1', 'max:60'],
            'enabled' => ['sometimes', 'boolean'],
            'weekday_limit' => ['sometimes', 'integer', 'min:0', 'max:1440'],
            'weekend_limit' => ['sometimes', 'integer', 'min:0', 'max:1440'],
            'gap_threshold' => ['sometimes', 'integer', 'min:1', 'max:120'],
            'domains' => ['sometimes'],
            'force_mode' => ['sometimes', 'in:auto,force_block,force_allow'],
        ]);

        try {
            $pdo = $this->connectDnsMonitorDb();
            $existingStmt = $pdo->prepare('SELECT * FROM quota_groups WHERE id = ?');
            $existingStmt->execute([$id]);
            $existing = $existingStmt->fetch();

            if (!$existing) {
                return response()->json(['error' => '找不到指定的域名群組'], 404);
            }

            $newGroupName = array_key_exists('group_name', $validated)
                ? trim($validated['group_name'])
                : (string) $existing['group_name'];

            if (strtolower($newGroupName) !== strtolower((string) $existing['group_name'])) {
                $dup = $pdo->prepare('SELECT id FROM quota_groups WHERE LOWER(group_name) = LOWER(?) AND id != ?');
                $dup->execute([$newGroupName, $id]);
                if ($dup->fetch()) {
                    return response()->json(['error' => "群組名稱「{$newGroupName}」已存在"], 422);
                }
            }

            $domainsJson = (string) $existing['domains_json'];
            if (array_key_exists('domains', $validated)) {
                $domains = $this->normalizeDomains($validated['domains']);
                if ($domains === []) {
                    return response()->json(['error' => '請至少保留一個有效域名'], 422);
                }
                $domainsJson = json_encode($domains, JSON_UNESCAPED_UNICODE);
            }

            $todayStr = Carbon::now()->format('Y-m-d');
            if (array_key_exists('force_mode', $validated)) {
                $newForceMode = (string) $validated['force_mode'];
                $newForceModeDate = $newForceMode === 'force_allow' ? $todayStr : null;
            } else {
                $newForceMode = (string) $existing['force_mode'];
                $newForceModeDate = $existing['force_mode_date'] ?? null;
                if ($newForceMode === 'force_allow' && $newForceModeDate !== $todayStr) {
                    $newForceMode = 'auto';
                    $newForceModeDate = null;
                }
            }

            $stmt = $pdo->prepare('
                UPDATE quota_groups
                SET group_name = ?,
                    enabled = ?,
                    weekday_limit = ?,
                    weekend_limit = ?,
                    gap_threshold = ?,
                    domains_json = ?,
                    force_mode = ?,
                    force_mode_date = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            ');
            $stmt->execute([
                $newGroupName,
                array_key_exists('enabled', $validated) ? ($validated['enabled'] ? 1 : 0) : (int) $existing['enabled'],
                array_key_exists('weekday_limit', $validated) ? (int) $validated['weekday_limit'] : (int) $existing['weekday_limit'],
                array_key_exists('weekend_limit', $validated) ? (int) $validated['weekend_limit'] : (int) $existing['weekend_limit'],
                array_key_exists('gap_threshold', $validated) ? (int) $validated['gap_threshold'] : (int) $existing['gap_threshold'],
                $domainsJson,
                $newForceMode,
                $newForceModeDate,
                $id,
            ]);

            // 若群組更名，同步更新今日延長紀錄
            if ($newGroupName !== (string) $existing['group_name']) {
                $updExt = $pdo->prepare('UPDATE quota_extensions SET group_name = ? WHERE group_name = ?');
                $updExt->execute([$newGroupName, (string) $existing['group_name']]);
            }

            $this->markLocalDirty($pdo);
            $sync = $this->runEnforcerSync();
            return response()->json($this->buildStatePayload($pdo, $sync));
        } catch (Throwable $e) {
            Log::error('LocalDnsQuota updateGroup error: ' . $e->getMessage());
            return response()->json(['error' => '更新域名群組失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function destroyGroup(Request $request, int $id): JsonResponse
    {
        if ($error = $this->guardLocalAndAuthorized($request)) {
            return $error;
        }

        try {
            $pdo = $this->connectDnsMonitorDb();
            $stmt = $pdo->prepare('DELETE FROM quota_groups WHERE id = ?');
            $stmt->execute([$id]);

            if ($stmt->rowCount() === 0) {
                return response()->json(['error' => '找不到指定的域名群組'], 404);
            }

            $this->markLocalDirty($pdo);
            $sync = $this->runEnforcerSync();
            return response()->json($this->buildStatePayload($pdo, $sync));
        } catch (Throwable $e) {
            Log::error('LocalDnsQuota destroyGroup error: ' . $e->getMessage());
            return response()->json(['error' => '刪除域名群組失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function extendGroup(Request $request, int $id): JsonResponse
    {
        if ($error = $this->guardLocalAndAuthorized($request)) {
            return $error;
        }

        $validated = $request->validate([
            'minutes' => ['sometimes', 'integer', 'min:-360', 'max:480'],
            'reset' => ['sometimes', 'boolean'],
        ]);

        try {
            $pdo = $this->connectDnsMonitorDb();
            $stmt = $pdo->prepare('
                SELECT group_name, weekday_limit, weekend_limit, gap_threshold, domains_json
                FROM quota_groups
                WHERE id = ?
            ');
            $stmt->execute([$id]);
            $row = $stmt->fetch();

            if (!$row) {
                return response()->json(['error' => '找不到指定的域名群組'], 404);
            }

            $groupName = (string) $row['group_name'];
            $now = Carbon::now();
            $todayStr = $now->format('Y-m-d');

            if (!empty($validated['reset'])) {
                $del = $pdo->prepare('DELETE FROM quota_extensions WHERE date_str = ? AND group_name = ?');
                $del->execute([$todayStr, $groupName]);
            } elseif (isset($validated['minutes']) && (int) $validated['minutes'] !== 0) {
                $requestedMinutes = (int) $validated['minutes'];
                $effectiveDelta = $requestedMinutes;

                if ($requestedMinutes > 0) {
                    $settings = $this->loadSettings($pdo);
                    $decoded = json_decode((string) ($row['domains_json'] ?? '[]'), true);
                    $domains = is_array($decoded)
                        ? array_values(array_filter(array_map(fn ($d) => strtolower(trim((string) $d)), $decoded)))
                        : [];
                    $gapThreshold = max(1, (int) ($row['gap_threshold'] ?: $settings['default_gap_threshold']));
                    $baseLimit = $now->isWeekend()
                        ? max(0, (int) $row['weekend_limit'])
                        : max(0, (int) $row['weekday_limit']);
                    $currentExtra = $this->getExtraMinutesToday($pdo, $groupName, $todayStr);
                    $rawLimit = $baseLimit + $currentExtra;
                    $currentLimit = max(0, $rawLimit);
                    $usedMinutes = $this->calculateGroupUsedMinutes($pdo, $domains, $todayStr . ' 00:00:00', $gapThreshold);
                    // 以 max(目前上限, ceil(已用時間)) + requestedMinutes 為新上限，確保超時立即補足完整可用時間且不縮短未用額度
                    $newLimit = max($currentLimit, (int) ceil(max(0.0, $usedMinutes))) + $requestedMinutes;
                    $effectiveDelta = $newLimit - $rawLimit;
                }

                if ($effectiveDelta !== 0) {
                    $ins = $pdo->prepare('INSERT INTO quota_extensions (date_str, group_name, extra_minutes) VALUES (?, ?, ?)');
                    $ins->execute([$todayStr, $groupName, $effectiveDelta]);
                }
            } else {
                return response()->json(['error' => '請指定延長分鐘數或重設旗標'], 422);
            }

            $this->markLocalDirty($pdo);
            $sync = $this->runEnforcerSync();
            return response()->json($this->buildStatePayload($pdo, $sync));
        } catch (Throwable $e) {
            Log::error('LocalDnsQuota extendGroup error: ' . $e->getMessage());
            return response()->json(['error' => '調整今日延長時間失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function sync(Request $request): JsonResponse
    {
        if ($error = $this->guardLocalAndAuthorized($request)) {
            return $error;
        }

        try {
            $pdo = $this->connectDnsMonitorDb();
            $sync = $this->runEnforcerSync(false);
            return response()->json($this->buildStatePayload($pdo, $sync));
        } catch (Throwable $e) {
            Log::error('LocalDnsQuota sync error: ' . $e->getMessage());
            return response()->json(['error' => '立即同步失敗', 'details' => $e->getMessage()], 500);
        }
    }
}
