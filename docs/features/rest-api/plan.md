---
feature: rest-api
stage: plan
status: DONE
---

# Plan: rest-api

## Scope summary

Turn the three authentication endpoints into REST resources, move every client of them, describe the API with an OpenAPI 3.1 spec generated from the code, and serve the spec and Swagger UI in dev only.

| Old | New | Success status (as today) |
|---|---|---|
| `POST /api/login_check` | `POST /api/sessions` | 204 |
| `POST /api/logout` | `DELETE /api/sessions/current` | 204 |
| `GET /api/me` | `GET /api/users/me` | 200 `{email, roles}` |

The architect decides whether any status code changes (research, "Status codes"). If one does, the acceptance criteria below follow `architecture.md`. The architect also chooses the spec generator, the schema validator, how Swagger UI is served and the exact docs paths under `/api` (this plan uses `/api/docs` for the UI).

Out of scope: document upload, expense insights, client generation from the spec, login throttling, security headers and CSP, token revocation. No database schema change.

Items marked **extension** go beyond what research requires.

## Tasks

Each line reads: ID | area | priority | agent | dependencies | requirements. "Integration" means a test in `backend/tests/Integration/`, "e2e" a Playwright test in `frontend/e2e/`.

### Backend

1. **T-1** | BE | P0 | `be-implementer` | deps: none | FR-1, NFR-1, NFR-2, NFR-5, NFR-7
   Sign in with `POST /api/sessions`.
   Acceptance (integration):
   - Correct JSON `email` and `password` answer 204 with an empty body and a `__Host-jwt` cookie that is HttpOnly, Secure, SameSite=Strict, Path `/`, without Domain, with Max-Age 3600.
   - The token appears in no body, URL or header other than `Set-Cookie`.
   - A wrong password answers 401 `{"code":401,"message":"Invalid credentials."}` and sets no cookie.
   - `GET`, `PUT` and `DELETE /api/sessions`, including a `GET` with a valid JSON credentials body, answer 405 JSON and set no cookie.
   - A non-JSON body, malformed JSON and a missing field each answer a 4xx JSON `{code, message}` error and set no cookie. A request that answers 500 or a non-JSON body today is fixed, not documented.
   - Signing in twice answers 204 both times.
   - Public access and the login firewall match exactly `/api/sessions` (anchored), so `/api/sessions/current` stays authenticated.

2. **T-2** | BE | P0 | `be-implementer` | deps: T-1 | FR-2, NFR-1, NFR-2, NFR-5
   Sign out with `DELETE /api/sessions/current`.
   Acceptance (integration):
   - With a session: 204, empty body, the `__Host-jwt` cookie cleared with HttpOnly, Secure, SameSite=Strict; a following `GET /api/users/me` answers 401.
   - Without a session, including a repeated sign-out: 401 JSON.
   - `GET /api/sessions/current` with a session answers 405 and leaves the session usable; `POST` answers 405.

3. **T-3** | BE | P0 | `be-implementer` | deps: T-1 | FR-3, NFR-1, NFR-3
   Signed-in user at `GET /api/users/me`.
   Acceptance (integration):
   - With the cookie: 200 and exactly `{email, roles}` (no password hash or other field).
   - Without a cookie, with an invalid or expired token, or with the token only in `Authorization: Bearer`: 401 JSON.

4. **T-4** | BE | P0 | `be-implementer` | deps: T-1, T-2, T-3 | FR-4, FR-5, FR-14, NFR-3, NFR-13
   Remove the old endpoints and move the backend tests.
   Acceptance:
   - Integration: `/api/login_check`, `/api/me` and `/api/logout` answer 404 JSON, with and without a session, and set no cookie.
   - Integration: unknown route 404, wrong method 405 and server error 500 (no internals) keep the shape `{code, message}`.
   - Integration: only `POST /api/sessions` (and the dev docs routes, T-7) answers anonymously; every other route in the router answers 401 without a cookie (the test-only failure route included).
   - `ApiTestCase`, `SessionTest` and `ApiErrorsTest` use the new paths and keep every existing guarantee.
   - Static: no old path or route name remains in `backend/` source, config, tests or comments, except in the tests that prove removal.

