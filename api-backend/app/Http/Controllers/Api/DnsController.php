<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DnsLog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Throwable;

class DnsController extends Controller
{
    private function ensureSqliteDatabaseExists(): void
    {
        $dbPath = config('database.connections.sqlite.database');
        if (is_string($dbPath) && $dbPath !== '' && $dbPath !== ':memory:' && !file_exists($dbPath)) {
            $dbDirectory = dirname($dbPath);
            if (!is_dir($dbDirectory)) {
                mkdir($dbDirectory, 0755, true);
            }
            touch($dbPath);
            chmod($dbPath, 0666); // 確保 PHP 程序有讀寫權限
        }
    }

    private function authorizeDnsViewer(Request $request)
    {
        $user = $request->user('sanctum');
        if (!$user || !$user->is_active) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }
        if (!$user->canAccessDns()) {
            return response()->json(['error' => '您尚未獲得 DNS 監控檢視權限，請聯繫管理員'], 403);
        }
        return null;
    }

    public function index(Request $request)
    {
        $this->ensureSqliteDatabaseExists();

        // 1. 會員 Sanctum Bearer Token + DNS 監控權限驗證（取代舊版暗號）
        if ($errorResponse = $this->authorizeDnsViewer($request)) {
            return $errorResponse;
        }

        try {
            // --- 從 SQLite 讀取 ---
            $latestLogs = DnsLog::whereIn('id', function ($query) {
                $query->selectRaw('MAX(id)')
                    ->from('dns_logs')
                    ->groupBy('device_name');
            })->orderBy('recorded_at', 'desc')->get();

            return response()->json($latestLogs);

        } catch (\Exception $e) {
            \Log::error('Index Error: ' . $e->getMessage());
            return response()->json([
                'error' => '讀取資料失敗',
                'details' => $e->getMessage()
            ], 500);
        }
    }

    private function buildFilteredLogsQuery(Request $request)
    {
        $device = trim((string) $request->query('device', ''));
        $search = trim((string) $request->query('search', ''));
        $date = trim((string) $request->query('date', ''));
        $sort = (string) $request->query('sort', 'recorded_at_desc');

        $query = DnsLog::query();

        if ($device !== '') {
            $query->where('device_name', $device);
        }
        if ($search !== '') {
            $like = '%' . $search . '%';
            $query->where(function ($sub) use ($like) {
                $sub->where('domain', 'like', $like)
                    ->orWhere('device_name', 'like', $like);
            });
        }
        if ($date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) === 1) {
            $query->where('recorded_at', 'like', $date . '%');
        }

        return [$query, $sort];
    }

    private function applyLogsSort($query, string $sort): void
    {
        switch ($sort) {
            case 'count_desc':
                $query->orderBy('count', 'desc')->orderBy('recorded_at', 'desc');
                break;
            case 'domain_asc':
                $query->orderBy('domain', 'asc')->orderBy('recorded_at', 'desc');
                break;
            case 'recorded_at_asc':
                $query->orderBy('recorded_at', 'asc')->orderBy('id', 'asc');
                break;
            case 'recorded_at_desc':
            default:
                $query->orderBy('recorded_at', 'desc')->orderBy('id', 'desc');
                break;
        }
    }

    private function sanitizeCsvCell(string $value): string
    {
        if ($value !== '' && in_array($value[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            return "'" . $value;
        }
        return $value;
    }

    /**
     * 查詢詳細 DNS 統計紀錄列表（支援設備、網域搜尋、日期篩選、排序與分頁）。
     */
    public function logs(Request $request)
    {
        $this->ensureSqliteDatabaseExists();

        if ($errorResponse = $this->authorizeDnsViewer($request)) {
            return $errorResponse;
        }

        try {
            $perPage = max(10, min(100, (int) $request->query('per_page', 25)));
            [$query, $sort] = $this->buildFilteredLogsQuery($request);

            // 聚合統計（依目前篩選條件）
            $summaryRow = (clone $query)
                ->selectRaw('COUNT(*) as total_records, COALESCE(SUM(count), 0) as total_count, COUNT(DISTINCT domain) as unique_domains')
                ->first();

            $devices = DnsLog::query()
                ->select('device_name')
                ->distinct()
                ->orderBy('device_name')
                ->pluck('device_name')
                ->values();

            $this->applyLogsSort($query, $sort);
            $paginator = $query->paginate($perPage);

            return response()->json([
                'data' => $paginator->items(),
                'meta' => [
                    'current_page' => $paginator->currentPage(),
                    'last_page' => $paginator->lastPage(),
                    'per_page' => $paginator->perPage(),
                    'total' => $paginator->total(),
                ],
                'summary' => [
                    'total_records' => (int) ($summaryRow->total_records ?? 0),
                    'total_count' => (int) ($summaryRow->total_count ?? 0),
                    'unique_domains' => (int) ($summaryRow->unique_domains ?? 0),
                    'devices' => $devices,
                ],
            ]);
        } catch (\Exception $e) {
            \Log::error('Logs Index Error: ' . $e->getMessage());
            return response()->json([
                'error' => '讀取詳細紀錄失敗',
                'details' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * 依目前篩選與排序條件匯出所有符合條件之 DNS 歷史紀錄為 UTF-8 BOM CSV。
     */
    public function exportCsv(Request $request)
    {
        $this->ensureSqliteDatabaseExists();

        if ($errorResponse = $this->authorizeDnsViewer($request)) {
            return $errorResponse;
        }

        try {
            [$query, $sort] = $this->buildFilteredLogsQuery($request);
            $this->applyLogsSort($query, $sort);

            $filename = 'dns-logs-' . now()->format('Ymd-His') . '.csv';

            return response()->streamDownload(function () use ($query) {
                $handle = fopen('php://output', 'w');
                if ($handle === false) {
                    return;
                }
                // UTF-8 BOM 確保 Excel 開啟中文欄位不亂碼
                fwrite($handle, "\xEF\xBB\xBF");
                fputcsv($handle, ['ID', '設備名稱', '網域', '請求次數', '記錄時間', '寫入時間', '最後更新']);

                foreach ($query->cursor() as $row) {
                    fputcsv($handle, [
                        $row->id,
                        $this->sanitizeCsvCell((string) $row->device_name),
                        $this->sanitizeCsvCell((string) $row->domain),
                        (int) $row->count,
                        (string) $row->recorded_at,
                        $row->created_at ? $row->created_at->toDateTimeString() : '',
                        $row->updated_at ? $row->updated_at->toDateTimeString() : '',
                    ]);
                }

                fclose($handle);
            }, $filename, [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Cache-Control' => 'no-store',
            ]);
        } catch (\Exception $e) {
            \Log::error('Logs Export Error: ' . $e->getMessage());
            return response()->json([
                'error' => '匯出 CSV 失敗',
                'details' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * 處理 API 請求，解密數據並調用核心邏輯。
     */
    public function store(Request $request)
    {
        if (!\Illuminate\Support\Facades\Schema::hasTable('dns_logs')) {
            \Illuminate\Support\Facades\Schema::create('dns_logs', function ($table) {
                $table->id();
                $table->string('device_name');
                $table->string('domain')->default('unknown');
                $table->integer('count')->default(0);
                $table->string('recorded_at'); // 對應您代碼中的 recorded_at
                $table->timestamps();
            });
        }

        // 1. 取得參數並設定防呆預設值
        $deviceId = $request->input('device_id', 'Unknown');
        $reportType = $request->input('report_type', 'schedule_event');
        $recordedAt = $request->input('recorded_at', now()->toDateTimeString());
        $encryptedData = $request->input('data', '');

        Log::info('DNS 數據同步點名', [
            '設備名稱' => $deviceId,
            '報告類型' => $reportType,
            '目標日期' => $recordedAt,
            '傳入數據' => $encryptedData
        ]);

        if (empty($deviceId) || empty($encryptedData)) {
            return response()->json(['error' => '缺少 device_id 或 data 欄位'], 400);
        }

        try {

            // 在 store 方法中找到解密邏輯處
            if (app()->environment('testing') && !is_string($encryptedData)) {
                $batchData = $encryptedData;
            } else {
                // 1. RSA 解密邏輯
                $privateKeyPath = storage_path('app/keys/private.pem');
                if (!file_exists($privateKeyPath)) {
                    return response()->json(['error' => '伺服器私鑰遺失'], 500);
                }

                $privateKey = file_get_contents($privateKeyPath);
                $decrypted = '';

                openssl_private_decrypt(
                    base64_decode($encryptedData),
                    $decrypted,
                    $privateKey,
                    OPENSSL_PKCS1_OAEP_PADDING
                );

                if (empty($decrypted)) {
                    return response()->json(['error' => '解密失敗，資料可能已損毀或金鑰不匹配'], 400);
                }

                $batchData = json_decode($decrypted, true);
            }
            

            if (json_last_error() !== JSON_ERROR_NONE || !is_array($batchData)) {
                return response()->json(['error' => 'JSON 資料格式錯誤'], 400);
            }

            // 2. 調用核心業務邏輯
            $count = $this->processAndSaveLogs($batchData, $deviceId, $reportType, $recordedAt);

            return response()->json(['status' => '處理成功', 'count' => $count], 200);

        } catch (Throwable $e) {
            // 捕獲所有可能的異常，包括 OpenSSL 錯誤
            return response()->json(['error' => '伺服器內部錯誤', 'message' => $e->getMessage()], 500);
        }
    }

    /**
     * 核心業務邏輯：處理已解密的數據陣列並寫入資料庫。
     * 
     * @param array $batchData 日誌數據陣列
     * @param string $deviceId 設備 ID
     * @param string $reportType 報告類型
     * @param string $recordedAt 記錄時間
     * @return int 成功處理的紀錄數量
     */
    public function processAndSaveLogs(array $batchData, string $deviceId, string $reportType, string $recordedAt): int
    {
        if (empty($batchData)) {
            return 0;
        }

        $count = 0;

        // 將傳入的時間字串格式化為 'Y-m-d H:i:s'，以保留時間資訊
        $formattedDate = \Carbon\Carbon::parse($recordedAt)->format('Y-m-d H:i:s');

        // 本地 SQLite 模式
        foreach ($batchData as $log) {
            if (empty($log['domain'])) {
                continue;
            }

            if ($reportType === 'schedule_event') {
                // 邏輯：存在就不動（保護已有的 count），不存在才建立（count 設為 0）
                \App\Models\DnsLog::firstOrCreate(
                    [
                        'device_name' => $deviceId,
                        'domain'      => $log['domain'],
                        'recorded_at' => $formattedDate,
                    ],
                    [
                        'count'   => 0, 
                    ]
                );
            } else {
                // 邏輯：每日通報為 Source of Truth，直接更新
                \App\Models\DnsLog::updateOrCreate(
                    [
                        'device_name' => $deviceId,
                        'domain'      => $log['domain'],
                        'recorded_at' => $formattedDate,
                    ],
                    [
                        'count'   => (int) ($log['count'] ?? 0),
                    ]
                );
            }
            $count++;
        }

        return $count;
    }
}
