<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WesnothRoom extends Model
{
    protected $table = 'wesnoth_rooms';

    protected $fillable = [
        'code',
        'name',
        'host_user_id',
        'status',
        'map_id',
        'current_side',
        'seats_json',
        'state_version',
        'state_json',
        'last_actor_user_id',
    ];

    protected function casts(): array
    {
        return [
            'seats_json' => 'array',
            'state_version' => 'integer',
            'host_user_id' => 'integer',
            'last_actor_user_id' => 'integer',
        ];
    }

    public function host(): BelongsTo
    {
        return $this->belongsTo(User::class, 'host_user_id');
    }

    public function lastActor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'last_actor_user_id');
    }
}
