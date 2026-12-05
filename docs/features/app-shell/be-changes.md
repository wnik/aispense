---
feature: app-shell
stage: be
status: DONE
---

# Backend changes: app-shell

## Summary

The app-shell feature needs no backend changes (plan T-1, NFR-14, architecture ADR-11). It uses three existing Identity endpoints, which already cover everything it needs:

- `POST /api/login_check`: returns 204 and sets the `__Host-jwt` cookie (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`), with no token in the body.
- `GET /api/me`: returns 200 with the signed-in user's `email` and `roles`, or 401 JSON without a session.
- `POST /api/logout`: returns 204, expires the cookie, and returns 405 for `GET`.

This was a verification-only stage. I confirmed:

1. Nothing under `backend/` differs from `main`, either committed or in the working tree (`git diff main --stat -- backend/` and `git status --porcelain -- backend/` both print nothing).
2. Every existing test the correctness matrix names is present: `SessionTest` (7 methods) and `ApiErrorsTest::aServerErrorIs500JsonWithoutDetails`.
3. `docker compose run --rm backend composer qa` passes all tools and tests.

No code, tests, migrations, dependencies or tool configs were added or changed.

## Changed files

- `docs/features/app-shell/be-changes.md`: this report (new).

No file under `backend/` was created or changed.

## Tests

Command: `docker compose run --rm backend composer qa`. Its last step is `composer test`, which runs PHPUnit against the `mysql-test` database, so the full suite ran.

Result: `OK (22 tests, 96 assertions)`. 22 passed, 0 failed, 0 errors, 0 skipped. This covers the architecture tests (`BoundedContextsTest`, `TestStrategyTest`) and all integration tests.

## Static analysis

Command: `docker compose run --rm backend composer qa` (`@lint`, `@analyse`, `@test`). Composer stops a script chain at the first failing step, and PHPUnit (the last step) ran and passed, so every tool exited 0.

| Tool | Result | Errors |
|---|---|---|
| PSR-4 check (`composer dump-autoload --strict-psr --strict-ambiguous`) | "Generated optimized autoload files containing 6955 classes", no PSR-4 warnings | 0 |
| PHP-CS-Fixer (PSR-12 / PER-CS + Symfony) | "Found 0 of 18 files that can be fixed" | 0 |
| PHPStan (level max + strict, Symfony, Doctrine, PHPUnit) | "[OK] No errors" | 0 |
| PHPMD (`phpmd.xml`) | no violations reported | 0 |
| Deptrac layers (`deptrac.yaml`) | Violations 0, Skipped 0, Uncovered 0, Allowed 40, Warnings 0, Errors 0 | 0 |
| Deptrac bounded contexts (`deptrac.contexts.yaml`) | Violations 0, Skipped 0, Uncovered 40, Allowed 0, Warnings 0, Errors 0 | 0 |
| phpcpd | "No code clones found." | 0 |
| PHPUnit | OK (22 tests, 96 assertions) | 0 |

No tool config, `qa` script or test under `tests/Architecture/` was changed. No suppressions or baselines were added, and no exceptions are needed.

## Task coverage

| Task | Requirement (matrix) | Test(s) proving it |
|---|---|---|
| T-1 | FR-4: sign-in sets the cookie and returns no token | `Identity\SessionTest::signingInSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken` |
| T-1 | FR-6: wrong-credentials contract | `Identity\SessionTest::aWrongPasswordIsRejectedWithoutACookie` |
| T-1 | FR-6: server-error contract | `Shared\ApiErrorsTest::aServerErrorIs500JsonWithoutDetails` |
| T-1 | FR-9: 401 without a session | `Identity\SessionTest::withoutACookieTheApiAnswers401` |
| T-1 | FR-16: `/api/me` identifies the user | `Identity\SessionTest::theCookieIdentifiesTheSignedInUser` |
| T-1 | FR-17: logout ends the session | `Identity\SessionTest::loggingOutExpiresTheCookieAndEndsTheSession` |
| T-1 | NFR-7: no token accepted from a header; empty sign-in body | `Identity\SessionTest::aTokenInTheAuthorizationHeaderIsIgnored`, `...ReturnsNoToken` |
| T-1 | NFR-7: logout cannot be triggered by `GET` | `Identity\SessionTest::logoutRequiresPost` |
| T-1 | NFR-9: error log holds no sensitive detail | `Shared\ApiErrorsTest::aServerErrorIs500JsonWithoutDetails` |
| T-1 | NFR-14: no backend change (static) | `git diff main -- backend/` is empty; tool results above |
| T-1 | NFR-14: backend structure holds (architecture) | `Architecture\BoundedContextsTest`, `Architecture\TestStrategyTest` via `composer qa` |
