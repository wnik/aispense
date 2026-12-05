# Handoff: rest-api — verifier — 01

## 1. Project goal

Verify stage (fix iteration 0) for feature `rest-api`: run every suite, the QA checks and the
production smoke test, keep the evidence in `docs/features/rest-api/evidence/`, and write
`docs/features/rest-api/verification.md` (frontmatter + sections Test results, Evidence, Code
review, Matrix coverage, Regressions, Decision, Iteration log). PASS only with 0 critical and
0 high findings, a PASS line per matrix ID linking existing files under `evidence/`, and
`evidence/prod-smoke.txt` ending with "All production smoke checks passed."

## 2. Current implementation state

Read-only stage. Artifacts read: correctness-matrix.md, architecture.md, quality-gate.md,
security-review.md, code-review-be.md, code-review-fe.md, progress.md (iteration 0, no fix
iterations; all earlier gates PASS). Code diff (`git diff main`) reviewed for config, smoke,
frontend src and e2e.

## 3. Completed tasks (with results — all run by this session)

- **Backend PHPUnit** (`docker compose run --rm -v ./docs:/docs backend vendor/bin/phpunit --testdox --log-junit /docs/features/rest-api/evidence/backend-junit.xml`): exit 0, **OK 84 tests, 896 assertions**. JUnit at `evidence/backend-junit.xml`. Testdox names (use for Evidence lines):
  - Session: "Signing in sets an http only secure strict cookie and returns no token", "A wrong password is rejected without a cookie", "An unknown email is rejected without a cookie", "Invalid sign in input is an error json without a cookie" (malformed JSON, missing email/password, non-string email/password, empty password/email, not JSON, form-encoded), "Signing in twice issues a cookie each time", "A token in the authorization header is ignored", "Signing out expires the cookie and ends the session", "Signing out without a session is 401", "Signing out with an invalid token is 401", "A second sign out is 401 and signing in again works", "Only post signs in" (GET/PUT/DELETE), "Only delete signs out" (GET/POST)
  - CurrentUser: exact user, each cookie own user, without cookie 401, tampered 401, expired 401, bearer header 401
  - RemovedEndpoints: without/with a session 404 for POST /api/login_check, GET /api/me, POST /api/logout (session still works)
  - ApiErrors: unknown route 404 json, wrong method 405 json with allowed methods, server error 500 json without details
  - AccessControl: "Only signing in is served without a session", "In dev a path sharing the docs prefix is not served"
  - ApiDocsAbsent: prod router has no docs route; docs paths 404 with/without session (UI, document, script, style)
  - ApiDocsDev: document served as json; Swagger UI loads document and only same-origin assets; docs read only (POST/PUT/DELETE × 3 paths)
  - OpenApiDocument: valid 3.1 doc; three operations with every status; sign-in requires email+password and sets cookie; current user closed object; one closed error schema; only security scheme is session cookie; only sign-out and current user require cookie; no test or docs path
  - OpenApiContract: document has exactly the router operations; every documented status provoked and matches; real API-wide errors match error schema
  - SessionLogging: "No secret or personal data is logged"
  - Architecture: BoundedContexts (2), TestStrategy (3); also CreateUserCommand (5), DatabaseSchema (2)
