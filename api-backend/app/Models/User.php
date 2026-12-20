<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'username',
        'name',
        'email',
        'password',
        'role',
        'is_active',
        'can_access_dns',
        'can_access_quota',
        'can_access_wesnoth',
        'last_login_at',
    ];

    /**
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
            'can_access_dns' => 'boolean',
            'can_access_quota' => 'boolean',
            'can_access_wesnoth' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    public function canAccessDns(): bool
    {
        return $this->is_active && ($this->isAdmin() || $this->can_access_dns);
    }

    public function canAccessQuota(): bool
    {
        return $this->is_active && ($this->isAdmin() || $this->can_access_quota);
    }

    public function canAccessWesnoth(): bool
    {
        return $this->is_active && ($this->isAdmin() || $this->can_access_wesnoth);
    }

    /**
     * @return array<string, mixed>
     */
    public function toAuthPayload(): array
    {
        return [
            'id' => $this->id,
            'username' => $this->username,
            'name' => $this->name,
            'email' => $this->email,
            'role' => $this->role,
            'is_active' => (bool) $this->is_active,
            'can_access_dns' => (bool) ($this->isAdmin() ? true : $this->can_access_dns),
            'can_access_quota' => (bool) ($this->isAdmin() ? true : $this->can_access_quota),
            'can_access_wesnoth' => (bool) ($this->isAdmin() ? true : $this->can_access_wesnoth),
            'last_login_at' => $this->last_login_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
