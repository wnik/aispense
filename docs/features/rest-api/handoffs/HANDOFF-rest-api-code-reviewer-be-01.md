# HANDOFF rest-api — code-reviewer-be — 01

## 1. Project goal

Run the `be-review` gate for feature `rest-api` (fix iteration 0) and write
`docs/features/rest-api/code-review-be.md` with frontmatter (`feature: rest-api`, `stage: be-review`,
`status`, `findings`, `responsible: be` on FAIL) and sections `## Summary`, `## Findings`,
`## Task coverage`. Read-only on code. PASS only with zero critical and zero high findings.

The feature: auth endpoints became REST (`POST /api/sessions` 204 + `__Host-jwt` cookie,
`DELETE /api/sessions/current` 204, `GET /api/users/me` 200 `{email, roles}`; old
`/api/login_check`, `/api/me`, `/api/logout` removed → 404 JSON), OpenAPI 3.1 generated from
swagger-php attributes, contract test, Swagger UI + spec dev-only at `/api/docs`.

## 2. Current implementation state

The review is almost finished. Every artifact has been read (architecture.md, plan.md,
correctness-matrix.md, be-changes.md). The full backend diff `git diff HEAD~1 HEAD` of
`backend/src`, `backend/config`, `deptrac.yaml`, `composer.json`, `Dockerfile`,
`docker-compose.e2e.yml` and `smoke/prod-smoke.sh` has been reviewed. These tests have been read:
SessionTest, ApiTestCase, OpenApiContractTest, EnvironmentKernel, OpenApiSpec, AccessControlTest,
bootstrap.php, ApiDocsAbsentTest, ApiDocsDevTest, SessionLoggingTest and RemovedEndpointsTest.
The CurrentUserTest and OpenApiDocumentTest method lists were checked.

**I ran `docker compose run --rm backend composer qa` myself: exit 0.**
- PSR-4 dump-autoload: "Generated optimized autoload files containing 7316 classes", no warnings
- PHP-CS-Fixer: "Found 0 of 36 files that can be fixed"
- PHPStan: `[OK] No errors`
- PHPMD: no output (no violations)
- Deptrac layers: Violations 0, Uncovered 0, Allowed 103, Errors 0
- Deptrac contexts: Violations 0, Uncovered 103, Allowed 3, Errors 0
- phpcpd: "No code clones found."
- PHPUnit 12.5.47: OK (84 tests, 896 assertions)

Checks done:
- No `@phpstan-ignore`, `@SuppressWarnings`, `@codeCoverageIgnore` or mocks in backend (excluding vendor). The only hit is the regex in TestStrategyTest.
- `git diff HEAD~1 HEAD --stat` of phpstan.dist.neon, phpmd.xml, .php-cs-fixer.dist.php, deptrac.contexts.yaml, phpunit.xml.dist and tests/Architecture is empty, so those files are unchanged.
- deptrac.yaml: the only change adds `OpenApi` to the Framework collector (ADR-9). This tightens the rules and is not a finding.
- composer.json and composer.lock both changed. swagger-php is in `require`; swagger-ui and opis are in `require-dev`, which is correct.
- No migration or schema change, as expected.

## 3. Completed tasks

All review reading is done, and so is the QA run. Only the artifact remains to be written.

## 4. Changed files

None by me. The only file I wrote is this handoff.

## 5. Important technical decisions (review conclusions so far)

**No critical or high finding found. Planned verdict: PASS.** These are the planned
medium and low findings (please re-check the line numbers when you write them):

