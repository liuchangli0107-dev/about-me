<?php

use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DnsController;
use App\Http\Controllers\Api\LocalDnsQuotaController;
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

    // 管理後台 API（內部驗證 role === 'admin'）
    Route::prefix('admin')->group(function () {
        Route::get('/dashboard', [AdminUserController::class, 'dashboard']);
        Route::get('/users', [AdminUserController::class, 'index']);
        Route::post('/users', [AdminUserController::class, 'store']);
        Route::patch('/users/{user}', [AdminUserController::class, 'update']);
        Route::post('/users/{user}/reset-password', [AdminUserController::class, 'resetPassword']);
        Route::delete('/users/{user}', [AdminUserController::class, 'destroy']);
    });

    // 本機限定：~/dns-monitor 域名使用時間控管 API（需本機環境 + can_access_dns 權限）
    Route::prefix('local/dns-quota')->group(function () {
        Route::get('/', [LocalDnsQuotaController::class, 'index']);
        Route::patch('/settings', [LocalDnsQuotaController::class, 'updateSettings']);
        Route::post('/groups', [LocalDnsQuotaController::class, 'storeGroup']);
        Route::patch('/groups/{id}', [LocalDnsQuotaController::class, 'updateGroup']);
        Route::delete('/groups/{id}', [LocalDnsQuotaController::class, 'destroyGroup']);
        Route::post('/groups/{id}/extend', [LocalDnsQuotaController::class, 'extendGroup']);
        Route::post('/sync', [LocalDnsQuotaController::class, 'sync']);
    });
});

// DNS 監控查詢（改由 Sanctum 會員 Token + can_access_dns 權限控制）
Route::get('/dns', [DnsController::class, 'index']);
Route::get('/dns/logs', [DnsController::class, 'logs']);
Route::get('/dns/logs/export', [DnsController::class, 'exportCsv']);
// 遠端設備 RSA 加密上傳（維持設備端免登入直傳）
Route::post('/dns', [DnsController::class, 'store']);
