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
}
