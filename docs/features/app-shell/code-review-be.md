---
feature: app-shell
stage: be-review
status: PASS
findings: { critical: 0, high: 0, medium: 0, low: 0 }
---

# Backend code review: app-shell

## Summary

Verdict: **PASS**. The feature has no backend change, as planned (plan T-1, NFR-14, architecture ADR-11). The existing Identity endpoints (`POST /api/login_check`, `GET /api/me`, `POST /api/logout`) and the shared JSON error handling cover what the frontend needs. Integration tests already in the suite prove each BE row of the correctness matrix.

What I checked myself, without relying on `be-changes.md`:

- `git diff main --stat -- backend/` and `git status --porcelain -- backend/` print nothing. The backend commit `e49a71e` touches only files under `docs/features/app-shell/`. No source, test, migration, `composer.json`/`composer.lock`, tool config (`phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml`, `deptrac.contexts.yaml`) or `qa` script changed, and no suppression or baseline was added.
- I read `tests/Integration/Identity/SessionTest.php` and `tests/Integration/Shared/ApiErrorsTest.php`. Every test the matrix names exists and checks what a client observes: status, body, `Set-Cookie` attributes, later responses, and the recorded error log. They extend `ApiTestCase` and use no test doubles of our own code. `RecordingLogger` is a log sink that the test reads; it is not a double.
- I ran `docker compose run --rm backend composer qa` (`@lint` → `@analyse` → `@test`). Composer stops the chain at the first failing step, and the run reached PHPUnit and passed, so every step exited 0:

| Tool | Result |
|---|---|
| PSR-4 check (`dump-autoload --strict-psr --strict-ambiguous`) | 6955 classes, no PSR-4 warnings |
| PHP-CS-Fixer (PSR-12 / PER-CS + Symfony) | Found 0 of 18 files that can be fixed |
| PHPStan (level max + strict) | [OK] No errors |
| PHPMD (`phpmd.xml`) | no violations; the chain continued past it |
| Deptrac layers (`deptrac.yaml`) | Violations 0, Errors 0 (Allowed 40) |
| Deptrac bounded contexts (`deptrac.contexts.yaml`) | Violations 0, Errors 0 |
| phpcpd | No code clones found |
| PHPUnit (architecture + integration, `mysql-test`) | OK (22 tests, 96 assertions) |

With no backend code changed, the remaining backend checks (domain free of Symfony/Doctrine, SOLID, N+1, pagination, transactions, idempotency, migrations, structured errors and logging, OWASP input validation, authN/authZ) find no new code to review. The code they would apply to already passes Deptrac and the architecture tests (`BoundedContextsTest`, `TestStrategyTest`). The contract the frontend depends on is covered by integration tests for the success path and the 401 and 405 failure paths, plus 500 for server errors.

## Findings

None. There are no critical, high, medium or low findings.

## Task coverage

| Task | Requirement (matrix) | Implemented | Tested | Evidence |
|---|---|---|---|---|
| T-1 | FR-4: sign-in returns 204, empty body, `__Host-jwt` cookie | yes (existing) | yes | `SessionTest::signingInSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken` |
| T-1 | FR-6: wrong-credentials contract (401 JSON, no cookie) | yes (existing) | yes | `SessionTest::aWrongPasswordIsRejectedWithoutACookie` |
| T-1 | FR-6: server-error contract (500 JSON, no details) | yes (existing) | yes | `ApiErrorsTest::aServerErrorIs500JsonWithoutDetails` |
| T-1 | FR-9: 401 JSON without a session | yes (existing) | yes | `SessionTest::withoutACookieTheApiAnswers401` |
| T-1 | FR-16: `/api/me` returns only email and roles | yes (existing) | yes | `SessionTest::theCookieIdentifiesTheSignedInUser` |
| T-1 | FR-17: logout returns 204, clears the cookie, next `/api/me` is 401 | yes (existing) | yes | `SessionTest::loggingOutExpiresTheCookieAndEndsTheSession` |
| T-1 | NFR-7: no token in the body, Authorization header ignored | yes (existing) | yes | `SessionTest::aTokenInTheAuthorizationHeaderIsIgnored`, `...ReturnsNoToken` |
| T-1 | NFR-7: `GET /api/logout` returns 405 | yes (existing) | yes | `SessionTest::logoutRequiresPost` |
| T-1 | NFR-9: error log holds only `exception_class` and `path` | yes (existing) | yes | `ApiErrorsTest::aServerErrorIs500JsonWithoutDetails` |
| T-1 | NFR-14: no backend change (static) | yes | yes | `git diff main -- backend/` is empty (checked by the reviewer) |
| T-1 | NFR-14: backend structure holds (architecture) | yes | yes | `BoundedContextsTest`, `TestStrategyTest` passed in the reviewer's `composer qa` run |

T-1 is the only BE task in the plan. T-2 to T-18 belong to the frontend and T-19 to the verifier.
