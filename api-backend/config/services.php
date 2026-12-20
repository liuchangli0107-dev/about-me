<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'dns_monitor' => [
        'view_token' => env('MONITOR_VIEW_TOKEN'),
    ],

    'dns_monitor_local' => [
        'dir' => env('DNS_MONITOR_DIR', ''),
        'db_path' => env('DNS_MONITOR_DB_PATH', ''),
        'enforcer_script' => env('DNS_MONITOR_ENFORCER_SCRIPT', ''),
        'block_file' => env('DNS_MONITOR_BLOCK_FILE', ''),
        'corefile_path' => env('DNS_MONITOR_COREFILE_PATH', ''),
        'python_bin' => env('DNS_MONITOR_PYTHON_BIN', '/usr/bin/python3'),
    ],

    'admin' => [
        'username' => env('ADMIN_USERNAME', 'admin'),
        'name' => env('ADMIN_NAME', '系統管理員'),
        'email' => env('ADMIN_EMAIL', 'admin@example.com'),
        'password' => env('ADMIN_PASSWORD'),
    ],

];
