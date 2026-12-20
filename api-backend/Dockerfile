FROM php:8.3-fpm

# 1. 補上 SQLite 依賴，並安裝 pdo_sqlite (對齊 8.3 環境)
RUN apt-get update && apt-get install -y --no-install-recommends \
    git unzip libzip-dev nginx sqlite3 libsqlite3-dev \
    && docker-php-ext-install pdo pdo_sqlite pdo_mysql zip \
    && rm -rf /var/lib/apt/lists/*

RUN echo "expose_php = Off" > /usr/local/etc/php/conf.d/disable-expose-php.ini

WORKDIR /var/www
COPY . .

# 2. 安裝 Composer 套件（先於權限設定，避免 bootstrap/cache 產物屬 root）
COPY --from=composer:latest /usr/bin/composer /usr/bin/composer
RUN composer install --ignore-platform-reqs --no-dev --no-interaction --prefer-dist --optimize-autoloader

# 3. 確保容器內目錄與檔案可由 www-data 讀取（避免主機 0700 目錄權限導致 PHP-FPM 404 File not found），並設定寫入權限
RUN chmod -R a+rX /var/www \
    && rm -rf /var/www/database/database.sqlite \
    && mkdir -p /var/www/database \
        /var/www/storage/framework/sessions \
        /var/www/storage/framework/views \
        /var/www/storage/framework/cache/data \
        /var/www/storage/logs \
        /var/www/bootstrap/cache \
    && touch /var/www/database/database.sqlite \
    && chown -R www-data:www-data /var/www/database /var/www/storage /var/www/bootstrap/cache \
    && chmod -R 775 /var/www/database /var/www/storage /var/www/bootstrap/cache \
    && if [ -f /var/www/storage/app/keys/private.pem ]; then chmod 600 /var/www/storage/app/keys/private.pem; fi

# 4. 複製 Nginx 設定並移除衝突預設檔，建置期先做語法檢查
RUN rm -f /etc/nginx/conf.d/default.conf /etc/nginx/sites-enabled/default
COPY nginx.conf /etc/nginx/sites-enabled/default
RUN nginx -t

EXPOSE 8080

# 5. 容器啟動時自動套用待執行 SQLite 遷移，並啟動 PHP-FPM 與 Nginx
CMD ["sh", "-c", "php artisan migrate --force && php-fpm -D && nginx -g 'daemon off;'"]
