---
feature: rest-api
stage: be
status: DONE
---

# Backend changes: rest-api

## Summary

The authentication API is now REST resources described by a generated OpenAPI 3.1 document:

| Method and path | Result |
|---|---|
| `POST /api/sessions` | 204, sets `__Host-jwt` (HttpOnly, Secure, SameSite=Strict, Path=/, no Domain), empty body; 401 `Invalid credentials.`; 400 for malformed JSON or a missing/non-string field; 415 for a non-JSON body |
| `DELETE /api/sessions/current` | 204, expires `__Host-jwt`; 401 without a valid session |
| `GET /api/users/me` | 200 `{email, roles}`; 401 without a valid session |
| `POST /api/login_check`, `GET /api/me`, `POST /api/logout` | removed, 404 JSON |

- Every error under `/api` has one shape, `{code, message}`, defined once in `Shared/Infrastructure/Http/ApiError` and used by `ApiExceptionSubscriber` and the OpenAPI `ApiError` schema.
- The JWT travels only in the `__Host-jwt` cookie. It is never in a body, and a token in the `Authorization` header or the query string is ignored (tests prove this). `GET` changes no state.
- **OpenAPI 3.1** comes from `zircote/swagger-php` attributes on the controllers (`CreateSessionController`, `DeleteCurrentSessionController`, `ShowCurrentUserController`), the `SessionCookie` security scheme (apiKey in cookie `__Host-jwt`), the `ApiError` schema and the root `Shared/Infrastructure/OpenApi/ApiDefinition` (shared responses 401, 404, 405 with `Allow`, 500).
- **Dev only:** Swagger UI at `/api/docs` (in local dev through the Vite proxy: `https://localhost:5173/api/docs`), the spec at `/api/docs/openapi.json`, and self-hosted UI assets at `/api/docs/assets/{swagger-ui-bundle.js,swagger-ui.css}`. The routes are registered under `when@dev` and the `ApiDocs` services are excluded outside dev, so in test and prod those paths are 404 JSON. The prod Docker stage now sets `APP_ENV=prod APP_DEBUG=0`.
- **Contract test:** `OpenApiContractTest` checks that the document has exactly the router's operations. For each operation it triggers every documented status code against the real API and validates the response (status, headers, body) against the document using a JSON Schema 2020-12 validator. `OpenApiDocumentTest` validates the document against the official OAS 3.1 meta-schema.
- `smoke/prod-smoke.sh` and the `docker-compose.e2e.yml` backend healthcheck use the new endpoints.
- Logging: the only logging call in `backend/src` (`ApiExceptionSubscriber.php:40`) logs `exception_class` and `path` only, with no credentials, tokens, cookies or email. `SessionLoggingTest` proves that a sign-in, sign-out and failed sign-in log no secrets or personal data.

### Deviations from architecture.md (no contract change)

- **Empty email or password returns 401 `Invalid credentials.`, not 400.** Symfony's `JsonLoginAuthenticator` throws `BadCredentialsException` for `''`. A 400 is returned only for a missing or non-string field. This was already the app-shell behaviour. Matrix FR-1 requires a 4xx error JSON and no cookie, which holds. The spec's 401 description documents this behaviour, and the request schema keeps `minLength: 1`.
- **`tests/Integration/Support/EnvironmentKernel`** is a static helper (`request(env, method, path, cookies)`, `routeNames(env)`), not an `HttpKernelBrowser`. It boots the same real kernel and HTTP stack in dev or prod, with less code.
- **FR-12 ("the same document the application generates"):** the generator exists only in dev (allow-list), so the document and contract tests validate the document the dev kernel serves (`OpenApiSpec::document()`). `ApiDocsDevTest` asserts that the served `/api/docs/openapi.json` equals it.
- **Test-support workarounds for the opis validator, in `OpenApiSpec` only:**
  - The meta-schema's `$dynamicRef: #meta` is rewritten to the equivalent `$ref: #/$defs/schema`.
  - `allowDefaults` is turned off so opis does not inject schema defaults into the validated data.
