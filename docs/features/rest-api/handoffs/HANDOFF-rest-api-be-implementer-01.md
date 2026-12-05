# Handoff: rest-api, be-implementer, 01

## 1. Project goal

Run the BE stage of feature `rest-api` (fix iteration 0). Deliver, in `backend/` (plus `smoke/prod-smoke.sh`
and `docker-compose.e2e.yml`), plan tasks T-1 to T-11 exactly as `docs/features/rest-api/architecture.md`
designs them, prove every BE row of `correctness-matrix.md` with integration tests, make
`docker compose run --rm backend composer qa` exit 0, and write `docs/features/rest-api/be-changes.md`
(frontmatter `feature: rest-api`, `stage: be`, `status: DONE`; sections Summary, Changed files, Tests,
Static analysis, Task coverage). Do not touch `frontend/`. Do not commit.

Summary of the target (read architecture.md for details, it is authoritative):

- `POST /api/sessions` (route `api_sessions_create`, POST only) → 204 + `__Host-jwt` cookie (json_login + Lexik
  handlers); 401 `Invalid credentials.`; 400 malformed/missing field; 415 non-JSON (thrown by
  `CreateSessionController`).
- `DELETE /api/sessions/current` (route `api_sessions_delete_current`) → 204 + cleared cookie; 401 without session.
- `GET /api/users/me` (route `api_users_show_current`) → 200 `{email, roles}`.
- Old `/api/login_check`, `/api/me`, `/api/logout` removed (404).
- OpenAPI 3.1 from swagger-php attributes; dev-only `/api/docs`, `/api/docs/openapi.json`,
  `/api/docs/assets/{swagger-ui-bundle.js|swagger-ui.css}`; 404 elsewhere.

## 2. Current implementation state

Only dependencies are installed. No source, config or test file has been changed yet.

## 3. Completed tasks

- Dependency part of T-5/T-7/T-6: installed via composer (composer.json + composer.lock updated):
  - `zircote/swagger-php` 5.8.3 in `require` (`composer require "zircote/swagger-php:^5"`). Its deps
    (nikic/php-parser, phpstan/phpdoc-parser, symfony/finder, symfony/yaml, psr/log) were already present.
  - `swagger-api/swagger-ui` v5.36.0 and `opis/json-schema` 2.6.3 (+ opis/string, opis/uri) in `require-dev`.
- Verified: `vendor/swagger-api/swagger-ui/dist/` contains `swagger-ui-bundle.js` and `swagger-ui.css`.
  swagger-php API: `(new OpenApi\Generator())->setVersion('3.1.0')->generate([string $dir])` returns
  `?OpenApi\Annotations\OpenApi`, then `->toJson()`.

No T-x is complete yet.

## 4. Changed files

- `backend/composer.json`: added `zircote/swagger-php ^5.8` (require), `swagger-api/swagger-ui ^5.36`,
  `opis/json-schema ^2.6` (require-dev).
- `backend/composer.lock`: synced by composer.

## 5. Important technical decisions (already read from the code and artifacts)

Existing code facts:
- `vendor/` lives in a docker volume, not on the host: inspect it with
  `docker compose run --rm --no-deps --entrypoint sh backend -c "..."`.
- Existing files to change/move: `src/Identity/Infrastructure/Http/MeController.php` (→ `ShowCurrentUserController`),
  `LogoutController.php` (→ `DeleteCurrentSessionController`, keeps `#[Autowire(param: 'app.jwt_cookie')]`
  and `clearCookie(..., path '/', secure, httpOnly, SameSite strict)`), `src/Identity/Infrastructure/Security/User.php`
  (docblock names `/api/login_check` → change to `POST /api/sessions`),
  `src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php` (build body via new `ApiError`),
  `config/routes.yaml`, `config/services.yaml`, `config/packages/security.yaml`,
  `tests/Integration/ApiTestCase.php` (`signIn()` posts to `/api/login_check` → `/api/sessions`),
  `tests/Integration/Identity/SessionTest.php`, `tests/Integration/Shared/ApiErrorsTest.php`
  (405 case must use `DELETE /api/users/me`, `Allow: GET`), `tests/bootstrap.php`, `backend/Dockerfile`,
  `backend/deptrac.yaml`, `smoke/prod-smoke.sh`, `docker-compose.e2e.yml` line 59
  (healthcheck `http://localhost:8000/api/me` → `/api/users/me`).
- `ApiTestCase` creates the client with `HTTPS=on`; `RecordingLogger` is the `logger` service in test
  (`records(string $level)`); the KernelBrowser reboots the kernel between requests, so a new
  RecordingLogger per request; use `$this->client->disableReboot()` in SessionLoggingTest to accumulate records.
