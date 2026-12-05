# Handoff: rest-api, be-implementer, 02

## 1. Project goal

Run the BE stage of feature `rest-api` (fix iteration 0). Deliver, in `backend/` (plus `smoke/prod-smoke.sh`
and `docker-compose.e2e.yml`), plan tasks T-1 to T-11 exactly as `docs/features/rest-api/architecture.md`
designs them (authoritative), prove every BE row of `correctness-matrix.md` with integration tests, make
`docker compose run --rm backend composer qa` exit 0, and write `docs/features/rest-api/be-changes.md`
(frontmatter `feature: rest-api`, `stage: be`, `status: DONE`; sections Summary, Changed files, Tests,
Static analysis, Task coverage). Do not touch `frontend/`. Do not commit.

Target: `POST /api/sessions` (204 + `__Host-jwt` cookie; 401 `Invalid credentials.`; 400 malformed/missing
field; 415 non-JSON), `DELETE /api/sessions/current` (204 cleared cookie; 401 without session),
`GET /api/users/me` (200 `{email, roles}`); old `/api/login_check`, `/api/me`, `/api/logout` → 404.
OpenAPI 3.1 from swagger-php attributes; dev-only `/api/docs`, `/api/docs/openapi.json`,
`/api/docs/assets/{swagger-ui-bundle.js|swagger-ui.css}`; 404 in every other environment.

## 2. Current implementation state

All `src/` and config changes are written but **nothing has been run yet** (no `composer qa`, no tests).
Test support classes written; `SessionTest` rewritten; the other tests are not written yet.

Discrepancy with handoff 01 (trust the code): `composer.json` has `zircote/swagger-php ^5` (require),
`swagger-api/swagger-ui ^5` and `opis/json-schema ^2.4` (require-dev), not `^5.8/^5.36/^2.6`.

## 3. Completed tasks

- Dependencies (from session 01).
- swagger-php attribute targets checked: `OA\OpenApi` targets classes; `OA\Components(responses: [...])`,
  `OA\Response(ref, response, description, headers, content)`, `OA\Header(header, description, required, schema)`.
- Source (T-1, T-2, T-3, T-5, T-7 code): see Changed files.
- Old `MeController.php` and `LogoutController.php` deleted with
  `docker compose run --rm --no-deps --entrypoint rm backend <files>` (works: backend/ is bind-mounted).
- Config: routes.yaml, services.yaml, security.yaml, deptrac.yaml (Framework collector `^(Symfony|Doctrine|Lexik|OpenApi)\\.*`),
  Dockerfile prod stage `ENV APP_ENV=prod APP_DEBUG=0`.
- `tests/bootstrap.php`: removes `var/cache/tests` (Symfony Filesystem) and sets `APP_CACHE_DIR` in `$_SERVER`/`$_ENV`
  (verified `MicroKernelTrait::getCacheDir()` honours `$_SERVER['APP_CACHE_DIR']`).
- Meta-schema downloaded: `backend/tests/Integration/Shared/OpenApi/oas-3.1-schema.json` (33992 bytes,
  `$id` `https://spec.openapis.org/oas/3.1/schema/2022-10-07`). opis has Draft202012 support.

## 4. Changed files

