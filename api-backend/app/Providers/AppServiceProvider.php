<?php

namespace App\Providers;

use Google\Cloud\Firestore\FirestoreClient;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    public const TOKEN_IDLE_TIMEOUT_MINUTES = 60;

    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->singleton(FirestoreClient::class, function ($app) {
            return new FirestoreClient([
                'projectId' => 'about-me-90967468',
            ]);
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // 會員登入超過 1 小時無操作（滑動閒置逾時）自動失效並撤銷 Token
        Sanctum::authenticateAccessTokensUsing(
            static function (PersonalAccessToken $accessToken, bool $isValid): bool {
                if (! $isValid) {
                    return false;
                }

                $lastActivity = $accessToken->last_used_at ?? $accessToken->created_at;
                if ($lastActivity && $lastActivity->lt(now()->subMinutes(self::TOKEN_IDLE_TIMEOUT_MINUTES))) {
                    $accessToken->delete();
                    return false;
                }

                return true;
            }
        );
    }
}