- **Lexik's 401** carries the bundle-default `WWW-Authenticate: Bearer` header. It is not described in the spec, and no token is accepted from a header.
- **`deptrac.yaml`:** the Framework collector now includes `OpenApi`, per ADR-9. This tightens the rules: the Domain can never use OpenAPI attributes.

### Dependencies

- `zircote/swagger-php ^5` → `require`: the attributes are on production classes and must autoload under `--no-dev`.
- `swagger-api/swagger-ui ^5` → `require-dev`: the UI assets, served in dev only.
- `opis/json-schema ^2.4` → `require-dev`: the JSON Schema 2020-12 validator used by tests.

The production image (`composer install --no-dev`) has 62 packages, including swagger-php and neither swagger-ui nor opis.

## Changed files

Outside `backend/`:

- `smoke/prod-smoke.sh`: moved to the new endpoints, added a no-Domain cookie check, and added 404 JSON checks for the docs paths both before sign-in and with a session.
- `docker-compose.e2e.yml`: backend healthcheck `/api/me` → `/api/users/me`.

Backend source:

- `backend/src/Identity/Infrastructure/Http/CreateSessionController.php` (new): OpenAPI operation for `POST /api/sessions` (request body, 204 with `Set-Cookie`, 400/401/415/500). `__invoke(): never` returns 415 for a request the `json_login` firewall did not handle (non-JSON).
- `backend/src/Identity/Infrastructure/Http/DeleteCurrentSessionController.php` (new, replaces `LogoutController`): `DELETE /api/sessions/current`, clears `__Host-jwt`, OpenAPI attributes.
- `backend/src/Identity/Infrastructure/Http/ShowCurrentUserController.php` (new, replaces `MeController`): `GET /api/users/me` → `{email, roles}`, OpenAPI attributes.
- `backend/src/Identity/Infrastructure/Http/LogoutController.php`, `MeController.php` (deleted): the old endpoints.
- `backend/src/Identity/Infrastructure/Security/SessionCookie.php` (new): cookie name constant `__Host-jwt` and the `sessionCookie` security scheme.
- `backend/src/Identity/Infrastructure/Security/User.php` (changed): the docblock names `POST /api/sessions`.
- `backend/src/Shared/Infrastructure/Http/ApiError.php` (new): final readonly error body `{code, message}` and the `ApiError` schema.
- `backend/src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php` (changed): builds the body through `ApiError`, so the shape has one definition.
- `backend/src/Shared/Infrastructure/OpenApi/ApiDefinition.php` (new): OpenAPI 3.1.0 root (info, server `/`, shared responses).
- `backend/src/Shared/Infrastructure/ApiDocs/OpenApiDocumentFactory.php` (new): generates the document from the attributes (dev only).
- `backend/src/Shared/Infrastructure/ApiDocs/OpenApiDocumentController.php` (new): serves `/api/docs/openapi.json` (dev only).
- `backend/src/Shared/Infrastructure/ApiDocs/SwaggerUiController.php` (new): serves the Swagger UI page `/api/docs` (dev only).
- `backend/src/Shared/Infrastructure/ApiDocs/SwaggerUiAssetController.php` (new): serves the self-hosted Swagger UI JS/CSS (dev only, allow-listed file names).

Backend config and build:

- `backend/config/routes.yaml`: added the three new routes (`api_sessions_create`, `api_sessions_delete_current`, `api_users_show_current`), added the docs routes under `when@dev`, and removed the old routes.
- `backend/config/services.yaml`: `app.jwt_cookie` now comes from `SessionCookie::NAME`. `app.api_docs_access` is `IS_AUTHENTICATED_FULLY`, or `PUBLIC_ACCESS` under `when@dev`. `ApiDocs` services are excluded except in dev.
- `backend/config/packages/security.yaml`: the login firewall is `^/api/sessions$` with `check_path: api_sessions_create`. Access rules are anchored: `POST /api/sessions` is public, the docs paths use `%app.api_docs_access%`, and the rest of `^/api` requires a session.
- `backend/deptrac.yaml`: the Framework collector includes `OpenApi` (ADR-9).
- `backend/Dockerfile`: the prod stage sets `ENV APP_ENV=prod APP_DEBUG=0` (T-8).
- `backend/composer.json`, `backend/composer.lock`: the three dependencies above, added with `composer require`.