5. **T-5** | BE | P0 | `be-implementer` | deps: T-1, T-2, T-3 | FR-9, FR-10, NFR-7, NFR-12
   Generate the OpenAPI 3.1 spec from the code.
   Acceptance (integration, in the `test` environment):
   - The generated document has `openapi` 3.1.x and validates as an OpenAPI 3.1 document.
   - It describes all three operations, including sign-in, which the firewall handles: request body (`email`, `password`, both required), every response status each operation can return, response bodies, and the `Set-Cookie` header on sign-in and sign-out.
   - One reusable error schema `{code, message}` covers 401, 400-class sign-in errors, 404, 405 and 500; the API-wide errors (404, 405, 500) are described in the document.
   - Object schemas list their required properties and forbid additional ones, so schema validation can fail.
   - A cookie security scheme (`apiKey`, in `cookie`, name `__Host-jwt`) applies to `GET /api/users/me` and `DELETE /api/sessions/current`; `POST /api/sessions` declares no security requirement. No bearer scheme appears.
   - The test-only route `/api/test/failure` and the docs routes are not in the spec.
   - Static: operation descriptions live in the owning context's `Infrastructure/`; `Shared` references no context; no hand-written full spec file is committed as the source.

6. **T-6** | BE/test | P0 | `be-implementer` | deps: T-5 | FR-11, NFR-11
   Integration test that proves the spec matches the real API.
   Acceptance:
   - Route check in both directions: every application route and method under `/api` has an operation, and every operation has a route. Exclusions (test-only and docs routes) are listed explicitly in the test, so a new undocumented route fails it.
   - Every documented operation is called over real HTTP. Every documented status code of each operation except 500 is provoked; each real status is documented, and each body, content type and documented header matches the spec (an empty body where none is documented).
   - The sign-in request the test sends validates against the documented request schema.
   - Real 404, 405 and 500 responses (500 through the test-only route) validate against the error schema.
   - Operations marked as secured answer 401 without a cookie; the unsecured one does not require a cookie.
   - No test doubles of our own code; a schema validator, if added, is a library in `require-dev`.

7. **T-7** | BE | P1 | `be-implementer` | deps: T-5 | FR-12, NFR-3, NFR-12
   Serve the spec and Swagger UI in dev.
   Acceptance:
   - Integration (kernel booted in `dev`): anonymous `GET` of the spec answers 200 with the same document T-5 checks; anonymous `GET /api/docs` answers 200 HTML that loads that spec; every asset the page references answers 200 and is under `/api`.
   - Integration: the docs routes accept no state-changing method.
   - Static: Swagger UI assets are self-hosted; the page references no third-party origin or online validator (**extension**: research names this as a risk, not a requirement).
   - The exception to authentication and to JSON-only responses covers the docs paths only, with anchored patterns.

8. **T-8** | BE | P0 | `be-implementer` | deps: T-7 | FR-13, NFR-4, NFR-12
   Docs closed by default outside dev.
   Acceptance:
   - Docs routes, docs public access rules and docs-only bundles are enabled only when the environment is `dev` (an allow-list, not a "not prod" check).
   - Integration (kernel booted outside `dev`): the spec, the UI and asset paths answer 404 JSON, with and without a session.
   - The production image builds and boots with `composer install --no-dev`: no prod code path needs a dev-only package (proven by T-10).
   - `backend/Dockerfile` sets `APP_ENV=prod` in the `prod` stage, so the image without compose is not treated as dev (**extension**; static check).

9. **T-9** | BE | P1 | `be-implementer` | deps: T-3 | FR-16
   Health check in `docker-compose.e2e.yml`.
   Acceptance (static): the backend health check requests `/api/users/me` and no longer `/api/me`; the e2e stack starts healthy. The check succeeds for any HTTP status, so the static check of the path is the evidence.