- [low] `backend/tests/Integration/Shared/OpenApi/ApiDocsDevTest.php:19`: extends `KernelTestCase`, not `ApiTestCase`. AGENTS.md says integration tests extend ApiTestCase. The test boots the real dev kernel through EnvironmentKernel, so this is a convention issue only. Action: extend ApiTestCase, or document why it does not.
- [low] `backend/tests/Integration/Shared/OpenApi/ApiDocsDevTest.php:78`: the 405 read-only check asserts only the status and `Allow`, not the `{code, message}` error JSON body. Action: add an error-shape assertion.
- [low] `backend/tests/Integration/Shared/AccessControlTest.php:59`: accepts 401 or 404 for `/api/docsx`. That proves "not served", but it is loose. Action: assert the exact expected status.
- [low] `backend/src/Identity/Infrastructure/Http/CreateSessionController.php:206-207` (diff lines; in the file, the request-body property attributes around lines 27-28): the request schema has `minLength: 1`, but the server answers 401 (not 400) for an empty email or password. This is a documented deviation in be-changes.md and the 401 description covers it. Action: keep the 401 description in sync, or consider whether minLength misleads clients.
- [medium?, likely low] `ApiTestCase.php:21`: `JWT_COOKIE = '__Host-jwt'` repeats `SessionCookie::NAME`. In black-box tests, a separate literal is defensible because it asserts the externally observed name. Probably not a finding, or low at most.
- Lexik's 401 carries `WWW-Authenticate: Bearer`. The architecture accepts this (its risks table), so it is not a finding. Mention it in the Summary only.
- SwaggerUiAssetController: the route requirement and the map are a double allow-list, which is defense in depth. The null branch can never run given the route requirement, but the map is also needed for content types. Not a finding.

Task coverage, all yes/yes (implemented and tested):
T-1: SessionTest (cookie flags, 401 wrong or unknown, invalid input 400/401/415, twice, Bearer ignored, 405 for GET/PUT/DELETE) and AccessControlTest.
T-2: SessionTest sign-out tests (204 cleared cookie, 401 without a session or with an invalid token, second sign-out 401, 405 GET/POST with the session still working).
T-3: CurrentUserTest (exact user, two users, no cookie, tampered, expired, Bearer).
T-4: RemovedEndpointsTest, ApiErrorsTest, AccessControlTest sweep.
T-5: OpenApiDocumentTest (meta-schema validation, operations, closed schemas, cookie scheme, no bearer, no test or docs path).
T-6: OpenApiContractTest (two-way route check, every documented status except 500 provoked and validated, request body validated, real 404/405/500 validated).
T-7: ApiDocsDevTest (spec equals served, UI same-origin only, assets 200, POST/PUT/DELETE 405) and AccessControlTest dev prefix.
T-8: ApiDocsAbsentTest (prod router has no docs route; 404 JSON with and without a session), Dockerfile `ENV APP_ENV=prod APP_DEBUG=0`, smoke.
T-9: `docker-compose.e2e.yml` healthcheck on `/api/users/me` (static; the e2e run comes after FE).
T-10: `smoke/prod-smoke.sh` on the new endpoints, no-Domain check, docs 404 before and after sign-in. I did not run it myself; be-changes.md reports 15 PASS. The verifier runs it.
T-11: SessionLoggingTest, qa, logging unchanged (ApiExceptionSubscriber logs only exception_class and path).

N/A: N+1, pagination, transactions, migrations, domain invariants (no list endpoint, no write, no schema change). Idempotency: sign-in twice gives 204, and a repeated sign-out gives 401 with no state change (ADR-10). Domain: the Identity context has no Domain or Application layer by design, so no framework import is possible. Deptrac is clean.

## 6. Known bugs

None found in the backend.

## 7. Next tasks

1. Optionally glance at `git diff HEAD~1 HEAD -- backend/tests/Integration/Shared/ApiErrorsTest.php`. be-changes.md says only the 405 case moved to `DELETE /api/users/me`. That Bash call was interrupted by the handoff and has not run.
2. Write `docs/features/rest-api/code-review-be.md`: status PASS, findings `{ critical: 0, high: 0, medium: 0, low: 4 }` (adjust if you reclassify), no `responsible` field. Sections: Summary (verdict, the test result, a per-tool table from the QA run above), Findings (one line each, in the format `[severity] file:line — problem — rule — action`), Task coverage (table T-1..T-11 with implemented/tested yes/no; T-12..T-15 FE and T-16 verify are out of BE scope).

## 8. Exact place where work was interrupted

I had just read the method list of OpenApiDocumentTest and was running `git diff HEAD~1 HEAD -- backend/tests/Integration/Shared/ApiErrorsTest.php` when the handoff was required. Next step: the optional ApiErrorsTest diff check, then write code-review-be.md.
