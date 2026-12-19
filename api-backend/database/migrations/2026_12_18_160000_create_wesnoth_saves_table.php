<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wesnoth_saves', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('slot_key', 20);
            $table->string('label', 160);
            $table->unsignedInteger('turn')->default(1);
            $table->string('mode_label', 120)->default('');
            $table->longText('payload_json');
            $table->timestamp('saved_at');
            $table->timestamps();

            $table->unique(['user_id', 'slot_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wesnoth_saves');
    }
};