- `backend/src/Identity/Infrastructure/Security/SessionCookie.php` (new): `NAME = '__Host-jwt'` + `#[OA\SecurityScheme(sessionCookie, apiKey, cookie)]`.
- `backend/src/Identity/Infrastructure/Security/User.php`: docblock → `POST /api/sessions`.
- `backend/src/Identity/Infrastructure/Http/CreateSessionController.php` (new): `#[OA\Post]` (requestBody closed schema; 204 with required Set-Cookie header; 400/401/415 inline `JsonContent(ref: ApiError::class)`; 500 ref `#/components/responses/InternalServerError`); `__invoke(): never` throws `UnsupportedMediaTypeHttpException`.
- `backend/src/Identity/Infrastructure/Http/DeleteCurrentSessionController.php` (new, logic of old LogoutController): `#[OA\Delete]`, security sessionCookie, 204 Set-Cookie, 401 ref Unauthorized, 500 ref.
- `backend/src/Identity/Infrastructure/Http/ShowCurrentUserController.php` (new, logic of old MeController): `#[OA\Get]`, 200 closed schema `{email, roles: string[]}`, 401, 500.
- `backend/src/Identity/Infrastructure/Http/MeController.php`, `LogoutController.php`: deleted.
- `backend/src/Shared/Infrastructure/Http/ApiError.php` (new, final readonly, `toArray()`, `#[OA\Schema('ApiError', closed)]`).
- `backend/src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php`: builds body via `new ApiError(...)->toArray()`.
- `backend/src/Shared/Infrastructure/OpenApi/ApiDefinition.php` (new): `#[OA\OpenApi(3.1.0, info, servers [/], components responses Unauthorized/NotFound/MethodNotAllowed(Allow header)/InternalServerError)]`.
- `backend/src/Shared/Infrastructure/ApiDocs/{OpenApiDocumentFactory,OpenApiDocumentController,SwaggerUiController,SwaggerUiAssetController}.php` (new, dev only).
- `backend/config/routes.yaml`, `backend/config/services.yaml`, `backend/config/packages/security.yaml`, `backend/deptrac.yaml`, `backend/Dockerfile`, `backend/tests/bootstrap.php`.
- `backend/tests/Integration/ApiTestCase.php`: `signIn()` → `POST /api/sessions`; new `assertErrorJson(int $status)` (status, `Content-Type: application/json`, keys exactly `code,message`, code == status, message string).
- `backend/tests/Integration/Support/EnvironmentKernel.php` (new): static `request(env, method, path, cookies = [])` → Response (new Kernel(env, 'dev'===env), Request::create with HTTPS=on, handle, terminate, shutdown); static `routeNames(env)` → list<string>.
  (Deviation from architecture's "returns an HttpKernelBrowser": a static request helper; same real kernel. Mention in be-changes.)
- `backend/tests/Integration/Support/OpenApiSpec.php` (new): `DOCUMENT_ID`, `json()` (cached, from dev kernel), `document(): array`, `violations(mixed $data, list<string> $pointerSegments): ?string`, `metaSchemaViolations(): ?string`; opis Validator(max_errors: 10), default draft 2020-12, registerRaw(doc), registerFile(meta-schema).
- `backend/tests/Integration/Identity/SessionTest.php`: rewritten (see section 8 for the one unfinished line).
- `backend/tests/Integration/Shared/OpenApi/oas-3.1-schema.json` (new).
- `backend/composer.json`, `backend/composer.lock` (session 01).

## 5. Important technical decisions

- All of handoff 01 section 5 still applies (vendor in docker volume; RecordingLogger per request so use
  `$this->client->disableReboot()` for SessionLoggingTest; TestStrategyTest: only `*Test` classes must extend KernelTestCase;
  PHPStan max on tests; phpmd/phpcpd on src only).
- `ApiDocsAbsentTest` "with a session": sign in on the test kernel (DAMA transaction), take the cookie value and
  pass it as `['__Host-jwt' => $token]` to `EnvironmentKernel::request('prod', ...)`: the JWT user provider is
  database-less, same keys (bootstrap env), so the prod kernel accepts it without seeing the uncommitted user.
- Expired token for CurrentUserTest: `static::getContainer()->get(Lexik\...\Encoder\JWTEncoderInterface::class)` →
  `encode(['email' => ..., 'exp' => time() - 60])`; tampered: flip a char of the signature part.
- Possibly risky in tests: dev kernel with debug=true may register an error handler (PHPUnit failOnRisky);
  the prod/dev default logger may write to stderr. Check on first run; if a debug-handler risk appears, consider debug=false.
- `empty email` case in SessionTest expects 400 — unverified; if the authenticator gives 401, change the
  expectation and the 400 description in CreateSessionController (spec must follow observed behaviour).

## 6. Known bugs

- `SessionTest::signingOutWithAnInvalidTokenIs401` currently calls `$this->useSessionToken('not.a.token')`, but
  `useSessionToken()` does not exist yet in ApiTestCase (the edit was interrupted). Nothing else known; nothing run.

## 7. Next tasks (in order)

1. In `ApiTestCase`: add `use Symfony\Component\BrowserKit\Cookie as BrowserCookie;` and method
   `protected function useSessionToken(string $token): void { $this->client->getCookieJar()->set(new BrowserCookie(self::JWT_COOKIE, $token, path: '/', secure: true, httponly: true, samesite: 'strict')); }`
   (check the BrowserKit Cookie constructor parameter names in vendor).
2. Update `tests/Integration/Shared/ApiErrorsTest.php`: 405 case → `DELETE /api/users/me`, `Allow: GET`; otherwise unchanged.
3. Write tests: `Identity/CurrentUserTest` (exact keys, two users each own, no cookie/tampered/expired → 401),
   `Identity/RemovedEndpointsTest` (POST /api/login_check with valid creds, GET /api/me, POST /api/logout; with and without session → 404 error JSON, no Set-Cookie; session still works after POST /api/logout),
   `Identity/SessionLoggingTest` (disableReboot; sign-in ok, wrong password, malformed body, users/me, sign-out, /api/test/failure; no record ≥ warning contains password, token, cookie value or email),
   `Shared/AccessControlTest` (sweep test-env router routes × methods without cookie: only api_sessions_create anonymous, others 401; `EnvironmentKernel::request('dev','GET','/api/docsx')` not 200),
   `Shared/OpenApi/OpenApiDocumentTest` (openapi 3.1.x, `metaSchemaViolations()` null, 3 operations with statuses, request body required fields, closed schemas, security scheme apiKey/cookie/__Host-jwt, no bearer, security only on GET users/me & DELETE sessions/current, no /api/test/failure or /api/docs path, components ApiError/NotFound/MethodNotAllowed present),
   `Shared/OpenApi/OpenApiContractTest` (two-way route set: test router routes under /api minus ['test_failure'] → path+method pairs == spec pairs; provoke every documented status except 500, validate status/content-type/headers/body; request body valid against requestBody schema; real 404/405/500 bodies against `components/schemas/ApiError`),
   `Shared/OpenApi/ApiDocsDevTest` (dev: spec 200 JSON identical to `OpenApiSpec::json()`; /api/docs 200 text/html referencing only /api paths; both assets 200 with content types; POST/PUT/DELETE on docs paths not 2xx; no http(s):// origin in page),
   `Shared/OpenApi/ApiDocsAbsentTest` (prod: `routeNames('prod')` has no api_docs_*; docs/spec/asset paths → 404 error JSON with and without session).
4. `smoke/prod-smoke.sh` (read it first): new endpoints, no-Domain check, 404 for `/api/docs`, `/api/docs/openapi.json`,
   `/api/docs/assets/swagger-ui-bundle.js` before sign-in and with the session; `docker-compose.e2e.yml` healthcheck `/api/me` → `/api/users/me`.
5. `docker compose run --rm backend composer cs:fix`, then `docker compose run --rm backend composer qa` until it exits 0;
   also `composer validate` and `composer check-platform-reqs`.
6. Grep `backend/ smoke/ docker-compose.e2e.yml` for `login_check|api_me|api_logout|/api/me|/api/logout` (only RemovedEndpointsTest may keep them).
7. Write `docs/features/rest-api/be-changes.md` (dependency reasons, docs URL `https://localhost:5173/api/docs` via the Vite proxy,
   deptrac tightening ADR-9, EnvironmentKernel deviation, files outside backend, each tool's result, task coverage T-1..T-11).

## 8. Exact place where work was interrupted

Just after writing `SessionTest.php` with `$this->useSessionToken('not.a.token')`. The three edits to add
`useSessionToken()` and the `BrowserCookie` import to `ApiTestCase.php` were NOT applied. Start with Next task 1.
