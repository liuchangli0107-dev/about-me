<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WesnothSaveTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<string, mixed>
     */
    private function makeSamplePayload(string $label = '測試存檔', int $turn = 4): array
    {
        return [
            'version' => 1,
            'savedAt' => '2026-12-18T16:00:00.000Z',
            'label' => $label,
            'summary' => [
                'turn' => $turn,
                'activeFactionName' => '暴風城聯盟',
                'phase' => 'playing',
                'modeLabel' => '人類 vs AI · 雙城堡攻防',
                'unitCount' => 6,
            ],
            'state' => [
                'turn' => $turn,
                'phase' => 'playing',
                'villageOwners' => (object) [],
                'factions' => [],
                'units' => [],
            ],
        ];
    }

    public function test_unauthenticated_and_unauthorized_users_cannot_access_saves(): void
    {
        $this->getJson('/api/wesnoth/saves')->assertUnauthorized();

        $denied = User::factory()->create([
            'username' => 'no-wesnoth',
            'role' => 'member',
            'is_active' => true,
            'can_access_wesnoth' => false,
        ]);
        $token = $denied->createToken('test')->plainTextToken;

        $this->withToken($token)->getJson('/api/wesnoth/saves')->assertForbidden();
        $this->withToken($token)->putJson('/api/wesnoth/saves/slot-1', [
            'payload' => $this->makeSamplePayload(),
        ])->assertForbidden();
    }

    public function test_authorized_member_can_crud_cloud_saves_with_user_isolation(): void
    {
        $alice = User::factory()->create([
            'username' => 'alice',
            'role' => 'member',
            'is_active' => true,
            'can_access_wesnoth' => true,
        ]);
        $bob = User::factory()->create([
            'username' => 'bob',
            'role' => 'member',
            'is_active' => true,
            'can_access_wesnoth' => true,
        ]);

        $aliceToken = $alice->createToken('test')->plainTextToken;
        $bobToken = $bob->createToken('test')->plainTextToken;

        // 初始清單全為 null
        $this->withToken($aliceToken)
            ->getJson('/api/wesnoth/saves')
            ->assertOk()
            ->assertExactJson([
                'saves' => [
                    'autosave' => null,
                    'slot-1' => null,
                    'slot-2' => null,
                    'slot-3' => null,
                ],
            ]);

        // Alice 存入 slot-1 與 autosave
        $this->withToken($aliceToken)
            ->putJson('/api/wesnoth/saves/slot-1', [
                'payload' => $this->makeSamplePayload('暴風城第 4 回合', 4),
            ])
            ->assertOk()
            ->assertJsonPath('slot', 'slot-1')
            ->assertJsonPath('payload.label', '暴風城第 4 回合');

        $this->withToken($aliceToken)
            ->putJson('/api/wesnoth/saves/autosave', [
                'payload' => $this->makeSamplePayload('自動存檔', 5),
            ])
            ->assertOk();

        // 無效欄位應回傳 422
        $this->withToken($aliceToken)
            ->putJson('/api/wesnoth/saves/slot-99', [
                'payload' => $this->makeSamplePayload(),
            ])
            ->assertStatus(422);

        // Alice 查詢可見自己的存檔，且空的 villageOwners 維持 JSON 物件 {}（不被轉成 []）
        $listResponse = $this->withToken($aliceToken)
            ->getJson('/api/wesnoth/saves')
            ->assertOk()
            ->assertJsonPath('saves.slot-1.label', '暴風城第 4 回合')
            ->assertJsonPath('saves.autosave.summary.turn', 5)
            ->assertJsonPath('saves.slot-2', null);
        $this->assertStringContainsString('"villageOwners":{}', $listResponse->getContent());

        // 切換至 Bob，驗證隔離：看不到 Alice 的存檔，也無法刪除 Alice 的存檔
        auth()->forgetGuards();
        $this->withToken($bobToken)
            ->getJson('/api/wesnoth/saves')
            ->assertOk()
            ->assertJsonPath('saves.slot-1', null)
            ->assertJsonPath('saves.autosave', null);

        $this->withToken($bobToken)
            ->deleteJson('/api/wesnoth/saves/slot-1')
            ->assertOk();

        // 切回 Alice，slot-1 仍存在，且 Alice 自行刪除後變為 null
        auth()->forgetGuards();
        $this->withToken($aliceToken)
            ->getJson('/api/wesnoth/saves')
            ->assertOk()
            ->assertJsonPath('saves.slot-1.label', '暴風城第 4 回合');

        $this->withToken($aliceToken)
            ->deleteJson('/api/wesnoth/saves/slot-1')
            ->assertOk()
            ->assertJsonPath('status', 'deleted');

        $this->withToken($aliceToken)
            ->getJson('/api/wesnoth/saves')
            ->assertOk()
            ->assertJsonPath('saves.slot-1', null);
    }
}
