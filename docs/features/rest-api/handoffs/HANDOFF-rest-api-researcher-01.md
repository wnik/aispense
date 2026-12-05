# HANDOFF rest-api / researcher / 01

## 1. Project goal

Run the **research** stage for feature `rest-api` and write `docs/features/rest-api/research.md` (frontmatter: `feature: rest-api`, `stage: research`, `status`, `open_questions`; sections `## Goal`, `## Functional requirements` (e.g. `FR-1: … — P0 — BE`), `## Non-functional requirements`, `## Constraints and risks`, `## Code context` (file references), `## Open questions` ("None" if none)). No placeholders; no implementation plan. Write only inside `docs/features/rest-api/`.

Task description (from orchestrator): Make the backend a REST API described by OpenAPI, as AGENTS.md requires.
1. Redesign auth endpoints as REST resources, e.g. `POST /api/sessions` (sign in, sets `__Host-jwt`), `DELETE /api/sessions/current` (sign out, clears it), `GET /api/users/me`; remove `POST /api/login_check`, `GET /api/me`, `POST /api/logout`. Keep every security property: JWT only in HttpOnly, Secure, SameSite=Strict `__Host-jwt` cookie, never in body/header/URL; structured JSON errors with correct status codes; no state change on GET.
2. Switch the frontend (users module) and `smoke/prod-smoke.sh` to the new endpoints; existing UI behaviour must not change.
3. OpenAPI 3.1 spec generated from the code describing every endpoint, request/response body, status code and cookie authentication; an integration test proves the spec matches the real API.
4. Swagger UI and spec served in dev only (e.g. `/api/docs`); in production they must not exist (404).

Roadmap: app-shell (done) → rest-api (this) → document-upload → expense-insights. Do not build features 3 and 4.

## 2. Current implementation state

Investigation is essentially complete. `research.md` has NOT been written yet. Next action is to write it from the facts below; no further broad exploration needed.

### Code facts (backend)
- `backend/config/routes.yaml`: `api_login_check` `/api/login_check` (no `methods`, no controller); `api_me` GET → `Identity/Infrastructure/Http/MeController` (body `{email, roles}`); `api_logout` POST → `LogoutController` (204 + clearCookie path `/`, secure, httpOnly, strict; uses param `app.jwt_cookie`); `when@test` `/api/test/failure` → `tests/Integration/Shared/Fixture/FailingController`. Routes are YAML, not attributes.
- `backend/config/packages/security.yaml`: firewall `login` pattern `^/api/login`, json_login `check_path: /api/login_check`, username_path `email`, password_path `password`, Lexik success/failure handlers; firewall `api` `^/api` stateless jwt; access_control `^/api/login` PUBLIC_ACCESS, `^/api` IS_AUTHENTICATED_FULLY. No `login_throttling`.
- `lexik_jwt_authentication.yaml`: token_ttl 3600, user_id_claim email, authorization_header extractor disabled, cookie extractor only, `set_cookies` strict/path `/`/secure/httpOnly, `remove_token_from_body_when_cookies_used: true`. Sign-in answers 204 with empty body.
- `config/services.yaml`: param `app.jwt_cookie: '__Host-jwt'`; `App\: ../src/` autowired; test logger override.
- `framework.yaml`: `session: true`, `csrf_protection: true`, test mode.
- `src/Kernel.php`: bundles registered in code (Framework, Security, Doctrine, Migrations, Lexik; DAMA in test only). No `bundles.php`. No Twig, asset, serializer-based API, validator or OpenAPI package in `composer.json` (require: framework-bundle ^7.3, security-bundle, console, doctrine, migrations, lexik ^3.2, yaml; PHP >=8.5). Some of serializer/validator/twig appear in composer.lock only as constraints; a new dependency is needed (or own generator).
- `src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php`: every exception under `/api` prefix → `{"code": status, "message": statusText}` (JSON), non-HTTP exceptions 500 + log. Firewall 401 bodies come from Lexik with same shape; wrong password `{"code":401,"message":"Invalid credentials."}` (the UI shows this server message).
- `src/Identity/Infrastructure/Security/User.php`: Doctrine attribute entity (table `users`), docblock mentions POST /api/login_check; roles `['ROLE_USER']`. `Identity/Infrastructure/Cli/CreateUserCommand.php` is the only way to create users. Only contexts: `Identity`, `Shared`; no Domain/Application layers yet. One migration `backend/migrations/Version20261205143302.php`; no schema change needed.
- `public/index.php`: APP_ENV defaults to `dev` and APP_DEBUG to true when unset (relevant for fail-open of docs; prod compose and Dockerfile: compose sets APP_ENV=prod; the Dockerfile itself sets none). Prod image installs `composer install --no-dev` (so a dev-only docs bundle can be require-dev, but then Kernel must register it only in dev; the spec generation for the integration test runs in `test` env).
- Deptrac: `deptrac.yaml` layers (Framework collector `^(Symfony|Doctrine|Lexik)\\` only — a new vendor namespace such as OpenApi/Nelmio is not collected by it); Application may use Domain/Contract/Psr. `deptrac.contexts.yaml`: Shared depends on no context (so a spec in Shared must not reference Identity classes). `tests/Architecture/BoundedContextsTest.php` and `TestStrategyTest.php` (only Architecture/ and Integration/, Integration tests extend KernelTestCase, no doubles).
- QA: PHP-CS-Fixer (`.php-cs-fixer.dist.php`, covers config/, excludes reference.php), PHPStan level max over src, tests, migrations, PHPMD, phpcpd. `phpunit.xml.dist` env `test`, failOnDeprecation/Warning true. `tests/bootstrap.php` builds test DB via migrations and throwaway keys.

