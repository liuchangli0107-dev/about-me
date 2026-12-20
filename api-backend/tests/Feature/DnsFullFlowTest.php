<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DnsFullFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_store_and_then_index_flow_with_authorized_member(): void
    {
        $admin = User::create([
            'username' => 'admin_test',
            'name' => 'Admin Test',
            'email' => 'admin@test.local',
            'password' => 'secret123',
            'role' => 'admin',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_wesnoth' => true,
        ]);
        $token = $admin->createToken('test')->plainTextToken;

        $storeResponse = $this->postJson('/api/dns', [
            'device_id' => 'iMac-Home',
            'report_type' => 'daily_report',
            'data' => [
                [
                    'domain' => 'google.com',
                    'count' => 12,
                ],
            ],
        ]);

        $storeResponse->assertStatus(200)
            ->assertJsonPath('status', '處理成功')
            ->assertJsonPath('count', 1);

        $indexResponse = $this->withToken($token)->getJson('/api/dns');

        $indexResponse->assertStatus(200)
            ->assertJsonCount(1)
            ->assertJsonPath('0.device_name', 'iMac-Home')
            ->assertJsonPath('0.domain', 'google.com')
            ->assertJsonPath('0.count', 12);
    }

    public function test_index_rejects_unauthenticated_and_unauthorized_members(): void
    {
        $this->getJson('/api/dns')->assertStatus(401);
        $this->getJson('/api/dns/logs')->assertStatus(401);
        $this->getJson('/api/dns/logs/export')->assertStatus(401);

        $memberWithoutDns = User::create([
            'username' => 'gamer01',
            'name' => 'Gamer 01',
            'email' => 'gamer01@test.local',
            'password' => 'secret123',
            'role' => 'member',
            'is_active' => true,
            'can_access_dns' => false,
            'can_access_wesnoth' => true,
        ]);
        $token = $memberWithoutDns->createToken('test')->plainTextToken;

        $this->withToken($token)->getJson('/api/dns')->assertStatus(403);
        $this->withToken($token)->getJson('/api/dns/logs')->assertStatus(403);
        $this->withToken($token)->getJson('/api/dns/logs/export')->assertStatus(403);
    }

    public function test_logs_endpoint_supports_filtering_sorting_summary_and_pagination(): void
    {
        $admin = User::create([
            'username' => 'dns_viewer',
            'name' => 'DNS Viewer',
            'email' => 'dns@test.local',
            'password' => 'secret123',
            'role' => 'member',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_wesnoth' => false,
        ]);
        $token = $admin->createToken('test')->plainTextToken;

        $this->postJson('/api/dns', [
            'device_id' => 'iMac-Home',
            'report_type' => 'daily_report',
            'recorded_at' => '2026-12-19 10:00:00',
            'data' => [
                ['domain' => 'google.com', 'count' => 15],
                ['domain' => 'youtube.com', 'count' => 40],
            ],
        ])->assertStatus(200);

        $this->postJson('/api/dns', [
            'device_id' => 'Olivia-iPad',
            'report_type' => 'daily_report',
            'recorded_at' => '2026-12-20 08:30:00',
            'data' => [
                ['domain' => 'khanacademy.org', 'count' => 25],
                ['domain' => 'google.com', 'count' => 5],
            ],
        ])->assertStatus(200);

        // Unfiltered query sorted by count_desc
        $allRes = $this->withToken($token)->getJson('/api/dns/logs?sort=count_desc');
        $allRes->assertStatus(200)
            ->assertJsonCount(4, 'data')
            ->assertJsonPath('data.0.domain', 'youtube.com')
            ->assertJsonPath('data.0.count', 40)
            ->assertJsonPath('summary.total_records', 4)
            ->assertJsonPath('summary.total_count', 85)
            ->assertJsonPath('summary.unique_domains', 3)
            ->assertJsonPath('meta.total', 4);

        // Filter by device + search keyword
        $filteredRes = $this->withToken($token)->getJson('/api/dns/logs?device=Olivia-iPad&search=khan');
        $filteredRes->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.device_name', 'Olivia-iPad')
            ->assertJsonPath('data.0.domain', 'khanacademy.org')
            ->assertJsonPath('summary.total_records', 1)
            ->assertJsonPath('summary.total_count', 25);

        // Filter by date
        $dateRes = $this->withToken($token)->getJson('/api/dns/logs?date=2026-12-19');
        $dateRes->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('summary.total_count', 55);

        // Export CSV with device filter (UTF-8 BOM + matching rows only)
        $csvRes = $this->withToken($token)->get('/api/dns/logs/export?device=iMac-Home&sort=count_desc');
        $csvRes->assertStatus(200);
        $csvContent = $csvRes->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csvContent);
        $this->assertStringContainsString('youtube.com', $csvContent);
        $this->assertStringContainsString('google.com', $csvContent);
        $this->assertStringNotContainsString('khanacademy.org', $csvContent);
    }

    public function test_local_dns_endpoints_read_dns_monitor_db_and_fill_missing_columns_with_dash(): void
    {
        $tempDb = tempnam(sys_get_temp_dir(), 'local_dns_read_') . '.sqlite';
        $pdo = new \PDO('sqlite:' . $tempDb);
        $pdo->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
        $pdo->exec('
            CREATE TABLE devices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ip_address TEXT UNIQUE NOT NULL,
                device_name TEXT NOT NULL
            )
        ');
        $pdo->exec("INSERT INTO devices (ip_address, device_name) VALUES ('127.0.0.1', 'iMac-Home')");
        $pdo->exec('
            CREATE TABLE dns_10m_stats (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                window_start DATETIME NOT NULL,
                window_end DATETIME NOT NULL,
                domain TEXT NOT NULL,
                count INTEGER NOT NULL,
                is_uploaded INTEGER DEFAULT 0
            )
        ');
        $pdo->exec("
            INSERT INTO dns_10m_stats (window_start, window_end, domain, count, is_uploaded) VALUES
            ('2026-12-20 10:00:00', '2026-12-20 10:09:59', 'youtube.com', 18, 1),
            ('2026-12-20 10:10:00', '2026-12-20 10:19:59', 'github.com', 7, 0)
        ");

        config([
            'services.dns_monitor_local.dir' => '',
            'services.dns_monitor_local.db_path' => $tempDb,
        ]);

        try {
            $admin = User::create([
                'username' => 'local_dns_admin',
                'name' => 'Local DNS Admin',
                'email' => 'local-dns@test.local',
                'password' => 'secret123',
                'role' => 'admin',
                'is_active' => true,
                'can_access_dns' => true,
                'can_access_wesnoth' => true,
            ]);
            $token = $admin->createToken('test')->plainTextToken;

            $this->withToken($token)->getJson('/api/dns')
                ->assertStatus(200)
                ->assertJsonCount(1)
                ->assertJsonPath('0.device_name', 'iMac-Home')
                ->assertJsonPath('0.domain', 'github.com')
                ->assertJsonPath('0.count', 7)
                ->assertJsonPath('0.recorded_at', '2026-12-20 10:19:59')
                ->assertJsonPath('0.created_at', '-')
                ->assertJsonPath('0.updated_at', '-');

            $this->withToken($token)->getJson('/api/dns/logs?sort=count_desc')
                ->assertStatus(200)
                ->assertJsonCount(2, 'data')
                ->assertJsonPath('data.0.domain', 'youtube.com')
                ->assertJsonPath('data.0.count', 18)
                ->assertJsonPath('data.0.created_at', '-')
                ->assertJsonPath('data.0.updated_at', '-')
                ->assertJsonPath('summary.total_records', 2)
                ->assertJsonPath('summary.total_count', 25);

            $csvRes = $this->withToken($token)->get('/api/dns/logs/export?sort=count_desc');
            $csvRes->assertStatus(200);
            $csv = $csvRes->streamedContent();
            $this->assertStringContainsString('youtube.com,18,"2026-12-20 10:09:59",-,-', $csv);
        } finally {
            config(['services.dns_monitor_local.db_path' => '']);
            @unlink($tempDb);
        }
    }
}
