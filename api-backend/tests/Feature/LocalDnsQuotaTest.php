<?php

namespace Tests\Feature;

use App\Models\User;
use Carbon\Carbon;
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

    public function test_force_allow_resets_automatically_on_next_day_while_force_block_persists(): void
    {
        $user = User::factory()->create([
            'username' => 'quotareset',
            'role' => 'admin',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_quota' => true,
            'can_access_wesnoth' => true,
        ]);
        $token = $user->createToken('test')->plainTextToken;

        Carbon::setTestNow(Carbon::parse('2026-12-24 14:00:00'));

        try {
            // 建立兩個群組：YouTube（今日放行）與 Instagram（強制封鎖）
            $ytRes = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/local/dns-quota/groups', [
                    'group_name' => 'YouTube',
                    'weekday_limit' => 45,
                    'weekend_limit' => 120,
                    'domains' => ['*.youtube.com'],
                    'force_mode' => 'force_allow',
                ])
                ->assertStatus(201)
                ->assertJsonPath('groups.0.force_mode', 'force_allow')
                ->assertJsonPath('groups.0.force_mode_date', '2026-12-24')
                ->assertJsonPath('groups.0.status', 'force_allow');

            $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/local/dns-quota/groups', [
                    'group_name' => 'Instagram',
                    'weekday_limit' => 15,
                    'weekend_limit' => 15,
                    'domains' => ['*.instagram.com'],
                    'force_mode' => 'force_block',
                ])
                ->assertStatus(201)
                ->assertJsonPath('groups.1.force_mode', 'force_block')
                ->assertJsonPath('groups.1.force_mode_date', null);

            // 當天稍晚查詢仍為今日放行
            Carbon::setTestNow(Carbon::parse('2026-12-24 23:55:00'));
            $this->withHeader('Authorization', 'Bearer ' . $token)
                ->getJson('/api/local/dns-quota')
                ->assertStatus(200)
                ->assertJsonPath('groups.0.force_mode', 'force_allow')
                ->assertJsonPath('groups.0.status', 'force_allow');

            // 跨日到隔天 00:01：YouTube 自動恢復為 auto，Instagram 維持 force_block
            Carbon::setTestNow(Carbon::parse('2026-12-25 00:01:00'));
            $this->withHeader('Authorization', 'Bearer ' . $token)
                ->getJson('/api/local/dns-quota')
                ->assertStatus(200)
                ->assertJsonPath('groups.0.force_mode', 'auto')
                ->assertJsonPath('groups.0.force_mode_date', null)
                ->assertJsonPath('groups.0.status', 'active')
                ->assertJsonPath('groups.1.force_mode', 'force_block')
                ->assertJsonPath('groups.1.status', 'force_block');

            // 確認 DB 確實已落盤重設
            $ytId = (int) $ytRes->json('groups.0.id');
            $pdo = new PDO('sqlite:' . $this->tempDbPath);
            $stmt = $pdo->prepare('SELECT force_mode, force_mode_date FROM quota_groups WHERE id = ?');
            $stmt->execute([$ytId]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            $this->assertSame('auto', $row['force_mode']);
            $this->assertNull($row['force_mode_date']);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_extend_plus_10_uses_used_minutes_baseline_when_over_or_at_limit_and_unblocks(): void
    {
        $user = User::factory()->create([
            'username' => 'quotaextend',
            'role' => 'admin',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_quota' => true,
            'can_access_wesnoth' => true,
        ]);
        $token = $user->createToken('test')->plainTextToken;

        // 2026-12-24 為週四（平日）
        Carbon::setTestNow(Carbon::parse('2026-12-24 12:00:00'));

        try {
            $pdo = new PDO('sqlite:' . $this->tempDbPath);

            // 情境 1：已超時（used = 75, limit = 60）-> 按 +10 後 limit = 85、剩餘 10 分鐘且解除封鎖
            $overRes = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/local/dns-quota/groups', [
                    'group_name' => 'YouTube',
                    'weekday_limit' => 60,
                    'weekend_limit' => 120,
                    'gap_threshold' => 10,
                    'domains' => ['*.youtube.com'],
                    'force_mode' => 'auto',
                ])
                ->assertStatus(201);
            $overId = (int) $overRes->json('groups.0.id');

            $ins = $pdo->prepare("INSERT INTO dns_logs (timestamp, domain, client_ip) VALUES (?, ?, '127.0.0.1')");
            for ($m = 0; $m <= 70; $m += 5) {
                $ts = Carbon::parse('2026-12-24 10:00:00')->addMinutes($m)->format('Y-m-d H:i:s');
                $ins->execute([$ts, 'www.youtube.com']);
            }
            // 10:00 .. 11:14 -> 1 + 74 = 75.0 分鐘
            $ins->execute(['2026-12-24 11:14:00', 'www.youtube.com']);

            $beforeOver = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->getJson('/api/local/dns-quota')
                ->assertStatus(200);
            $this->assertSame(75, (int) round((float) $beforeOver->json('groups.0.used_minutes')));
            $this->assertTrue((bool) $beforeOver->json('groups.0.is_blocked'));

            $afterOver = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson("/api/local/dns-quota/groups/{$overId}/extend", ['minutes' => 10])
                ->assertStatus(200);
            $this->assertSame(85, $afterOver->json('groups.0.total_limit'));
            $this->assertSame(25, $afterOver->json('groups.0.extra_minutes'));
            $this->assertEquals(10.0, (float) $afterOver->json('groups.0.remaining_minutes'));
            $this->assertFalse((bool) $afterOver->json('groups.0.is_blocked'));
            $this->assertSame('active', $afterOver->json('groups.0.status'));

            // 情境 2：剛好用完（used = 60, limit = 60）-> 按 +10 後 limit = 70、剩餘 10 分鐘且解除封鎖
            $exactRes = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/local/dns-quota/groups', [
                    'group_name' => 'Instagram',
                    'weekday_limit' => 60,
                    'weekend_limit' => 120,
                    'gap_threshold' => 10,
                    'domains' => ['*.instagram.com'],
                    'force_mode' => 'auto',
                ])
                ->assertStatus(201);
            $exactId = (int) $exactRes->json('groups.1.id');

            for ($m = 0; $m <= 55; $m += 5) {
                $ts = Carbon::parse('2026-12-24 10:00:00')->addMinutes($m)->format('Y-m-d H:i:s');
                $ins->execute([$ts, 'www.instagram.com']);
            }
            // 10:00 .. 10:59 -> 1 + 59 = 60.0 分鐘
            $ins->execute(['2026-12-24 10:59:00', 'www.instagram.com']);

            $afterExact = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson("/api/local/dns-quota/groups/{$exactId}/extend", ['minutes' => 10])
                ->assertStatus(200);
            $this->assertSame(70, $afterExact->json('groups.1.total_limit'));
            $this->assertEquals(10.0, (float) $afterExact->json('groups.1.remaining_minutes'));
            $this->assertFalse((bool) $afterExact->json('groups.1.is_blocked'));

            // 情境 3：尚未用完（used = 0, limit = 60）-> 按 +10 後 limit = 70（不把原上限縮短）
            $underRes = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/local/dns-quota/groups', [
                    'group_name' => 'Pinterest',
                    'weekday_limit' => 60,
                    'weekend_limit' => 120,
                    'gap_threshold' => 10,
                    'domains' => ['*.pinterest.com'],
                    'force_mode' => 'auto',
                ])
                ->assertStatus(201);
            $underId = (int) $underRes->json('groups.2.id');

            $afterUnder = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson("/api/local/dns-quota/groups/{$underId}/extend", ['minutes' => 10])
                ->assertStatus(200);
            $this->assertSame(70, $afterUnder->json('groups.2.total_limit'));
            $this->assertEquals(70.0, (float) $afterUnder->json('groups.2.remaining_minutes'));
        } finally {
            Carbon::setTestNow();
        }
    }
}
