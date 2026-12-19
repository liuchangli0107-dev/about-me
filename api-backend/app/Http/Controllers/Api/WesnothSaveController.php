<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\WesnothSave;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class WesnothSaveController extends Controller
{
    /** @var list<string> */
    private const ALLOWED_SLOTS = ['autosave', 'slot-1', 'slot-2', 'slot-3'];

    public function index(Request $request): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        $records = WesnothSave::query()
            ->where('user_id', $guard->id)
            ->get()
            ->keyBy('slot_key');

        $saves = [];
        foreach (self::ALLOWED_SLOTS as $slotKey) {
            $record = $records->get($slotKey);
            if (! $record) {
                $saves[$slotKey] = null;
                continue;
            }
            $decoded = json_decode($record->payload_json, false);
            $saves[$slotKey] = is_object($decoded) ? $decoded : null;
        }

        return response()->json([
            'saves' => $saves,
        ]);
    }

    public function upsert(Request $request, string $slot): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        if (! in_array($slot, self::ALLOWED_SLOTS, true)) {
            return response()->json(['message' => '無效的存檔欄位。'], 422);
        }

        $validated = $request->validate([
            'payload' => ['required', 'array'],
            'payload.version' => ['required', 'integer', 'min:1'],
            'payload.label' => ['required', 'string', 'max:160'],
            'payload.savedAt' => ['required', 'string'],
            'payload.summary' => ['required', 'array'],
            'payload.summary.turn' => ['required', 'integer', 'min:1'],
            'payload.summary.modeLabel' => ['nullable', 'string', 'max:120'],
            'payload.state' => ['required', 'array'],
        ]);

        $payload = $validated['payload'];

        // 以 stdClass 解析原始 JSON，保留空物件 {} 不會被 PHP array 轉成 []
        $rawBody = json_decode($request->getContent(), false);
        $rawPayload = (is_object($rawBody) && isset($rawBody->payload) && is_object($rawBody->payload))
            ? $rawBody->payload
            : $payload;

        $encoded = json_encode($rawPayload, JSON_UNESCAPED_UNICODE);
        if (! is_string($encoded)) {
            return response()->json(['message' => '存檔內容序列化失敗。'], 422);
        }

        try {
            $savedAt = Carbon::parse($payload['savedAt']);
        } catch (\Throwable) {
            $savedAt = now();
        }

        WesnothSave::query()->updateOrCreate(
            [
                'user_id' => $guard->id,
                'slot_key' => $slot,
            ],
            [
                'label' => mb_substr((string) $payload['label'], 0, 160),
                'turn' => (int) ($payload['summary']['turn'] ?? 1),
                'mode_label' => mb_substr((string) ($payload['summary']['modeLabel'] ?? ''), 0, 120),
                'payload_json' => $encoded,
                'saved_at' => $savedAt,
            ]
        );

        return response()->json([
            'slot' => $slot,
            'payload' => $rawPayload,
        ]);
    }

    public function destroy(Request $request, string $slot): JsonResponse
    {
        $guard = $this->authorizeWesnothMember($request);
        if ($guard instanceof JsonResponse) {
            return $guard;
        }

        if (! in_array($slot, self::ALLOWED_SLOTS, true)) {
            return response()->json(['message' => '無效的存檔欄位。'], 422);
        }

        WesnothSave::query()
            ->where('user_id', $guard->id)
            ->where('slot_key', $slot)
            ->delete();

        return response()->json([
            'status' => 'deleted',
            'slot' => $slot,
        ]);
    }

    private function authorizeWesnothMember(Request $request): User|JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || ! $user->is_active) {
            return response()->json(['message' => '帳號未登入或已停用。'], 401);
        }
        if (! $user->canAccessWesnoth()) {
            return response()->json(['message' => '此帳號未授權使用魔獸六角戰棋雲端存檔。'], 403);
        }

        return $user;
    }
}
