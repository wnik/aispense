# Handoff: rest-api, be-implementer, 04

## 1. Project goal

Run the BE stage of feature `rest-api` (fix iteration 0). Deliver, in `backend/` (plus `smoke/prod-smoke.sh`
and `docker-compose.e2e.yml`), plan tasks T-1 to T-11 exactly as `docs/features/rest-api/architecture.md`
designs them, prove every BE row of `correctness-matrix.md` with integration tests, make
`docker compose run --rm backend composer qa` exit 0, and write `docs/features/rest-api/be-changes.md`
(frontmatter `feature: rest-api`, `stage: be`, `status: DONE`; sections `## Summary`, `## Changed files`,
`## Tests`, `## Static analysis`, `## Task coverage`). Do not touch `frontend/`. Do not commit.

Target: `POST /api/sessions` (204 + `__Host-jwt` cookie; 401 `Invalid credentials.`; 400 malformed/missing/non-string
field; 415 non-JSON), `DELETE /api/sessions/current` (204 cleared cookie; 401 without session),
`GET /api/users/me` (200 `{email, roles}`); old `/api/login_check`, `/api/me`, `/api/logout` → 404.
OpenAPI 3.1 from swagger-php attributes; dev-only `/api/docs`, `/api/docs/openapi.json`,
`/api/docs/assets/{swagger-ui-bundle.js|swagger-ui.css}`; 404 in every other environment.

## 2. Current implementation state

**All code, tests, smoke script and healthcheck are done and verified green.** The only thing left is writing
`docs/features/rest-api/be-changes.md`. Do not change code (unless a re-run shows a failure).

Verified results from this session (paste into be-changes.md):

- `docker compose run --rm backend composer test` → `OK (84 tests, 876 assertions)` (before the PHPStan fixes),
  then within `composer qa` → `OK (84 tests, 896 assertions)`, 0 failures.
- `docker compose run --rm backend composer qa` → **exit 0**. Per tool:
  - PSR-4 (`composer dump-autoload --optimize --strict-psr --strict-ambiguous --dry-run`): "Generated optimized autoload files containing 7316 classes", no PSR-4 warnings → 0 errors.
  - PHP-CS-Fixer check: "Found 0 of 36 files that can be fixed" → 0.
  - PHPStan (level max, `phpstan.dist.neon`): "[OK] No errors" → 0.
  - PHPMD (`phpmd analyze --ruleset=phpmd.xml src`): no output → 0 violations.
  - Deptrac layers (`deptrac.yaml`): Violations 0, Skipped 0, Uncovered 0, Allowed 103, Warnings 0, Errors 0.
  - Deptrac contexts (`deptrac.contexts.yaml`): Violations 0, Skipped 0, Uncovered 103, Allowed 3, Warnings 0, Errors 0.
  - phpcpd (`--min-lines=5 --min-tokens=50 src`): "No code clones found."
  - PHPUnit: OK (84 tests, 896 assertions).
  - No approved exceptions, no suppressions, no config changes to tools.
- `composer cs:fix`: "Fixed 0 of 36 files".
- `docker compose run --rm --no-deps backend composer validate --no-check-publish` → "./composer.json is valid".
  (Plain `composer validate` exits 2 only for the publish error "The property description is required", which
  already existed on `main` (not introduced here; the project is not a published package).)
- `docker compose run --rm --no-deps backend composer check-platform-reqs` → every requirement "success" (php 8.5.13).
- Production smoke test run:
  `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke`
  (then `... down -v`, done). Backend image built with `composer install --no-dev` (62 packages incl. zircote/swagger-php 5.8.3,
  no swagger-ui, no opis). Output, all PASS:
  ```
  PASS  GET / serves the app over HTTPS (200)
  PASS  HTTP redirects to the same URL over HTTPS (301)
  PASS  GET /api/users/me without a session is 401 JSON
  PASS  responses do not reveal the PHP version (no X-Powered-By)
  PASS  GET /api/docs without a session is 404 JSON (no API docs in production)
  PASS  GET /api/docs/openapi.json without a session is 404 JSON (no API docs in production)
  PASS  GET /api/docs/assets/swagger-ui-bundle.js without a session is 404 JSON (no API docs in production)
  PASS  POST /api/sessions with a wrong password is 401
  PASS  POST /api/sessions is 204, sets __Host-jwt (Secure, HttpOnly, SameSite=Strict, Path=/, no Domain), no token in the body
  PASS  GET /api/users/me with the session cookie returns the user (200)
  PASS  GET /api/docs with a session is 404 JSON (no API docs in production)
  PASS  GET /api/docs/openapi.json with a session is 404 JSON (no API docs in production)
  PASS  GET /api/docs/assets/swagger-ui-bundle.js with a session is 404 JSON (no API docs in production)
  PASS  an unknown API route is 404 JSON
  PASS  DELETE /api/sessions/current is 204 and ends the session (GET /api/users/me is 401)
  All production smoke checks passed.
  ```
