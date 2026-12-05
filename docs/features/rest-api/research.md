---
feature: rest-api
stage: research
status: DONE
open_questions: 0
---

# Research: rest-api

## Goal

Make the backend a REST API described by OpenAPI 3.1, as the backend API rule in `AGENTS.md` requires:

1. Replace the three authentication endpoints with REST resources, keeping every security property.
2. Move the frontend `users` module and the production smoke test to the new endpoints, with no change in UI behaviour.
3. Generate an OpenAPI 3.1 spec from the code and prove by an integration test that it matches the real API.
4. Serve Swagger UI and the spec in the dev environment only.

Out of scope: document upload and expense insights (roadmap features 3 and 4).

## Functional requirements

The paths for FR-1 to FR-3 are the ones the task gives as its example.

- FR-1: `POST /api/sessions` signs in with `email` and `password` in a JSON body and sets the `__Host-jwt` cookie — P0 — BE
- FR-2: `DELETE /api/sessions/current` signs out and clears the `__Host-jwt` cookie — P0 — BE
- FR-3: `GET /api/users/me` returns the signed-in user (today `{email, roles}`) and answers 401 without a valid session — P0 — BE
- FR-4: `POST /api/login_check`, `GET /api/me` and `POST /api/logout` no longer exist — P0 — BE
- FR-5: Errors on the API stay structured JSON `{"code", "message"}` with correct status codes, including wrong password (401, message `Invalid credentials.`, which the UI shows), missing session (401), unknown route (404), wrong method (405) and server error (500 without details) — P0 — BE
- FR-6: The frontend `users` module uses the new endpoints for sign-in, sign-out and the session check — P0 — FE
- FR-7: UI behaviour is unchanged: sign-in, wrong-password message, session check with retry, sign-out, sign-out failure message, and a 401 on sign-in or sign-out not being treated as an expired session — P0 — FE
- FR-8: `smoke/prod-smoke.sh` checks the new endpoints, including the cookie flags and the empty sign-in body — P0 — BE
- FR-9: An OpenAPI 3.1 spec is generated from the code and describes every endpoint, request body, response body and status code — P0 — BE
- FR-10: The spec describes the cookie authentication (the `__Host-jwt` cookie) and which operations require it — P0 — BE
- FR-11: An integration test proves the spec matches the real API — P0 — BE
- FR-12: Swagger UI and the spec are served in the dev environment (for example under `/api/docs`) — P1 — BE
- FR-13: In production, Swagger UI, its assets and the spec do not exist: requests answer 404 — P0 — BE
- FR-14: Existing integration and end-to-end tests are moved to the new endpoints and keep their guarantees — P0 — BE and FE
- FR-15: `smoke/prod-smoke.sh` checks that the docs and spec paths answer 404 in the production stack — P0 — BE
- FR-16: The backend health check in `docker-compose.e2e.yml` uses a new endpoint instead of `/api/me` — P1 — BE

## Non-functional requirements

- NFR-1 (security): The JWT travels only in the `__Host-jwt` cookie with HttpOnly, Secure, SameSite=Strict, Path `/` and no Domain. It never appears in a response body, header other than `Set-Cookie`, or URL, and the `Authorization` header stays ignored. The token lifetime stays 3600 s.
- NFR-2 (security): No state change on `GET`. Sign-in is accepted only by `POST`, sign-out only by `DELETE`.
- NFR-3 (security, OWASP): Public access is limited to exactly what needs it: sign-in, and the docs routes in dev. Every other `/api` route requires authentication.
- NFR-4 (security): The docs must be closed by default outside dev, not only hidden by the web server.
- NFR-5 (idempotency): Mutations stay safe to repeat. Repeating sign-in only issues a new cookie; repeating sign-out changes no server state.
- NFR-6 (logging): Structured logging without passwords, tokens, cookies or PII.
- NFR-7 (architecture): Hexagonal/DDD and SOLID. HTTP concerns live in `<Context>/Infrastructure/`; `Shared` depends on no context and holds no business rules; contexts use each other only through `Contract/` or integration events; PSR-4 and PSR-12 / PER-CS.
- NFR-8 (static analysis): `docker compose run --rm backend composer qa` and `docker compose run --rm frontend npm run qa` report zero errors (ESLint zero warnings), with unchanged tool configs and no suppressions. Complexity and size limits and the no-duplication rules apply.
- NFR-9 (frontend standards): Strict TypeScript without `any` or unchecked casts; the module structure (`api.ts`, `redux/`, `index.ts`), side effects in sagas; SCSS only.
- NFR-10 (accessibility): The UI keeps WCAG 2.1 AA; the existing axe checks keep passing.
- NFR-11 (testing): Evidence comes only from `integration`, `e2e`, `architecture` or `static` tests. No unit tests and no test doubles of our own code. Every requirement has a matrix row.
- NFR-12 (compatibility): New dependencies must work with PHP 8.5 and Symfony 7.3 (`backend/composer.json`) and with the production install `composer install --no-dev`.
- NFR-13 (clean code): No dead code remains from the old endpoints (routes, config, comments, constants).