- **Frontend QA** (`docker compose run --rm frontend npm run qa`): exit 0 — Prettier clean, ESLint 0/0, tsc clean (3 configs), jscpd 0 clones / 68 files.
- **Backend QA** (`docker compose run --rm backend composer qa`): exit 0 — PSR-4 7316 classes OK, CS-Fixer 0/36, PHPStan no errors, PHPMD silent, Deptrac layers 0 violations/0 uncovered, Deptrac contexts 0 violations, phpcpd no clones, PHPUnit 84/84.
- **composer check-platform-reqs**: all success (PHP 8.5.13).
- **composer validate**: exit 2 only because of the publish check "description is required" — pre-existing on `main` (composer.json had no description there). `composer validate --no-check-publish --strict` → "./composer.json is valid". Record as a **[low]** finding (backend/composer.json — no `description`; NFR-12 criterion literally says validate succeeds), not blocking.
- **Static searches** (all clean):
  - old paths `login_check|api_me|api_logout|/api/me|/api/logout` in backend/src, config, tests, smoke, docker-compose.e2e.yml, frontend/src, frontend/e2e: only `RemovedEndpointsTest.php` (allowed) and Symfony-generated `backend/config/reference.php` defaults comments (`Default: "/login_check"`, framework reference, not our code) → NFR-13 PASS.
  - frontend/src: no `document.cookie`, `Authorization`, local/sessionStorage, `/me`, `/logout` → FR-6 static, NFR-1 static PASS.
  - no `*.test.*`/`*.spec.*` in frontend/src.
  - no new suppressions/skip/only/fixme in `git diff main -- backend frontend`.
  - Swagger UI page: only `/api/docs/...` URLs, `validatorUrl: null` → FR-12 static PASS.
  - `git diff main -- frontend/src`: only api.ts paths/method (POST→DELETE for sign-out, required), comments in sagas.ts and types.ts → FR-7 static PASS.
  - e2e diff: path changes + added checks (method in counts, reload session-check count, recordOrigins helper); nothing removed/loosened → FR-14 static PASS.
  - security.yaml anchored `^/api/sessions$` + methods POST; docs rule anchored regex, role `%app.api_docs_access%` (IS_AUTHENTICATED_FULLY default, PUBLIC_ACCESS when@dev); routes docs only `when@dev`; services ApiDocs excluded, re-registered when@dev; Dockerfile prod stage `ENV APP_ENV=prod APP_DEBUG=0` → NFR-3 static, NFR-4 static PASS. docker-compose.e2e.yml healthcheck `/api/users/me` → FR-16 static PASS.
  - deptrac.yaml only adds OpenApi to Framework collector (tightening).

## 4. Changed files

Only `docs/features/rest-api/evidence/backend-junit.xml` (written) and the `evidence/e2e/` dir (created). No verification.md yet.

## 5. Important technical decisions

- Treat `composer validate` publish-only error as low (pre-existing, application not a package).
- Carry over open findings from earlier gates (2 medium: login throttling; SessionTest sign-out token-in-headers clause; 12 low) as non-blocking — see quality-gate.md "Findings".

## 6. Known bugs

None found so far. No critical/high findings yet.

## 7. Next tasks

1. Wait for / read the e2e run (background task started as `docker compose -f docker-compose.e2e.yml run --rm --build -e E2E_REPORT_DIR=/docs/features/rest-api/evidence/e2e e2e`). If the background task is lost with this session, check `docker compose -f docker-compose.e2e.yml ps -a`; if no e2e run container is active, re-run the command once (foreground, long timeout). Read its exit code. Expect 86 tests (FE review saw 86/86).
2. Then `docker compose -f docker-compose.e2e.yml down -v`.
3. Check `evidence/e2e/` has `html/index.html`, a JUnit XML and `artifacts/**/test-finished-*.png`; use Glob to find screenshot paths per test for the Evidence lines (users.spec.ts, app.spec.ts, api-docs.spec.ts, accessibility.spec.ts, keyboard.spec.ts).
4. Run the production smoke test last: `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build -e SMOKE_REPORT=/docs/features/rest-api/evidence/prod-smoke.txt smoke`, then `... down -v`. Any failure = [critical]. Verify `evidence/prod-smoke.txt` ends with "All production smoke checks passed." (covers FR-8, FR-13 smoke, FR-15, NFR-1 prod, NFR-12 prod).
5. Write `verification.md` with all 29 IDs (FR-1..FR-16, NFR-1..NFR-13) in Evidence and Matrix coverage; Iteration log: iteration 0, no fix iterations (all gates PASS first time). Findings counts: carried-over 2 medium + 12 low, plus the new composer-description low (13 low) unless e2e/smoke reveal more.

## 8. Exact place where work was interrupted

The e2e background run was in progress: e2e stack built, mysql healthy, `aispense-e2e-backend-1` in "health: starting" (fresh vendor volume doing composer install), frontend container "Created"; Playwright had not started yet. Nothing was written to `evidence/e2e/` yet. Smoke test not run. verification.md not written.
