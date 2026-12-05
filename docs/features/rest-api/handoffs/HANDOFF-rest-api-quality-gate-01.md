# Handoff: rest-api, quality-gate, 01

## 1. Project goal

Feature `rest-api` of aispense: turn the authentication endpoints into REST resources (`POST /api/sessions`, `DELETE /api/sessions/current`, `GET /api/users/me`; old `POST /api/login_check`, `GET /api/me`, `POST /api/logout` removed), switch the frontend and `smoke/prod-smoke.sh`, generate an OpenAPI 3.1 spec from code with a contract test, and serve Swagger UI and the spec in dev only (404 in production).

This agent is the **Quality Gate** (fix iteration 0). It is read-only on code and writes only `docs/features/rest-api/quality-gate.md`, with frontmatter (`feature: rest-api`, `stage: quality-gate`, `status: PASS|FAIL|BLOCKED`, `findings: {critical, high, medium, low}`, `responsible` on FAIL) and the sections `## Metrics`, `## Findings`, `## Decision`. Findings are one per line: `[severity] file:line — problem — rule violated — required action`. PASS needs zero critical and high findings and every threshold met.

## 2. Current implementation state

The analysis is nearly complete. `quality-gate.md` is NOT yet written. So far no critical or high finding exists and the expected result is PASS.

## 3. Completed tasks (measured in session 01)

Read: `architecture.md`, `plan.md`, `correctness-matrix.md`, `code-review-be.md` (PASS 0/0/0/4), `code-review-fe.md` (PASS 0/0/0/2), `security-review.md` (PASS 0/0/1/3), `be-changes.md`, `fe-changes.md`.

`docker compose run --rm backend composer qa` (run by me, passed):
- PSR-4 strict: 7316 classes, 0 errors
- PHP-CS-Fixer: 0 of 36 files fixable
- PHPStan: `[OK] No errors`
- PHPMD: 0 violations (no output)
- Deptrac layers: 0 violations, 0 uncovered, 103 allowed, 0 errors
- Deptrac contexts: 0 violations, 103 uncovered, 3 allowed, 0 errors
- phpcpd: no clones (0 % duplication)
- PHPUnit: OK, 84 tests, 896 assertions

`docker compose run --rm frontend npm run qa` (run by me, passed): Prettier 0, ESLint 0 errors and warnings, TypeScript 0, jscpd 0 clones in 68 files (0.00 % duplicated lines).

