---
feature: rest-api
stage: quality-gate
status: PASS
findings: { critical: 0, high: 0, medium: 2, low: 12 }
---

# Quality gate: rest-api

Fix iteration 0.

## Metrics

### How the numbers were measured

- `composer qa`, `npm run qa` and the end-to-end suite were run by this gate on the current code. The working tree differs from `HEAD` only in orchestrator files and the handoff.
- `composer validate` and `composer check-platform-reqs` were run in the backend container: both succeed.
- The production smoke test was not run by this gate. `be-changes.md` reports 15 PASS lines, and the script was read against its matrix rows. The verifier runs it next.

### Requirements

| Metric | Value |
|---|---|
| Requirements | 29 (FR-1 to FR-16, NFR-1 to NFR-13): 27 P0, 2 P1 (FR-12, FR-16) |
| Matrix coverage | 29/29 (100%) |
| Matrix rows with a type other than `integration`, `e2e`, `architecture`, `static` | 0 |
| Behavioural requirements with an integration or e2e test | 24/24 (100%) |
| Structural requirements proven by `architecture` or `static` rows only | 5 (NFR-7, NFR-8, NFR-9, NFR-11, NFR-13) |
| P0/P1 requirements with a proof of an accepted type | 29/29 (100%) |
| Untested or undocumented requirements | 0 |

- **Backend:** the behavioural API requirements are proven by tests in `backend/tests/Integration/`. FR-8 and FR-15 are proven by the production smoke test (matrix type `integration`), so their run evidence is still the implementer's report until the verifier runs it.
- **Frontend:** the user-visible requirements are proven by `frontend/e2e/`.
- **Structural requirements:** NFR-7, NFR-8, NFR-9, NFR-11 and NFR-13 describe code structure, tool results and test strategy, which a request or a browser cannot observe. `AGENTS.md` ("Verification") accepts `architecture` and `static` rows for them.
- **NFR-11, evidence row:** its criterion refers to `verification.md`, which the verify stage writes after this gate. The part that can be checked now (no unit test, no test double) holds.

### Test results

| Suite | Result |
|---|---|
| Backend PHPUnit (integration and architecture) | 84 tests, 896 assertions, all passed |
| End-to-end (Playwright, Chromium) | 86/86 passed |
| `TestStrategyTest` | passed (inside `composer qa`) |
| `*.test.*` or `*.spec.*` files in `frontend/src` | 0 |
| Test doubles of our own code | 0 |

### Endpoints, commands and pages

| Item | Success path | Failure paths |
|---|---|---|
| `POST /api/sessions` | 204 | 400, 401, 405, 415 |
| `DELETE /api/sessions/current` | 204 | 401, 405 |
| `GET /api/users/me` | 200 | 401, 405 |
| `GET /api/docs` | 200 in dev | 405 in dev, 404 outside dev |
| `GET /api/docs/openapi.json` | 200 in dev | 405 in dev, 404 outside dev |
| `GET /api/docs/assets/{file}` | 200 in dev | 405 in dev, 404 outside dev |

- Endpoints with success and failure paths tested: 6/6.
- New console commands: 0.
- New pages: 1 (Swagger UI, dev only). Success is covered by `api-docs.spec.ts`, absence outside dev by the integration test of the 404.

### Static analysis errors

| Side | Tool | Errors |
|---|---|---|
| BE | PSR-4 strict autoload (7316 classes) | 0 |
| BE | PHP-CS-Fixer, PSR-12 and PER-CS (36 files) | 0 |
| BE | PHPStan, level max and strict | 0 |
| BE | PHPMD | 0 |
| BE | Deptrac, layers (0 uncovered) | 0 |
| BE | Deptrac, bounded contexts | 0 |
| BE | phpcpd | 0 |
| FE | Prettier | 0 |
| FE | ESLint (errors and warnings) | 0 |
| FE | TypeScript strict | 0 |
| FE | jscpd | 0 |

- Duplication: phpcpd 0% (no clones); jscpd 0.00% (0 clones in 68 files).
- New suppressions or baselines: 0.
- Weakened tool configs: 0. The only config change in the tool set is `backend/deptrac.yaml`, which adds `OpenApi` to the Framework collector (ADR-9) and so tightens the rules.

### Open findings per review

| Source | Critical | High | Medium | Low |
|---|---|---|---|---|
| Backend code review | 0 | 0 | 0 | 4 |
| Frontend code review | 0 | 0 | 0 | 2 |
| Security review | 0 | 0 | 1 | 3 |
| Added by this gate | 0 | 0 | 1 | 3 |
| Total | 0 | 0 | 2 | 12 |

### Standards

