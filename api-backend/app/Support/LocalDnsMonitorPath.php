<?php

namespace App\Support;

final class LocalDnsMonitorPath
{
    private static function resolveHomeDirectory(): string
    {
        $envHome = getenv('HOME') ?: ($_SERVER['HOME'] ?? ($_ENV['HOME'] ?? ''));
        if (is_string($envHome) && trim($envHome) !== '') {
            return rtrim(trim($envHome), '/');
        }

        if (function_exists('posix_geteuid') && function_exists('posix_getpwuid')) {
            $pw = @posix_getpwuid(posix_geteuid());
            if (is_array($pw) && !empty($pw['dir']) && is_string($pw['dir'])) {
                return rtrim($pw['dir'], '/');
            }
        }

        // 備援：about-me/api-backend 的上兩層目錄通常即為使用者家目錄（或同層父目錄）
        $parent = dirname(base_path(), 2);
        return $parent !== '' ? rtrim($parent, '/') : '';
    }

    public static function expandHome(string $path): string
    {
        $path = trim($path);
        if ($path === '') {
            return '';
        }
        if ($path === '~' || str_starts_with($path, '~/')) {
            $home = self::resolveHomeDirectory();
            if ($home !== '') {
                return $home . substr($path, 1);
            }
        }
        return $path;
    }

    public static function resolveDir(): string
    {
        $configuredDir = self::expandHome((string) config('services.dns_monitor_local.dir', ''));
        if ($configuredDir !== '') {
            return rtrim($configuredDir, '/');
        }

        // 測試環境不自動回退到本機真實目錄，避免誤動真實資料庫
        if (app()->runningUnitTests()) {
            return '';
        }

        $candidates = array_filter([
            self::expandHome('~/dns-monitor'),
            dirname(base_path(), 2) . '/dns-monitor',
        ]);

        foreach ($candidates as $dir) {
            if (is_dir($dir)) {
                return rtrim($dir, '/');
            }
        }

        return '';
    }

    public static function resolveFile(string $configKey, string $defaultFilename): string
    {
        $explicit = self::expandHome((string) config("services.dns_monitor_local.{$configKey}", ''));
        if ($explicit !== '') {
            return $explicit;
        }

        $dir = self::resolveDir();
        return $dir !== '' ? $dir . '/' . $defaultFilename : '';
    }

    public static function resolveDbPath(): string
    {
        $explicit = self::expandHome((string) config('services.dns_monitor_local.db_path', ''));
        if ($explicit !== '') {
            return $explicit;
        }
        $connPath = self::expandHome((string) config('database.connections.dns_monitor.database', ''));
        if ($connPath !== '') {
            return $connPath;
        }
        $dir = self::resolveDir();
        return $dir !== '' ? $dir . '/dns_monitor.db' : '';
    }
}
