<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('dns_quota_devices', function (Blueprint $table) {
            $table->id();
            $table->string('device_name', 120)->unique();
            $table->boolean('global_enabled')->default(true);
            $table->unsignedInteger('default_gap_threshold')->default(10);
            $table->boolean('telegram_notify_enabled')->default(true);
            $table->unsignedBigInteger('revision')->default(1);
            $table->timestamp('last_sync_at')->nullable();
            $table->unsignedInteger('block_file_count')->default(0);
            $table->text('block_file_domains_json')->nullable();
            $table->boolean('corefile_mounted')->default(true);
            $table->timestamps();
        });

        Schema::create('dns_quota_groups', function (Blueprint $table) {
            $table->id();
            $table->string('device_name', 120)->index();
            $table->string('group_name', 60);
            $table->boolean('enabled')->default(true);
            $table->unsignedInteger('weekday_limit')->default(60);
            $table->unsignedInteger('weekend_limit')->default(120);
            $table->unsignedInteger('gap_threshold')->default(10);
            $table->text('domains_json');
            $table->string('force_mode', 20)->default('auto');
            $table->string('force_mode_date', 10)->nullable();
            $table->integer('sort_order')->default(0);
            $table->float('used_minutes')->default(0);
            $table->string('used_date', 10)->nullable();
            $table->boolean('is_blocked')->default(false);
            $table->timestamps();

            $table->unique(['device_name', 'group_name']);
        });

        Schema::create('dns_quota_extensions', function (Blueprint $table) {
            $table->id();
            $table->string('device_name', 120);
            $table->string('date_str', 10);
            $table->string('group_name', 60);
            $table->integer('extra_minutes');
            $table->string('source', 20)->default('remote');
            $table->timestamp('created_at')->useCurrent();

            $table->index(['device_name', 'date_str', 'group_name']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('dns_quota_extensions');
        Schema::dropIfExists('dns_quota_groups');
        Schema::dropIfExists('dns_quota_devices');
    }
};
