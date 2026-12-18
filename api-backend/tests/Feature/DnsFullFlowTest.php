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
    }
}