- **SOLID, hexagonal and DDD:** no violation found. HTTP adapters are in `<Context>/Infrastructure/`, `Shared/` holds no business rules, and Deptrac reports no violation.
- **OWASP:** the JWT travels only in the `__Host-jwt` cookie, no `GET` changes state, errors are structured, and the docs exist only in dev. The missing login throttling is listed below; `plan.md` puts it out of scope.
- **WCAG 2.1 AA:** the axe checks and keyboard tests pass in both themes.
- **Advanced rules:** idempotency, errors, logging and authentication hold. Pagination, N+1 queries, transactions, migrations and new domain invariants do not apply: there is no list endpoint, new write or schema change.

## Findings

Added by this gate:

- [medium] backend/tests/Integration/Identity/SessionTest.php:127 — the sign-out test asserts an empty body and a cleared cookie, but not that the token value is absent from the other sign-out response headers — matrix row NFR-1 (test completeness; the rest of NFR-1 is asserted, so this is one missing clause and not a missing test) — capture the token at sign-in and assert it is absent from the sign-out response headers
- [low] docs/features/rest-api/correctness-matrix.md:46 — the FR-12 criterion (and FR-9 at line 40) says the `test` environment generates the document, but the generator exists only in `dev` (ADR-7); `ApiDocsDevTest.php:34` therefore compares the dev document with the same document fetched the same way — artifact accuracy — correct the wording of both criteria, and drop or restate that comparison
- [low] backend/tests/Integration/Identity/SessionLoggingTest.php:41 — log contexts are searched after `json_encode`, which turns an exception object into `{}`, so a secret in an exception message placed in a context would not be seen; current code logs only the exception class and path, so nothing leaks today — test precision (NFR-6) — normalise exception objects to their message and trace before searching
- [low] .claude/agents/be-implementer.md:66 — agent instructions still name the removed endpoints (also `fe-implementer.md:67` and `verifier.md:16`) — consistency with the current API (outside the NFR-13 search scope) — a human should update them, because no pipeline role may write `.claude/`

Carried over from the security review:

- [medium] backend/config/packages/security.yaml:19 — `json_login` has no login throttling, so passwords can be guessed without limit; accepted with human approval in app-shell and out of scope in `plan.md:21` — OWASP A07 — add `login_throttling` with a 429 response in a follow-up feature
- [low] docker-compose.yml:61 — the dev backend, with public dev docs, listens on all host interfaces — OWASP A05 — bind to `127.0.0.1`
- [low] backend/src/Shared/Infrastructure/ApiDocs/SwaggerUiController.php:30 — the dev-only Swagger UI page has an inline script and no Content-Security-Policy (accepted by ADR-4) — OWASP A05 — add a nonce or hash when a CSP is introduced
- [low] docs/features/rest-api/be-changes.md:21 — it says a query-string token is tested as ignored, but no test sends one — OWASP A07, claim without evidence (not a plan requirement) — add the test or correct the claim

Carried over from the backend code review:

- [low] backend/tests/Integration/Shared/OpenApi/ApiDocsDevTest.php:19 — extends `KernelTestCase`, not `ApiTestCase` — `AGENTS.md` "Verification" convention — extend it or document why the dev-kernel test cannot
- [low] backend/tests/Integration/Shared/OpenApi/ApiDocsDevTest.php:78 — the 405 check asserts no error body — Advanced rules (structured errors) — also assert the JSON body and content type
- [low] backend/tests/Integration/Shared/AccessControlTest.php:59 — accepts either 401 or 404 for paths sharing the docs prefix — test precision — assert the exact status for each path
- [low] backend/src/Identity/Infrastructure/Http/CreateSessionController.php:28 — the schema says `minLength: 1`, but an empty value gets 401, not 400 (documented deviation) — contract clarity — keep the 401 description in step or reconsider `minLength`

Carried over from the frontend code review:

- [low] frontend/src/features/users/types.ts:14 — a comment line is longer than the 100-character print width — formatting consistency — wrap it
- [low] frontend/e2e/api-docs.spec.ts:20 — `operationName` takes a wide `string` method and builds a `RegExp` from an unescaped path — clean code, explicit types — narrow the type and escape the path

## Decision

PASS — 29/29 P0/P1 requirements have a proof of an accepted type (100%): 24/24 behavioural requirements by integration or e2e tests, and 5 structural ones by architecture or static rows. 6/6 endpoints have success and failure paths tested, matrix coverage is 100%, there are 0 critical and 0 high findings, every static analysis tool reports 0 errors, duplication is 0%, and no tool config was weakened or suppression added. Backend tests (84/84) and end-to-end tests (86/86) pass.

The 2 medium and 12 low findings do not block the gate. Still open for the verify stage: running the production smoke test, and the per-requirement evidence in `verification.md`.
