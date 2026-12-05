# Handoff: rest-api, be-implementer, 03

## 1. Project goal

Run the BE stage of feature `rest-api` (fix iteration 0). Deliver, in `backend/` (plus `smoke/prod-smoke.sh`
and `docker-compose.e2e.yml`), plan tasks T-1 to T-11 exactly as `docs/features/rest-api/architecture.md`
designs them (authoritative), prove every BE row of `correctness-matrix.md` with integration tests, make
`docker compose run --rm backend composer qa` exit 0, and write `docs/features/rest-api/be-changes.md`
(frontmatter `feature: rest-api`, `stage: be`, `status: DONE`; sections Summary, Changed files, Tests,
Static analysis, Task coverage). Do not touch `frontend/`. Do not commit.

Target: `POST /api/sessions` (204 + `__Host-jwt` cookie; 401 `Invalid credentials.`; 400 malformed/missing/non-string
field; 415 non-JSON), `DELETE /api/sessions/current` (204 cleared cookie; 401 without session),
`GET /api/users/me` (200 `{email, roles}`); old `/api/login_check`, `/api/me`, `/api/logout` → 404.
OpenAPI 3.1 from swagger-php attributes; dev-only `/api/docs`, `/api/docs/openapi.json`,
`/api/docs/assets/{swagger-ui-bundle.js|swagger-ui.css}`; 404 in every other environment.

## 2. Current implementation state

All `src/` and config is written (handoffs 01/02). Test suite was run once at the start of this session
(38 tests, 3 failures, all fixed since, see section 5). All test files are now written; the full suite has
NOT been run since writing the OpenAPI tests. `composer qa` has never been run. Smoke script and e2e
healthcheck are not changed yet. `be-changes.md` not written.

Last verified green: `vendor/bin/phpunit --testsuite integration --filter "SessionTest|CurrentUserTest|RemovedEndpointsTest|SessionLoggingTest|AccessControlTest|ApiErrorsTest"` → all passed (after the useSessionToken fix).

## 3. Completed tasks

- Handoff 02 next task 1: `ApiTestCase::useSessionToken()` added (clears the cookie jar first, then sets a
  BrowserKit cookie `__Host-jwt`, path `/`, secure, httponly, samesite strict). `assertErrorJson(int $status, ?Response $response = null)`
  now takes an optional response (used for other-environment kernels).
- Handoff 02 next task 2: `ApiErrorsTest` 405 case → `DELETE /api/users/me`.
- Handoff 02 next task 3: all tests written: `Identity/CurrentUserTest`, `Identity/RemovedEndpointsTest`,
  `Identity/SessionLoggingTest`, `Shared/AccessControlTest`, `Shared/OpenApi/OpenApiDocumentTest`,
  `Shared/OpenApi/OpenApiContractTest`, `Shared/OpenApi/ApiDocsDevTest`, `Shared/OpenApi/ApiDocsAbsentTest`.
- Verified the generated OpenAPI document (printed via `docker compose run --rm --no-deps backend php -r "require 'tests/bootstrap.php'; echo App\Tests\Integration\Support\OpenApiSpec::json();"`):
  openapi 3.1.0; paths `/api/sessions` post (204,400,401,415,500), `/api/sessions/current` delete (204,401,500),
  `/api/users/me` get (200,401,500); components schemas ApiError, responses Unauthorized/NotFound/MethodNotAllowed(Allow)/InternalServerError,
  securitySchemes sessionCookie only; no top-level security; tags Sessions, Users.

## 4. Changed files

Everything listed in handoff 02 section 4, plus in this session:
- `backend/tests/Integration/ApiTestCase.php`: `use Symfony\Component\BrowserKit\Cookie as BrowserCookie;`, `useSessionToken()`, optional response in `assertErrorJson()`.
- `backend/tests/Integration/Identity/SessionTest.php`: empty email / empty password expect 401 (not 400); invalid-token case uses `useSessionToken('not.a.token')`.
- `backend/tests/Integration/Shared/ApiErrorsTest.php`: 405 via `DELETE /api/users/me`.
- `backend/src/Identity/Infrastructure/Http/CreateSessionController.php`: 400 description "Malformed JSON, or a missing or non-string email or password."; 401 description "Unknown email, wrong password, or an empty email or password: message \"Invalid credentials.\"."
- New tests: `backend/tests/Integration/Identity/{CurrentUserTest,RemovedEndpointsTest,SessionLoggingTest}.php`,
  `backend/tests/Integration/Shared/AccessControlTest.php`,
  `backend/tests/Integration/Shared/OpenApi/{OpenApiDocumentTest,OpenApiContractTest,ApiDocsDevTest,ApiDocsAbsentTest}.php`.

## 5. Important technical decisions

- Handoff 01 section 5 and handoff 02 section 5 still apply (vendor only in the docker volume: inspect vendor with
  `docker compose run --rm --no-deps --entrypoint grep backend ...`).
