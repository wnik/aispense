---
feature: rest-api
stage: docs
status: DONE
---

# Implementation: rest-api

## Summary

The authentication API is now a set of REST resources under `/api`, described by an OpenAPI 3.1
document generated from PHP attributes. Swagger UI and the document are served in the `dev`
environment only. The frontend `users` module and the production smoke test use the new endpoints.

| Operation | Replaces | Success |
|---|---|---|
| `POST /api/sessions` | `POST /api/login_check` | 204, sets the `__Host-jwt` cookie |
| `DELETE /api/sessions/current` | `POST /api/logout` | 204, clears the cookie |
| `GET /api/users/me` | `GET /api/me` | 200 `{email, roles}` |

The old paths answer 404 (`backend/tests/Integration/Identity/RemovedEndpointsTest.php`). No
database table or migration changed, and no business rule was added (`architecture.md`, "Overview"
and "Database").

Verification is PASS with 29 of 29 requirements: backend 84/84, end-to-end 86/86, production smoke
test 15/15, both QA commands exit 0 (`verification.md`). It records 0 critical, 0 high, 2 medium
and 13 low findings; none blocks. No fix iteration ran.

## Architecture as-built

### Backend

**`Identity` context** (`backend/src/Identity/Infrastructure/`). It has no Domain or Application
layer, because it only adapts Symfony security (`architecture.md`, "Identity").

- `Http/CreateSessionController.php`: carries the OpenAPI description of `POST /api/sessions`.
  The `login` firewall's `json_login` authenticator handles JSON requests before they reach it, so
  the controller body only throws 415 for a request that is not JSON.
- `Http/DeleteCurrentSessionController.php`: answers 204 and clears the cookie with `Path=/`,
  `Secure`, `HttpOnly`, `SameSite=Strict`.
- `Http/ShowCurrentUserController.php`: returns the email and roles of the authenticated JWT user.
- `Security/SessionCookie.php`: the single definition of the cookie name `__Host-jwt` and of the
  `sessionCookie` OpenAPI security scheme. `config/services.yaml` builds `app.jwt_cookie` from it.

**`Shared` kernel** (`backend/src/Shared/Infrastructure/`).

- `Http/ApiError.php`: the error body `{code, message}` and its `ApiError` schema.
  `Http/ApiExceptionSubscriber.php` builds the errors it produces from this class.
- `OpenApi/ApiDefinition.php`: OpenAPI version, info, server `/` and the shared responses
  `Unauthorized`, `NotFound`, `MethodNotAllowed` and `InternalServerError`.
- `ApiDocs/`: `OpenApiDocumentFactory` (scans `src/` with swagger-php on each request),
  `OpenApiDocumentController`, `SwaggerUiController` and `SwaggerUiAssetController`.

**Routing and access** (`backend/config/routes.yaml`, `config/packages/security.yaml`).

- Each API route declares one method. A wrong method gets 405 from the router before the firewall
  runs, so no `GET` signs in or out (`SessionTest::onlyPostSignsIn`, `onlyDeleteSignsOut`).
- The `login` firewall matches `^/api/sessions$` only, with `check_path: api_sessions_create`.
- Under `/api`, only `POST /api/sessions` is public, plus the docs paths in `dev`
  (`AccessControlTest`).
- The token is read only from the cookie; the `Authorization` header extractor is disabled
  (`config/packages/lexik_jwt_authentication.yaml`).

**Dev-only docs.** Three settings keep them out of other environments: the routes exist only under
`when@dev`, the `ApiDocs` services are registered only under `when@dev`, and the parameter
`app.api_docs_access` is `PUBLIC_ACCESS` only in `dev` (`config/routes.yaml`,
`config/services.yaml`). The `prod` Docker stage sets `APP_ENV=prod APP_DEBUG=0`
(`backend/Dockerfile`). Proven by `ApiDocsAbsentTest` and `evidence/prod-smoke.txt`.

**Spec-to-API proof** (`backend/tests/Integration/Shared/OpenApi/`).

- `OpenApiContractTest` compares the router's `/api` operations with the document in both
  directions (excluding the test fixture route `test_failure`). It provokes every documented
  status of each operation except 500 and validates status, headers, content type and body. It
  checks the shared 404, 405 and 500 responses against real errors.
- `OpenApiDocumentTest` validates the document against a committed copy of the OAS 3.1 meta-schema.
- The document is taken from a `dev` kernel; requests go to the `test` kernel
  (`tests/Integration/Support/OpenApiSpec.php`).

