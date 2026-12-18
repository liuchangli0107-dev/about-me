<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DnsFullFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_store_and_then_index_flow(): void
    {
        config(['services.dns_monitor.view_token' => 'test-secret-token']);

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

        $indexResponse = $this->withHeaders([
            'X-Monitor-Token' => 'test-secret-token',
        ])->getJson('/api/dns');

        $indexResponse->assertStatus(200)
            ->assertJsonCount(1)
            ->assertJsonPath('0.device_name', 'iMac-Home')
            ->assertJsonPath('0.domain', 'google.com')
            ->assertJsonPath('0.count', 12);
    }

    public function test_index_rejects_missing_or_invalid_token(): void
    {
        config(['services.dns_monitor.view_token' => 'test-secret-token']);

        $this->getJson('/api/dns')->assertStatus(401);

        $this->withHeaders([
            'X-Monitor-Token' => 'wrong-token',
        ])->getJson('/api/dns')->assertStatus(401);
    }

    public function test_index_rejects_requests_when_server_token_not_configured(): void
    {
        config(['services.dns_monitor.view_token' => null]);
        $this->getJson('/api/dns')->assertStatus(401);

        config(['services.dns_monitor.view_token' => '']);
        $this->withHeaders([
            'X-Monitor-Token' => '',
        ])->getJson('/api/dns')->assertStatus(401);
    }
}
