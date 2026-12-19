<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthAndAdminTest extends TestCase
{
    use RefreshDatabase;

    public function test_env_admin_bootstraps_and_can_manage_members_and_permissions(): void
    {
        config([
            'services.admin.username' => 'boss',
            'services.admin.name' => 'Boss Admin',
            'services.admin.email' => 'boss@test.local',
            'services.admin.password' => 'bossPass999',
        ]);

        // 1. Login with .env admin credentials
        $loginRes = $this->postJson('/api/auth/login', [
            'login' => 'boss',
            'password' => 'bossPass999',
        ]);
        $loginRes->assertStatus(200)
            ->assertJsonPath('user.username', 'boss')
            ->assertJsonPath('user.role', 'admin')
            ->assertJsonPath('user.can_access_dns', true)
            ->assertJsonPath('user.can_access_wesnoth', true);

        $adminToken = $loginRes->json('token');

        // 2. Dashboard overview
        $this->withToken($adminToken)
            ->getJson('/api/admin/dashboard')
            ->assertStatus(200)
            ->assertJsonPath('stats.total_users', 1)
            ->assertJsonPath('stats.admin_count', 1);

        // 3. Create member without DNS permission
        $createRes = $this->withToken($adminToken)->postJson('/api/admin/users', [
            'username' => 'alice',
            'name' => 'Alice',
            'email' => 'alice@test.local',
            'password' => 'alice1234',
            'role' => 'member',
            'can_access_dns' => false,
            'can_access_wesnoth' => true,
        ]);
        $createRes->assertStatus(201)
            ->assertJsonPath('user.username', 'alice')
            ->assertJsonPath('user.can_access_dns', false)
            ->assertJsonPath('user.can_access_wesnoth', true);

        $aliceId = $createRes->json('user.id');

        // 4. Member logs in, blocked from /api/admin/* and /api/dns
        auth()->forgetGuards();
        $aliceLogin = $this->postJson('/api/auth/login', [
            'login' => 'alice@test.local',
            'password' => 'alice1234',
        ])->assertStatus(200);
        $aliceToken = $aliceLogin->json('token');

        $this->withToken($aliceToken)->getJson('/api/admin/users')->assertStatus(403);
        $this->withToken($aliceToken)->getJson('/api/dns')->assertStatus(403);

        // 5. Admin grants DNS permission to Alice -> Alice can now read /api/dns
        auth()->forgetGuards();
        $this->withToken($adminToken)
            ->patchJson("/api/admin/users/{$aliceId}", [
                'can_access_dns' => true,
            ])
            ->assertStatus(200)
            ->assertJsonPath('user.can_access_dns', true);

        auth()->forgetGuards();
        $this->withToken($aliceToken)->getJson('/api/dns')->assertStatus(200);

        // 6. Admin resets Alice's password -> old token revoked, new password works
        auth()->forgetGuards();
        $this->withToken($adminToken)
            ->postJson("/api/admin/users/{$aliceId}/reset-password", [
                'password' => 'newAlice999',
            ])
            ->assertStatus(200);

        $this->postJson('/api/auth/login', [
            'login' => 'alice',
            'password' => 'newAlice999',
        ])->assertStatus(200);

        // 7. Admin cannot delete self, but can delete Alice
        $bossId = User::where('username', 'boss')->firstOrFail()->id;
        $this->withToken($adminToken)->deleteJson("/api/admin/users/{$bossId}")->assertStatus(422);
        $this->withToken($adminToken)->deleteJson("/api/admin/users/{$aliceId}")->assertStatus(200);
    }

    public function test_inactive_user_cannot_login_and_wrong_password_returns_401(): void
    {
        User::create([
            'username' => 'disabled_user',
            'name' => 'Disabled',
            'email' => 'disabled@test.local',
            'password' => 'pass1234',
            'role' => 'member',
            'is_active' => false,
            'can_access_dns' => false,
            'can_access_wesnoth' => false,
        ]);

        $this->postJson('/api/auth/login', [
            'login' => 'disabled_user',
            'password' => 'wrong',
        ])->assertStatus(401);

        $this->postJson('/api/auth/login', [
            'login' => 'disabled_user',
            'password' => 'pass1234',
        ])->assertStatus(403);
    }

    public function test_sanctum_token_expires_after_one_hour_of_inactivity(): void
    {
        $member = User::create([
            'username' => 'idle_member',
            'name' => 'Idle Member',
            'email' => 'idle@test.local',
            'password' => 'pass1234',
            'role' => 'member',
            'is_active' => true,
            'can_access_dns' => false,
            'can_access_wesnoth' => true,
        ]);

        $loginRes = $this->postJson('/api/auth/login', [
            'login' => 'idle_member',
            'password' => 'pass1234',
        ])->assertOk();
        $token = $loginRes->json('token');

        // 50 分鐘內仍有操作：維持有效並更新 last_used_at
        $this->travel(50)->minutes();
        auth()->forgetGuards();
        $this->withToken($token)->getJson('/api/auth/me')->assertOk();

        // 再次經過 50 分鐘（距上次操作 50 分鐘 < 60 分鐘）：仍有效
        $this->travel(50)->minutes();
        auth()->forgetGuards();
        $this->withToken($token)->getJson('/api/auth/me')->assertOk();

        // 超過 61 分鐘無操作：自動失效回傳 401 且撤銷資料庫 Token
        $this->travel(61)->minutes();
        auth()->forgetGuards();
        $this->withToken($token)->getJson('/api/auth/me')->assertUnauthorized();
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }
}
