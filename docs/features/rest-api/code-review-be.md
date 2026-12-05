---
feature: rest-api
stage: be-review
status: PASS
findings: { critical: 0, high: 0, medium: 0, low: 4 }
---

# Backend code review: rest-api

## Summary

**Verdict: PASS.** There are no critical, high or medium findings, and 4 low findings.

The backend turns the authentication endpoints into REST resources as `architecture.md` specifies:

- `POST /api/sessions` returns 204 and sets the `__Host-jwt` cookie (HttpOnly, Secure, SameSite=Strict, Path=/).
- `DELETE /api/sessions/current` returns 204 and clears the cookie.
- `GET /api/users/me` returns 200 with `{email, roles}`.

The old `POST /api/login_check`, `GET /api/me` and `POST /api/logout` now return 404 JSON. An OpenAPI 3.1 document is generated from the swagger-php attributes on the controllers, and a contract test proves it matches the real API in both directions. Swagger UI and the spec exist only in the dev environment, at `/api/docs`. The production router has no docs route, so those paths return 404 there.

I ran `docker compose run --rm backend composer qa` myself, on commit `11b76db` with no uncommitted backend changes. It exited with code 0:

| Tool | Result |
|---|---|
| PSR-4 (`composer dump-autoload --strict-psr`) | OK: 7316 classes, no PSR-4 warnings |
| PHP-CS-Fixer (PSR-12, PER-CS, Symfony) | 0 of 36 files fixable |
| PHPStan (level max, strict, Symfony, Doctrine, PHPUnit) | `[OK] No errors` |
| PHPMD | no violations |
| Deptrac layers (`deptrac.yaml`) | 0 violations, 0 uncovered, 0 errors |
| Deptrac contexts (`deptrac.contexts.yaml`) | 0 violations, 0 errors |
| phpcpd | No code clones found |
| PHPUnit 12.5.47 (Integration and Architecture) | OK: 84 tests, 896 assertions |

Other checks:

- **Tool configs and suppressions**
  - `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.contexts.yaml`, `phpunit.xml.dist` and `tests/Architecture/` are unchanged.
  - `deptrac.yaml` only adds `OpenApi` to the Framework collector (ADR-9). This tightens the rules.
  - There are no new `@phpstan-ignore`, `@SuppressWarnings` or `@codeCoverageIgnore` annotations, no baseline and no test doubles.
- **Dependencies:** `composer.json` and `composer.lock` both changed. The runtime dependency `zircote/swagger-php` is in `require`. The dev-only packages, the Swagger UI assets and the opis JSON-schema validator, are in `require-dev`.
- **Layering:** the Identity context has no Domain or Application layer by design, because it only adapts Symfony security. The domain therefore imports nothing from the framework, and Deptrac is clean. HTTP adapters live in `Identity/Infrastructure/Http`. The OpenAPI and docs infrastructure lives in `Shared/`, which holds no business rules.
- **Advanced rules**
  - Not applicable: N+1 queries, pagination, transactions, migrations and new domain invariants. The feature adds no list endpoint, no multi-step write and no schema change.
  - Idempotency follows ADR-10. Signing in twice gives 204 both times. A repeated sign-out gives 401 and changes no state.
  - No `GET` changes state.
- **Errors and logging:** errors are structured JSON (`{code, message}`) with correct status codes (400, 401, 404, 405, 415, 500). Logging is unchanged and free of PII: `ApiExceptionSubscriber` logs only the exception class and the path. `SessionLoggingTest` asserts that neither the email nor the password nor the token is logged.
- **OWASP**
  - The JWT appears only in the `__Host-jwt` cookie, never in a body, a header or a URL.
  - An `Authorization: Bearer` header is ignored, and tests prove it.
  - Lexik's 401 still carries `WWW-Authenticate: Bearer`. The risks table in `architecture.md` accepts this, so it is not a finding.
  - The Swagger UI asset controller serves files from a double allow-list (the route requirement plus a file map). It cannot be used for path traversal.