- Old-endpoint search (NFR-13): Grep `login_check|api_me|api_logout|/api/me|/api/logout` over backend/src, config, tests,
  smoke/, docker-compose.e2e.yml → only `tests/Integration/Identity/RemovedEndpointsTest.php` (proves removal) and
  `backend/config/reference.php` (Symfony-generated config reference: `check_path` default "/login_check", framework text, not ours).
- Logging (NFR-6 static): the only logging call in `backend/src` is `ApiExceptionSubscriber.php:40`
  `$this->logger->error('Unhandled exception in API request.', [...])`; it was already there on main (the subscriber
  change only builds the body through `ApiError`). Verify the context array quickly with Read (lines 36-45) before
  claiming in be-changes that it holds no password/token/cookie/email (it should log exception class / request id only).
  `git diff main -- backend/src` was blocked by the handoff hook; re-run it if needed.

## 3. Completed tasks

- Handoff 03 next task 1: full suite run; fixed 2 failures:
  - `tests/Integration/Support/OpenApiSpec.php`: the official OAS 3.1 meta-schema's `"$dynamicRef": "#meta"` was
    resolved by opis to the meta-schema root; `metaSchema()` now loads the file and rewrites it to
    `"$ref": "#/$defs/schema"` (equivalent without a dialect extension) and registers it with `registerRaw`.
    Also `setOption('allowDefaults', false)` on the parser: opis inserted schema `default` values (`style`, `explode`)
    into the validated data, then reported them as unevaluated properties. The document itself has neither.
  - `ApiDocsDevTest`: CSS asset content type is `text/css; charset=UTF-8` (Symfony `Response::prepare` adds the charset for text/*).
- Handoff 03 next task 2: `smoke/prod-smoke.sh` rewritten on the new endpoints (+ `docs_absent` function with 404 JSON
  checks before sign-in and with the session, + no-Domain check); `docker-compose.e2e.yml` healthcheck → `/api/users/me`.
  Smoke run passed (above).
- Handoff 03 next task 3: cs:fix, qa (fixed 9 PHPStan errors in tests: `?? null` offsets in `ApiTestCase::assertErrorJson`,
  new private `OpenApiDocumentTest::operation(string $key)` helper, `registerRaw(self::json(), ...)` with the JSON string),
  validate, check-platform-reqs. All green.
- Handoff 03 next task 4: old-endpoint search clean.

## 4. Changed files (complete list for `## Changed files`)

Outside backend:
- `smoke/prod-smoke.sh`: new endpoints, no-Domain cookie check, docs 404 checks before sign-in and with the session.
- `docker-compose.e2e.yml`: backend healthcheck `/api/me` → `/api/users/me`.

Backend src (new unless noted):
- `src/Identity/Infrastructure/Http/CreateSessionController.php`: `POST /api/sessions` operation attributes (request body, 204 Set-Cookie, 400/401/415, 500); `__invoke(): never` throws 415 for a request the json_login firewall did not handle (non-JSON).
- `src/Identity/Infrastructure/Http/DeleteCurrentSessionController.php`: replaces LogoutController; clears `__Host-jwt`; OpenAPI attributes.
- `src/Identity/Infrastructure/Http/ShowCurrentUserController.php`: replaces MeController; `{email, roles}`; OpenAPI attributes.
- `src/Identity/Infrastructure/Http/MeController.php`, `LogoutController.php`: deleted.
- `src/Identity/Infrastructure/Security/SessionCookie.php`: cookie name constant `__Host-jwt` + `sessionCookie` apiKey/cookie security scheme.
- `src/Identity/Infrastructure/Security/User.php` (changed): docblock names `POST /api/sessions`.
- `src/Shared/Infrastructure/Http/ApiError.php`: final readonly error body `{code, message}` + `ApiError` schema.
- `src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php` (changed): builds the body through `ApiError` (one definition of the shape).
- `src/Shared/Infrastructure/OpenApi/ApiDefinition.php`: OpenAPI 3.1.0 root (info, server `/`, shared responses Unauthorized, NotFound, MethodNotAllowed with Allow, InternalServerError).
- `src/Shared/Infrastructure/ApiDocs/OpenApiDocumentFactory.php`, `OpenApiDocumentController.php`, `SwaggerUiController.php`, `SwaggerUiAssetController.php`: dev-only generation and serving of the spec and self-hosted Swagger UI.

Backend config/build:
- `config/routes.yaml`: three new routes (`api_sessions_create`, `api_sessions_delete_current`, `api_users_show_current`); `when@dev` docs routes; old routes removed.
- `config/services.yaml`: `app.jwt_cookie` from `SessionCookie::NAME`; `app.api_docs_access` (IS_AUTHENTICATED_FULLY, PUBLIC_ACCESS in `when@dev`); ApiDocs excluded except in dev.
- `config/packages/security.yaml`: login firewall `^/api/sessions$`, `check_path: api_sessions_create`; anchored access rules (sessions POST public, docs paths `%app.api_docs_access%`, rest of `^/api` authenticated).
- `deptrac.yaml`: Framework collector `^(Symfony|Doctrine|Lexik|OpenApi)\\.*` (ADR-9; a tightening: OpenApi attributes count as framework, so the Domain can never use them).
- `Dockerfile`: prod stage `ENV APP_ENV=prod APP_DEBUG=0` (T-8 extension).
- `composer.json`, `composer.lock`: `zircote/swagger-php ^5` (require: attributes sit on production classes and must autoload under --no-dev); `swagger-api/swagger-ui ^5` (require-dev: UI assets, dev only); `opis/json-schema ^2.4` (require-dev: JSON Schema 2020-12 validator for tests).

Backend tests:
- `tests/bootstrap.php`: wipes `var/cache/tests` and sets `APP_CACHE_DIR` so other-environment kernels never run a stale container.
- `tests/Integration/ApiTestCase.php`: `signIn()` → `POST /api/sessions`; `assertErrorJson(int, ?Response)`; `useSessionToken()`.
- `tests/Integration/Identity/SessionTest.php` (rewritten), `tests/Integration/Shared/ApiErrorsTest.php` (405 via `DELETE /api/users/me`).
- New: `tests/Integration/Identity/{CurrentUserTest,RemovedEndpointsTest,SessionLoggingTest}.php`, `tests/Integration/Shared/AccessControlTest.php`,
  `tests/Integration/Shared/OpenApi/{OpenApiDocumentTest,OpenApiContractTest,ApiDocsDevTest,ApiDocsAbsentTest}.php`,
  `tests/Integration/Shared/OpenApi/oas-3.1-schema.json` (official OAS 3.1 meta-schema 2022-10-07),
  `tests/Integration/Support/EnvironmentKernel.php` (boots a real Kernel in dev/prod, sends one HTTPS request),
  `tests/Integration/Support/OpenApiSpec.php` (the document as dev serves it + opis validator).

## 5. Important technical decisions (deviations to record in be-changes.md)

- Empty email/password → 401 `Invalid credentials.` (architecture said 400): Symfony `JsonLoginAuthenticator` throws
  `BadCredentialsException` for `''`; 400 only for missing/non-string fields (BadRequestHttpException). Same as the
  app-shell behaviour; matrix FR-1 only requires a 4xx error JSON and no cookie; the spec documents observed
  behaviour in the 401 description; request schema keeps `minLength: 1`.
- `EnvironmentKernel` is a static request helper (`request(env, method, path, cookies)`, `routeNames(env)`), not an
  `HttpKernelBrowser` as the architecture sketched: same real kernel and HTTP stack, simpler.
- FR-12 "same document the test environment generates": the test env has no generator service (ApiDocs is dev-only,
  allow-list), so every document/contract test validates the document the dev kernel serves (`OpenApiSpec::document()`),
  and `ApiDocsDevTest` asserts the served response equals it.
- opis workarounds in `OpenApiSpec` (dynamicRef rewrite, allowDefaults off) — test-support only, see section 3.
- Docs URL in dev: `https://localhost:5173/api/docs` via the Vite proxy (spec at `/api/docs/openapi.json`).
- Lexik's 401 carries `WWW-Authenticate: Bearer` (bundle default, not documented in the spec; no token accepted from headers — proven by tests).

## 6. Known bugs

None. All suites, qa and smoke are green.

## 7. Next tasks

1. (Optional, quick) Read `backend/src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php` lines 36-45 to state the logging context in be-changes.
2. Write `docs/features/rest-api/be-changes.md` with frontmatter
   ```yaml
   ---
   feature: rest-api
   stage: be
   status: DONE
   ---
   ```
   and sections `## Summary`, `## Changed files` (section 4), `## Tests` (command + "OK (84 tests, 896 assertions)", plus the smoke command and its 15 PASS lines), `## Static analysis` (section 2 per tool + validate/check-platform-reqs), `## Task coverage` (below). Also include dependency reasons, docs URL, deviations (section 5). No TODO/TBD/FIXME words outside code blocks.

Task coverage mapping (test classes/methods):
- T-1 (FR-1, NFR-1, NFR-2, NFR-5, NFR-7): SessionTest::{signingInSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken, aWrongPasswordIsRejectedWithoutACookie, anUnknownEmailIsRejectedWithoutACookie, invalidSignInInputIsAnErrorJsonWithoutACookie, signingInTwiceIssuesACookieEachTime, aTokenInTheAuthorizationHeaderIsIgnored, onlyPostSignsIn}; AccessControlTest; Architecture tests (BoundedContextsTest) + Deptrac.
- T-2 (FR-2, NFR-1, NFR-2, NFR-5): SessionTest::{signingOutExpiresTheCookieAndEndsTheSession, signingOutWithoutASessionIs401, signingOutWithAnInvalidTokenIs401, aSecondSignOutIs401AndSigningInAgainWorks, onlyDeleteSignsOut}.
- T-3 (FR-3, NFR-1, NFR-3): CurrentUserTest (all 6 methods).
- T-4 (FR-4, FR-5, FR-14, NFR-3, NFR-13): RemovedEndpointsTest (2), ApiErrorsTest (3), AccessControlTest::onlySigningInIsServedWithoutASession, old-endpoint grep.
- T-5 (FR-9, FR-10, NFR-7, NFR-12): OpenApiDocumentTest (8 methods).
- T-6 (FR-11, FR-10, NFR-11): OpenApiContractTest::{theDocumentHasExactlyTheOperationsOfTheRouter, everyDocumentedStatusIsProvokedAndMatchesTheDocument, realApiWideErrorsMatchTheErrorSchema}; TestStrategyTest.
- T-7 (FR-12, NFR-3, NFR-12): ApiDocsDevTest (3), AccessControlTest::inDevAPathSharingTheDocsPrefixIsNotServed.
- T-8 (FR-13, NFR-4, NFR-12): ApiDocsAbsentTest (3); Dockerfile APP_ENV=prod; smoke (no-dev build).
- T-9 (FR-16): docker-compose.e2e.yml healthcheck path (static); e2e row runs after FE stage.
- T-10 (FR-8, FR-13, FR-15, NFR-1, NFR-12): smoke/prod-smoke.sh run, 15 PASS lines.
- T-11 (NFR-6, NFR-8, NFR-12, NFR-13): SessionLoggingTest::noSecretOrPersonalDataIsLogged; composer qa; validate; check-platform-reqs; grep.

## 8. Exact place where work was interrupted

All verification is finished. I was about to check the logging call (`git diff main -- backend/src`, blocked) and then
write `be-changes.md`. Start with Next task 1, then 2.