10. **T-10** | BE/test | P0 | `be-implementer` | deps: T-1, T-2, T-3, T-4, T-8 | FR-8, FR-13, FR-15, NFR-1
    Production smoke test, `smoke/prod-smoke.sh`.
    Acceptance (run through `docker-compose.smoke.yml`):
    - Keeps every present check, on the new endpoints: 401 without a session, wrong password 401, sign-in 204 with all four cookie attributes and an empty body, user 200, unknown route 404, sign-out 204 followed by 401.
    - Adds: no Domain attribute on the cookie.
    - Adds: `/api/docs`, the spec path and one Swagger UI asset path answer 404, both before sign-in and with the session.
    - Each check prints a PASS line to `$SMOKE_REPORT`; the script exits non-zero on the first failure.

11. **T-11** | BE/docs | P2 | `be-implementer` | deps: T-1 to T-10 | NFR-6, NFR-8, NFR-12, NFR-13
    Quality, logging and notes.
    Acceptance:
    - `docker compose run --rm backend composer qa` reports zero errors, with no change to tool configs and no suppressions.
    - Static: new or changed logging records no password, token, cookie or email.
    - Comments name the new endpoints.
    - `be-changes.md` records each new dependency with its reason, the docs URLs, how to open them in dev (`https://localhost:5173/api/docs` through the Vite proxy), the changed files outside `backend/`, and each tool result.

### Frontend

12. **T-12** | FE | P0 | `fe-implementer` | deps: T-1, T-2, T-3 | FR-6, FR-7, NFR-1, NFR-9, NFR-13
    Move the `users` module to the new endpoints.
    Acceptance:
    - `api.ts` calls `POST /sessions`, `DELETE /sessions/current` and `GET /users/me` (paths relative to `/api`).
    - A 401 from sign-in or sign-out is still not treated as an expired session; a 401 from `GET /users/me` or any other call behaves as today.
    - No old path remains in `frontend/src`, comments included; no change to components, visible text or state flow.
    - No code reads, stores or sends the token (static).

13. **T-13** | FE/test | P0 | `fe-implementer` | deps: T-12, T-9 | FR-7, FR-14, NFR-1, NFR-10
    Move the end-to-end tests.
    Acceptance:
    - `users.spec.ts`, `helpers.ts`, `app.spec.ts` and `design-system.spec.ts` use the new paths; request counts assert one `POST /api/sessions` and one `DELETE /api/sessions/current`.
    - Route patterns for the session check match the new path, so the delay and block helpers still take effect.
    - The existing assertions stay for: sign-in, wrong-password message, session check with retry, sign-out, sign-out failure message, sign-out after the session ended, cookie flags, token absent from JavaScript, URL and storage, and the axe checks. No test is removed, skipped or loosened.
    - The full e2e suite passes.

14. **T-14** | FE/test | P2 | `fe-implementer` | deps: T-7, T-13 | FR-12
    Browser check of Swagger UI (**extension**).
    Acceptance (e2e, `frontend/e2e/api-docs.spec.ts`, against the dev stack): `/api/docs` renders and lists the three operations, with no request to another origin and no failed asset request. The page is a third-party developer tool, so the product's axe checks do not cover it.

15. **T-15** | FE/docs | P1 | `fe-implementer` | deps: T-12, T-13 | NFR-8, NFR-9
    Frontend quality and notes.
    Acceptance: `docker compose run --rm frontend npm run qa` reports zero errors and zero warnings with unchanged configs and no suppressions; `fe-changes.md` records changed files and each tool result.

### Verification

16. **T-16** | Verify | P0 | `verifier` | deps: T-1 to T-15 | FR-1 to FR-16, NFR-1 to NFR-13
    Prove every matrix row against the running application.
    Acceptance:
    - Backend `composer qa`, frontend `npm run qa`, the e2e suite and the production smoke test all pass.
    - `evidence/` holds the backend JUnit XML, the Playwright report, JUnit XML and screenshots, and a passed `prod-smoke.txt`.
    - `verification.md` has a PASS line per matrix ID linking that evidence, including static evidence for FR-16 and NFR-13.

