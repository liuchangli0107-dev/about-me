<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AdminBootstrapService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        AdminBootstrapService::ensureEnvAdminExists();

        $validated = $request->validate([
            'login' => ['required', 'string', 'max:120'],
            'password' => ['required', 'string', 'max:128'],
        ]);

        $login = trim($validated['login']);
        $user = User::where('username', $login)
            ->orWhere('email', $login)
            ->first();

        if (!$user || !Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'error' => '帳號或密碼錯誤',
            ], 401);
        }

        if (!$user->is_active) {
            return response()->json([
                'error' => '此帳號已被管理員停用',
            ], 403);
        }

        $user->forceFill(['last_login_at' => now()])->save();

        $token = $user->createToken('web-portal')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $user->toAuthPayload(),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        if (!$user || !$user->is_active) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }

        return response()->json([
            'user' => $user->toAuthPayload(),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()?->currentAccessToken();
        if ($token && method_exists($token, 'delete')) {
            $token->delete();
        }

        return response()->json(['status' => 'logged_out']);
    }

    public function changePassword(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:6', 'max:128'],
        ]);

        if (!Hash::check($validated['current_password'], $user->password)) {
            return response()->json(['error' => '目前密碼不正確'], 422);
        }

        $user->forceFill([
            'password' => $validated['new_password'],
        ])->save();

        return response()->json(['status' => 'password_updated']);
    }
}
