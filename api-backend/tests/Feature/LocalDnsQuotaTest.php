<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PDO;
use Tests\TestCase;

class LocalDnsQuotaTest extends TestCase
{
    use RefreshDatabase;

    private string $tempDbPath = '';

    protected function setUp(): void
    {
        parent::setUp();

        $this->tempDbPath = tempnam(sys_get_temp_dir(), 'dns_quota_test_') . '.sqlite';
        $pdo = new PDO('sqlite:' . $this->tempDbPath);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->exec('
            CREATE TABLE dns_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                client_ip TEXT NOT NULL,
                domain TEXT NOT NULL,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        ');

        config([
            'services.dns_monitor_local.dir' => '',
            'services.dns_monitor_local.db_path' => $this->tempDbPath,
            'services.dns_monitor_local.enforcer_script' => '',
            'services.dns_monitor_local.block_file' => '',
            'services.dns_monitor_local.corefile_path' => '',
        ]);
    }

    protected function tearDown(): void
    {
        if ($this->tempDbPath !== '' && file_exists($this->tempDbPath)) {
            @unlink($this->tempDbPath);
            @unlink($this->tempDbPath . '-wal');
            @unlink($this->tempDbPath . '-shm');
        }
        parent::tearDown();
    }

    public function test_unauthenticated_and_unauthorized_users_are_rejected(): void
    {
        $this->getJson('/api/local/dns-quota')->assertStatus(401);

        // 只有 DNS 檢視權限但沒有時間控管權限的會員也應被拒絕（403）
        $noQuotaUser = User::factory()->create([
            'username' => 'noquota',
            'role' => 'member',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_quota' => false,
            'can_access_wesnoth' => true,
        ]);
        $token = $noQuotaUser->createToken('test')->plainTextToken;

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/local/dns-quota')
            ->assertStatus(403);

        // 擁有時間控管權限（即使沒有 DNS 檢視權限）的一般會員可存取
        $quotaMember = User::factory()->create([
            'username' => 'quotamember',
            'role' => 'member',
            'is_active' => true,
            'can_access_dns' => false,
            'can_access_quota' => true,
            'can_access_wesnoth' => false,
        ]);
        $quotaToken = $quotaMember->createToken('test')->plainTextToken;
        app('auth')->forgetGuards();

        $this->withHeader('Authorization', 'Bearer ' . $quotaToken)
            ->getJson('/api/local/dns-quota')
            ->assertStatus(200);
    }

    public function test_authorized_member_can_manage_settings_groups_and_extensions(): void
    {
        $user = User::factory()->create([
            'username' => 'dnsadmin',
            'role' => 'admin',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_quota' => true,
            'can_access_wesnoth' => true,
        ]);
        $token = $user->createToken('test')->plainTextToken;

        // 1. 建立群組
        $createRes = $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson('/api/local/dns-quota/groups', [
                'group_name' => 'YouTube',
                'enabled' => true,
                'weekday_limit' => 45,
                'weekend_limit' => 120,
                'gap_threshold' => 5,
                'domains' => ['*.youtube.com', 'youtu.be'],
                'force_mode' => 'auto',
            ]);

        $createRes->assertStatus(201)
            ->assertJsonPath('settings.global_enabled', true)
            ->assertJsonPath('groups.0.group_name', 'YouTube')
            ->assertJsonPath('groups.0.weekday_limit', 45)
            ->assertJsonPath('groups.0.weekend_limit', 120);

        $groupId = (int) $createRes->json('groups.0.id');

        // 2. 寫入今日 DNS 查詢，驗證使用時間計算（09:00 與 09:04 間隔 4 分鐘 <= gap 5 -> 1 + 4 = 5 分鐘）
        $today = now()->format('Y-m-d');
        $pdo = new PDO('sqlite:' . $this->tempDbPath);
        $stmt = $pdo->prepare('INSERT INTO dns_logs (client_ip, domain, timestamp) VALUES (?, ?, ?)');
        $stmt->execute(['127.0.0.1', 'www.youtube.com', "{$today} 09:00:00"]);
        $stmt->execute(['127.0.0.1', 'youtu.be', "{$today} 09:04:00"]);

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/local/dns-quota')
            ->assertStatus(200)
            ->assertJsonPath('groups.0.used_minutes', 5);

        // 3. 延長今日時間 +30 分鐘，再重設
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson("/api/local/dns-quota/groups/{$groupId}/extend", ['minutes' => 30])
            ->assertStatus(200)
            ->assertJsonPath('groups.0.extra_minutes', 30);

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson("/api/local/dns-quota/groups/{$groupId}/extend", ['reset' => true])
            ->assertStatus(200)
            ->assertJsonPath('groups.0.extra_minutes', 0);

        // 4. 切換強制封鎖與全域總開關
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->patchJson("/api/local/dns-quota/groups/{$groupId}", [
                'force_mode' => 'force_block',
                'weekday_limit' => 30,
            ])
            ->assertStatus(200)
            ->assertJsonPath('groups.0.is_blocked', true)
            ->assertJsonPath('groups.0.status', 'force_block')
            ->assertJsonPath('groups.0.weekday_limit', 30);

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->patchJson('/api/local/dns-quota/settings', [
                'global_enabled' => false,
                'default_gap_threshold' => 8,
            ])
            ->assertStatus(200)
            ->assertJsonPath('settings.global_enabled', false)
            ->assertJsonPath('settings.default_gap_threshold', 8)
            ->assertJsonPath('groups.0.is_blocked', false)
            ->assertJsonPath('groups.0.status', 'disabled');

        // 5. 刪除群組
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->deleteJson("/api/local/dns-quota/groups/{$groupId}")
            ->assertStatus(200)
            ->assertJsonCount(0, 'groups');
    }
}