- **API checks outside `backend/`**
  - `smoke/prod-smoke.sh` uses the new endpoints. It also checks that the docs are 404 before and after sign-in, and that no `Domain` attribute is set on the cookie.
  - The `docker-compose.e2e.yml` healthcheck now probes `/api/users/me`.
  - I did not run the smoke test myself; the verifier runs it.

## Findings

- [low] backend/tests/Integration/Shared/OpenApi/ApiDocsDevTest.php:19 — the test extends `KernelTestCase`, not `ApiTestCase` — AGENTS.md "Verification" convention (integration tests extend `ApiTestCase`) — extend `ApiTestCase`, or document in the class why the dev-kernel test cannot (it boots the real dev kernel through `EnvironmentKernel`, so the observation is still black-box)
- [low] backend/tests/Integration/Shared/OpenApi/ApiDocsDevTest.php:78 — the read-only check (405) asserts only the status and the `Allow` header, not the structured error body — Advanced rules (structured errors), test completeness — also assert the `{code, message}` JSON body and the `application/json` content type
- [low] backend/tests/Integration/Shared/AccessControlTest.php:59 — the test accepts either 401 or 404 for paths that share the docs prefix, which proves "not served" but is loose — test precision — assert the exact status each path is expected to return
- [low] backend/src/Identity/Infrastructure/Http/CreateSessionController.php:28 — the request schema declares `minLength: 1` for `email` and `password`, but the server answers 401, not 400, for an empty value (a deviation documented in be-changes.md and covered by the 401 description) — contract clarity — keep the 401 description in sync with this behaviour, or reconsider whether `minLength` misleads clients

## Task coverage

| Task | Description | Implemented | Tested | Evidence |
|---|---|---|---|---|
| T-1 | `POST /api/sessions` signs in and sets `__Host-jwt` | yes | yes | `SessionTest`: cookie flags; 401 for a wrong password or an unknown user; 400/401/415 for invalid input; signing in twice; Bearer ignored; 405 for GET/PUT/DELETE. Also `AccessControlTest`. |
| T-2 | `DELETE /api/sessions/current` signs out and clears the cookie | yes | yes | `SessionTest`: 204 with a cleared cookie; 401 without a session or with an invalid token; a second sign-out gives 401; 405 for GET/POST, with the session still working afterwards. |
| T-3 | `GET /api/users/me` returns the signed-in user | yes | yes | `CurrentUserTest`: the exact user; two different users; no cookie; a tampered token; an expired token; Bearer ignored. |
| T-4 | Remove `/api/login_check`, `/api/me`, `/api/logout` | yes | yes | `RemovedEndpointsTest` (404 JSON); `ApiErrorsTest`; the `AccessControlTest` sweep. |
| T-5 | Generated OpenAPI 3.1 document | yes | yes | `OpenApiDocumentTest`: valid against the 3.1 meta-schema; all operations present; closed schemas; cookie security scheme; no bearer scheme; no test or docs paths. |
| T-6 | Contract test: the spec matches the API | yes | yes | `OpenApiContractTest`: a two-way route check; every documented status except 500 is provoked and validated; request bodies are validated; real 404/405/500 responses are validated. |
| T-7 | Swagger UI and the spec at `/api/docs` (dev only) | yes | yes | `ApiDocsDevTest`: the served spec equals the generated one; the UI loads same-origin only; assets return 200; POST/PUT/DELETE return 405. Also the dev prefix checks in `AccessControlTest`. |
| T-8 | No docs in production (404) | yes | yes | `ApiDocsAbsentTest`: the prod router has no docs route; 404 JSON with and without a session. The Dockerfile sets `APP_ENV=prod APP_DEBUG=0`. Checked again by the smoke test. |
| T-9 | e2e healthcheck on the new endpoint | yes | yes | `docker-compose.e2e.yml` probes `/api/users/me`. Checked statically; the e2e run happens after the FE stage. |
| T-10 | Production smoke test on the new endpoints | yes | yes | `smoke/prod-smoke.sh` is updated; be-changes.md reports 15 PASS. The verifier runs it. |
| T-11 | Logging without PII; QA green | yes | yes | `SessionLoggingTest`; `composer qa` passed in my own run. |

T-12 to T-15 are frontend tasks and T-16 is the verification task. They are outside the scope of the backend review.
