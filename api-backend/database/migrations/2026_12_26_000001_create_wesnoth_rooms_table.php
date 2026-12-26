<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wesnoth_rooms', function (Blueprint $table) {
            $table->id();
            $table->string('code', 8)->unique();
            $table->string('name', 80);
            $table->foreignId('host_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('status', 20)->default('waiting')->index();
            $table->string('map_id', 64);
            $table->string('current_side', 16)->nullable();
            $table->json('seats_json');
            $table->unsignedInteger('state_version')->default(0);
            $table->longText('state_json')->nullable();
            $table->unsignedBigInteger('last_actor_user_id')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wesnoth_rooms');
    }
};
