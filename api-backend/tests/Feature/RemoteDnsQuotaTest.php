<?php

namespace Tests\Feature;

use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class RemoteDnsQuotaTest extends TestCase
{
    use RefreshDatabase;

    private function createQuotaUser(string $username = 'remoteadmin', bool $canQuota = true): string
    {
        $user = User::factory()->create([
            'username' => $username,
            'role' => 'member',
            'is_active' => true,
            'can_access_dns' => false,
            'can_access_quota' => $canQuota,
            'can_access_wesnoth' => false,
        ]);

        return $user->createToken('test')->plainTextToken;
    }

    public function test_unauthorized_user_is_rejected(): void
    {
        $this->getJson('/api/dns-quota')->assertStatus(401);

        $noQuotaToken = $this->createQuotaUser('noquota', false);
        $this->withHeader('Authorization', 'Bearer ' . $noQuotaToken)
            ->getJson('/api/dns-quota')
            ->assertStatus(403);
    }

    public function test_independent_per_device_rules_bootstrap_remote_edit_and_next_day_reset(): void
    {
        $token = $this->createQuotaUser();

        Carbon::setTestNow(Carbon::parse('2026-12-24 14:00:00'));

        try {
            // 1. Mac-A 首次同步並自動 bootstrap 規則至遠端
            $syncA = $this->postJson('/api/dns-quota/device-sync', [
                'device_name' => 'Mac-A',
                'date' => '2026-12-24',
                'bootstrap' => [
                    'settings' => [
                        'global_enabled' => true,
                        'default_gap_threshold' => 10,
                        'telegram_notify_enabled' => true,
                    ],
                    'groups' => [
                        [
                            'group_name' => 'YouTube',
                            'enabled' => true,
                            'weekday_limit' => 45,
                            'weekend_limit' => 120,
                            'gap_threshold' => 5,
                            'domains' => ['*.youtube.com', 'youtu.be'],
                            'force_mode' => 'auto',
                        ],
                    ],
                ],
                'usage' => [
                    ['group_name' => 'YouTube', 'used_minutes' => 12.5, 'is_blocked' => false],
                ],
                'block_file' => [
                    'count' => 2,
                    'domains' => ['instagram.com', 'www.instagram.com'],
                    'corefile_mounted' => true,
                ],
            ]);

            $syncA->assertStatus(200)
                ->assertJsonPath('ok', true)
                ->assertJsonPath('device_name', 'Mac-A')
                ->assertJsonPath('groups.0.group_name', 'YouTube')
                ->assertJsonPath('groups.0.weekday_limit', 45);

            // 2. Mac-B 獨立建立不同規則
            $this->postJson('/api/dns-quota/device-sync', [
                'device_name' => 'Mac-B',
                'date' => '2026-12-24',
                'bootstrap' => [
                    'groups' => [
                        [
                            'group_name' => 'YouTube',
                            'enabled' => true,
                            'weekday_limit' => 90,
                            'weekend_limit' => 180,
                            'gap_threshold' => 10,
                            'domains' => ['*.youtube.com'],
                            'force_mode' => 'auto',
                        ],
                    ],
                ],
                'usage' => [
                    ['group_name' => 'YouTube', 'used_minutes' => 30.0, 'is_blocked' => false],
                ],
            ])->assertStatus(200);

            // 3. 遠端網頁查詢 Mac-A 與 Mac-B，確認完全獨立
            $getA = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->getJson('/api/dns-quota?device=Mac-A')
                ->assertStatus(200)
                ->assertJsonPath('selected_device', 'Mac-A')
                ->assertJsonPath('groups.0.weekday_limit', 45)
                ->assertJsonPath('groups.0.used_minutes', 12.5);

            $this->withHeader('Authorization', 'Bearer ' . $token)
                ->getJson('/api/dns-quota?device=Mac-B')
                ->assertStatus(200)
                ->assertJsonPath('selected_device', 'Mac-B')
                ->assertJsonPath('groups.0.weekday_limit', 90)
                ->assertJsonPath('groups.0.used_minutes', 30);

            $ytIdA = (int) $getA->json('groups.0.id');

            // 4. 遠端網頁將 Mac-A 的 YouTube 設為今日放行並延長 +30 分鐘（不影響 Mac-B）
            $this->withHeader('Authorization', 'Bearer ' . $token)
                ->patchJson("/api/dns-quota/groups/{$ytIdA}", ['force_mode' => 'force_allow'])
                ->assertStatus(200)
                ->assertJsonPath('groups.0.force_mode', 'force_allow')
                ->assertJsonPath('groups.0.force_mode_date', '2026-12-24');

            $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson("/api/dns-quota/groups/{$ytIdA}/extend", ['minutes' => 30])
                ->assertStatus(200)
                ->assertJsonPath('groups.0.extra_minutes', 30);

            // Mac-A 下次同步收到 force_allow + extra_minutes=30
            $this->postJson('/api/dns-quota/device-sync', [
                'device_name' => 'Mac-A',
                'date' => '2026-12-24',
            ])
                ->assertStatus(200)
                ->assertJsonPath('groups.0.force_mode', 'force_allow')
                ->assertJsonPath('groups.0.force_mode_date', '2026-12-24')
                ->assertJsonPath('extensions.0.extra_minutes', 30);

            // Mac-B 仍為 auto、無延長
            $this->postJson('/api/dns-quota/device-sync', [
                'device_name' => 'Mac-B',
                'date' => '2026-12-24',
            ])
                ->assertStatus(200)
                ->assertJsonPath('groups.0.force_mode', 'auto')
                ->assertJsonCount(0, 'extensions');

            // 5. Mac-B 透過 Telegram Bot 上報 allow_today action
            $this->postJson('/api/dns-quota/device-sync', [
                'device_name' => 'Mac-B',
                'date' => '2026-12-24',
                'actions' => [
                    ['action' => 'allow_today', 'group_name' => 'YouTube', 'date_str' => '2026-12-24'],
                ],
            ])
                ->assertStatus(200)
                ->assertJsonPath('groups.0.force_mode', 'force_allow')
                ->assertJsonPath('groups.0.force_mode_date', '2026-12-24');

            // 6. 隔天自動重設兩台的今日放行回 auto
            Carbon::setTestNow(Carbon::parse('2026-12-25 00:05:00'));
            $this->postJson('/api/dns-quota/device-sync', [
                'device_name' => 'Mac-A',
                'date' => '2026-12-25',
            ])
                ->assertStatus(200)
                ->assertJsonPath('groups.0.force_mode', 'auto')
                ->assertJsonPath('groups.0.force_mode_date', null);

            // 7. 複製 Mac-A 規則到新裝置 Mac-C
            $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/dns-quota/devices/Mac-C/clone', ['source_device' => 'Mac-A'])
                ->assertStatus(200)
                ->assertJsonPath('selected_device', 'Mac-C')
                ->assertJsonPath('groups.0.group_name', 'YouTube')
                ->assertJsonPath('groups.0.weekday_limit', 45);

            // 8. Mac-A 在本機介面新增 czbooks.net 後透過 push_local 推上雲端，不被舊遠端覆蓋
            $this->postJson('/api/dns-quota/device-sync', [
                'device_name' => 'Mac-A',
                'date' => '2026-12-25',
                'push_local' => [
                    'settings' => [
                        'global_enabled' => true,
                        'default_gap_threshold' => 10,
                        'telegram_notify_enabled' => true,
                    ],
                    'groups' => [
                        [
                            'group_name' => 'YouTube',
                            'enabled' => true,
                            'weekday_limit' => 45,
                            'weekend_limit' => 120,
                            'gap_threshold' => 5,
                            'domains' => ['*.youtube.com', 'youtu.be'],
                            'force_mode' => 'auto',
                        ],
                        [
                            'group_name' => 'czbooks.net',
                            'enabled' => true,
                            'weekday_limit' => 30,
                            'weekend_limit' => 60,
                            'gap_threshold' => 10,
                            'domains' => ['*.czbooks.net', 'czbooks.net'],
                            'force_mode' => 'auto',
                        ],
                    ],
                    'extensions' => [],
                ],
            ])
                ->assertStatus(200)
                ->assertJsonCount(2, 'groups')
                ->assertJsonPath('groups.1.group_name', 'czbooks.net');
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_remote_extend_plus_10_uses_used_minutes_baseline_when_over_or_at_limit(): void
    {
        $user = User::factory()->create([
            'username' => 'remote_ext_admin',
            'role' => 'admin',
            'is_active' => true,
            'can_access_dns' => true,
            'can_access_quota' => true,
            'can_access_wesnoth' => true,
        ]);
        $token = $user->createToken('test')->plainTextToken;

        // 2026-12-24 週四（平日）
        Carbon::setTestNow(Carbon::parse('2026-12-24 14:00:00'));

        try {
            // 1. 已超時（used=75, limit=60）-> +10 後 limit=85, remaining=10, is_blocked=false
            $overRes = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/dns-quota/groups', [
                    'device_name' => 'Mac-Ext',
                    'group_name' => 'YouTube',
                    'weekday_limit' => 60,
                    'weekend_limit' => 120,
                    'domains' => ['*.youtube.com'],
                    'force_mode' => 'auto',
                ])
                ->assertStatus(201);
            $overId = (int) $overRes->json('groups.0.id');

            DB::table('dns_quota_groups')->where('id', $overId)->update([
                'used_minutes' => 75.0,
                'used_date' => '2026-12-24',
                'is_blocked' => true,
            ]);

            $afterOver = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson("/api/dns-quota/groups/{$overId}/extend", ['minutes' => 10])
                ->assertStatus(200);
            $this->assertSame(85, $afterOver->json('groups.0.total_limit'));
            $this->assertSame(25, $afterOver->json('groups.0.extra_minutes'));
            $this->assertEquals(10.0, (float) $afterOver->json('groups.0.remaining_minutes'));
            $this->assertFalse((bool) $afterOver->json('groups.0.is_blocked'));
            $this->assertSame('active', $afterOver->json('groups.0.status'));

            // 2. 剛好用完（used=60, limit=60）-> +10 後 limit=70, remaining=10, is_blocked=false
            $exactRes = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/dns-quota/groups', [
                    'device_name' => 'Mac-Ext',
                    'group_name' => 'Instagram',
                    'weekday_limit' => 60,
                    'weekend_limit' => 120,
                    'domains' => ['*.instagram.com'],
                    'force_mode' => 'auto',
                ])
                ->assertStatus(201);
            $exactId = (int) $exactRes->json('groups.1.id');

            DB::table('dns_quota_groups')->where('id', $exactId)->update([
                'used_minutes' => 60.0,
                'used_date' => '2026-12-24',
                'is_blocked' => true,
            ]);

            $afterExact = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson("/api/dns-quota/groups/{$exactId}/extend", ['minutes' => 10])
                ->assertStatus(200);
            $this->assertSame(70, $afterExact->json('groups.1.total_limit'));
            $this->assertEquals(10.0, (float) $afterExact->json('groups.1.remaining_minutes'));
            $this->assertFalse((bool) $afterExact->json('groups.1.is_blocked'));

            // 3. 尚未用完（used=20, limit=60）-> +10 後 limit=70（不把未用額度縮短）
            $underRes = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson('/api/dns-quota/groups', [
                    'device_name' => 'Mac-Ext',
                    'group_name' => 'Pinterest',
                    'weekday_limit' => 60,
                    'weekend_limit' => 120,
                    'domains' => ['*.pinterest.com'],
                    'force_mode' => 'auto',
                ])
                ->assertStatus(201);
            $underId = (int) $underRes->json('groups.2.id');

            DB::table('dns_quota_groups')->where('id', $underId)->update([
                'used_minutes' => 20.0,
                'used_date' => '2026-12-24',
                'is_blocked' => false,
            ]);

            $afterUnder = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->postJson("/api/dns-quota/groups/{$underId}/extend", ['minutes' => 10])
                ->assertStatus(200);
            $this->assertSame(70, $afterUnder->json('groups.2.total_limit'));
            $this->assertEquals(50.0, (float) $afterUnder->json('groups.2.remaining_minutes'));
            $this->assertFalse((bool) $afterUnder->json('groups.2.is_blocked'));

            // 4. 確認 listDevicesSummary 正確讀取 dns_logs.device_name（無欄位錯誤）並反映最新 revision
            DB::table('dns_logs')->insert([
                'device_name' => 'Mac-From-Log',
                'domain' => 'www.youtube.com',
                'count' => 3,
                'recorded_at' => '2026-12-24 14:00:00',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $listed = $this->withHeader('Authorization', 'Bearer ' . $token)
                ->getJson('/api/dns-quota?device=Mac-Ext')
                ->assertStatus(200);
            $deviceNames = array_column($listed->json('devices'), 'device_name');
            $this->assertContains('Mac-Ext', $deviceNames);
            $this->assertContains('Mac-From-Log', $deviceNames);
        } finally {
            Carbon::setTestNow();
        }
    }
}