Advanced rules that do not apply: pagination (there are no list endpoints), N+1 queries, transaction boundaries and migrations (no schema change is needed).

## Constraints and risks

Constraints:

- Only the `Identity` and `Shared` contexts exist; neither has `Domain/` or `Application/` layers (`backend/src/`).
- `backend/composer.json` has no OpenAPI, serializer, validator, Twig or asset package. Spec generation and Swagger UI need new dependencies or own code; the choice belongs to the architect.
- Bundles are registered in code in `backend/src/Kernel.php` (there is no `bundles.php`). A docs bundle installed as `require-dev` must not be registered in prod.
- The integration test runs in the `test` environment (`backend/phpunit.xml.dist`), while the docs are served in `dev`. Spec generation must be testable in `test`.
- `frontend/nginx.conf` sends `/api/` to the backend and everything else to the SPA, which answers 200. The docs paths, including any Swagger UI assets, must be under `/api` to be 404 in production. `frontend/vite.config.ts` likewise proxies only `/api` in dev.
- The BE stage owns the API checks outside `backend/` (human decision on the former OQ-1): it updates `smoke/prod-smoke.sh` and the backend health check in `docker-compose.e2e.yml`, lists them under `## Changed files`, and the backend reviewer reviews them (`AGENTS.md`, `orchestrator/src/pipeline.ts`, `orchestrator/src/git.ts`).
- No client generation from the spec was requested.

Risks:

- Route patterns: the login firewall and public access rule are prefix patterns on `^/api/login` (`backend/config/packages/security.yaml`). An unanchored `^/api/sessions` would also make `/api/sessions/current` public and put it in the login firewall.
- Sign-in method: `api_login_check` declares no `methods` (`backend/config/routes.yaml`). A `GET` with a JSON body may sign in today (not verified). The new route must be limited to `POST` and tested.
- Non-JSON or malformed sign-in requests are handled by Symfony's `json_login` or fall through to a route without a controller. Their real status codes are not verified; the spec must describe observed behaviour.
- Spec completeness: sign-in is handled by the security firewall, not a controller, and firewall 401s and the 404/405/500 bodies come from Lexik and `ApiExceptionSubscriber`. A code-driven generator is unlikely to find them on its own.
- Spec test strength: a one-way check can miss undocumented routes. Both directions matter (every route has an operation and the reverse), as does checking real responses against the schemas. The test-only route `/api/test/failure` (`backend/config/routes.yaml`, `when@test`) must not appear in the spec.
- OpenAPI version: some generators produce 3.0 by default; 3.1 is required.
- Status codes: sign-in and sign-out answer 204 today and `me` 200. `AGENTS.md` asks for standard status codes and the task does not ask for a change; the architect decides whether any changes.
- Sign-out needs a valid session today (401 otherwise, which the UI treats as signed out). Changing that changes behaviour. The JWT is stateless, so sign-out clears the cookie but revokes nothing.
- Swagger UI adds HTML and scripts on the API origin in dev. Self-hosted assets avoid trusting a third-party CDN. It needs an exception to the JSON-only, authenticated treatment of `/api`.
- "Try it out" with a Secure cookie works on the Vite HTTPS origin (`https://localhost:5173`, which proxies `/api`); on plain HTTP port 8000 it depends on the browser's localhost exception.
- `backend/public/index.php` defaults `APP_ENV` to `dev` when unset, and `backend/Dockerfile` sets no `APP_ENV`. A production image run without `docker-compose.prod.yml` would count as dev (relevant to NFR-4).
- Known gaps accepted earlier and not part of this task: no login throttling, no security headers or CSP (`docs/features/app-shell/plan.md`).
- The health check in `docker-compose.e2e.yml:59` succeeds for any HTTP status, because `get_headers` returns a result even for 404. A stale path would not fail the stack, so FR-16 needs a static check.
- Between the BE and FE stages the frontend still calls the removed endpoints, so the end-to-end suite is expected to pass only after the FE stage.
- `.claude/agents/be-implementer.md:66`, `.claude/agents/fe-implementer.md:67` and `.claude/agents/verifier.md:16` name the old endpoints. The task overrides them. No pipeline role may write `.claude/`, so a human should update these files, or later agents may follow the old text.