- **Deviation from architecture (record in be-changes.md):** architecture says empty email/password → 400. Symfony's
  `JsonLoginAuthenticator::getCredentials()` throws `BadCredentialsException` for `''` (400 only for missing/non-string
  via `BadRequestHttpException`), so Lexik's failure handler answers 401 `Invalid credentials.`. That was also the
  app-shell behaviour; the matrix (FR-1) only requires a 4xx error JSON for missing fields and never a cookie; the
  architecture says the spec describes observed behaviour (FR-11). Decision: keep 401, document it in the 401
  description, keep `minLength: 1` in the request schema.
- Cookie jar: the cookie set by sign-in is stored with the host's domain; a jar cookie with domain '' is a separate
  entry and both are sent (the first wins). Hence `useSessionToken()` clears the jar first.
- Tampered token in CurrentUserTest: change the FIRST character of the signature part (the last char can be padding bits).
- Expired token: `JWTEncoderInterface` from the test container, `encode(['email'=>..., 'iat'=>time()-120, 'exp'=>time()-60])`.
- `OpenApiContractTest`: response refs `#/components/responses/X` are resolved in PHP to a pointer before validating
  with `OpenApiSpec::violations()`; schemas inside still use `$ref` to `#/components/schemas/ApiError` (relies on opis
  resolving refs relative to `OpenApiSpec::DOCUMENT_ID` — unverified until the suite runs).
- `ApiDocsDevTest` compares the dev spec response with `OpenApiSpec::document()` (the document every contract test validates);
  the test env has no factory service (ApiDocs is dev-only in services.yaml), so there is no separate "test env" generation.
  Mention this interpretation of FR-12 in be-changes.
- `ApiDocsDevTest` expects 405 with `Allow: GET` for POST/PUT/DELETE on docs paths (dev router, docs routes GET only).
- `AccessControlTest`: sweeps every test-router route (asserts no path parameters), methods = route methods or
  GET/POST/PUT/PATCH/DELETE when none; sends valid credentials JSON on each; `api_sessions_create` must be 204, every
  other must be 401 error JSON. Dev `/api/docsx`, `/api/docs/openapi.jsonx`, `/api/docs/assets/index.html` must be 401 or 404.
- Dev kernel with debug=true prints the default logger's debug lines to stderr (seen with php -r). If this produces
  noise/risky tests in PHPUnit, consider `new Kernel($environment, false)` in `EnvironmentKernel` (cache is wiped per
  run by bootstrap, so debug=false is safe) and update the class docblock.

## 6. Known bugs

None known; the full suite has not been run with the new OpenAPI tests. Possible failure points: opis `$ref`
resolution inside the registered document, the Swagger page regex `~https?://|//[a-z]~i`, prod kernel boot in tests,
asset `Content-Type` exact values (BinaryFileResponse may keep the given header; check), header schema validation of
`Set-Cookie` / `Allow` values (strings).

## 7. Next tasks (in order)

1. `docker compose run --rm backend composer test`; fix failures (tests or, if real, src) until green.
2. `smoke/prod-smoke.sh` (read it first): switch to `POST /api/sessions`, `GET /api/users/me`, `DELETE /api/sessions/current`;
   keep every check (401 without session, wrong password 401, sign-in 204 with Secure/HttpOnly/SameSite=Strict/Path=/,
   no Domain, empty body; user 200 with email; unknown route 404; sign-out 204 then 401), add 404 checks for `/api/docs`,
   `/api/docs/openapi.json`, `/api/docs/assets/swagger-ui-bundle.js` before sign-in and with the session (PASS line each,
   non-zero exit otherwise); final line "All production smoke checks passed."
   `docker-compose.e2e.yml`: backend healthcheck `/api/me` → `/api/users/me`.
3. `docker compose run --rm backend composer cs:fix`, then `docker compose run --rm backend composer qa` until exit 0
   (PHPStan max covers tests too); also `docker compose run --rm backend composer validate` and `composer check-platform-reqs`.
4. Grep `backend/ smoke/ docker-compose.e2e.yml` for `login_check|api_me|api_logout|/api/me|/api/logout` (only RemovedEndpointsTest may keep them).
5. Write `docs/features/rest-api/be-changes.md`: dependency reasons (`zircote/swagger-php ^5` require: attributes are on
   production classes so must autoload with --no-dev; `swagger-api/swagger-ui ^5` and `opis/json-schema ^2.4` require-dev:
   docs UI dev-only, validator tests-only — check how SwaggerUiAssetController behaves without the package in prod: route absent so fine),
   docs URL `https://localhost:5173/api/docs` via the Vite proxy, Deptrac tightening ADR-9, EnvironmentKernel deviation
   (static request helper instead of HttpKernelBrowser), empty-field 401 deviation, FR-12 comparison interpretation,
   files outside backend, each tool's result, task coverage T-1..T-11 with tests.

## 8. Exact place where work was interrupted

About to run `docker compose run --rm backend composer test` for the first time with all new test files
(OpenApiDocumentTest, OpenApiContractTest, ApiDocsDevTest, ApiDocsAbsentTest not yet run). Start with Next task 1.
