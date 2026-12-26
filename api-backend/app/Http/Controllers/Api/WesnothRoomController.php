<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\WesnothRoom;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class WesnothRoomController extends Controller
{
    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    public function index(Request $request): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $rooms = WesnothRoom::query()
            ->with('host:id,name')
            ->whereIn('status', ['waiting', 'playing'])
            ->orderByDesc('updated_at')
            ->get()
            ->map(fn (WesnothRoom $room): array => $this->serializeRoom($room, false))
            ->values();

        $members = User::query()
            ->where('is_active', true)
            ->orderBy('id')
            ->get()
            ->filter(fn (User $u): bool => $u->canAccessWesnoth())
            ->map(fn (User $u): array => [
                'id' => $u->id,
                'name' => $u->name,
            ])
            ->values();

        return response()->json([
            'rooms' => $rooms,
            'members' => $members,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'map_id' => ['required', 'string', 'max:64'],
            'player_count' => ['nullable', 'integer', 'min:2', 'max:21'],
            'current_side' => ['nullable', 'string', 'max:16'],
            'seats_json' => ['nullable', 'array'],
            'seats' => ['nullable', 'array'],
        ]);

        $rawSeats = $validated['seats_json'] ?? $validated['seats'] ?? null;
        if (is_array($rawSeats) && count($rawSeats) > 0) {
            $seats = $this->normalizeSeats($rawSeats);
        } elseif (isset($validated['player_count'])) {
            $seats = $this->buildDefaultSeats((int) $validated['player_count'], $guard);
        } else {
            $seats = [
                'side1' => [
                    'control' => 'human',
                    'userId' => $guard->id,
                    'name' => $guard->name,
                ],
                'side2' => [
                    'control' => 'ai',
                    'userId' => null,
                ],
            ];
        }

        if ($seats instanceof JsonResponse) {
            return $seats;
        }

        $room = WesnothRoom::query()->create([
            'code' => $this->generateUniqueRoomCode(),
            'name' => trim($validated['name']),
            'host_user_id' => $guard->id,
            'status' => 'waiting',
            'map_id' => trim($validated['map_id']),
            'current_side' => $validated['current_side'] ?? null,
            'seats_json' => $seats,
            'state_version' => 0,
            'state_json' => null,
            'last_actor_user_id' => $guard->id,
        ]);
        $room->load('host:id,name');

        return response()->json([
            'room' => $this->serializeRoom($room, true),
        ], 201);
    }

    public function show(Request $request, string $code): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $room = $this->findRoomByCode($code);
        if (! $room) {
            return response()->json(['message' => '找不到指定的對戰房間。'], 404);
        }

        return response()->json([
            'room' => $this->serializeRoom($room, true),
            'members' => $this->listWesnothMembers(),
        ]);
    }

    public function updateSeats(Request $request, string $code): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $validated = $request->validate([
            'seats_json' => ['required_without:seats', 'array', 'min:1'],
            'seats' => ['required_without:seats_json', 'array', 'min:1'],
        ]);

        $normalized = $this->normalizeSeats($validated['seats_json'] ?? $validated['seats']);
        if ($normalized instanceof JsonResponse) {
            return $normalized;
        }

        $result = DB::transaction(function () use ($code, $guard, $normalized): WesnothRoom|JsonResponse {
            $room = WesnothRoom::query()
                ->where('code', strtoupper(trim($code)))
                ->lockForUpdate()
                ->first();

            if (! $room) {
                return response()->json(['message' => '找不到指定的對戰房間。'], 404);
            }
            if ((int) $room->host_user_id !== (int) $guard->id) {
                return response()->json(['message' => '僅房主可調整房間座位指派。'], 403);
            }

            $room->seats_json = $normalized;
            $room->state_version = (int) $room->state_version + 1;
            $room->last_actor_user_id = $guard->id;
            $room->save();
            $room->load('host:id,name');

            return $room;
        });

        if ($result instanceof JsonResponse) {
            return $result;
        }

        return response()->json([
            'room' => $this->serializeRoom($result, true),
        ]);
    }

    public function start(Request $request, string $code): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $validated = $request->validate([
            'state_json' => ['required'],
            'current_side' => ['required', 'string', 'max:16'],
            'map_id' => ['nullable', 'string', 'max:64'],
            'seats_json' => ['nullable', 'array'],
            'seats' => ['nullable', 'array'],
        ]);

        $encodedState = $this->extractEncodedStateJson($request, $validated['state_json']);
        if ($encodedState === null) {
            return response()->json(['message' => '初始對局狀態序列化失敗。'], 422);
        }

        $normalizedSeats = null;
        $rawStartSeats = $validated['seats_json'] ?? $validated['seats'] ?? null;
        if (is_array($rawStartSeats) && count($rawStartSeats) > 0) {
            $normalizedSeats = $this->normalizeSeats($rawStartSeats);
            if ($normalizedSeats instanceof JsonResponse) {
                return $normalizedSeats;
            }
        }

        $result = DB::transaction(function () use (
            $code,
            $guard,
            $encodedState,
            $validated,
            $normalizedSeats
        ): WesnothRoom|JsonResponse {
            $room = WesnothRoom::query()
                ->where('code', strtoupper(trim($code)))
                ->lockForUpdate()
                ->first();

            if (! $room) {
                return response()->json(['message' => '找不到指定的對戰房間。'], 404);
            }
            if ((int) $room->host_user_id !== (int) $guard->id) {
                return response()->json(['message' => '僅房主可開始對局。'], 403);
            }

            if ($normalizedSeats !== null) {
                $room->seats_json = $normalizedSeats;
            }
            if (! empty($validated['map_id'])) {
                $room->map_id = trim((string) $validated['map_id']);
            }
            $room->state_json = $encodedState;
            $room->current_side = trim($validated['current_side']);
            $room->status = 'playing';
            $room->state_version = 1;
            $room->last_actor_user_id = $guard->id;
            $room->save();
            $room->load('host:id,name');

            return $room;
        });

        if ($result instanceof JsonResponse) {
            return $result;
        }

        return response()->json([
            'room' => $this->serializeRoom($result, true),
        ]);
    }

    public function poll(Request $request, string $code): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $room = $this->findRoomByCode($code);
        if (! $room) {
            return response()->json(['message' => '找不到指定的對戰房間。'], 404);
        }

        $clientVersion = (int) $request->query('version', -1);
        if ((int) $room->state_version <= $clientVersion) {
            return response()->json([
                'changed' => false,
                'state_version' => (int) $room->state_version,
                'status' => $room->status,
            ]);
        }

        return response()->json([
            'changed' => true,
            'room' => $this->serializeRoom($room, true),
        ]);
    }

    public function sync(Request $request, string $code): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $validated = $request->validate([
            'expected_version' => ['required', 'integer', 'min:0'],
            'state_json' => ['required'],
            'current_side' => ['required', 'string', 'max:16'],
            'status' => ['nullable', 'string', 'in:waiting,playing,finished'],
        ]);

        $encodedState = $this->extractEncodedStateJson($request, $validated['state_json']);
        if ($encodedState === null) {
            return response()->json(['message' => '對局狀態序列化失敗。'], 422);
        }

        $result = DB::transaction(function () use (
            $code,
            $guard,
            $validated,
            $encodedState
        ): WesnothRoom|JsonResponse {
            $room = WesnothRoom::query()
                ->where('code', strtoupper(trim($code)))
                ->lockForUpdate()
                ->first();

            if (! $room) {
                return response()->json(['message' => '找不到指定的對戰房間。'], 404);
            }

            if ((int) $validated['expected_version'] !== (int) $room->state_version) {
                return response()->json([
                    'message' => '對局狀態版本已過舊，請先同步最新版本。',
                    'state_version' => (int) $room->state_version,
                ], 409);
            }

            if (! $this->canUserSyncCurrentTurn($room, $guard)) {
                return response()->json([
                    'message' => '目前並非您所控制的勢力回合，無權提交操作。',
                ], 403);
            }

            $room->state_json = $encodedState;
            $room->current_side = trim($validated['current_side']);
            if (isset($validated['status'])) {
                $room->status = $validated['status'];
            }
            $room->last_actor_user_id = $guard->id;
            $room->state_version = (int) $room->state_version + 1;
            $room->save();
            $room->load('host:id,name');

            return $room;
        });

        if ($result instanceof JsonResponse) {
            return $result;
        }

        return response()->json([
            'room' => $this->serializeRoom($result, true),
        ]);
    }

    public function destroy(Request $request, string $code): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $room = $this->findRoomByCode($code);
        if (! $room) {
            return response()->json(['message' => '找不到指定的對戰房間。'], 404);
        }

        if ((int) $room->host_user_id !== (int) $guard->id) {
            return response()->json(['message' => '僅房主可刪除或關閉房間。'], 403);
        }

        $roomCode = $room->code;
        $room->delete();

        return response()->json([
            'status' => 'deleted',
            'code' => $roomCode,
        ]);
    }

    private function canUserSyncCurrentTurn(WesnothRoom $room, User $user): bool
    {
        $seats = is_array($room->seats_json) ? $room->seats_json : [];
        $currentSide = $room->current_side;
        $seat = ($currentSide !== null && isset($seats[$currentSide]) && is_array($seats[$currentSide]))
            ? $seats[$currentSide]
            : null;
        $control = is_array($seat) ? ($seat['control'] ?? 'ai') : 'ai';

        if ($control === 'human') {
            return (int) ($seat['userId'] ?? 0) === (int) $user->id;
        }

        // AI 回合：允許房主或房間內任一已指派為 human 的成員代為推進
        if ((int) $room->host_user_id === (int) $user->id) {
            return true;
        }

        foreach ($seats as $s) {
            if (
                is_array($s)
                && ($s['control'] ?? null) === 'human'
                && (int) ($s['userId'] ?? 0) === (int) $user->id
            ) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  array<string, mixed>  $rawSeats
     * @return array<string, array<string, mixed>>|JsonResponse
     */
    private function normalizeSeats(array $rawSeats): array|JsonResponse
    {
        $userIds = [];
        foreach ($rawSeats as $seat) {
            if (! is_array($seat)) {
                continue;
            }
            $ctrl = $seat['control'] ?? $seat['type'] ?? null;
            $uid = $seat['userId'] ?? $seat['user_id'] ?? null;
            if ($ctrl === 'human' && $uid !== null) {
                $userIds[] = (int) $uid;
            }
        }
        $usersById = count($userIds) > 0
            ? User::query()->whereIn('id', array_unique($userIds))->get()->keyBy('id')
            : collect();

        $normalized = [];
        foreach ($rawSeats as $sideKey => $seat) {
            if (! is_string($sideKey) || trim($sideKey) === '' || ! is_array($seat)) {
                return response()->json(['message' => '座位格式不正確。'], 422);
            }
            $control = $seat['control'] ?? $seat['type'] ?? null;
            if (! in_array($control, ['human', 'ai'], true)) {
                return response()->json(['message' => "勢力 {$sideKey} 的控制類型必須為 human 或 ai。"], 422);
            }

            if ($control === 'ai') {
                $normalized[$sideKey] = [
                    'control' => 'ai',
                    'userId' => null,
                ];
                continue;
            }

            $uid = isset($seat['userId'])
                ? (int) $seat['userId']
                : (isset($seat['user_id']) ? (int) $seat['user_id'] : 0);
            $assignedUser = $uid > 0 ? $usersById->get($uid) : null;
            if (! $assignedUser instanceof User) {
                return response()->json(['message' => "勢力 {$sideKey} 指定的玩家帳號不存在。"], 422);
            }

            $rawName = $seat['name'] ?? $seat['userName'] ?? $seat['user_name'] ?? null;
            $normalized[$sideKey] = [
                'control' => 'human',
                'userId' => $assignedUser->id,
                'name' => is_string($rawName) && trim($rawName) !== ''
                    ? mb_substr(trim($rawName), 0, 80)
                    : $assignedUser->name,
            ];
        }

        return $normalized;
    }

    private function extractEncodedStateJson(Request $request, mixed $validatedValue): ?string
    {
        if (is_string($validatedValue)) {
            return $validatedValue;
        }

        $rawBody = json_decode($request->getContent(), false);
        $rawState = (is_object($rawBody) && property_exists($rawBody, 'state_json'))
            ? $rawBody->state_json
            : $validatedValue;

        if (is_string($rawState)) {
            return $rawState;
        }

        $encoded = json_encode($rawState, JSON_UNESCAPED_UNICODE);

        return is_string($encoded) ? $encoded : null;
    }

    private function generateUniqueRoomCode(): string
    {
        $alphabet = self::CODE_ALPHABET;
        $maxIdx = strlen($alphabet) - 1;

        for ($attempt = 0; $attempt < 30; $attempt++) {
            $code = '';
            for ($i = 0; $i < 6; $i++) {
                $code .= $alphabet[random_int(0, $maxIdx)];
            }
            if (! WesnothRoom::query()->where('code', $code)->exists()) {
                return $code;
            }
        }

        return strtoupper(substr(bin2hex(random_bytes(4)), 0, 6));
    }

    private function findRoomByCode(string $code): ?WesnothRoom
    {
        return WesnothRoom::query()
            ->with('host:id,name')
            ->where('code', strtoupper(trim($code)))
            ->first();
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function buildDefaultSeats(int $playerCount, User $host): array
    {
        $count = max(2, min(21, $playerCount));
        $seats = [];
        for ($i = 1; $i <= $count; $i++) {
            $sideKey = match ($i) {
                1 => 'player',
                2 => 'enemy',
                default => "side{$i}",
            };
            if ($i === 1) {
                $seats[$sideKey] = [
                    'control' => 'human',
                    'userId' => $host->id,
                    'name' => $host->name,
                ];
            } else {
                $seats[$sideKey] = [
                    'control' => 'ai',
                    'userId' => null,
                ];
            }
        }

        return $seats;
    }

    /**
     * @return array<int, array{id: int, name: string, username: string}>
     */
    private function listWesnothMembers(): array
    {
        return User::query()
            ->where('is_active', true)
            ->orderBy('id')
            ->get()
            ->filter(fn (User $u): bool => $u->canAccessWesnoth())
            ->map(fn (User $u): array => [
                'id' => $u->id,
                'name' => $u->name,
                'username' => $u->username,
            ])
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeRoom(WesnothRoom $room, bool $includeState): array
    {
        $seats = is_array($room->seats_json) ? $room->seats_json : [];
        $data = [
            'id' => $room->id,
            'code' => $room->code,
            'name' => $room->name,
            'host_user_id' => (int) $room->host_user_id,
            'host_name' => $room->host?->name,
            'status' => $room->status,
            'map_id' => $room->map_id,
            'player_count' => max(2, count($seats)),
            'current_side' => $room->current_side,
            'seats_json' => $seats,
            'state_version' => (int) $room->state_version,
            'last_actor_user_id' => $room->last_actor_user_id !== null ? (int) $room->last_actor_user_id : null,
            'created_at' => $room->created_at?->toIso8601String(),
            'updated_at' => $room->updated_at?->toIso8601String(),
        ];

        if ($includeState) {
            $data['state_json'] = $room->state_json;
        }

        return $data;
    }

    private function authorizeWesnothMember(Request $request): User|JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || ! $user->is_active) {
            return response()->json(['message' => '帳號未登入或已停用。'], 401);
        }
        if (! $user->canAccessWesnoth()) {
            return response()->json(['message' => '此帳號未授權使用魔獸六角戰棋連線功能。'], 403);
        }

        return $user;
    }
}