- `tests/Architecture/TestStrategyTest`: every class ending in `Test` under Integration must extend
  KernelTestCase; Support classes (`EnvironmentKernel`, `OpenApiSpec`) must not end in `Test`.
- PHPStan level max runs on `tests/` too (checkImplicitMixed): navigate the decoded spec as arrays with
  `assertIsArray`, decode a second copy as objects for opis.
- phpmd/phpcpd run on `src/` only.

Design decisions to implement (from architecture.md, plus implementation choices):
- `SessionCookie` (`src/Identity/Infrastructure/Security/SessionCookie.php`): `final class`, `public const string NAME = '__Host-jwt'`,
  class attribute `#[OA\SecurityScheme(securityScheme: 'sessionCookie', type: 'apiKey', in: 'cookie', name: self::NAME)]`.
  `services.yaml`: `app.jwt_cookie: !php/const App\Identity\Infrastructure\Security\SessionCookie::NAME`,
  `app.api_docs_access: IS_AUTHENTICATED_FULLY`; exclude `../src/Shared/Infrastructure/ApiDocs/` from `App\`;
  `when@dev`: parameter `app.api_docs_access: PUBLIC_ACCESS` and services `App\Shared\Infrastructure\ApiDocs\`
  resource (with `_defaults` autowire/autoconfigure).
- `ApiError` (`src/Shared/Infrastructure/Http/ApiError.php`, final readonly, `int $code`, `string $message`,
  `toArray()`), `#[OA\Schema(schema: 'ApiError', required: ['code','message'], additionalProperties: false, properties: [...])]`.
- `ApiDefinition` (`src/Shared/Infrastructure/OpenApi/ApiDefinition.php`): `#[OA\OpenApi(openapi: '3.1.0', info, servers: [new OA\Server(url: '/')], components: new OA\Components(responses: [Unauthorized 401, NotFound 404, MethodNotAllowed 405 with `Allow` header, InternalServerError 500], all JsonContent ref ApiError))]`.
  Check first that `OpenApi\Attributes\OpenApi` targets classes (`grep -n 'Attribute(' vendor/zircote/swagger-php/src/Attributes/*.php`);
  if not, put `OA\Info` + `OA\Components`-style attributes on the class instead.
- Controllers carry `#[AsController]` and `#[OA\Post|Delete|Get(path: ..., responses: [...])]`; secured ops use
  `security: [['sessionCookie' => []]]`; each op documents 500 by `ref: '#/components/responses/InternalServerError'`,
  401 by ref `Unauthorized` (sign-in 401 inline with ApiError). 204 responses document a required `Set-Cookie` header.
  Sign-in requestBody: JsonContent `required: [email,password]`, `additionalProperties: false`, email string minLength 1,
  password string minLength 1 format password. users/me 200: `required: [email, roles]`, `additionalProperties: false`,
  roles array of strings. Verify the generated JSON (ref by class name `ApiError::class` may or may not resolve;
  fall back to `'#/components/schemas/ApiError'`).
- `CreateSessionController::__invoke(): never` throws `UnsupportedMediaTypeHttpException`.
- security.yaml: login firewall `pattern: ^/api/sessions$`, `check_path: api_sessions_create`; access_control:
  `{ path: ^/api/sessions$, methods: [POST], roles: PUBLIC_ACCESS }`,
  `{ path: '^/api/docs(?:/openapi\.json|/assets/swagger-ui(?:-bundle\.js|\.css))?$', methods: [GET], roles: '%app.api_docs_access%' }`,
  `{ path: ^/api, roles: IS_AUTHENTICATED_FULLY }`.
- routes.yaml: three new routes; `when@dev`: `api_docs_ui` GET `/api/docs`, `api_docs_spec` GET `/api/docs/openapi.json`,
  `api_docs_asset` GET `/api/docs/assets/{file}` with requirement `swagger-ui-bundle\.js|swagger-ui\.css`;
  keep `when@test: test_failure`.
- ApiDocs (dev only, `src/Shared/Infrastructure/ApiDocs/`): `OpenApiDocumentFactory` (`#[Autowire('%kernel.project_dir%/src')]`,
  Generator version 3.1.0, throw RuntimeException if null), `OpenApiDocumentController` (`JsonResponse::fromJsonString`),
  `SwaggerUiController` (HTML class constant; loads `/api/docs/assets/swagger-ui.css`, `/api/docs/assets/swagger-ui-bundle.js`,
  `SwaggerUIBundle({url: '/api/docs/openapi.json', dom_id: '#swagger-ui', validatorUrl: null})`, `<link rel="icon" href="data:,">`,
  no http(s) origin), `SwaggerUiAssetController` (map file → content type, `BinaryFileResponse` from
  `%kernel.project_dir%/vendor/swagger-api/swagger-ui/dist/`, 404 for unknown).