**Dependencies** (`backend/composer.json`): `zircote/swagger-php ^5` in `require`;
`swagger-api/swagger-ui ^5` and `opis/json-schema ^2.4` in `require-dev`. `deptrac.yaml` now counts
`OpenApi\` as framework code, so only Infrastructure may use it.

### Frontend

`frontend/src/features/users/api.ts` is the only source file with a code change: new path constants,
and sign-out uses `DELETE`. `types.ts` and `redux/sagas.ts` changed in comments only
(`fe-changes.md`). Function names, actions, reducer, selectors, components and visible behaviour are
unchanged (`code-review-fe.md`). `PUBLIC_PATHS` holds the two session paths, so their 401 is not
treated as an expired session.

The end-to-end specs use the new paths, and `frontend/e2e/api-docs.spec.ts` is new.

### Operations files

- `smoke/prod-smoke.sh`: new endpoints, a check that the cookie has no `Domain`, and docs-are-404
  checks before and after sign-in.
- `docker-compose.e2e.yml`: the backend health check requests `/api/users/me`.
- `README.md`: the architecture diagram shows the REST resources and the dev-only docs
  (`architecture.md`, "Architecture diagram").

### Differences from `architecture.md`

| Planned | As built | Reference |
|---|---|---|
| A missing, empty or non-string sign-in field is 400 | An **empty** email or password is 401 `Invalid credentials.`; missing or non-string is 400. The schema still says `minLength: 1`, and the 401 description states the behaviour | `be-changes.md`, "Deviations"; `SessionTest::invalidSignInRequests` |
| `EnvironmentKernel` returns an `HttpKernelBrowser` | It is a static helper that boots the real kernel and sends one HTTPS request | `be-changes.md`, "Deviations" |
| Validate the document with `opis/json-schema` | The test support rewrites the meta-schema's `$dynamicRef` to an equivalent `$ref` and turns `allowDefaults` off | `be-changes.md`, "Deviations"; `OpenApiSpec.php` |
| `redux/sagas.ts` untouched | One comment changed; no code change | `fe-changes.md` |

## Setup and usage

Start the dev stack as in `README.md` ("Quick start") and create a user:

```sh
docker compose up --build
printf '%s\n' 'your-password' | docker compose run --rm -T backend bin/console app:users:create you@example.com
```

The new Composer packages must be installed. No database migration and no new environment variable
comes with this feature.

### API documentation (dev only)

| URL | Content |
|---|---|
| `https://localhost:5173/api/docs` | Swagger UI |
| `https://localhost:5173/api/docs/openapi.json` | OpenAPI 3.1 document |
| `https://localhost:5173/api/docs/assets/swagger-ui-bundle.js`, `.../swagger-ui.css` | Self-hosted UI assets |

All are `GET` only and need no sign-in. In `test` and `prod` they answer 404.

### Sign in: `POST /api/sessions`

```sh
curl -k -i -c cookies.txt https://localhost:5173/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"your-password"}'
```

`-k` accepts the self-signed dev certificate. The response has no body:

```
HTTP/1.1 204 No Content
Set-Cookie: __Host-jwt=<JWT>; Max-Age=3600; Path=/; Secure; HttpOnly; SameSite=Strict
```

| Status | When |
|---|---|
| 400 | Malformed JSON, or a missing or non-string `email` or `password` |
| 401 | Unknown email, wrong password, or an empty value |
| 415 | The body is not JSON |

```json
{"code": 401, "message": "Invalid credentials."}
```

### Signed-in user: `GET /api/users/me`

```sh
curl -k -b cookies.txt https://localhost:5173/api/users/me
```

200, with the account's email and roles, for example:

```json
{"email": "you@example.com", "roles": ["ROLE_USER"]}
```

Without a valid cookie the answer is 401:

```json
{"code": 401, "message": "JWT Token not found"}
```

The message depends on why the token was refused (`architecture.md`, "Error-handling contract").

### Sign out: `DELETE /api/sessions/current`

```sh
curl -k -i -b cookies.txt -c cookies.txt -X DELETE https://localhost:5173/api/sessions/current
```

204 with no body and a `Set-Cookie` header that expires `__Host-jwt`. Without a valid session it is
401. `cookies.txt` holds the session token while signed in, so treat it as a secret.

### Errors common to all of `/api`

Errors have the shape `{"code": <status>, "message": "..."}`. An unknown path is 404, a wrong method
is 405 with an `Allow` header, and an unexpected failure is 500 with the message
`Internal Server Error` (`ApiErrorsTest`).

### Adding an endpoint

Add the route with explicit `methods` in `config/routes.yaml` and the `#[OA\...]` attributes on the
controller. `OpenApiContractTest` fails if the router and the document differ, or if a documented
status (other than 500) has no case in the test.

