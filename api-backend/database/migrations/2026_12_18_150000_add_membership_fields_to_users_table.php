<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('username')->nullable()->unique()->after('id');
            $table->string('role', 20)->default('member')->after('password');
            $table->boolean('is_active')->default(true)->after('role');
            $table->boolean('can_access_dns')->default(false)->after('is_active');
            $table->boolean('can_access_wesnoth')->default(true)->after('can_access_dns');
            $table->timestamp('last_login_at')->nullable()->after('can_access_wesnoth');
        });

        // Backfill username for any pre-existing user rows
        $existingUsers = DB::table('users')->whereNull('username')->get(['id', 'email']);
        foreach ($existingUsers as $u) {
            $base = preg_replace('/[^a-zA-Z0-9_.-]/', '', explode('@', (string) $u->email)[0] ?? '');
            $username = ($base !== '' ? $base : 'user') . '_' . $u->id;
            DB::table('users')->where('id', $u->id)->update(['username' => $username]);
        }
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['username']);
            $table->dropColumn([
                'username',
                'role',
                'is_active',
                'can_access_dns',
                'can_access_wesnoth',
                'last_login_at',
            ]);
        });
    }
};