## Code context

Backend:

- `backend/config/routes.yaml` — YAML routes `api_login_check`, `api_me` (GET), `api_logout` (POST), and the test-only failure route.
- `backend/config/packages/security.yaml` — `login` firewall with `json_login` (`check_path: /api/login_check`, `email`, `password`), stateless JWT `api` firewall, access control.
- `backend/config/packages/lexik_jwt_authentication.yaml` — cookie-only extractor, cookie flags, TTL, token removed from the body.
- `backend/config/services.yaml` — parameter `app.jwt_cookie: '__Host-jwt'`.
- `backend/src/Identity/Infrastructure/Http/MeController.php` — current "me" endpoint.
- `backend/src/Identity/Infrastructure/Http/LogoutController.php` — 204 and cookie removal.
- `backend/src/Identity/Infrastructure/Security/User.php` — user entity; its comment names `/api/login_check`.
- `backend/src/Identity/Infrastructure/Cli/CreateUserCommand.php` — the only way to create users.
- `backend/src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php` — JSON error shape for everything under `/api`.
- `backend/src/Kernel.php`, `backend/composer.json` — bundle registration and dependencies.
- `backend/deptrac.yaml`, `backend/deptrac.contexts.yaml` — layer and context rules. The `Framework` layer collects only `Symfony`, `Doctrine` and `Lexik` namespaces.

Backend tests:

- `backend/tests/Integration/ApiTestCase.php` — sign-in helper uses `/api/login_check`.
- `backend/tests/Integration/Identity/SessionTest.php` — cookie flags, empty body, 401s, ignored `Authorization` header, logout, `GET` logout answering 405.
- `backend/tests/Integration/Shared/ApiErrorsTest.php` — 404, 405 (uses `DELETE /api/me`), 500.
- `backend/tests/Architecture/TestStrategyTest.php`, `backend/tests/Architecture/BoundedContextsTest.php` — enforced test and context rules.

Frontend:

- `frontend/src/features/users/api.ts` — `LOGIN_PATH`, `LOGOUT_PATH`, `ME_PATH`, `PUBLIC_PATHS`.
- `frontend/src/features/users/types.ts` — `User {email, roles?}`; comments name old paths.
- `frontend/src/features/users/redux/sagas.ts` — sign-in, sign-out and session-check flows.
- `frontend/src/shared/api/client.ts` — axios base `/api`; public paths are matched by exact URL, not by method.
- `frontend/src/main.tsx` — wires the public paths into the client.
- `frontend/vite.config.ts` — dev proxy for `/api`.
- `frontend/e2e/users.spec.ts` — path constants, a request count on `POST` logout, `request.get('/api/me')`.
- `frontend/e2e/helpers.ts`, `frontend/e2e/app.spec.ts`, `frontend/e2e/design-system.spec.ts` — route patterns on `**/api/me`.

Deployment and smoke:

- `smoke/prod-smoke.sh` — calls all three old endpoints; its `request` helper accepts any method. It has no docs or spec check.
- `docker-compose.e2e.yml:59` — backend health check on `/api/me`.
- `docker-compose.prod.yml`, `docker-compose.smoke.yml` — `APP_ENV: prod`; `docker-compose.yml` and `docker-compose.e2e.yml` use `dev`.
- `orchestrator/src/pipeline.ts:87` — the backend implementer's write scope includes `smoke/` and `docker-compose.e2e.yml`.
- `orchestrator/src/git.ts:40` — the orchestrator commits both.

## Open questions

None
