<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WesnothRoomTest extends TestCase
{
    use RefreshDatabase;

    private function createMember(string $username, string $name, bool $canWesnoth = true): User
    {
        return User::query()->create([
            'username' => $username,
            'name' => $name,
            'email' => "{$username}@example.com",
            'password' => 'secret123',
            'role' => 'member',
            'is_active' => true,
            'can_access_dns' => false,
            'can_access_quota' => false,
            'can_access_wesnoth' => $canWesnoth,
        ]);
    }

    public function test_user_without_can_access_wesnoth_is_blocked_with_403(): void
    {
        $unauthorized = $this->createMember('no_wesnoth', 'NoAccess', false);
        Sanctum::actingAs($unauthorized);

        $this->getJson('/api/wesnoth/rooms')->assertStatus(403);
        $this->postJson('/api/wesnoth/rooms', [
            'name' => '禁止進入房間',
            'map_id' => 'classic-river',
        ])->assertStatus(403);
    }

    public function test_room_lifecycle_multi_seat_assignment_start_and_poll(): void
    {
        $host = $this->createMember('charlie', 'Charlie', true);
        $guest = $this->createMember('alice', 'Alice', true);
        $noAccess = $this->createMember('bob', 'Bob', false);

        Sanctum::actingAs($host);

        // 1. 建立房間
        $createRes = $this->postJson('/api/wesnoth/rooms', [
            'name' => '艾澤拉斯三人混戰',
            'map_id' => 'classic-river',
        ]);
        $createRes->assertStatus(201);
        $room = $createRes->json('room');
        $code = $room['code'];

        $this->assertMatchesRegularExpression('/^[A-Z0-9]{6}$/', $code);
        $this->assertSame('waiting', $room['status']);
        $this->assertSame(0, $room['state_version']);
        $this->assertSame($host->id, $room['host_user_id']);

        // 2. 房主指派「一人控多勢力（side1+side3）+ 另一位玩家（side2）+ AI（side4）」
        $seatsPayload = [
            'seats_json' => [
                'side1' => ['control' => 'human', 'userId' => $host->id, 'name' => 'Charlie'],
                'side2' => ['control' => 'human', 'userId' => $guest->id, 'name' => 'Alice'],
                'side3' => ['control' => 'human', 'userId' => $host->id, 'name' => 'Charlie'],
                'side4' => ['control' => 'ai', 'userId' => null],
            ],
        ];
        $seatsRes = $this->patchJson("/api/wesnoth/rooms/{$code}/seats", $seatsPayload);
        $seatsRes->assertStatus(200)
            ->assertJsonPath('room.state_version', 1)
            ->assertJsonPath('room.seats_json.side1.userId', $host->id)
            ->assertJsonPath('room.seats_json.side3.userId', $host->id)
            ->assertJsonPath('room.seats_json.side4.control', 'ai');

        // 非房主嘗試改座位 -> 403
        Sanctum::actingAs($guest);
        $this->patchJson("/api/wesnoth/rooms/{$code}/seats", $seatsPayload)->assertStatus(403);

        // 3. 房主開局
        Sanctum::actingAs($host);
        $initialStateJson = json_encode(['turn' => 1, 'activeFaction' => 'side1', 'units' => []], JSON_UNESCAPED_UNICODE);
        $startRes = $this->postJson("/api/wesnoth/rooms/{$code}/start", [
            'state_json' => $initialStateJson,
            'current_side' => 'side1',
        ]);
        $startRes->assertStatus(200)
            ->assertJsonPath('room.status', 'playing')
            ->assertJsonPath('room.state_version', 1)
            ->assertJsonPath('room.current_side', 'side1')
            ->assertJsonPath('room.state_json', $initialStateJson);

        // 4. 列表不含 state_json，且僅列出具備 can_access_wesnoth 的會員
        $listRes = $this->getJson('/api/wesnoth/rooms');
        $listRes->assertStatus(200);
        $listedRoom = $listRes->json('rooms.0');
        $this->assertArrayNotHasKey('state_json', $listedRoom);
        $memberIds = array_column($listRes->json('members'), 'id');
        $this->assertContains($host->id, $memberIds);
        $this->assertContains($guest->id, $memberIds);
        $this->assertNotContains($noAccess->id, $memberIds);

        // 5. 輪詢 poll：版本相同不回傳 state_json（changed: false）
        $pollSame = $this->getJson("/api/wesnoth/rooms/{$code}/poll?version=1");
        $pollSame->assertStatus(200)
            ->assertExactJson([
                'changed' => false,
                'state_version' => 1,
                'status' => 'playing',
            ]);

        // 6. 房主（side1）推進狀態 -> 版本變 2 -> 舊版本輪詢回傳 changed: true 與完整 room
        $nextStateJson = json_encode(['turn' => 1, 'activeFaction' => 'side2', 'units' => []], JSON_UNESCAPED_UNICODE);
        $this->postJson("/api/wesnoth/rooms/{$code}/sync", [
            'expected_version' => 1,
            'state_json' => $nextStateJson,
            'current_side' => 'side2',
        ])->assertStatus(200)
            ->assertJsonPath('room.state_version', 2)
            ->assertJsonPath('room.current_side', 'side2');

        Sanctum::actingAs($guest);
        $pollUpdated = $this->getJson("/api/wesnoth/rooms/{$code}/poll?version=1");
        $pollUpdated->assertStatus(200)
            ->assertJsonPath('changed', true)
            ->assertJsonPath('room.state_version', 2)
            ->assertJsonPath('room.state_json', $nextStateJson);

        // 非房主刪除房間 -> 403；房主刪除 -> 200
        $this->deleteJson("/api/wesnoth/rooms/{$code}")->assertStatus(403);
        Sanctum::actingAs($host);
        $this->deleteJson("/api/wesnoth/rooms/{$code}")->assertStatus(200)
            ->assertJsonPath('status', 'deleted');
    }

    public function test_sync_enforces_turn_ownership_optimistic_locking_and_ai_turn_advancement(): void
    {
        $host = $this->createMember('host_u', 'HostUser', true);
        $playerB = $this->createMember('player_b', 'PlayerB', true);
        $outsider = $this->createMember('outsider', 'Outsider', true);

        Sanctum::actingAs($host);
        $code = $this->postJson('/api/wesnoth/rooms', [
            'name' => '鎖定與 AI 推進測試房',
            'map_id' => 'classic-river',
            'seats_json' => [
                'side1' => ['control' => 'human', 'userId' => $host->id, 'name' => 'HostUser'],
                'side2' => ['control' => 'human', 'userId' => $playerB->id, 'name' => 'PlayerB'],
                'side3' => ['control' => 'ai', 'userId' => null],
            ],
        ])->assertStatus(201)->json('room.code');

        $this->postJson("/api/wesnoth/rooms/{$code}/start", [
            'state_json' => '{"turn":1,"side":"side1"}',
            'current_side' => 'side1',
        ])->assertStatus(200);

        // 非當前勢力玩家（playerB 在 side1 回合）提交 sync -> 403
        Sanctum::actingAs($playerB);
        $this->postJson("/api/wesnoth/rooms/{$code}/sync", [
            'expected_version' => 1,
            'state_json' => '{"turn":1,"side":"side2"}',
            'current_side' => 'side2',
        ])->assertStatus(403);

        // 房主（side1）推進到 side3（AI 回合），版本 1 -> 2
        Sanctum::actingAs($host);
        $this->postJson("/api/wesnoth/rooms/{$code}/sync", [
            'expected_version' => 1,
            'state_json' => '{"turn":1,"side":"side3"}',
            'current_side' => 'side3',
        ])->assertStatus(200)
            ->assertJsonPath('room.state_version', 2);

        // 版本過舊（expected_version=1 但目前是 2）-> 409 Conflict 並附最新 state_version
        $this->postJson("/api/wesnoth/rooms/{$code}/sync", [
            'expected_version' => 1,
            'state_json' => '{"turn":1,"stale":true}',
            'current_side' => 'side2',
        ])->assertStatus(409)
            ->assertJsonPath('state_version', 2);

        // AI 回合（side3）：非房內成員（outsider）不可推進 -> 403
        Sanctum::actingAs($outsider);
        $this->postJson("/api/wesnoth/rooms/{$code}/sync", [
            'expected_version' => 2,
            'state_json' => '{"turn":2,"side":"side1"}',
            'current_side' => 'side1',
        ])->assertStatus(403);

        // AI 回合（side3）：房內已指派為 human 的成員（playerB）允許代為推進 -> 200（版本 2 -> 3）
        Sanctum::actingAs($playerB);
        $this->postJson("/api/wesnoth/rooms/{$code}/sync", [
            'expected_version' => 2,
            'state_json' => '{"turn":2,"side":"side3"}',
            'current_side' => 'side3',
        ])->assertStatus(200)
            ->assertJsonPath('room.state_version', 3)
            ->assertJsonPath('room.last_actor_user_id', $playerB->id);

        // AI 回合（side3）：房主也允許推進 -> 200（版本 3 -> 4，並可標記 finished）
        Sanctum::actingAs($host);
        $this->postJson("/api/wesnoth/rooms/{$code}/sync", [
            'expected_version' => 3,
            'state_json' => '{"turn":2,"winner":"side1"}',
            'current_side' => 'side1',
            'status' => 'finished',
        ])->assertStatus(200)
            ->assertJsonPath('room.state_version', 4)
            ->assertJsonPath('room.status', 'finished');
    }
}
