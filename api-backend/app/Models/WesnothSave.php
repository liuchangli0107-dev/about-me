<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WesnothSave extends Model
{
    /**
     * @var list<string>
     */
    protected $fillable = [
        'user_id',
        'slot_key',
        'label',
        'turn',
        'mode_label',
        'payload_json',
        'saved_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'turn' => 'integer',
            'saved_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