Backend tests:

- `backend/tests/bootstrap.php`: clears `var/cache/tests` and sets `APP_CACHE_DIR`, so kernels booted in other environments never run a stale container.
- `backend/tests/Integration/ApiTestCase.php`: `signIn()` uses `POST /api/sessions`; added `assertErrorJson()` and `useSessionToken()`.
- `backend/tests/Integration/Identity/SessionTest.php` (rewritten): sign-in and sign-out through the new endpoints.
- `backend/tests/Integration/Identity/CurrentUserTest.php` (new): `GET /api/users/me`.
- `backend/tests/Integration/Identity/RemovedEndpointsTest.php` (new): the old endpoints return 404.
- `backend/tests/Integration/Identity/SessionLoggingTest.php` (new): no secrets or personal data in the logs.
- `backend/tests/Integration/Shared/ApiErrorsTest.php` (changed): the 405 case uses `DELETE /api/users/me`.
- `backend/tests/Integration/Shared/AccessControlTest.php` (new): which paths are served with and without a session.
- `backend/tests/Integration/Shared/OpenApi/OpenApiDocumentTest.php` (new): the document is valid OAS 3.1 and describes every operation, body, status and the cookie scheme.
- `backend/tests/Integration/Shared/OpenApi/OpenApiContractTest.php` (new): the spec matches the real API.
- `backend/tests/Integration/Shared/OpenApi/ApiDocsDevTest.php` (new): dev serves the UI, the spec and the assets.
- `backend/tests/Integration/Shared/OpenApi/ApiDocsAbsentTest.php` (new): test and prod return 404 for the docs paths.
- `backend/tests/Integration/Shared/OpenApi/oas-3.1-schema.json` (new): the official OAS 3.1 meta-schema (2022-10-07).
- `backend/tests/Integration/Support/EnvironmentKernel.php` (new): boots a real Kernel in dev or prod and sends one HTTPS request.
- `backend/tests/Integration/Support/OpenApiSpec.php` (new): the document as dev serves it, plus the JSON Schema validator.

## Tests

`docker compose run --rm backend composer test` (also the last step of `composer qa`, run again for this artifact):

```
PHPUnit 12.5.47
OK (84 tests, 896 assertions)
```

84 passed, 0 failed, 0 errors, 0 skipped.

Production smoke test (no-dev production image, throwaway secrets):
`docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke`, then `... down -v`:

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

15 passed, 0 failed.

## Static analysis

`docker compose run --rm backend composer qa`: exit 0.

| Tool | Result | Errors |
|---|---|---|
| PSR-4 (`composer dump-autoload --optimize --strict-psr --strict-ambiguous --dry-run`) | "Generated optimized autoload files containing 7316 classes", no PSR-4 warnings | 0 |
| PHP-CS-Fixer (`.php-cs-fixer.dist.php`) | "Found 0 of 36 files that can be fixed" (`composer cs:fix`: "Fixed 0 of 36 files") | 0 |
| PHPStan level max (`phpstan.dist.neon`) | `[OK] No errors` | 0 |
| PHPMD (`phpmd.xml`) | no violations reported | 0 |
| Deptrac layers (`deptrac.yaml`) | Violations 0, Skipped 0, Uncovered 0, Allowed 103, Warnings 0, Errors 0 | 0 |
| Deptrac contexts (`deptrac.contexts.yaml`) | Violations 0, Skipped 0, Uncovered 103, Allowed 3, Warnings 0, Errors 0 | 0 |
| phpcpd (min 5 lines / 50 tokens) | "No code clones found." | 0 |
| PHPUnit (architecture + integration) | OK (84 tests, 896 assertions) | 0 |

