# syntax=docker/dockerfile:1

# ---- dev: CLI image, runs the Symfony built-in server with hot reload ----
FROM php:8.5-cli-alpine AS dev

RUN apk add --no-cache git unzip libzip-dev \
    && docker-php-ext-install pdo_mysql

# Document uploads: one file of at most 10 MB per request (the body may carry a little more).
COPY docker/php/zz-uploads.ini "$PHP_INI_DIR/conf.d/zz-uploads.ini"

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app

# Every command (the server, `docker compose run backend composer qa`, …) first installs
# dependencies into the bind-mounted vendor/ volume and generates the dev JWT key pair in
# config/jwt/ (gitignored); both are no-ops once done. The server also applies migrations,
# so the database always matches the code.
ENTRYPOINT ["sh", "-c", "composer install --no-interaction --no-progress --quiet && php bin/console lexik:jwt:generate-keypair --skip-if-exists --quiet && exec \"$@\"", "--"]
EXPOSE 8000
CMD ["sh", "-c", "php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration && exec php -S 0.0.0.0:8000 -t public public/index.php"]

# ---- prod: FPM image, served by the frontend nginx (fastcgi) ----
FROM php:8.5-fpm-alpine AS prod

# OPcache is built into PHP 8.5; only pdo_mysql needs installing.
RUN apk add --no-cache libzip-dev \
    && docker-php-ext-install pdo_mysql \
    && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && echo "expose_php = Off" > "$PHP_INI_DIR/conf.d/zz-security.ini"

COPY docker/php/zz-uploads.ini "$PHP_INI_DIR/conf.d/zz-uploads.ini"

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app

# Production unless overridden: the API docs and other dev-only parts exist only in dev.
ENV APP_ENV=prod APP_DEBUG=0

COPY composer.json composer.lock* ./
RUN composer install --no-dev --optimize-autoloader --no-interaction --no-progress

COPY . .
# var/documents is where the shared documents folder is mounted; PHP-FPM writes there as www-data.
RUN mkdir -p var/documents && chown -R www-data:www-data var

EXPOSE 9000
