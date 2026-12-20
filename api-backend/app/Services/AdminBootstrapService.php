<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Schema;

class AdminBootstrapService
{
    /**
     * Ensure the default admin account defined in .env (ADMIN_USERNAME / ADMIN_PASSWORD)
     * exists in the users table so fresh SQLite / Cloud Run deployments can always sign in.
     */
    public static function ensureEnvAdminExists(): ?User
    {
        if (!Schema::hasTable('users') || !Schema::hasColumn('users', 'username')) {
            return null;
        }

        $username = trim((string) config('services.admin.username', ''));
        $password = (string) config('services.admin.password', '');
        $name = trim((string) config('services.admin.name', '系統管理員'));
        $email = trim((string) config('services.admin.email', 'admin@example.com'));

        if ($username === '' || $password === '') {
            return null;
        }

        $existing = User::where('username', $username)
            ->orWhere('email', $email)
            ->first();

        if ($existing) {
            return $existing;
        }

        return User::create([
            'username' => $username,
            'name' => $name !== '' ? $name : '系統管理員',
            'email' => $email !== '' ? $email : "{$username}@local.dev",
            'password' => $password,
            'role' => 'admin',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_quota' => true,
            'can_access_wesnoth' => true,
        ]);
    }
}