### Standards and advanced rules coverage

| Rule | Covered by |
|---|---|
| REST resources, methods, status codes, JSON bodies | T-1 to T-4 |
| OpenAPI 3.1 from code, spec-matches-API test, docs in dev only | T-5 to T-8, T-10 |
| Cookie-only JWT, no state change on `GET` | T-1 to T-3, T-10, T-12, T-13 |
| Structured errors | T-1, T-4, T-5, T-6 |
| Idempotent mutations | T-1, T-2 |
| Logging without PII or secrets | T-11 |
| OWASP least public access | T-1, T-4, T-7, T-8 |
| Hexagonal/DDD, bounded contexts, PSR | T-5, T-11 |
| Linters and static analysis, clean code | T-4, T-11, T-15 |
| Frontend loading and error states, WCAG 2.1 AA | T-12, T-13 |
| Pagination, N+1, transactions, migrations, domain invariants, debounced inputs | Not applicable: no list endpoint, query change, multi-step write, schema change, domain rule or new input |

## Execution sequence

1. **BE** (`be-implementer`): T-1 → T-2 → T-3 → T-4 → T-5 → T-6 → T-7 → T-8 → T-9 → T-10 → T-11.
2. **BE review**.
3. **FE** (`fe-implementer`): T-12 → T-13 → T-14 → T-15.
4. **FE review**.
5. **Security review**: cookie properties, public routes and firewall patterns, docs exposure outside dev, new dependencies, logging.
6. **Quality gate**.
7. **Verify** (T-16), then docs.

Between steps 1 and 3 the frontend still calls the removed endpoints, so the e2e suite is expected to pass only after T-13. The BE stage and BE review judge the backend by `composer qa` and the smoke test checks.

## Completion criteria

- The three new endpoints work with every security property, and the three old ones are gone.
- The frontend and the smoke test use only the new endpoints, and the UI behaves as before.
- The generated OpenAPI 3.1 spec describes every endpoint, body, status code and the cookie authentication, and the integration test fails on a mismatch in either direction.
- Spec and Swagger UI work in dev; in production they answer 404.
- `composer qa`, `npm run qa`, the e2e suite and the production smoke test pass with no weakened configs or suppressions.
- No open critical or high finding; every matrix row has PASS evidence.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| A prefix pattern on `^/api/sessions` makes sign-out public or sends it to the login firewall | Anchored patterns (T-1); the route sweep in T-4 |
| The generator misses the firewall-handled sign-in and the errors from Lexik and `ApiExceptionSubscriber` | Explicit descriptions (T-5), checked against real responses (T-6) |
| The spec test passes while proving little (one-way check, open schemas) | Two-way route check, closed schemas, every status provoked (T-5, T-6) |
| 500 cannot be provoked on real operations without test doubles | Documented once as an API-wide error and checked through the test-only route (T-6) |
| A docs package breaks the `--no-dev` production build or is registered in prod | Registration only in `dev` (and in `test` only as far as spec generation needs it) in `Kernel.php`; production smoke run (T-8, T-10) |
| `security.access_control` may not merge across environment-specific files | The architect specifies how the dev-only public rule is declared; T-7 and T-8 test both sides |
| Dev and non-dev behaviour are hard to test from the `test` environment | Integration tests boot a real kernel in the other environment (T-7, T-8); the architect confirms the configuration it needs; production smoke is the second proof |
| New vendor namespaces or Swagger UI assets trip the static tools | Keep descriptions in `Infrastructure/`; no config weakening or suppressions; a rule that is wrong for a case goes to a human |
| The e2e health check passes for any status, hiding a stale path | Static check of the path (T-9) |
| `.claude/agents/be-implementer.md`, `fe-implementer.md` and `verifier.md` still name the old endpoints, and no pipeline role may write `.claude/` | The task and this plan override them for this run; a human should update the three files |
| "Try it out" fails on plain HTTP port 8000 because the cookie is Secure | Use the Vite HTTPS origin; record it in `be-changes.md` (T-11) |