### Tests that use old endpoints
- `tests/Integration/ApiTestCase.php:52` signIn → `/api/login_check`.
- `tests/Integration/Identity/SessionTest.php`: 204 empty body, cookie flags (HttpOnly, Secure, Strict, path `/`, no Domain, MaxAge 3600), wrong password 401, `{email, roles:['ROLE_USER']}`, 401 without cookie, Authorization header ignored, logout 204 clears cookie, GET logout → 405.
- `tests/Integration/Shared/ApiErrorsTest.php`: 404 unknown route; `DELETE /api/me` → 405 with `Allow: GET`; 500 without details.

### Frontend facts
- `frontend/src/features/users/api.ts`: `LOGIN_PATH='/login_check'`, `LOGOUT_PATH='/logout'` (api.post), `ME_PATH='/me'`; `PUBLIC_PATHS=[LOGIN_PATH, LOGOUT_PATH]` (401 on these does not trigger session-expired), exported via `index.ts`, wired in `src/main.tsx`.
- `src/shared/api/client.ts`: axios baseURL `/api`; interceptor matches `config.url` exactly against publicPaths (not by method).
- `redux/sagas.ts`: login success → `loginSucceeded({email})` then fetchMe; logout success OR 401 ends the session (app-shell decision D-5), other errors show "Sign-out failed…"; session check 401 → signed out, else retry. takeLeading/takeLatest. `shared/api/apiFailure.ts` classifies errors.
- `types.ts` comments mention old paths; `User {email; roles?: string[]}`.
- e2e: `frontend/e2e/helpers.ts` (comment line 102; `page.route('**/api/me')` lines 135, 143), `app.spec.ts:79` and `design-system.spec.ts:137` `unroute('**/api/me')`, `users.spec.ts` (`LOGIN_CHECK`, `LOGOUT` constants, countRequests 'POST' LOGOUT → must become DELETE; `request.get('/api/me')` line 184). app-shell e2e suite was 84 passing.
- `vite.config.ts` proxies `/api` → `http://backend:8000` (changeOrigin). Dev frontend https://localhost:5173, backend http://localhost:8000. So `/api/docs` is reachable via both; Secure cookie works on the Vite HTTPS origin (not on plain-http :8000 except browsers' localhost exception) — Swagger "try it out" should be same-origin.
- `frontend/package.json` has no OpenAPI tooling.

### Deployment / smoke
- `smoke/prod-smoke.sh`: GET /api/me 401 `"code":401`; no X-Powered-By; wrong password POST /api/login_check 401; sign-in 204 with Set-Cookie flags secure/httponly/samesite=strict/path=/ and empty body; GET /api/me 200 with email; unknown route 404; POST /api/logout 204 then /api/me 401. Needs new paths plus (for FR) 404 checks for docs and spec in prod, and old endpoints gone. `request` helper supports any method.
- `docker-compose.e2e.yml:59` backend healthcheck requests `http://localhost:8000/api/me` (must change; note get_headers returns truthy even for 404, so it would not fail). It is at repo root, outside be/fe write scopes (`backend/`, `frontend/`, `docs/features/<feature>/`). Same for `smoke/prod-smoke.sh`, `README.md` — **smoke/ is outside every implementer's write scope per AGENTS.md** ("be-implementer: backend/ and docs/features/<feature>/; fe-implementer: frontend/ and docs/…"). The task requires editing `smoke/prod-smoke.sh`. Verify in `orchestrator/src/` (hooks / allowed write paths) whether any role may write `smoke/`; if none may, this is a real open question → status BLOCKED, open_questions ≥1, escalate_to human. THIS IS THE ONE REMAINING CHECK (e.g. Grep `smoke` and `backend/` in `orchestrator/src`; also see git log whether smoke/ was ever changed by a pipeline stage — recent commit 4caf0d7 era).
- `frontend/nginx.conf`: `location /api/` → fastcgi backend (so `/api/docs` in prod reaches Symfony; must yield 404 JSON — note: with the `api` firewall requiring auth for `^/api`, an unknown route gives 404 because routing runs before firewall; if a docs route did not exist in prod it is 404 not 401). `location /` SPA fallback returns index.html 200 for any non-/api path, so docs must live under `/api` to be 404 in prod. Static Swagger UI assets must also not exist in prod.
- `docker-compose.prod.yml` APP_ENV=prod, APP_DEBUG=0; dev compose APP_ENV=dev; e2e backend APP_ENV=dev.