Suppressions: a search for `@phpstan-ignore`, `@SuppressWarnings`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore`, `ignoreErrors`, `test.skip/only/fixme`, `markTestSkipped` outside vendor/node_modules/docs found only the two warning comments in `backend/phpstan.dist.neon:2` and `frontend/eslint.config.js:2`. No baseline.

Config diff against `main`: `backend/deptrac.yaml` only adds `OpenApi` to the Framework collector (tightening, ADR-9). `git diff --stat main` shows no change to `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.contexts.yaml`, `phpunit.xml.dist`, `tests/Architecture/`, or frontend tool configs and `package.json`.

Test strategy: no `*.test.*`/`*.spec.*` in `frontend/src`; backend tests only under `Architecture/` and `Integration/`; no test doubles (`TestStrategyTest` passed inside composer qa).

Old-path search (excluding `docs/features`, vendor, node_modules, var, dist): only `RemovedEndpointsTest.php` (proves removal) and `.claude/agents/{be-implementer,fe-implementer,verifier}.md` (no pipeline role may write `.claude/`).

Read and checked: all new backend tests, `OpenApiSpec`, `EnvironmentKernel`, `RecordingLogger`, `users.spec.ts`, `api-docs.spec.ts`, `prod-smoke.sh`, `docker-compose.e2e.yml`, and the full diffs of backend src/config/Dockerfile/composer.json, `ApiTestCase`, `frontend/src`, `e2e/helpers.ts`, `app.spec.ts`. They match the architecture.

Counts:
- Requirements: 29 (FR-1..FR-16, NFR-1..NFR-13), all P0 except FR-12 and FR-16 (P1). All have matrix rows (100 % matrix coverage). All matrix test types are integration, e2e, architecture or static.
- 24 behavioural requirements are proven by integration or e2e tests. The other 5 (NFR-7, NFR-8, NFR-9, NFR-11, NFR-13) are structural and proven by architecture or static rows.
- API operations: 3/3 with success and failure paths (sessions POST: 204 / 400, 401, 415, 405; sessions/current DELETE: 204 / 401, 405; users/me GET: 200 / 401, 405). Dev docs routes: 3/3 (`/api/docs`, `/api/docs/openapi.json`, `/api/docs/assets/{file}`; success in dev, failures 405 in dev and 404 in prod). Total 6/6 endpoints. New commands: 0. New pages: Swagger UI only (e2e success; failure covered by integration 404 in prod).

E2e: not run by me. The FE reviewer reports 86/86 passed with exit 0; `fe-changes.md` reports the same. Production smoke: not run by me; `be-changes.md` reports 15 PASS (the verifier runs it).

## 4. Changed files

Only this handoff file. No code changed.

## 5. Important technical decisions

Candidate findings to put in `quality-gate.md` (my judgement so far):
1. [medium] `backend/tests/Integration/Identity/SessionTest.php:127` — the sign-out test asserts an empty body and a cleared cookie but not that the token value is absent from the other sign-out response headers, which the NFR-1 matrix row asks for ("no other header ... of sign-in, GET /api/users/me or sign-out"). Rated medium, not high: NFR-1 is tested and only one clause is unasserted. Action: capture the token and assert it is absent from the sign-out headers. Responsible: be.
2. [low] `docs/features/rest-api/correctness-matrix.md:46` (FR-12, and FR-9 row at line 40) — wording says the test environment generates the document, but the generator exists only in dev (ADR-7, `be-changes.md` deviation); the tests validate the dev-served document, so `ApiDocsDevTest.php:34` compares the dev document with itself fetched through the same path.
3. Possible [low]: `SessionLoggingTest.php:41` uses `json_encode` on log contexts, so a Throwable placed in a context would serialize as `{}` and its message would not be inspected. Current code logs only `exception_class` and `path` (`ApiExceptionSubscriber`), so there is no leak today.
4. Possible [low]: `.claude/agents/be-implementer.md:66`, `fe-implementer.md:67` and `verifier.md:16` still name the removed endpoints; a human should update them.
5. Carried from reviews (count as open): security 1 medium (`security.yaml:19` no login throttling; carried over from app-shell where a human accepted it) and 3 low (`docker-compose.yml:61` port on all interfaces; `SwaggerUiController.php:30` no CSP; `be-changes.md:21` claims query-string token is tested but no test sends one). BE review 4 low (`ApiDocsDevTest.php:19`, `ApiDocsDevTest.php:78`, `AccessControlTest.php:59`, `CreateSessionController.php:28`). FE review 2 low (`types.ts:14`, `api-docs.spec.ts:20`).

Decide in the report whether `findings:` counts include the carried-over review findings; if all are listed under `## Findings`, the counts must match the listed lines.

No reason for BLOCKED was found.

## 6. Known bugs

None found.

## 7. Next tasks

1. Optional, were about to run when the handoff was requested: `git diff --name-status main -- frontend backend/phpstan.dist.neon backend/phpmd.xml backend/.php-cs-fixer.dist.php backend/deptrac.contexts.yaml backend/phpunit.xml.dist backend/tests/Architecture .editorconfig`; `docker compose run --rm --no-deps backend composer validate --no-check-publish`; `docker compose run --rm --no-deps backend composer check-platform-reqs` (NFR-12; `be-changes.md` reports both succeed).
2. Optional: run the e2e suite to measure it first-hand (`docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then `docker compose -f docker-compose.e2e.yml down -v`). Without `E2E_REPORT_DIR` it writes to `frontend/e2e-report`. If not run, state in Metrics that the e2e result is the FE reviewer's run.
3. Write `docs/features/rest-api/quality-gate.md`.

## 8. Exact place where work was interrupted

After reading `docker-compose.e2e.yml`, the test support classes and the old-path search results. The three commands in next task 1 were blocked by the handoff hook and did not run. The next action is next task 1 or 2, then writing the report.