- deptrac.yaml Framework collector → `^(Symfony|Doctrine|Lexik|OpenApi)\\.*` (ADR-9, a tightening; state it in be-changes.md).
- Dockerfile prod stage: `ENV APP_ENV=prod APP_DEBUG=0`.
- tests/bootstrap.php: `$_SERVER['APP_CACHE_DIR'] = $_ENV[...] = dirname(__DIR__).'/var/cache/tests'`, and remove that
  directory at the start (Symfony Filesystem) so the `prod` kernel (debug false) never runs a stale container.
- `EnvironmentKernel` (tests/Integration/Support): `new Kernel($env, 'dev' === $env)` + `HttpKernelBrowser` with
  `HTTPS=on`; shut the kernel down after use.
- `OpenApiSpec` (tests/Integration/Support): fetch `/api/docs/openapi.json` once from a dev kernel (static cache), register
  the object-decoded document in opis `Validator::resolver()->registerRaw($doc, 'https://aispense.test/openapi.json')`,
  validate data against `'<id>#/paths/~1api~1users~1me/get/responses/200/content/application~1json/schema'`.
- OAS 3.1 meta-schema: download once into `backend/tests/Integration/Shared/OpenApi/oas-3.1-schema.json` from
  `https://spec.openapis.org/oas/3.1/schema/2022-10-07` (e.g. `docker compose run --rm --no-deps --entrypoint sh backend -c "wget -qO tests/Integration/Shared/OpenApi/oas-3.1-schema.json https://spec.openapis.org/oas/3.1/schema/2022-10-07"`).
- Expired token for CurrentUserTest: encode with the container's `Lexik\Bundle\JWTAuthenticationBundle\Encoder\JWTEncoderInterface`
  (payload `email`, `exp` in the past) and set it as `__Host-jwt` in the cookie jar (BrowserKit Cookie, path `/`, secure).
  Tampered: flip a character of the signed-in cookie's signature.

## 6. Known bugs

None yet (nothing implemented). Unverified assumptions to check by test: empty-string email/password may answer
400 or 401 (document what is observed); Lexik 401 includes `WWW-Authenticate: Bearer` (not documented, accepted).

## 7. Next tasks (in order)

1. Inspect swagger-php attribute targets (command in section 8).
2. Write src: `SessionCookie`, `ApiError`, `ApiDefinition`, three Identity controllers (delete `MeController.php`
   and `LogoutController.php` by overwriting is not possible: deleting files is not allowed by the shell; instead
   check whether `git mv` is permitted; if not, write the new files and leave a note — try `docker compose run --rm --no-deps --entrypoint rm backend src/Identity/Infrastructure/Http/MeController.php src/Identity/Infrastructure/Http/LogoutController.php`),
   ApiDocs classes, update `ApiExceptionSubscriber` and `User` docblock.
3. Config: routes.yaml, services.yaml, security.yaml; deptrac.yaml; Dockerfile.
4. Tests: update ApiTestCase/SessionTest/ApiErrorsTest/bootstrap; add CurrentUserTest, RemovedEndpointsTest,
   SessionLoggingTest, AccessControlTest, OpenApi/{OpenApiDocument,OpenApiContract,ApiDocsDev,ApiDocsAbsent}Test,
   Support/{EnvironmentKernel,OpenApiSpec}, meta-schema JSON.
5. `smoke/prod-smoke.sh`: new endpoints, `Domain` absent check, 404 for `/api/docs`, `/api/docs/openapi.json`,
   `/api/docs/assets/swagger-ui-bundle.js` before sign-in and with the session; `docker-compose.e2e.yml` healthcheck path.
6. `docker compose run --rm backend composer cs:fix`, then `composer qa` until 0 errors; also
   `composer validate` and `composer check-platform-reqs`.
7. Grep `backend/ smoke/ docker-compose.e2e.yml` for `login_check|api_me|api_logout|/api/me|/api/logout` (only removal tests may keep them).
8. Write `docs/features/rest-api/be-changes.md` (record each dependency and its reason, docs URL
   `https://localhost:5173/api/docs` via the Vite proxy, deptrac tightening, files outside backend, tool results).

## 8. Exact place where work was interrupted

Right after installing dependencies, before writing any code. The next command to run was:
`docker compose run --rm --no-deps --entrypoint sh backend -c "ls vendor/zircote/swagger-php/src/Attributes; grep -n 'Attribute(' vendor/zircote/swagger-php/src/Attributes/OpenApi.php vendor/zircote/swagger-php/src/Attributes/SecurityScheme.php vendor/zircote/swagger-php/src/Attributes/Schema.php"`
to confirm the attribute targets, then step 2 of Next tasks.
