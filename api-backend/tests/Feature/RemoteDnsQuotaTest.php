<?php

namespace Tests\Feature;

use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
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
}