### Checks

```sh
docker compose run --rm backend composer qa
docker compose run --rm frontend npm run qa
docker compose -f docker-compose.e2e.yml run --rm --build e2e
docker compose -f docker-compose.e2e.yml down -v
docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke
docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml down -v
```

## Decisions

The ADRs are in [architecture.md, "Architectural decisions"](architecture.md#architectural-decisions);
all are accepted.

| ADR | Decision |
|---|---|
| ADR-1 | The three REST resources; 204 for sign-in and sign-out, 200 for the user |
| ADR-2 | Keep `json_login` and the Lexik handlers; POST-only route, anchored firewall, 415 from the controller |
| ADR-3 | Generate the document with swagger-php attributes |
| ADR-4 | Self-hosted Swagger UI assets served by a dev-only controller |
| ADR-5 | Three dev-only allow-lists close the docs elsewhere |
| ADR-6 | Each context describes its own operations; `Shared` owns the root and error schema |
| ADR-7 | Contract test takes the document from a `dev` kernel and validates with `opis/json-schema` |
| ADR-8 | `SessionCookie::NAME` is the only definition of the cookie name |
| ADR-9 | Deptrac's framework layer includes `OpenApi\` |
| ADR-10 | Sign-out without a session stays 401 |

Decisions made during implementation:

- Accept 401 for an empty email or password, which is Symfony's `JsonLoginAuthenticator` behaviour
  and was already so before this feature (`be-changes.md`).
- Rewrite `$dynamicRef` and disable `allowDefaults` in `OpenApiSpec` only, as validator
  workarounds (`be-changes.md`).
- `tests/bootstrap.php` clears `var/cache/tests` and points `APP_CACHE_DIR` at it, so extra kernels
  never run a stale container (`be-changes.md`).
- `recordOrigins` moved to `frontend/e2e/helpers.ts` so two specs can share it (`fe-changes.md`).

## Known limitations

### Security

- **No login throttling** on `POST /api/sessions`, so password guessing is not rate-limited
  (medium; accepted with human approval in app-shell, out of scope in `plan.md`;
  `security-review.md`).
- Sign-out only clears the cookie. The token is stateless, so the server does not revoke it; the
  configured lifetime is 3600 seconds (`DeleteCurrentSessionController.php`,
  `lexik_jwt_authentication.yaml`).
- The dev backend port is published on all host interfaces, so its public dev docs are reachable
  from the local network (`docker-compose.yml`; `security-review.md`).
- The Swagger UI page has an inline script and no Content-Security-Policy (ADR-4).

### API and documentation

- The request schema declares `minLength: 1`, but an empty value gets 401, not 400.
- Lexik's 401 responses carry `WWW-Authenticate: Bearer`, which the document does not describe.
  Bearer tokens are not accepted (`CurrentUserTest`, `SessionTest`).
- 500 is documented on each operation but not provoked per operation; the shared 500 response is
  checked through a test-only route (`OpenApiContractTest`).
- No test sends a token in the query string. `be-changes.md` says tests prove it is ignored; that is
  not so. The query extractor is not enabled in `lexik_jwt_authentication.yaml`
  (`security-review.md`).
- The browser test of Swagger UI checks that the page lists the operations and loads from the app
  origin; it sends no request through "Try it out" (`frontend/e2e/api-docs.spec.ts`).
- `architecture.md` ("Risks and mitigations") warns that "Try it out" fails on
  `http://localhost:8000` because of the `Secure` cookie. Use `https://localhost:5173/api/docs`.

### Test and housekeeping follow-ups

From `verification.md`, "Code review":

- `SessionTest` does not assert that the token is absent from the other sign-out response headers
  (medium).
- `SessionLoggingTest` does not normalise exception objects in log contexts before searching them.
- `ApiDocsDevTest` extends `KernelTestCase` rather than `ApiTestCase`, and its 405 check does not
  assert the error body. `AccessControlTest` accepts 401 or 404 for docs-prefix paths.
- `composer.json` has no `description`, so plain `composer validate` fails its publish check, as on
  `main`. `composer validate --no-check-publish --strict` passes.
- The FR-9 and FR-12 wording in `correctness-matrix.md` says the `test` environment generates the
  document; the generator is dev-only (ADR-7).
- One comment in `frontend/src/features/users/types.ts` exceeds 100 characters, and
  `operationName` in `api-docs.spec.ts` takes a wide `string` and does not escape regex characters.
- `.claude/agents/be-implementer.md`, `fe-implementer.md` and `verifier.md` still name the removed
  endpoints. A human has to update them.
