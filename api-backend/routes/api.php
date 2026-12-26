<?php

use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DnsController;
use App\Http\Controllers\Api\LocalDnsQuotaController;
use App\Http\Controllers\Api\RemoteDnsQuotaController;
use App\Http\Controllers\Api\WesnothRoomController;
use App\Http\Controllers\Api\WesnothSaveController;
use Illuminate\Support\Facades\Route;

Route::get('/debug-php', function () {
    return response()->json(['status' => 'PHP 8.3+ is Alive!']);
});

// 會員帳密登入（僅管理員於後台建立帳號，不開放自助註冊）
Route::post('/auth/login', [AuthController::class, 'login']);

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/auth/change-password', [AuthController::class, 'changePassword']);

    // 魔獸六角戰棋會員雲端存檔 API（需 can_access_wesnoth 權限）
    Route::prefix('wesnoth/saves')->group(function () {
        Route::get('/', [WesnothSaveController::class, 'index']);
        Route::put('/{slot}', [WesnothSaveController::class, 'upsert']);
        Route::delete('/{slot}', [WesnothSaveController::class, 'destroy']);
    });

    // 魔獸六角戰棋多電腦連線房間 API（需 can_access_wesnoth 權限）
    Route::prefix('wesnoth/rooms')->group(function () {
        Route::get('/', [WesnothRoomController::class, 'index']);
        Route::post('/', [WesnothRoomController::class, 'store']);
        Route::get('/{code}', [WesnothRoomController::class, 'show']);
        Route::patch('/{code}/seats', [WesnothRoomController::class, 'updateSeats']);
        Route::post('/{code}/start', [WesnothRoomController::class, 'start']);
        Route::get('/{code}/poll', [WesnothRoomController::class, 'poll']);
        Route::post('/{code}/sync', [WesnothRoomController::class, 'sync']);
        Route::delete('/{code}', [WesnothRoomController::class, 'destroy']);
    });

    // 管理後台 API（內部驗證 role === 'admin'）
    Route::prefix('admin')->group(function () {
        Route::get('/dashboard', [AdminUserController::class, 'dashboard']);
        Route::get('/users', [AdminUserController::class, 'index']);
        Route::post('/users', [AdminUserController::class, 'store']);
        Route::patch('/users/{user}', [AdminUserController::class, 'update']);
        Route::post('/users/{user}/reset-password', [AdminUserController::class, 'resetPassword']);
        Route::delete('/users/{user}', [AdminUserController::class, 'destroy']);
    });

    // 本機限定：~/dns-monitor 域名使用時間控管 API（需本機環境 + can_access_quota 權限）
    Route::prefix('local/dns-quota')->group(function () {
        Route::get('/', [LocalDnsQuotaController::class, 'index']);
        Route::patch('/settings', [LocalDnsQuotaController::class, 'updateSettings']);
        Route::post('/groups', [LocalDnsQuotaController::class, 'storeGroup']);
        Route::patch('/groups/{id}', [LocalDnsQuotaController::class, 'updateGroup']);
        Route::delete('/groups/{id}', [LocalDnsQuotaController::class, 'destroyGroup']);
        Route::post('/groups/{id}/extend', [LocalDnsQuotaController::class, 'extendGroup']);
        Route::post('/sync', [LocalDnsQuotaController::class, 'sync']);
    });

    // 遠端多裝置域名使用時間控管 API（三台電腦各自獨立規則與計時，需 can_access_quota 權限）
    Route::prefix('dns-quota')->group(function () {
        Route::get('/', [RemoteDnsQuotaController::class, 'index']);
        Route::patch('/settings', [RemoteDnsQuotaController::class, 'updateSettings']);
        Route::post('/groups', [RemoteDnsQuotaController::class, 'storeGroup']);
        Route::patch('/groups/{id}', [RemoteDnsQuotaController::class, 'updateGroup']);
        Route::delete('/groups/{id}', [RemoteDnsQuotaController::class, 'destroyGroup']);
        Route::post('/groups/{id}/extend', [RemoteDnsQuotaController::class, 'extendGroup']);
        Route::post('/devices/{targetDevice}/clone', [RemoteDnsQuotaController::class, 'cloneDevice']);
    });
});

// 遠端設備時間控管雙向同步（RSA / Token 驗證，供各台 Mac 的 quota_enforcer.py 與 bot_handler.py 呼叫）
Route::post('/dns-quota/device-sync', [RemoteDnsQuotaController::class, 'deviceSync']);

// DNS 監控查詢（改由 Sanctum 會員 Token + can_access_dns 權限控制）
Route::get('/dns', [DnsController::class, 'index']);
Route::get('/dns/logs', [DnsController::class, 'logs']);
Route::get('/dns/logs/export', [DnsController::class, 'exportCsv']);
// 遠端設備 RSA 加密上傳（維持設備端免登入直傳）
Route::post('/dns', [DnsController::class, 'store']);
