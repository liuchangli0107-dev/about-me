<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\DnsLog;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;

class AdminUserController extends Controller
{
    private function ensureAdmin(Request $request): ?JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->user();
        if (!$actor || !$actor->is_active) {
            return response()->json(['error' => 'Unauthorized'], 401);
        }
        if (!$actor->isAdmin()) {
            return response()->json(['error' => '僅限管理員存取後台'], 403);
        }

        return null;
    }

    public function dashboard(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAdmin($request)) {
            return $denied;
        }

        $totalUsers = User::count();
        $activeUsers = User::where('is_active', true)->count();
        $adminCount = User::where('role', 'admin')->count();
        $memberCount = User::where('role', 'member')->count();
        $dnsEnabledCount = User::where('is_active', true)
            ->where(function ($q) {
                $q->where('role', 'admin')->orWhere('can_access_dns', true);
            })
            ->count();
        $quotaEnabledCount = User::where('is_active', true)
            ->where(function ($q) {
                $q->where('role', 'admin')->orWhere('can_access_quota', true);
            })
            ->count();
        $wesnothEnabledCount = User::where('is_active', true)
            ->where(function ($q) {
                $q->where('role', 'admin')->orWhere('can_access_wesnoth', true);
            })
            ->count();

        $dnsDeviceCount = 0;
        $latestDnsRecordedAt = null;
        if (Schema::hasTable('dns_logs')) {
            $dnsDeviceCount = (int) DnsLog::distinct('device_name')->count('device_name');
            $latestDnsRecordedAt = DnsLog::max('recorded_at');
        }

        return response()->json([
            'stats' => [
                'total_users' => $totalUsers,
                'active_users' => $activeUsers,
                'admin_count' => $adminCount,
                'member_count' => $memberCount,
                'dns_enabled_count' => $dnsEnabledCount,
                'quota_enabled_count' => $quotaEnabledCount,
                'wesnoth_enabled_count' => $wesnothEnabledCount,
                'dns_device_count' => $dnsDeviceCount,
                'latest_dns_recorded_at' => $latestDnsRecordedAt,
            ],
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAdmin($request)) {
            return $denied;
        }

        $query = User::query()->orderByDesc('role')->orderBy('id');

        $search = trim((string) $request->query('q', ''));
        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('username', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        $role = $request->query('role');
        if ($role === 'admin' || $role === 'member') {
            $query->where('role', $role);
        }

        $status = $request->query('status');
        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        $users = $query->get()->map(fn (User $u) => $u->toAuthPayload())->values();

        return response()->json(['users' => $users]);
    }

    public function store(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAdmin($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'username' => ['required', 'string', 'min:2', 'max:50', 'regex:/^[a-zA-Z0-9_.-]+$/', 'unique:users,username'],
            'name' => ['required', 'string', 'min:1', 'max:80'],
            'email' => ['nullable', 'email', 'max:120', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6', 'max:128'],
            'role' => ['required', Rule::in(['admin', 'member'])],
            'is_active' => ['sometimes', 'boolean'],
            'can_access_dns' => ['sometimes', 'boolean'],
            'can_access_quota' => ['sometimes', 'boolean'],
            'can_access_wesnoth' => ['sometimes', 'boolean'],
        ]);

        $role = $validated['role'];
        $email = isset($validated['email']) && trim((string) $validated['email']) !== ''
            ? trim((string) $validated['email'])
            : $validated['username'] . '@member.local';

        $user = User::create([
            'username' => trim($validated['username']),
            'name' => trim($validated['name']),
            'email' => $email,
            'password' => $validated['password'],
            'role' => $role,
            'is_active' => $validated['is_active'] ?? true,
            'can_access_dns' => $role === 'admin' ? true : ($validated['can_access_dns'] ?? false),
            'can_access_quota' => $role === 'admin' ? true : ($validated['can_access_quota'] ?? false),
            'can_access_wesnoth' => $role === 'admin' ? true : ($validated['can_access_wesnoth'] ?? true),
        ]);

        return response()->json([
            'user' => $user->toAuthPayload(),
        ], 201);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        if ($denied = $this->ensureAdmin($request)) {
            return $denied;
        }

        /** @var User $actor */
        $actor = $request->user();

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'min:1', 'max:80'],
            'email' => ['sometimes', 'nullable', 'email', 'max:120', Rule::unique('users', 'email')->ignore($user->id)],
            'role' => ['sometimes', Rule::in(['admin', 'member'])],
            'is_active' => ['sometimes', 'boolean'],
            'can_access_dns' => ['sometimes', 'boolean'],
            'can_access_quota' => ['sometimes', 'boolean'],
            'can_access_wesnoth' => ['sometimes', 'boolean'],
        ]);

        $nextRole = $validated['role'] ?? $user->role;
        $nextActive = array_key_exists('is_active', $validated)
            ? (bool) $validated['is_active']
            : (bool) $user->is_active;

        // Prevent self-demotion or self-disable
        if ($actor->id === $user->id && ($nextRole !== 'admin' || !$nextActive)) {
            return response()->json(['error' => '無法停用或降級目前登入的管理員帳號'], 422);
        }

        // Prevent removing the last active admin
        if ($user->isAdmin() && ($nextRole !== 'admin' || !$nextActive)) {
            $otherActiveAdmins = User::where('role', 'admin')
                ->where('is_active', true)
                ->where('id', '!=', $user->id)
                ->count();
            if ($otherActiveAdmins === 0) {
                return response()->json(['error' => '系統至少需保留一名啟用中的管理員'], 422);
            }
        }

        $user->fill([
            'name' => array_key_exists('name', $validated) ? trim($validated['name']) : $user->name,
            'email' => array_key_exists('email', $validated) && $validated['email'] !== null && trim($validated['email']) !== ''
                ? trim($validated['email'])
                : $user->email,
            'role' => $nextRole,
            'is_active' => $nextActive,
            'can_access_dns' => $nextRole === 'admin'
                ? true
                : (array_key_exists('can_access_dns', $validated) ? (bool) $validated['can_access_dns'] : (bool) $user->can_access_dns),
            'can_access_quota' => $nextRole === 'admin'
                ? true
                : (array_key_exists('can_access_quota', $validated) ? (bool) $validated['can_access_quota'] : (bool) $user->can_access_quota),
            'can_access_wesnoth' => $nextRole === 'admin'
                ? true
                : (array_key_exists('can_access_wesnoth', $validated) ? (bool) $validated['can_access_wesnoth'] : (bool) $user->can_access_wesnoth),
        ]);
        $user->save();

        // If user was deactivated, revoke all active Sanctum tokens immediately
        if (!$user->is_active) {
            $user->tokens()->delete();
        }

        return response()->json([
            'user' => $user->toAuthPayload(),
        ]);
    }

    public function resetPassword(Request $request, User $user): JsonResponse
    {
        if ($denied = $this->ensureAdmin($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'password' => ['required', 'string', 'min:6', 'max:128'],
        ]);

        $user->forceFill(['password' => $validated['password']])->save();
        $user->tokens()->delete();

        return response()->json([
            'status' => 'password_reset',
            'user' => $user->toAuthPayload(),
        ]);
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        if ($denied = $this->ensureAdmin($request)) {
            return $denied;
        }

        /** @var User $actor */
        $actor = $request->user();

        if ($actor->id === $user->id) {
            return response()->json(['error' => '無法刪除目前登入的管理員帳號'], 422);
        }

        if ($user->isAdmin()) {
            $otherActiveAdmins = User::where('role', 'admin')
                ->where('is_active', true)
                ->where('id', '!=', $user->id)
                ->count();
            if ($otherActiveAdmins === 0) {
                return response()->json(['error' => '系統至少需保留一名啟用中的管理員'], 422);
            }
        }

        $user->tokens()->delete();
        $user->delete();

        return response()->json(['status' => 'deleted']);
    }
}
