---
feature: rest-api
stage: security
status: PASS
findings: { critical: 0, high: 0, medium: 1, low: 3 }
---

# Security review: rest-api

## Summary

Scope: `architecture.md`, `correctness-matrix.md`, `be-changes.md`, `fe-changes.md`, and every code and
config change in `git diff main` (backend `src/`, `config/`, `Dockerfile`, `composer.json`, tests,
`smoke/prod-smoke.sh`, `docker-compose.e2e.yml`, `frontend/src/features/users/`, `frontend/e2e/`).
Fix iteration 0.

**Session handling (JWT cookie).** The design holds.
- `lexik_jwt_authentication.yaml:9-21`: the token is read only from the `__Host-jwt` cookie. The
  `authorization_header` extractor is disabled and the query-parameter extractor is not enabled.
  The cookie is `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, and `remove_token_from_body_when_cookies_used`
  is on.
- `DeleteCurrentSessionController.php:53-59` clears the cookie with the same attributes.
- `SessionCookie::NAME` is the only place the cookie name is defined (`services.yaml:3`).
- Tests prove: an empty sign-in body, no `Domain`, Max-Age 3600, `Authorization: Bearer` gives 401
  (`CurrentUserTest.php:90`, `SessionTest.php:115`), and the smoke test checks the flags in the production image.
- Frontend: `frontend/src` has no `document.cookie`, web storage, `Authorization` header or
  `dangerouslySetInnerHTML`. `api.ts` only changes paths and uses `DELETE` for sign-out.

**State change only on non-GET (CSRF).**
- The routes are method-restricted (`routes.yaml:1-14`): `POST /api/sessions`, `DELETE /api/sessions/current`, `GET /api/users/me`.
- The router answers 405 before the firewall runs, and `check_path` is the route name (`security.yaml:21`).
  So `GET` with a credentials body cannot sign in, and `GET /api/sessions/current` cannot sign out.
- Login CSRF from another site: a cross-site simple request (`text/plain` or form-encoded) gets 415
  without a cookie (`SessionTest.php:82-83`), and a JSON request from another site needs a CORS
  preflight, which is never granted.

**Authentication and authorization (A01/A07).**
- Access rules are anchored (`security.yaml:34-37`). Only `POST /api/sessions` is public.
  `AccessControlTest` checks every route and method of the router without a cookie and gets 401 for all of them.
- Object-level access: the only user resource, `GET /api/users/me`, reads the identity from the
  verified token (`ShowCurrentUserController.php:47-52`), and has no identifier another user could change.
  The two-user test covers this.
- Unknown email and wrong password give the same 401 `Invalid credentials.`, so the response does not reveal which accounts exist.

**Dev-only docs (A05).** Three separate checks keep the docs out of every environment except dev:
- the routes exist only under `when@dev` (`routes.yaml:17-33`);
- the services are excluded outside dev (`services.yaml:17,28-29`);
- the docs access rule is `IS_AUTHENTICATED_FULLY` by default and `PUBLIC_ACCESS` only in dev (`services.yaml:5,21`).

The prod image sets `APP_ENV=prod APP_DEBUG=0` (`Dockerfile:35`). `ApiDocsAbsentTest` and the smoke test show 404 JSON with and without a session.

The asset controller (`SwaggerUiAssetController.php:19-40`) only serves two named files: the route
requirement and the content-type map must both match, so path traversal is not possible.

Swagger UI is served from our own origin, with `validatorUrl: null`. The spec contains no secrets: only paths, schemas and the cookie name.

**Errors and logging (A09).**
- `ApiExceptionSubscriber.php:39-61` returns only the HTTP status text. It logs only `exception_class` and `path`.
- `SessionLoggingTest` proves that no password, token, cookie or email reaches the logs.
- The feature adds no new logging call.

**Input and injection (A03).** There is no new query or database write. Sign-in reads the user
through the Doctrine entity provider, which uses bound parameters. `json_login` rejects input that
is not a string with 400.

**Dependencies (A06).**
- `docker compose run --rm --no-deps backend composer audit`: "No security vulnerability advisories found."
- `docker compose run --rm --no-deps frontend npm audit`: "found 0 vulnerabilities".
- `swagger-api/swagger-ui` and `opis/json-schema` are `require-dev`, so they are not in the production image.

**Uploads.** This feature has no file upload. Document upload comes in a later feature.

Result: no critical or high findings, so the gate is PASS. One medium finding (carried over from
app-shell, where a human accepted it) and three low findings are listed below.

## Findings

- [medium] backend/config/packages/security.yaml:19 — A07 Identification and Authentication Failures — `json_login` on the new `POST /api/sessions` still has no `login_throttling`, so passwords can be brute-forced or sprayed without limit. This gap is carried over from app-shell, where a human put it out of scope; this redesign did not close it — add Symfony `login_throttling` (per IP and per username) with a 429 `ApiError` response and a matching OpenAPI status in a follow-up feature.
- [low] docker-compose.yml:61 — A05 Security Misconfiguration — the dev backend is published as `"8000:8000"`, on all host interfaces. Anyone on the local network can now reach the public dev Swagger UI and spec (and the `APP_DEBUG=1` kernel). This was already there before this feature, but the feature adds public endpoints in dev — bind to loopback (`"127.0.0.1:8000:8000"`).
- [low] backend/src/Shared/Infrastructure/ApiDocs/SwaggerUiController.php:30 — A05 Security Misconfiguration — the dev-only Swagger UI page runs an inline script and is served without a `Content-Security-Policy`. ADR-4 accepts this gap, and the page has no user input — when a CSP is introduced, give this page a nonce or hash for its bootstrap script, or move it to a static asset.
- [low] docs/features/rest-api/be-changes.md:21 — A07 Identification and Authentication Failures — the artifact says tests prove that a token in the query string is ignored, but no test sends one. Search of `backend/tests/Integration` for `?bearer=`: no match. The config does make it true: the query extractor is not enabled in `backend/config/packages/lexik_jwt_authentication.yaml:9-14`. So the claim is right but has no test behind it — add an integration test that `GET /api/users/me?bearer=<valid token>` without the cookie answers 401, or correct the claim.
