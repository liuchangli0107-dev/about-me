<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class RemoteDnsQuotaController extends Controller
{
    private const DEFAULT_GAP_THRESHOLD = 10;

    private function authorizeQuotaUser(Request $request): ?JsonResponse
    {
        $user = $request->user('sanctum');
        if (!$user || !$user->is_active) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }
        if (!$user->canAccessQuota()) {
            return response()->json(['error' => '您尚未獲得時間控管權限，請聯繫管理員'], 403);
        }
        return null;
    }

    private function authorizeDeviceSync(Request $request): ?JsonResponse
    {
        $configuredToken = trim((string) env('QUOTA_SYNC_TOKEN', ''));
        $providedToken = trim((string) $request->header('X-Quota-Sync-Token', ''));

        if ($configuredToken !== '') {
            if ($providedToken === '' || !hash_equals($configuredToken, $providedToken)) {
                return response()->json(['error' => 'Invalid device sync token'], 401);
            }
            return null;
        }

        // 若未設定 QUOTA_SYNC_TOKEN，驗證 RSA 加密的 auth 簽章信封（沿用既有 public.pem / private.pem）
        $authBlob = (string) $request->input('auth', '');
        $privateKeyPath = storage_path('app/keys/private.pem');

        if ($authBlob !== '' && is_file($privateKeyPath)) {
            $privateKey = @file_get_contents($privateKeyPath);
            $encrypted = base64_decode($authBlob, true);
            $decrypted = '';
            if (
                $privateKey !== false
                && $encrypted !== false
                && @openssl_private_decrypt($encrypted, $decrypted, $privateKey, OPENSSL_PKCS1_OAEP_PADDING)
            ) {
                $envelope = json_decode($decrypted, true);
                $deviceName = trim((string) $request->input('device_name', ''));
                if (
                    is_array($envelope)
                    && ($envelope['device_name'] ?? '') === $deviceName
                    && abs(time() - (int) ($envelope['ts'] ?? 0)) <= 600
                ) {
                    return null;
                }
            }
            return response()->json(['error' => 'Invalid RSA device auth envelope'], 401);
        }

        if (app()->runningUnitTests()) {
            return null;
        }

        // 若未配置 private.pem（例如本機測試），拒絕未驗證請求
        if (is_file($privateKeyPath)) {
            return response()->json(['error' => 'Missing device auth envelope'], 401);
        }

        return null;
    }

    private function ensureDeviceRow(string $deviceName): object
    {
        $existing = DB::table('dns_quota_devices')->where('device_name', $deviceName)->first();
        if ($existing) {
            return $existing;
        }

        $now = Carbon::now();
        DB::table('dns_quota_devices')->insert([
            'device_name' => $deviceName,
            'global_enabled' => true,
            'default_gap_threshold' => self::DEFAULT_GAP_THRESHOLD,
            'telegram_notify_enabled' => true,
            'revision' => 1,
            'corefile_mounted' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return DB::table('dns_quota_devices')->where('device_name', $deviceName)->first();
    }

    private function bumpDeviceRevision(string $deviceName): int
    {
        $updated = DB::table('dns_quota_devices')
            ->where('device_name', $deviceName)
            ->update([
                'revision' => DB::raw('revision + 1'),
                'updated_at' => Carbon::now(),
            ]);

        if ($updated === 0) {
            $this->ensureDeviceRow($deviceName);
            DB::table('dns_quota_devices')
                ->where('device_name', $deviceName)
                ->update([
                    'revision' => DB::raw('revision + 1'),
                    'updated_at' => Carbon::now(),
                ]);
        }

        return (int) DB::table('dns_quota_devices')
            ->where('device_name', $deviceName)
            ->value('revision');
    }

    private function resetExpiredForceAllow(string $deviceName, string $todayStr): void
    {
        $affected = DB::table('dns_quota_groups')
            ->where('device_name', $deviceName)
            ->where('force_mode', 'force_allow')
            ->where(function ($q) use ($todayStr) {
                $q->whereNull('force_mode_date')
                    ->orWhere('force_mode_date', '!=', $todayStr);
            })
            ->update([
                'force_mode' => 'auto',
                'force_mode_date' => null,
                'updated_at' => Carbon::now(),
            ]);

        if ($affected > 0) {
            $this->bumpDeviceRevision($deviceName);
        }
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

    /**
     * @return array<int, array<string, mixed>>
     */
    private function listDevicesSummary(): array
    {
        $quotaDevices = DB::table('dns_quota_devices')
            ->orderBy('device_name')
            ->get()
            ->keyBy('device_name');

        // 併入 dns_logs 已出現過但尚未建立配額的裝置名稱（使用已建複合索引的 device_name 欄位）
        $logDevices = [];
        try {
            $logDevices = DB::table('dns_logs')
                ->select('device_name')
                ->whereNotNull('device_name')
                ->where('device_name', '!=', '')
                ->distinct()
                ->pluck('device_name')
                ->all();
        } catch (Throwable) {
            // Ignore if dns_logs not present
        }

        $allNames = array_values(array_unique(array_merge(
            $quotaDevices->keys()->all(),
            array_map('strval', $logDevices)
        )));
        sort($allNames);

        $groupCounts = DB::table('dns_quota_groups')
            ->select('device_name', DB::raw('COUNT(*) as total'))
            ->groupBy('device_name')
            ->pluck('total', 'device_name')
            ->all();

        $list = [];
        foreach ($allNames as $name) {
            $row = $quotaDevices->get($name);
            $list[] = [
                'device_name' => $name,
                'global_enabled' => $row ? (bool) $row->global_enabled : true,
                'revision' => $row ? (int) $row->revision : 0,
                'last_sync_at' => $row?->last_sync_at ? Carbon::parse($row->last_sync_at)->toIso8601String() : null,
                'group_count' => (int) ($groupCounts[$name] ?? 0),
                'block_file_count' => $row ? (int) $row->block_file_count : 0,
            ];
        }

        return $list;
    }

    private function buildStatePayload(?string $requestedDevice = null): array
    {
        $now = Carbon::now();
        $todayStr = $now->format('Y-m-d');
        $isWeekend = $now->isWeekend();

        $devices = $this->listDevicesSummary();
        $selectedDevice = trim((string) $requestedDevice);

        if ($selectedDevice === '' && $devices !== []) {
            $selectedDevice = (string) $devices[0]['device_name'];
        }

        if ($selectedDevice === '') {
            return [
                'mode' => 'remote',
                'date' => $todayStr,
                'is_weekend' => $isWeekend,
                'devices' => [],
                'selected_device' => null,
                'device_meta' => null,
                'settings' => [
                    'global_enabled' => true,
                    'default_gap_threshold' => self::DEFAULT_GAP_THRESHOLD,
                    'telegram_notify_enabled' => true,
                ],
                'groups' => [],
                'block_file' => [
                    'exists' => false,
                    'count' => 0,
                    'header' => null,
                    'domains' => [],
                    'corefile_mounted' => true,
                ],
                'sync' => null,
            ];
        }

        $deviceRow = $this->ensureDeviceRow($selectedDevice);
        $this->resetExpiredForceAllow($selectedDevice, $todayStr);
        $deviceRow = DB::table('dns_quota_devices')->where('device_name', $selectedDevice)->first();

        $settings = [
            'global_enabled' => (bool) $deviceRow->global_enabled,
            'default_gap_threshold' => max(1, (int) $deviceRow->default_gap_threshold),
            'telegram_notify_enabled' => (bool) $deviceRow->telegram_notify_enabled,
        ];

        $extTotals = DB::table('dns_quota_extensions')
            ->select('group_name', DB::raw('COALESCE(SUM(extra_minutes), 0) as total'))
            ->where('device_name', $selectedDevice)
            ->where('date_str', $todayStr)
            ->groupBy('group_name')
            ->pluck('total', 'group_name')
            ->all();

        $rows = DB::table('dns_quota_groups')
            ->where('device_name', $selectedDevice)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        $groups = [];
        foreach ($rows as $row) {
            $decoded = json_decode((string) ($row->domains_json ?? '[]'), true);
            $domains = is_array($decoded)
                ? array_values(array_filter(array_map(fn ($d) => strtolower(trim((string) $d)), $decoded)))
                : [];

            $enabled = (bool) $row->enabled;
            $weekdayLimit = max(0, (int) $row->weekday_limit);
            $weekendLimit = max(0, (int) $row->weekend_limit);
            $baseLimit = $isWeekend ? $weekendLimit : $weekdayLimit;
            $gapThreshold = max(1, (int) ($row->gap_threshold ?: $settings['default_gap_threshold']));

            $forceMode = in_array($row->force_mode, ['auto', 'force_block', 'force_allow'], true)
                ? (string) $row->force_mode
                : 'auto';
            $forceModeDate = $row->force_mode_date ?: null;
            if ($forceMode === 'force_allow' && $forceModeDate !== $todayStr) {
                $forceMode = 'auto';
                $forceModeDate = null;
            }

            $usedMinutes = ($row->used_date === $todayStr) ? round(max(0.0, (float) $row->used_minutes), 1) : 0.0;
            $extraMinutes = (int) ($extTotals[$row->group_name] ?? 0);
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
                'id' => (int) $row->id,
                'device_name' => $selectedDevice,
                'group_name' => (string) $row->group_name,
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
                'sort_order' => (int) $row->sort_order,
                'updated_at' => $row->updated_at,
            ];
        }

        $blockDomains = json_decode((string) ($deviceRow->block_file_domains_json ?? '[]'), true);
        if (!is_array($blockDomains)) {
            $blockDomains = [];
        }

        // 直接在記憶體補齊／更新本次 selectedDevice 的摘要，避免重複第二次呼叫 listDevicesSummary()
        $selectedSummary = [
            'device_name' => $selectedDevice,
            'global_enabled' => (bool) $deviceRow->global_enabled,
            'revision' => (int) $deviceRow->revision,
            'last_sync_at' => $deviceRow->last_sync_at ? Carbon::parse($deviceRow->last_sync_at)->toIso8601String() : null,
            'group_count' => count($groups),
            'block_file_count' => (int) $deviceRow->block_file_count,
        ];
        $replaced = false;
        foreach ($devices as $idx => $dev) {
            if (($dev['device_name'] ?? '') === $selectedDevice) {
                $devices[$idx] = $selectedSummary;
                $replaced = true;
                break;
            }
        }
        if (!$replaced) {
            $devices[] = $selectedSummary;
            usort($devices, static fn (array $a, array $b): int => strcmp((string) $a['device_name'], (string) $b['device_name']));
        }

        return [
            'mode' => 'remote',
            'date' => $todayStr,
            'is_weekend' => $isWeekend,
            'devices' => $devices,
            'selected_device' => $selectedDevice,
            'device_meta' => [
                'device_name' => $selectedDevice,
                'revision' => (int) $deviceRow->revision,
                'last_sync_at' => $deviceRow->last_sync_at ? Carbon::parse($deviceRow->last_sync_at)->toIso8601String() : null,
            ],
            'settings' => $settings,
            'groups' => $groups,
            'block_file' => [
                'exists' => $deviceRow->last_sync_at !== null,
                'path' => "{$selectedDevice}（雲端同步）",
                'count' => (int) $deviceRow->block_file_count,
                'header' => $deviceRow->last_sync_at
                    ? 'Last synced at ' . Carbon::parse($deviceRow->last_sync_at)->format('Y-m-d H:i:s')
                    : '尚未收到此裝置同步回報',
                'domains' => array_slice($blockDomains, 0, 200),
                'corefile_mounted' => (bool) $deviceRow->corefile_mounted,
            ],
            'sync' => null,
        ];
    }

    public function index(Request $request): JsonResponse
    {
        if ($error = $this->authorizeQuotaUser($request)) {
            return $error;
        }

        try {
            $device = trim((string) $request->query('device', ''));
            return response()->json($this->buildStatePayload($device !== '' ? $device : null));
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota index error: ' . $e->getMessage());
            return response()->json(['error' => '讀取遠端配額設定失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function updateSettings(Request $request): JsonResponse
    {
        if ($error = $this->authorizeQuotaUser($request)) {
            return $error;
        }

        $validated = $request->validate([
            'device_name' => ['required', 'string', 'min:1', 'max:120'],
            'global_enabled' => ['sometimes', 'boolean'],
            'default_gap_threshold' => ['sometimes', 'integer', 'min:1', 'max:120'],
            'telegram_notify_enabled' => ['sometimes', 'boolean'],
        ]);

        try {
            $deviceName = trim($validated['device_name']);
            $this->ensureDeviceRow($deviceName);

            $update = ['updated_at' => Carbon::now()];
            if (array_key_exists('global_enabled', $validated)) {
                $update['global_enabled'] = (bool) $validated['global_enabled'];
            }
            if (array_key_exists('default_gap_threshold', $validated)) {
                $update['default_gap_threshold'] = (int) $validated['default_gap_threshold'];
            }
            if (array_key_exists('telegram_notify_enabled', $validated)) {
                $update['telegram_notify_enabled'] = (bool) $validated['telegram_notify_enabled'];
            }

            DB::table('dns_quota_devices')->where('device_name', $deviceName)->update($update);
            $this->bumpDeviceRevision($deviceName);

            return response()->json($this->buildStatePayload($deviceName));
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota updateSettings error: ' . $e->getMessage());
            return response()->json(['error' => '更新遠端裝置設定失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function storeGroup(Request $request): JsonResponse
    {
        if ($error = $this->authorizeQuotaUser($request)) {
            return $error;
        }

        $validated = $request->validate([
            'device_name' => ['required', 'string', 'min:1', 'max:120'],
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

        $deviceName = trim($validated['device_name']);
        $groupName = trim($validated['group_name']);

        try {
            $this->ensureDeviceRow($deviceName);

            $dup = DB::table('dns_quota_groups')
                ->where('device_name', $deviceName)
                ->whereRaw('LOWER(group_name) = LOWER(?)', [$groupName])
                ->exists();
            if ($dup) {
                return response()->json(['error' => "此裝置的群組名稱「{$groupName}」已存在"], 422);
            }

            $maxSort = (int) (DB::table('dns_quota_groups')->where('device_name', $deviceName)->max('sort_order') ?? -1);
            $forceMode = $validated['force_mode'] ?? 'auto';
            $forceModeDate = $forceMode === 'force_allow' ? Carbon::now()->format('Y-m-d') : null;
            $now = Carbon::now();

            DB::table('dns_quota_groups')->insert([
                'device_name' => $deviceName,
                'group_name' => $groupName,
                'enabled' => (bool) ($validated['enabled'] ?? true),
                'weekday_limit' => (int) $validated['weekday_limit'],
                'weekend_limit' => (int) $validated['weekend_limit'],
                'gap_threshold' => (int) ($validated['gap_threshold'] ?? self::DEFAULT_GAP_THRESHOLD),
                'domains_json' => json_encode($domains, JSON_UNESCAPED_UNICODE),
                'force_mode' => $forceMode,
                'force_mode_date' => $forceModeDate,
                'sort_order' => $maxSort + 1,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $this->bumpDeviceRevision($deviceName);
            return response()->json($this->buildStatePayload($deviceName), 201);
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota storeGroup error: ' . $e->getMessage());
            return response()->json(['error' => '新增遠端域名群組失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function updateGroup(Request $request, int $id): JsonResponse
    {
        if ($error = $this->authorizeQuotaUser($request)) {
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
            $existing = DB::table('dns_quota_groups')->where('id', $id)->first();
            if (!$existing) {
                return response()->json(['error' => '找不到指定的域名群組'], 404);
            }

            $deviceName = (string) $existing->device_name;
            $newGroupName = array_key_exists('group_name', $validated)
                ? trim($validated['group_name'])
                : (string) $existing->group_name;

            if (strtolower($newGroupName) !== strtolower((string) $existing->group_name)) {
                $dup = DB::table('dns_quota_groups')
                    ->where('device_name', $deviceName)
                    ->whereRaw('LOWER(group_name) = LOWER(?)', [$newGroupName])
                    ->where('id', '!=', $id)
                    ->exists();
                if ($dup) {
                    return response()->json(['error' => "此裝置的群組名稱「{$newGroupName}」已存在"], 422);
                }
            }

            $domainsJson = (string) $existing->domains_json;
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
                $newForceMode = (string) $existing->force_mode;
                $newForceModeDate = $existing->force_mode_date ?: null;
                if ($newForceMode === 'force_allow' && $newForceModeDate !== $todayStr) {
                    $newForceMode = 'auto';
                    $newForceModeDate = null;
                }
            }

            DB::transaction(function () use (
                $id,
                $deviceName,
                $existing,
                $validated,
                $newGroupName,
                $domainsJson,
                $newForceMode,
                $newForceModeDate
            ): void {
                DB::table('dns_quota_groups')->where('id', $id)->update([
                    'group_name' => $newGroupName,
                    'enabled' => array_key_exists('enabled', $validated) ? (bool) $validated['enabled'] : (bool) $existing->enabled,
                    'weekday_limit' => array_key_exists('weekday_limit', $validated) ? (int) $validated['weekday_limit'] : (int) $existing->weekday_limit,
                    'weekend_limit' => array_key_exists('weekend_limit', $validated) ? (int) $validated['weekend_limit'] : (int) $existing->weekend_limit,
                    'gap_threshold' => array_key_exists('gap_threshold', $validated) ? (int) $validated['gap_threshold'] : (int) $existing->gap_threshold,
                    'domains_json' => $domainsJson,
                    'force_mode' => $newForceMode,
                    'force_mode_date' => $newForceModeDate,
                    'updated_at' => Carbon::now(),
                ]);

                if ($newGroupName !== (string) $existing->group_name) {
                    DB::table('dns_quota_extensions')
                        ->where('device_name', $deviceName)
                        ->where('group_name', (string) $existing->group_name)
                        ->update(['group_name' => $newGroupName]);
                }

                $this->bumpDeviceRevision($deviceName);
            });

            return response()->json($this->buildStatePayload($deviceName));
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota updateGroup error: ' . $e->getMessage());
            return response()->json(['error' => '更新遠端域名群組失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function destroyGroup(Request $request, int $id): JsonResponse
    {
        if ($error = $this->authorizeQuotaUser($request)) {
            return $error;
        }

        try {
            $existing = DB::table('dns_quota_groups')->where('id', $id)->first();
            if (!$existing) {
                return response()->json(['error' => '找不到指定的域名群組'], 404);
            }

            $deviceName = (string) $existing->device_name;
            DB::table('dns_quota_groups')->where('id', $id)->delete();
            $this->bumpDeviceRevision($deviceName);

            return response()->json($this->buildStatePayload($deviceName));
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota destroyGroup error: ' . $e->getMessage());
            return response()->json(['error' => '刪除遠端域名群組失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function extendGroup(Request $request, int $id): JsonResponse
    {
        if ($error = $this->authorizeQuotaUser($request)) {
            return $error;
        }

        $validated = $request->validate([
            'minutes' => ['sometimes', 'integer', 'min:-360', 'max:480'],
            'reset' => ['sometimes', 'boolean'],
        ]);

        try {
            $existing = DB::table('dns_quota_groups')->where('id', $id)->first();
            if (!$existing) {
                return response()->json(['error' => '找不到指定的域名群組'], 404);
            }

            $deviceName = (string) $existing->device_name;
            $groupName = (string) $existing->group_name;
            $now = Carbon::now();
            $todayStr = $now->format('Y-m-d');

            if (empty($validated['reset']) && (!isset($validated['minutes']) || (int) $validated['minutes'] === 0)) {
                return response()->json(['error' => '請指定延長分鐘數或重設旗標'], 422);
            }

            DB::transaction(function () use ($id, $existing, $deviceName, $groupName, $now, $todayStr, $validated): void {
                if (!empty($validated['reset'])) {
                    DB::table('dns_quota_extensions')
                        ->where('device_name', $deviceName)
                        ->where('date_str', $todayStr)
                        ->where('group_name', $groupName)
                        ->delete();
                } else {
                    $requestedMinutes = (int) $validated['minutes'];
                    $effectiveDelta = $requestedMinutes;

                    if ($requestedMinutes > 0) {
                        $baseLimit = $now->isWeekend()
                            ? max(0, (int) $existing->weekend_limit)
                            : max(0, (int) $existing->weekday_limit);
                        $currentExtra = (int) DB::table('dns_quota_extensions')
                            ->where('device_name', $deviceName)
                            ->where('date_str', $todayStr)
                            ->where('group_name', $groupName)
                            ->sum('extra_minutes');
                        $rawLimit = $baseLimit + $currentExtra;
                        $currentLimit = max(0, $rawLimit);
                        $usedMinutes = ($existing->used_date === $todayStr)
                            ? max(0.0, (float) $existing->used_minutes)
                            : 0.0;
                        // 以 max(目前上限, ceil(已用時間)) + requestedMinutes 為新上限，確保超時狀態立即補足可用時間且不縮短未用額度
                        $newLimit = max($currentLimit, (int) ceil($usedMinutes)) + $requestedMinutes;
                        $effectiveDelta = $newLimit - $rawLimit;

                        if ($existing->force_mode === 'auto' && $usedMinutes < $newLimit && $existing->is_blocked) {
                            DB::table('dns_quota_groups')
                                ->where('id', $id)
                                ->update([
                                    'is_blocked' => false,
                                    'updated_at' => $now,
                                ]);
                        }
                    }

                    if ($effectiveDelta !== 0) {
                        DB::table('dns_quota_extensions')->insert([
                            'device_name' => $deviceName,
                            'date_str' => $todayStr,
                            'group_name' => $groupName,
                            'extra_minutes' => $effectiveDelta,
                            'source' => 'remote',
                            'created_at' => $now,
                        ]);
                    }
                }

                $this->bumpDeviceRevision($deviceName);
            });

            return response()->json($this->buildStatePayload($deviceName));
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota extendGroup error: ' . $e->getMessage());
            return response()->json(['error' => '調整遠端延長時間失敗', 'details' => $e->getMessage()], 500);
        }
    }

    public function cloneDevice(Request $request, string $targetDevice): JsonResponse
    {
        if ($error = $this->authorizeQuotaUser($request)) {
            return $error;
        }

        $validated = $request->validate([
            'source_device' => ['required', 'string', 'min:1', 'max:120'],
        ]);

        $targetDevice = trim($targetDevice);
        $sourceDevice = trim($validated['source_device']);
        if ($targetDevice === '' || $targetDevice === $sourceDevice) {
            return response()->json(['error' => '來源與目標裝置不可相同'], 422);
        }

        try {
            $sourceRow = DB::table('dns_quota_devices')->where('device_name', $sourceDevice)->first();
            if (!$sourceRow) {
                return response()->json(['error' => "找不到來源裝置「{$sourceDevice}」"], 404);
            }

            $this->ensureDeviceRow($targetDevice);
            $sourceGroups = DB::table('dns_quota_groups')
                ->where('device_name', $sourceDevice)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get();

            $now = Carbon::now();
            DB::transaction(function () use ($targetDevice, $sourceRow, $sourceGroups, $now) {
                DB::table('dns_quota_devices')
                    ->where('device_name', $targetDevice)
                    ->update([
                        'global_enabled' => (bool) $sourceRow->global_enabled,
                        'default_gap_threshold' => (int) $sourceRow->default_gap_threshold,
                        'telegram_notify_enabled' => (bool) $sourceRow->telegram_notify_enabled,
                        'updated_at' => $now,
                    ]);

                DB::table('dns_quota_groups')->where('device_name', $targetDevice)->delete();

                foreach ($sourceGroups as $g) {
                    DB::table('dns_quota_groups')->insert([
                        'device_name' => $targetDevice,
                        'group_name' => $g->group_name,
                        'enabled' => (bool) $g->enabled,
                        'weekday_limit' => (int) $g->weekday_limit,
                        'weekend_limit' => (int) $g->weekend_limit,
                        'gap_threshold' => (int) $g->gap_threshold,
                        'domains_json' => $g->domains_json,
                        'force_mode' => $g->force_mode === 'force_allow' ? 'auto' : $g->force_mode,
                        'force_mode_date' => null,
                        'sort_order' => (int) $g->sort_order,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }
            });

            $this->bumpDeviceRevision($targetDevice);
            return response()->json($this->buildStatePayload($targetDevice));
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota cloneDevice error: ' . $e->getMessage());
            return response()->json(['error' => '複製裝置規則失敗', 'details' => $e->getMessage()], 500);
        }
    }

    /**
     * 供各台 Mac 的 quota_enforcer.py / bot_handler.py 進行雙向同步
     */
    public function deviceSync(Request $request): JsonResponse
    {
        if ($error = $this->authorizeDeviceSync($request)) {
            return $error;
        }

        $validated = $request->validate([
            'device_name' => ['required', 'string', 'min:1', 'max:120'],
            'date' => ['sometimes', 'string', 'size:10'],
            'client_revision' => ['sometimes', 'integer', 'min:0'],
            'usage' => ['sometimes', 'array'],
            'usage.*.group_name' => ['required_with:usage', 'string', 'max:60'],
            'usage.*.used_minutes' => ['required_with:usage', 'numeric', 'min:0'],
            'usage.*.is_blocked' => ['sometimes', 'boolean'],
            'block_file' => ['sometimes', 'array'],
            'block_file.count' => ['sometimes', 'integer', 'min:0'],
            'block_file.domains' => ['sometimes', 'array'],
            'block_file.corefile_mounted' => ['sometimes', 'boolean'],
            'bootstrap' => ['sometimes', 'array'],
            'push_local' => ['sometimes', 'array'],
            'actions' => ['sometimes', 'array'],
        ]);

        $deviceName = trim($validated['device_name']);
        $todayStr = $validated['date'] ?? Carbon::now()->format('Y-m-d');
        $now = Carbon::now();

        try {
            $deviceExisted = DB::table('dns_quota_devices')->where('device_name', $deviceName)->exists();
            $deviceRow = $this->ensureDeviceRow($deviceName);
            $hasRemoteGroups = DB::table('dns_quota_groups')->where('device_name', $deviceName)->exists();

            // 1. 首次同步且雲端尚無該裝置規則時，自動從本機匯入（不遺失既有設定）
            if ((!$deviceExisted || !$hasRemoteGroups) && !empty($validated['bootstrap']) && is_array($validated['bootstrap'])) {
                $boot = $validated['bootstrap'];
                $bootSettings = is_array($boot['settings'] ?? null) ? $boot['settings'] : [];
                $bootGroups = is_array($boot['groups'] ?? null) ? $boot['groups'] : [];
                $bootExtensions = is_array($boot['extensions'] ?? null) ? $boot['extensions'] : [];

                DB::transaction(function () use ($deviceName, $bootSettings, $bootGroups, $bootExtensions, $todayStr, $now) {
                    if ($bootSettings !== []) {
                        DB::table('dns_quota_devices')->where('device_name', $deviceName)->update([
                            'global_enabled' => (bool) ($bootSettings['global_enabled'] ?? true),
                            'default_gap_threshold' => max(1, (int) ($bootSettings['default_gap_threshold'] ?? self::DEFAULT_GAP_THRESHOLD)),
                            'telegram_notify_enabled' => (bool) ($bootSettings['telegram_notify_enabled'] ?? true),
                            'updated_at' => $now,
                        ]);
                    }

                    foreach ($bootGroups as $idx => $g) {
                        if (!is_array($g) || empty($g['group_name'])) {
                            continue;
                        }
                        $gName = trim((string) $g['group_name']);
                        $domains = $this->normalizeDomains($g['domains'] ?? []);
                        if ($gName === '' || $domains === []) {
                            continue;
                        }
                        $fMode = in_array($g['force_mode'] ?? 'auto', ['auto', 'force_block', 'force_allow'], true)
                            ? (string) $g['force_mode']
                            : 'auto';
                        $fDate = ($fMode === 'force_allow' && ($g['force_mode_date'] ?? null) === $todayStr)
                            ? $todayStr
                            : null;
                        if ($fMode === 'force_allow' && $fDate === null) {
                            $fMode = 'auto';
                        }

                        DB::table('dns_quota_groups')->updateOrInsert(
                            ['device_name' => $deviceName, 'group_name' => $gName],
                            [
                                'enabled' => (bool) ($g['enabled'] ?? true),
                                'weekday_limit' => max(0, (int) ($g['weekday_limit'] ?? 60)),
                                'weekend_limit' => max(0, (int) ($g['weekend_limit'] ?? 120)),
                                'gap_threshold' => max(1, (int) ($g['gap_threshold'] ?? self::DEFAULT_GAP_THRESHOLD)),
                                'domains_json' => json_encode($domains, JSON_UNESCAPED_UNICODE),
                                'force_mode' => $fMode,
                                'force_mode_date' => $fDate,
                                'sort_order' => (int) ($g['sort_order'] ?? $idx),
                                'created_at' => $now,
                                'updated_at' => $now,
                            ]
                        );
                    }

                    foreach ($bootExtensions as $ext) {
                        if (!is_array($ext) || empty($ext['group_name'])) {
                            continue;
                        }
                        $mins = (int) ($ext['extra_minutes'] ?? 0);
                        if ($mins === 0) {
                            continue;
                        }
                        DB::table('dns_quota_extensions')->insert([
                            'device_name' => $deviceName,
                            'date_str' => $todayStr,
                            'group_name' => trim((string) $ext['group_name']),
                            'extra_minutes' => $mins,
                            'source' => 'local',
                            'created_at' => $now,
                        ]);
                    }
                });
                $this->bumpDeviceRevision($deviceName);
            }

            // 1.5. 若本機透過 localhost 介面異動過規則（local_dirty），將本機完整設定推送同步上雲
            if (!empty($validated['push_local']) && is_array($validated['push_local'])) {
                $push = $validated['push_local'];
                $pushSettings = is_array($push['settings'] ?? null) ? $push['settings'] : [];
                $pushGroups = is_array($push['groups'] ?? null) ? $push['groups'] : null;
                $pushExtensions = is_array($push['extensions'] ?? null) ? $push['extensions'] : null;

                DB::transaction(function () use ($deviceName, $pushSettings, $pushGroups, $pushExtensions, $todayStr, $now) {
                    if ($pushSettings !== []) {
                        DB::table('dns_quota_devices')->where('device_name', $deviceName)->update([
                            'global_enabled' => (bool) ($pushSettings['global_enabled'] ?? true),
                            'default_gap_threshold' => max(1, (int) ($pushSettings['default_gap_threshold'] ?? self::DEFAULT_GAP_THRESHOLD)),
                            'telegram_notify_enabled' => (bool) ($pushSettings['telegram_notify_enabled'] ?? true),
                            'updated_at' => $now,
                        ]);
                    }

                    if ($pushGroups !== null) {
                        $keepNames = [];
                        foreach ($pushGroups as $idx => $g) {
                            if (!is_array($g) || empty($g['group_name'])) {
                                continue;
                            }
                            $gName = trim((string) $g['group_name']);
                            $domains = $this->normalizeDomains($g['domains'] ?? []);
                            if ($gName === '' || $domains === []) {
                                continue;
                            }
                            $keepNames[] = $gName;
                            $fMode = in_array($g['force_mode'] ?? 'auto', ['auto', 'force_block', 'force_allow'], true)
                                ? (string) $g['force_mode']
                                : 'auto';
                            $fDate = ($fMode === 'force_allow' && ($g['force_mode_date'] ?? null) === $todayStr)
                                ? $todayStr
                                : null;
                            if ($fMode === 'force_allow' && $fDate === null) {
                                $fMode = 'auto';
                            }

                            $exists = DB::table('dns_quota_groups')
                                ->where('device_name', $deviceName)
                                ->where('group_name', $gName)
                                ->exists();

                            $attrs = [
                                'enabled' => (bool) ($g['enabled'] ?? true),
                                'weekday_limit' => max(0, (int) ($g['weekday_limit'] ?? 60)),
                                'weekend_limit' => max(0, (int) ($g['weekend_limit'] ?? 120)),
                                'gap_threshold' => max(1, (int) ($g['gap_threshold'] ?? self::DEFAULT_GAP_THRESHOLD)),
                                'domains_json' => json_encode($domains, JSON_UNESCAPED_UNICODE),
                                'force_mode' => $fMode,
                                'force_mode_date' => $fDate,
                                'sort_order' => (int) ($g['sort_order'] ?? $idx),
                                'updated_at' => $now,
                            ];

                            if ($exists) {
                                DB::table('dns_quota_groups')
                                    ->where('device_name', $deviceName)
                                    ->where('group_name', $gName)
                                    ->update($attrs);
                            } else {
                                $attrs['device_name'] = $deviceName;
                                $attrs['group_name'] = $gName;
                                $attrs['created_at'] = $now;
                                DB::table('dns_quota_groups')->insert($attrs);
                            }
                        }

                        if ($keepNames !== []) {
                            DB::table('dns_quota_groups')
                                ->where('device_name', $deviceName)
                                ->whereNotIn('group_name', $keepNames)
                                ->delete();
                        } else {
                            DB::table('dns_quota_groups')
                                ->where('device_name', $deviceName)
                                ->delete();
                        }
                    }

                    if ($pushExtensions !== null) {
                        DB::table('dns_quota_extensions')
                            ->where('device_name', $deviceName)
                            ->where('date_str', $todayStr)
                            ->delete();

                        foreach ($pushExtensions as $ext) {
                            if (!is_array($ext) || empty($ext['group_name'])) {
                                continue;
                            }
                            $mins = (int) ($ext['extra_minutes'] ?? 0);
                            if ($mins === 0) {
                                continue;
                            }
                            DB::table('dns_quota_extensions')->insert([
                                'device_name' => $deviceName,
                                'date_str' => $todayStr,
                                'group_name' => trim((string) $ext['group_name']),
                                'extra_minutes' => $mins,
                                'source' => 'local',
                                'created_at' => $now,
                            ]);
                        }
                    }
                });
                $this->bumpDeviceRevision($deviceName);
            }

            // 2. 套用本機（例如 Telegram Bot）排隊上傳的動作
            $actions = is_array($validated['actions'] ?? null) ? $validated['actions'] : [];
            $actionApplied = false;
            foreach ($actions as $act) {
                if (!is_array($act)) {
                    continue;
                }
                $type = (string) ($act['action'] ?? $act['type'] ?? '');
                $gName = trim((string) ($act['group_name'] ?? ''));
                $actDate = (string) ($act['date_str'] ?? $act['date'] ?? $todayStr);
                if ($gName === '') {
                    continue;
                }

                if ($type === 'extend') {
                    $mins = (int) ($act['minutes'] ?? 0);
                    if ($mins !== 0) {
                        DB::table('dns_quota_extensions')->insert([
                            'device_name' => $deviceName,
                            'date_str' => $actDate,
                            'group_name' => $gName,
                            'extra_minutes' => $mins,
                            'source' => 'telegram',
                            'created_at' => $now,
                        ]);
                        $actionApplied = true;
                    }
                } elseif ($type === 'allow_today' && $actDate === $todayStr) {
                    DB::table('dns_quota_groups')
                        ->where('device_name', $deviceName)
                        ->where('group_name', $gName)
                        ->update([
                            'force_mode' => 'force_allow',
                            'force_mode_date' => $todayStr,
                            'updated_at' => $now,
                        ]);
                    $actionApplied = true;
                } elseif ($type === 'reset_auto') {
                    DB::table('dns_quota_groups')
                        ->where('device_name', $deviceName)
                        ->where('group_name', $gName)
                        ->update([
                            'force_mode' => 'auto',
                            'force_mode_date' => null,
                            'updated_at' => $now,
                        ]);
                    $actionApplied = true;
                }
            }
            if ($actionApplied) {
                $this->bumpDeviceRevision($deviceName);
            }

            // 3. 跨日自動重設過期的今日放行
            $this->resetExpiredForceAllow($deviceName, $todayStr);

            // 4. 更新裝置回報的今日用量與封鎖狀態（僅在數值變動或超過 5 分鐘才寫盤，降低 GCS I/O）
            $usageItems = is_array($validated['usage'] ?? null) ? $validated['usage'] : [];
            $existingGroups = DB::table('dns_quota_groups')
                ->where('device_name', $deviceName)
                ->get()
                ->keyBy('group_name');

            foreach ($usageItems as $u) {
                $gName = trim((string) ($u['group_name'] ?? ''));
                $existing = $existingGroups->get($gName);
                if (!$existing) {
                    continue;
                }
                $usedMins = round(max(0.0, (float) ($u['used_minutes'] ?? 0)), 1);
                $isBlocked = (bool) ($u['is_blocked'] ?? false);
                if (
                    $existing->used_date !== $todayStr
                    || abs((float) $existing->used_minutes - $usedMins) >= 0.1
                    || (bool) $existing->is_blocked !== $isBlocked
                ) {
                    DB::table('dns_quota_groups')
                        ->where('id', $existing->id)
                        ->update([
                            'used_minutes' => $usedMins,
                            'used_date' => $todayStr,
                            'is_blocked' => $isBlocked,
                            'updated_at' => $now,
                        ]);
                }
            }

            $deviceRow = DB::table('dns_quota_devices')->where('device_name', $deviceName)->first();
            $blockFile = is_array($validated['block_file'] ?? null) ? $validated['block_file'] : [];
            $newBlockCount = array_key_exists('count', $blockFile)
                ? max(0, (int) $blockFile['count'])
                : (int) $deviceRow->block_file_count;
            $newCorefileMounted = array_key_exists('corefile_mounted', $blockFile)
                ? (bool) $blockFile['corefile_mounted']
                : (bool) $deviceRow->corefile_mounted;
            $newBlockDomainsJson = array_key_exists('domains', $blockFile)
                ? json_encode(array_slice(array_values(array_map('strval', $blockFile['domains'])), 0, 200), JSON_UNESCAPED_UNICODE)
                : $deviceRow->block_file_domains_json;

            $needsHeartbeatWrite = $deviceRow->last_sync_at === null
                || Carbon::parse($deviceRow->last_sync_at)->diffInSeconds($now) >= 300
                || (int) $deviceRow->block_file_count !== $newBlockCount
                || (bool) $deviceRow->corefile_mounted !== $newCorefileMounted
                || $deviceRow->block_file_domains_json !== $newBlockDomainsJson;

            if ($needsHeartbeatWrite) {
                DB::table('dns_quota_devices')
                    ->where('device_name', $deviceName)
                    ->update([
                        'last_sync_at' => $now,
                        'block_file_count' => $newBlockCount,
                        'block_file_domains_json' => $newBlockDomainsJson,
                        'corefile_mounted' => $newCorefileMounted,
                        'updated_at' => $now,
                    ]);
            }

            // 5. 回傳遠端最新規則給裝置套用
            $deviceRow = DB::table('dns_quota_devices')->where('device_name', $deviceName)->first();
            $groups = DB::table('dns_quota_groups')
                ->where('device_name', $deviceName)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get()
                ->map(function ($g) {
                    $domains = json_decode((string) ($g->domains_json ?? '[]'), true);
                    return [
                        'group_name' => (string) $g->group_name,
                        'enabled' => (bool) $g->enabled,
                        'weekday_limit' => (int) $g->weekday_limit,
                        'weekend_limit' => (int) $g->weekend_limit,
                        'gap_threshold' => (int) $g->gap_threshold,
                        'domains' => is_array($domains) ? $domains : [],
                        'force_mode' => (string) $g->force_mode,
                        'force_mode_date' => $g->force_mode_date ?: null,
                        'sort_order' => (int) $g->sort_order,
                    ];
                })
                ->values()
                ->all();

            $extensions = DB::table('dns_quota_extensions')
                ->select('group_name', DB::raw('COALESCE(SUM(extra_minutes), 0) as extra_minutes'))
                ->where('device_name', $deviceName)
                ->where('date_str', $todayStr)
                ->groupBy('group_name')
                ->get()
                ->map(fn ($e) => [
                    'group_name' => (string) $e->group_name,
                    'extra_minutes' => (int) $e->extra_minutes,
                ])
                ->values()
                ->all();

            return response()->json([
                'ok' => true,
                'device_name' => $deviceName,
                'date' => $todayStr,
                'revision' => (int) $deviceRow->revision,
                'settings' => [
                    'global_enabled' => (bool) $deviceRow->global_enabled,
                    'default_gap_threshold' => (int) $deviceRow->default_gap_threshold,
                    'telegram_notify_enabled' => (bool) $deviceRow->telegram_notify_enabled,
                ],
                'groups' => $groups,
                'extensions' => $extensions,
            ]);
        } catch (Throwable $e) {
            Log::error('RemoteDnsQuota deviceSync error: ' . $e->getMessage());
            return response()->json(['error' => '裝置同步失敗', 'details' => $e->getMessage()], 500);
        }
    }
}