Also checked:

- `docker compose run --rm --no-deps backend composer validate --no-check-publish` → "./composer.json is valid". Plain `composer validate` reports only the publish-only "The property description is required", which was already present on `main`.
- `docker compose run --rm --no-deps backend composer check-platform-reqs` → every requirement "success" (PHP 8.5.13).
- Removed-endpoint search: a search for `login_check|api_me|api_logout|/api/me|/api/logout` in `backend/src`, `backend/config`, `backend/tests`, `smoke/` and `docker-compose.e2e.yml` finds only `RemovedEndpointsTest.php` (which proves the removal) and the Symfony-generated `backend/config/reference.php` (framework default text).

No approved exceptions, no suppressions, no baseline, and no changes to tool configs or the `qa` scripts. The only `deptrac.yaml` change is the ADR-9 collector addition, which tightens the rules.

## Task coverage

| Task | Requirements | Tests |
|---|---|---|
| T-1 `POST /api/sessions` | FR-1, NFR-1, NFR-2, NFR-5, NFR-7 | `SessionTest::{signingInSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken, aWrongPasswordIsRejectedWithoutACookie, anUnknownEmailIsRejectedWithoutACookie, invalidSignInInputIsAnErrorJsonWithoutACookie, signingInTwiceIssuesACookieEachTime, aTokenInTheAuthorizationHeaderIsIgnored, onlyPostSignsIn}`; `AccessControlTest`; Architecture tests (`BoundedContextsTest`) and Deptrac |
| T-2 `DELETE /api/sessions/current` | FR-2, NFR-1, NFR-2, NFR-5 | `SessionTest::{signingOutExpiresTheCookieAndEndsTheSession, signingOutWithoutASessionIs401, signingOutWithAnInvalidTokenIs401, aSecondSignOutIs401AndSigningInAgainWorks, onlyDeleteSignsOut}` |
| T-3 `GET /api/users/me` | FR-3, NFR-1, NFR-3 | `CurrentUserTest` (6 tests) |
| T-4 remove old endpoints, error shape | FR-4, FR-5, FR-14, NFR-3, NFR-13 | `RemovedEndpointsTest` (2), `ApiErrorsTest` (3), `AccessControlTest::onlySigningInIsServedWithoutASession`; removed-endpoint search (Static analysis) |
| T-5 OpenAPI 3.1 from code | FR-9, FR-10, NFR-7, NFR-12 | `OpenApiDocumentTest` (8 tests) |
| T-6 spec matches the API | FR-11, FR-10, NFR-11 | `OpenApiContractTest::{theDocumentHasExactlyTheOperationsOfTheRouter, everyDocumentedStatusIsProvokedAndMatchesTheDocument, realApiWideErrorsMatchTheErrorSchema}`; `TestStrategyTest` |
| T-7 Swagger UI and spec in dev | FR-12, NFR-3, NFR-12 | `ApiDocsDevTest` (3), `AccessControlTest::inDevAPathSharingTheDocsPrefixIsNotServed` |
| T-8 no docs outside dev | FR-13, NFR-4, NFR-12 | `ApiDocsAbsentTest` (3); Dockerfile `APP_ENV=prod`; production smoke run (no-dev build) |
| T-9 e2e healthcheck | FR-16 | `docker-compose.e2e.yml` healthcheck on `/api/users/me` (static); the e2e row runs after the FE stage |
| T-10 production smoke test | FR-8, FR-13, FR-15, NFR-1, NFR-12 | `smoke/prod-smoke.sh`: 15 PASS lines (Tests) |
| T-11 logging, QA, dependencies | NFR-6, NFR-8, NFR-12, NFR-13 | `SessionLoggingTest::noSecretOrPersonalDataIsLogged`; `composer qa`; `composer validate`; `check-platform-reqs`; removed-endpoint search |