### Stale agent docs
- `.claude/agents/be-implementer.md:65`, `fe-implementer.md:67`, `verifier.md` (~line 16) name `/api/login_check`, `/api/me`, `/api/logout`. The task overrides them; agents cannot edit `.claude/` → record as risk for a human to update.
- `README.md` quick start/production do not list endpoints; architecture diagram is architect's job.

## 3. Completed tasks
- Read AGENTS.md rules; investigated backend, frontend, tests, smoke, compose, nginx, previous app-shell notes. progress.md: first run, iteration 0.

## 4. Changed files
- Only this handoff file.

## 5. Important technical decisions (analysis to carry into research.md)

Pitfalls/risks to record:
1. `^/api/sessions` firewall/access_control patterns must be anchored (`^/api/sessions$`); otherwise `/api/sessions/current` falls into the public login firewall.
2. Sign-in route must declare `methods: [POST]`: current `api_login_check` has no method restriction and json_login does not check the method, so a GET with JSON content type could set a cookie today (app-shell note: unverified). "No state change on GET" requires it.
3. Non-JSON POST to the check path is not handled by json_login and falls to a controller-less route (likely 404; not verified); spec must describe real behaviour (400 for malformed JSON/missing fields is expected from Symfony json_login → BadRequest; verify empirically).
4. Status codes: current sign-in 204, logout 204, me 200. Task does not mandate a change to 201; AGENTS says "standard status codes"; keeping 204 preserves behaviour — decision for architect, not a blocker.
5. Logout currently requires a valid session (401 otherwise; UI treats 401 as signed out). Preserve unless architect justifies; idempotent in server state. JWT is stateless: sign-out only clears the cookie, no revocation (existing limit).
6. Idempotent mutations: repeated sign-in just issues a new cookie.
7. No login throttling: existing OWASP A07 gap, rated medium in app-shell security review, out of scope with human approval (app-shell plan.md:168, ADR-11); not part of this task; record as risk. No security headers/CSP (same approval) — relevant because Swagger UI adds HTML/JS on the same origin in dev (use self-hosted assets, no CDN third-party origin is preferable).
8. Swagger UI is HTML under `/api`, while ApiExceptionSubscriber / access_control treat `/api` as authenticated JSON: docs routes need PUBLIC_ACCESS (anchored) in dev only. Whether docs need sign-in is not requested; dev-only public is the natural reading.
9. Pagination: no list endpoints exist → N/A. N+1, transactions, migrations → N/A (no schema change).
10. Login endpoint is handled by the security firewall, not a controller, so a code-driven generator will not discover its request body/responses automatically; same for firewall 401s and subscriber 404/405/500 — spec must cover them explicitly and the test must prove it. Test-only route `/api/test/failure` must be excluded from the spec. "Proves the spec matches" should be two-way: every route ↔ spec operation, and real responses validate against schemas.
11. New PHP dependencies (e.g. an OpenAPI generator/validator) are allowed by nothing forbidding it; choice is architect's. Check compatibility with PHP 8.5 / Symfony 7. OpenAPI 3.1 specifically (some generators default to 3.0). No TS client generation requested (YAGNI).
12. Accessibility: UI unchanged (WCAG 2.1 AA e2e suite must keep passing); Swagger UI is third-party dev tool.

## 6. Known bugs
- Possible pre-existing: GET with JSON body on `/api/login_check` may sign in (see decision 2); removed by the redesign if methods are restricted.

## 7. Next tasks
1. Check orchestrator write permissions for `smoke/` (and `docker-compose.e2e.yml`) in `orchestrator/src/`; decide DONE vs BLOCKED accordingly.
2. Write `docs/features/rest-api/research.md` with requirements covering: three new resources + removal of old (404); cookie security properties; JSON errors; no GET state change; FE switch with unchanged behaviour; e2e + integration test updates; smoke update (incl. docs 404 in prod); OpenAPI 3.1 generated from code with cookie security scheme (`apiKey` in cookie `__Host-jwt`); spec-matches-API integration test; dev-only Swagger UI + spec; evidence by integration/e2e/architecture/static only (no unit tests); all `composer qa` and `npm run qa` clean, no config weakening; hexagonal layout (HTTP concerns in `<Context>/Infrastructure`, Shared holds no business rules); structured logging without PII/secrets.

## 8. Exact place where work was interrupted
Right after reading `frontend/package.json`, `.php-cs-fixer.dist.php`, `CreateUserCommand.php` and grepping composer.lock; about to write research.md. The only unverified item is item 1 of Next tasks.
