---
feature: rest-api
stage: architecture
status: DONE
---

# Architecture: rest-api

## Overview

The feature changes no business rule and no database table. It renames three HTTP resources in
the `Identity` context, adds a small OpenAPI layer (descriptions as PHP attributes next to the code
they describe, one generator in `Shared`), and serves the generated spec and Swagger UI only when
the kernel runs in `dev`. The frontend changes only endpoint paths in `users/api.ts`.

```
aispense/
├── backend/
│   ├── composer.json                    + require: zircote/swagger-php
│   │                                    + require-dev: swagger-api/swagger-ui, opis/json-schema
│   ├── Dockerfile                       prod stage: ENV APP_ENV=prod APP_DEBUG=0
│   ├── deptrac.yaml                     Framework layer also collects ^OpenApi\\ (tightening)
│   ├── config/
│   │   ├── routes.yaml                  api_sessions_create, api_sessions_delete_current,
│   │   │                                api_users_show_current; when@dev: 3 docs routes;
│   │   │                                when@test: test_failure (unchanged)
│   │   ├── services.yaml                app.jwt_cookie from SessionCookie::NAME; app.api_docs_access;
│   │   │                                Shared/Infrastructure/ApiDocs excluded, re-registered when@dev
│   │   └── packages/security.yaml       anchored login firewall, check_path = route name,
│   │                                    docs access rule driven by %app.api_docs_access%
│   ├── src/
│   │   ├── Identity/Infrastructure/
│   │   │   ├── Http/CreateSessionController.php          POST   /api/sessions (415 + OpenAPI op)
│   │   │   ├── Http/DeleteCurrentSessionController.php   DELETE /api/sessions/current
│   │   │   ├── Http/ShowCurrentUserController.php        GET    /api/users/me
│   │   │   ├── Security/SessionCookie.php                cookie name + OpenAPI security scheme
│   │   │   ├── Security/User.php                         comment updated only
│   │   │   └── Cli/CreateUserCommand.php                 unchanged
│   │   └── Shared/Infrastructure/
│   │       ├── Http/ApiExceptionSubscriber.php           uses ApiError
│   │       ├── Http/ApiError.php                         error body + "ApiError" schema
│   │       ├── OpenApi/ApiDefinition.php                 openapi 3.1.0, info, shared responses
│   │       └── ApiDocs/                                  dev only
│   │           ├── OpenApiDocumentFactory.php            swagger-php Generator over src/
│   │           ├── OpenApiDocumentController.php         GET /api/docs/openapi.json
│   │           ├── SwaggerUiController.php               GET /api/docs
│   │           └── SwaggerUiAssetController.php          GET /api/docs/assets/{file}
│   └── tests/
│       ├── bootstrap.php                                 APP_CACHE_DIR for extra kernels
│       ├── Integration/ApiTestCase.php                   signIn() → POST /api/sessions
│       ├── Integration/Identity/{Session,CurrentUser,RemovedEndpoints,SessionLogging}Test.php
│       ├── Integration/Shared/{ApiErrors,AccessControl}Test.php
│       ├── Integration/Shared/OpenApi/{OpenApiDocument,OpenApiContract,ApiDocsDev,ApiDocsAbsent}Test.php
│       ├── Integration/Shared/OpenApi/oas-3.1-schema.json  official OAS 3.1 meta-schema (local copy)
│       └── Integration/Support/{EnvironmentKernel,OpenApiSpec}.php
├── frontend/
│   ├── src/features/users/api.ts        new paths and methods; comments
│   ├── src/features/users/types.ts      comments only
│   └── e2e/{users,app,design-system}.spec.ts, helpers.ts   new paths; e2e/api-docs.spec.ts (new)
├── smoke/prod-smoke.sh                  new endpoints, no-Domain check, docs 404 checks
└── docker-compose.e2e.yml               backend health check on /api/users/me
```

## Architecture diagram

Changes to the Mermaid diagram in `README.md`:

- Added the node `developer` ("Developer (browser, dev only): Swagger UI") with an edge to the proxy
  labelled "HTTPS /api/docs (dev only)". FR-12 adds a second kind of client of the API, and FR-13
  limits it to dev; the label says so.
- `Identity` label now names its REST resources (`/api/sessions`, `/api/users/me`), the cookie auth
  and that it carries the OpenAPI descriptions of its own endpoints (FR-1 to FR-3, FR-9, FR-10).
- `Shared kernel` label now names the OpenAPI 3.1 document built from code attributes and the
  dev-only Swagger UI and spec at `/api/docs` (FR-9, FR-12, FR-13).
- The backend subgraph is titled "Symfony REST API under /api" (the AGENTS.md backend API rule).
- New edge `identity --> shared` ("error schema, OpenAPI attributes"): Identity's operations
  reference the `ApiError` schema and shared responses owned by `Shared`. This is the real
  dependency direction; `Shared` only scans the `src/` directory and imports no context class
  (NFR-7).

Everything else (frontend modules, proxy, MySQL) is unchanged, because the frontend only swaps paths.

## Backend components

### Context map

| Context | Status | Uses | How |
|---|---|---|---|
| `Identity` | changed | `Shared` | `App\Shared\Infrastructure\Http\ApiError` (schema reference in attributes) and the shared OpenAPI responses by `$ref` |
| `Shared` | changed | none | Scans `%kernel.project_dir%/src` as files for attributes; no `use` of any context class |

No new bounded context, so `deptrac.contexts.yaml` is unchanged. No `Contract/` is needed: no other
context calls Identity. No integration event.

### Identity (`backend/src/Identity/`)

**Domain / Application.** None, as today (research, "Constraints"). The feature adds no business
rule: authentication is a framework concern done by the security firewall, and "current user" is
a read of the token's claims. Adding empty layers would be speculative (KISS/YAGNI).

**Infrastructure / Http** (one invokable controller per operation, SRP):

| Class | Route name | Method + path | Behaviour | Req. |
|---|---|---|---|---|
| `CreateSessionController` (new) | `api_sessions_create` | `POST /api/sessions` | Every JSON request to this route is handled by the `login` firewall's `json_login` authenticator before routing reaches a controller: 204 + cookie (Lexik success handler), 401 `Invalid credentials.` (Lexik failure handler), 400 for malformed JSON or a missing, empty or non-string field (`BadRequestHttpException` from `JsonLoginAuthenticator`, shaped by `ApiExceptionSubscriber`). A request that is not JSON is not supported by the authenticator, falls through to this controller, which throws `UnsupportedMediaTypeHttpException` → 415 error JSON. The class carries the `#[OA\Post]` description of the whole operation. | FR-1, FR-5, NFR-2 |
| `DeleteCurrentSessionController` (renamed from `LogoutController`) | `api_sessions_delete_current` | `DELETE /api/sessions/current` | Unchanged logic: 204, clears `SessionCookie::NAME` with Path `/`, Secure, HttpOnly, SameSite=Strict. Requires a session (401 otherwise). `#[OA\Delete]` with `security: [['sessionCookie' => []]]`. | FR-2, NFR-1, NFR-5 |
| `ShowCurrentUserController` (renamed from `MeController`) | `api_users_show_current` | `GET /api/users/me` | Unchanged logic: 200 `{email, roles}` from the authenticated JWT user. `#[OA\Get]` with the same security. | FR-3 |

`MeController.php` and `LogoutController.php` are removed (moved), and the three old routes are
deleted from `routes.yaml` (FR-4, NFR-13). The old paths then answer 404 from the router, which
runs before the firewall, so no old path can set a cookie.

**Infrastructure / Security:**

- `SessionCookie` (new, `final`, no methods): `public const string NAME = '__Host-jwt';` and the
  class attribute `#[OA\SecurityScheme(securityScheme: 'sessionCookie', type: 'apiKey', in: 'cookie', name: self::NAME, description: ...)]`.
  It is the single owner of the cookie name (DRY): `services.yaml` sets
  `app.jwt_cookie: !php/const App\Identity\Infrastructure\Security\SessionCookie::NAME`, which
  `lexik_jwt_authentication.yaml` and `DeleteCurrentSessionController` keep using (FR-10, NFR-1).
- `User`: only its docblock changes (it names `POST /api/sessions`).

**Configuration owned by Identity** (`config/packages/security.yaml`):

```yaml
firewalls:
    login:
        pattern: ^/api/sessions$            # anchored: /api/sessions/current is NOT in this firewall
        stateless: true
        provider: app_user_provider
        json_login:
            check_path: api_sessions_create # route name: HttpUtils matches the route, so only POST
            username_path: email
            password_path: password
            success_handler: lexik_jwt_authentication.handler.authentication_success
            failure_handler: lexik_jwt_authentication.handler.authentication_failure
    api:
        pattern: ^/api
        stateless: true
        provider: jwt
        jwt: ~

access_control:
    - { path: ^/api/sessions$, methods: [POST], roles: PUBLIC_ACCESS }
    - { path: '^/api/docs(?:/openapi\.json|/assets/swagger-ui(?:-bundle\.js|\.css))?$', methods: [GET], roles: '%app.api_docs_access%' }
    - { path: ^/api, roles: IS_AUTHENTICATED_FULLY }
```

Why this enforces NFR-2 and NFR-3: Symfony's `RouterListener` (priority 32) runs before the
firewall (priority 8). `GET`, `PUT` or `DELETE /api/sessions` fail routing with 405 before any
authenticator runs, so a `GET` with a valid JSON body can never sign in. Using the route name as
`check_path` adds a second guard: `HttpUtils::checkRequestPath` compares the matched route, which
is method-restricted.

### Shared (`backend/src/Shared/`)

Holds no business rule: only the HTTP error shape and the generic OpenAPI machinery.

**Always loaded (all environments):**

- `Infrastructure/Http/ApiError` (new, `final readonly`): `int $code`, `string $message`,
  `toArray(): array{code: int, message: string}`; class attribute
  `#[OA\Schema(schema: 'ApiError', required: ['code', 'message'], additionalProperties: false, properties: [code: integer, message: string])]`.
  `ApiExceptionSubscriber` builds its body through it, so the schema and the producer are one class
  (DRY, FR-5, FR-9).
- `Infrastructure/Http/ApiExceptionSubscriber` (changed): uses `ApiError`; behaviour unchanged.
- `Infrastructure/OpenApi/ApiDefinition` (new, `final`, attribute holder only):
  `#[OA\OpenApi(openapi: '3.1.0', info: new OA\Info(title: 'aispense API', version: '1.0.0'), servers: [new OA\Server(url: '/')], components: ...)]`
  with reusable responses `Unauthorized` (401), `NotFound` (404), `MethodNotAllowed` (405, `Allow`
  header) and `InternalServerError` (500), all with `application/json` body `ApiError`. The API-wide
  404 and 405 live here because they belong to no single operation (FR-5, FR-9).

These classes use only `OpenApi\Attributes` and Symfony; they never instantiate the generator.
Attributes are inert at runtime, so production pays nothing beyond autoloadable classes.

**Dev only** (`Infrastructure/ApiDocs/`, excluded from the `App\:` resource in `services.yaml` and
registered under `when@dev`, with routes only under `when@dev`):

| Class | Route | Responsibility |
|---|---|---|
| `OpenApiDocumentFactory` | – | `create(): string` — runs `OpenApi\Generator` with version `3.1.0` over `%kernel.project_dir%/src` and returns the JSON document. Uses swagger-php's default logger, so an invalid annotation surfaces as a PHP warning (an error in dev and in tests), never silently. No caching (dev only, KISS). |
| `OpenApiDocumentController` | `api_docs_spec` `GET /api/docs/openapi.json` | 200 `application/json` with the factory's output. |
| `SwaggerUiController` | `api_docs_ui` `GET /api/docs` | 200 `text/html`: a static page (a class constant) that loads `/api/docs/assets/swagger-ui.css` and `/api/docs/assets/swagger-ui-bundle.js` and calls `SwaggerUIBundle({url: '/api/docs/openapi.json', dom_id: '#swagger-ui', validatorUrl: null})`. `<link rel="icon" href="data:,">` prevents a favicon request outside `/api`. No third-party origin. |
| `SwaggerUiAssetController` | `api_docs_asset` `GET /api/docs/assets/{file}`, requirement `file: swagger-ui-bundle\.js\|swagger-ui\.css` | `BinaryFileResponse` from `%kernel.project_dir%/vendor/swagger-api/swagger-ui/dist/<file>` with an explicit content type per file from a fixed map (`application/javascript`, `text/css`). The route requirement plus the map is an allow-list: no path traversal. |

The parameter `app.api_docs_access` is `IS_AUTHENTICATED_FULLY` in `services.yaml` and
`PUBLIC_ACCESS` only under `when@dev`. Three independent dev allow-lists therefore close the docs
everywhere else: no route, no service, no public rule (NFR-4, FR-13).

### Cross-cutting backend changes

- `composer.json`: `zircote/swagger-php` `^5` in `require`; `swagger-api/swagger-ui` `^5` and
  `opis/json-schema` `^2.4` in `require-dev` (see ADR-3, ADR-4, ADR-7). No new bundle, so
  `Kernel.php` is unchanged.
- `deptrac.yaml`: the `Framework` layer collector becomes `^(Symfony|Doctrine|Lexik|OpenApi)\\.*`.
  Today `OpenApi\` would be an uncovered (unchecked) dependency; covering it means only
  Infrastructure may use the attributes, and a Domain or Application class that did would fail
  Deptrac (ADR-9). This tightens the rule; no other tool config changes.
- `Dockerfile`, `prod` stage: `ENV APP_ENV=prod APP_DEBUG=0`, so the image without compose is not
  treated as dev by `public/index.php` (NFR-4).
- `tests/bootstrap.php`: sets `$_SERVER['APP_CACHE_DIR']` to `var/cache/tests`, so the extra `dev`
  and `prod` kernels that tests boot (`MicroKernelTrait::getCacheDir()` honours it) never share
  `var/cache/dev` with the running dev server.

### Tests (all integration or architecture; no doubles)

| File | Proves |
|---|---|
| `Integration/Support/EnvironmentKernel` | Boots `App\Kernel` in a given environment (`dev`, `prod`) and returns an `HttpKernelBrowser` with `HTTPS=on`. Real kernel, not a double. |
| `Integration/Support/OpenApiSpec` | Loads the spec JSON once from a `dev` kernel (`GET /api/docs/openapi.json`), registers it in an `opis/json-schema` resolver under a fixed id, and validates a value against a JSON pointer (`#/paths/~1api~1users~1me/get/responses/200/content/application~1json/schema`). |
| `Identity/SessionTest` (moved) | FR-1, FR-2, NFR-1, NFR-2, NFR-5: all current guarantees on the new paths, plus 405 cases, 400 and 415 cases, double sign-in, repeated sign-out. |
| `Identity/CurrentUserTest` | FR-3: exact keys, two users, tampered/expired/Bearer → 401. |
| `Identity/RemovedEndpointsTest` | FR-4. |
| `Identity/SessionLoggingTest` | NFR-6 via the existing `RecordingLogger`. |
| `Shared/ApiErrorsTest` (moved) | FR-5; its 405 case uses `DELETE /api/users/me`. |
| `Shared/AccessControlTest` | NFR-3: sweep of every test-env route and method without a cookie; only `api_sessions_create` is anonymous. In a `dev` kernel, `/api/docsx` is not served. |
| `Shared/OpenApi/OpenApiDocumentTest` | FR-9, FR-10: `openapi` 3.1.x, validates against the committed OAS 3.1 meta-schema, operations, statuses, security, closed schemas, no test or docs path. |
| `Shared/OpenApi/OpenApiContractTest` | FR-11: two-way route check (test-env router under `/api` minus the explicit exclusion list `['test_failure']` equals the spec's path+method pairs); every documented status except 500 provoked over HTTP against the test kernel and validated (status, content type, documented headers, body or empty body); request body validated; real 404, 405, 500 validated against `ApiError`. |
| `Shared/OpenApi/ApiDocsDevTest` | FR-12 in a `dev` kernel. |
| `Shared/OpenApi/ApiDocsAbsentTest` | FR-13, NFR-4 in a `prod` kernel: router has no docs route; docs, spec and asset paths answer 404 error JSON with and without a session. |

## Frontend components

### `src/features/users/` (changed; no other module changes)

- `index.ts` (public API): unchanged exports, including `PUBLIC_PATHS`.
- `types.ts`: `User {email, roles?}` and `Credentials` unchanged; comments name the new paths.
- `api.ts`:

```ts
export const SESSIONS_PATH = '/sessions';
export const CURRENT_SESSION_PATH = '/sessions/current';
export const CURRENT_USER_PATH = '/users/me';

/** Paths whose 401 is an answer to the request itself, not a sign that the session expired. */
export const PUBLIC_PATHS: readonly string[] = [SESSIONS_PATH, CURRENT_SESSION_PATH];

login(credentials)  → api.post(SESSIONS_PATH, credentials)     // POST   /api/sessions → 204
logout()            → api.delete(CURRENT_SESSION_PATH)         // DELETE /api/sessions/current → 204
fetchMe()           → api.get<User>(CURRENT_USER_PATH)         // GET    /api/users/me → 200 User
```

  The function names `login`, `logout` and `fetchMe` stay, so `redux/sagas.ts` is untouched (FR-7
  static row: no change to actions, reducers, selectors or sagas beyond paths). Only the three path
  constants and comments are renamed (NFR-13).
- `redux/` (actions, reducer, sagas with `call`/`put`/`takeLeading`, selectors) and `components/`:
  unchanged.

Module dependencies are unchanged: `app → @/features/users → @/shared/api/client`. `src/shared/`
gains nothing: `connectSession` already matches public paths by exact URL, and each new public URL
has only one method, so URL matching is still exact (FR-7).

### End-to-end tests (`frontend/e2e/`)

- `users.spec.ts`, `helpers.ts`, `app.spec.ts`, `design-system.spec.ts`: path constants and route
  patterns become `**/api/users/me`, `POST /api/sessions`, `DELETE /api/sessions/current`; request
  counts assert the method too (FR-6, FR-14, NFR-5).
- `api-docs.spec.ts` (new, P2 extension of FR-12): opens `/api/docs` on the dev stack, waits for the
  three operations, and fails on any failed request or any request to another origin.

## Data contracts

All bodies are `application/json; charset` as Symfony sends it. No pagination: there is no list
endpoint. Every error is the `ApiError` shape.

### Operations

| Operation | Request | Success | Errors |
|---|---|---|---|
| `POST /api/sessions` (public) | `Content-Type: application/json`, body `SessionCredentials` | 204, no body, `Set-Cookie: __Host-jwt=<JWT>; Max-Age=3600; Path=/; Secure; HttpOnly; SameSite=Strict` | 400 malformed JSON or missing/empty/non-string field; 401 `{"code":401,"message":"Invalid credentials."}`; 415 body not JSON; 500 |
| `DELETE /api/sessions/current` (cookie) | no body | 204, no body, `Set-Cookie: __Host-jwt=deleted; expires=<past>; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict` | 401; 500 |
| `GET /api/users/me` (cookie) | – | 200 `CurrentUser` | 401; 500 |
| any unknown `/api` path | – | – | 404 |
| known path, wrong method | – | – | 405 with `Allow` |

Status codes stay as today (204, 204, 200), so the matrix values hold (ADR-1).

### Schemas (OpenAPI 3.1 / JSON Schema 2020-12)

```yaml
SessionCredentials:            # request body, inline in the operation
  type: object
  required: [email, password]
  additionalProperties: false
  properties:
    email:    { type: string, minLength: 1 }
    password: { type: string, minLength: 1, format: password }
CurrentUser:
  type: object
  required: [email, roles]
  additionalProperties: false
  properties:
    email: { type: string }
    roles: { type: array, items: { type: string } }
ApiError:
  type: object
  required: [code, message]
  additionalProperties: false
  properties:
    code:    { type: integer }   # equals the HTTP status
    message: { type: string }    # status text, or Lexik's message for 401; never internals
securitySchemes:
  sessionCookie: { type: apiKey, in: cookie, name: __Host-jwt }
```

`email` is not `format: email`: the server accepts any identifier and answers 401 for unknown ones,
and the spec describes observed behaviour (FR-11).

### Error-handling contract

| Status | Raised by | `message` |
|---|---|---|
| 400 | `JsonLoginAuthenticator` (`BadRequestHttpException`) → `ApiExceptionSubscriber` | `Bad Request` |
| 401 sign-in | Lexik failure handler | `Invalid credentials.` |
| 401 session | Lexik JWT authenticator (missing, invalid, expired token) | Lexik's text, e.g. `JWT Token not found` |
| 404, 405 | Router → `ApiExceptionSubscriber` | `Not Found`, `Method Not Allowed` |
| 415 | `CreateSessionController` → `ApiExceptionSubscriber` | `Unsupported Media Type` |
| 500 | any non-HTTP throwable → `ApiExceptionSubscriber` (logs `exception_class` and `path` only) | `Internal Server Error` |

### Dev-only documentation endpoints

| Path | Method | Response |
|---|---|---|
| `/api/docs` | GET | 200 `text/html` Swagger UI |
| `/api/docs/openapi.json` | GET | 200 `application/json` OpenAPI 3.1 document |
| `/api/docs/assets/swagger-ui-bundle.js` | GET | 200 `application/javascript` |
| `/api/docs/assets/swagger-ui.css` | GET | 200 `text/css` |

Outside `dev` every one of them answers 404 `ApiError` (no route). They are not in the spec.

### Database

No change: no table, column, index or migration. Sign-in reads `user` by email as today (one
indexed lookup; the unique index on `email` exists).

## Data flow

Sign-in (unchanged UI flow, new path):

```
LoginForm ─submit→ loginRequested ─takeLeading→ sagas.login ─call→ api.login
  → POST /api/sessions {email,password}  (Vite / nginx → Symfony)
  → RouterListener: route api_sessions_create (POST only; else 405)
  → firewall "login" (^/api/sessions$) → json_login → user provider (MySQL by email) → password check
      ok   → Lexik success handler → 204 + Set-Cookie __Host-jwt (no body)
      bad  → Lexik failure handler → 401 ApiError "Invalid credentials."
      malformed JSON → BadRequestHttpException → ApiExceptionSubscriber → 400 ApiError
      not JSON → controller → 415 ApiError
  ← saga: 204 → call fetchMe → GET /api/users/me (cookie) → 200 {email, roles} → currentUserLoaded
           401 → path in PUBLIC_PATHS, so no "session ended"; form shows the message
```

Session check: `sessionCheckRequested` → `fetchMe` → `GET /api/users/me` → firewall `api` reads the
cookie (Authorization header ignored) → 200 `CurrentUser` or 401 → `sessionEnded` (via
`connectSession`).

Sign-out: `logoutRequested` → `api.logout` → `DELETE /api/sessions/current` with the cookie →
firewall `api` → `DeleteCurrentSessionController` → 204 + cleared cookie → saga clears the user.
401 (session already gone) is in `PUBLIC_PATHS`, so the saga ends on `/login` without an alert, as
today.

Docs (dev only):

```
Developer browser → https://localhost:5173/api/docs → Vite proxy → Symfony (APP_ENV=dev)
  → access rule role %app.api_docs_access% = PUBLIC_ACCESS → SwaggerUiController (HTML)
  → GET /api/docs/assets/* → SwaggerUiAssetController (vendor/swagger-api/swagger-ui/dist)
  → GET /api/docs/openapi.json → OpenApiDocumentController → OpenApiDocumentFactory
       → swagger-php scans src/: ApiDefinition, ApiError (Shared), SessionCookie and the 3 controllers (Identity)
  → "Try it out" → same-origin calls to /api/sessions etc.; the browser stores __Host-jwt (HTTPS origin)
```

Contract test flow: `OpenApiSpec` fetches the document from a `dev` kernel; the test kernel
(`test`, MySQL, DAMA rollback) serves the real requests; each response is validated against the
document's pointer for that path, method and status.

### Transactions, idempotency, performance, logging

- Transactions: no write happens in any operation (sign-in reads, sign-out and the user resource
  touch no store). No transaction boundary is needed.
- Idempotency (NFR-5): repeating `POST /api/sessions` only issues a new cookie; `DELETE
  /api/sessions/current` changes no server state (stateless JWT), and a repeat without a session
  answers 401, which the UI treats as signed out. The frontend sends one mutation per click via
  `takeLeading` (unchanged).
- Performance budgets (backend container, warm cache): `GET /api/users/me` and `DELETE
  /api/sessions/current` p95 ≤ 50 ms; `POST /api/sessions` p95 ≤ 300 ms (dominated by the
  password hash, unchanged); docs spec generation in dev ≤ 1 s. No N+1: the only query is the
  single user lookup on sign-in.
- Logging (NFR-6): no new log call. The only API log record remains the 500 record with
  `exception_class` and `path`; it never contains the request body, cookies, token or email.

## Architectural decisions

```
ADR-1 | Status: accepted | Context: AGENTS.md requires REST resources; the task names POST /api/sessions,
      DELETE /api/sessions/current and GET /api/users/me; research asks whether status codes change (FR-1..FR-3, FR-7).
      | Decision: Use exactly those resources. Keep 204 for sign-in and sign-out and 200 for the user.
      | Alternatives: 201 Created + Location for sign-in — rejected: the session has no representation
      to return (the token must stay out of bodies, NFR-1) and the UI would change for no gain.
      | Consequences: Matrix status values stand; the UI flow is untouched.

ADR-2 | Status: accepted | Context: Sign-in is done by the security firewall, not a controller; the old
      route had no methods and a prefix pattern ^/api/login (FR-1, NFR-2, NFR-3, research risks).
      | Decision: Keep json_login + Lexik handlers. Route api_sessions_create is POST-only; check_path is
      the route name; firewall pattern and public rule are anchored ^/api/sessions$ (rule also methods: [POST]).
      CreateSessionController answers 415 for non-JSON requests and carries the operation's OpenAPI description.
      | Alternatives: A custom sign-in controller issuing the JWT — rejected: re-implements security and
      Lexik cookie handling (DRY, more attack surface). A route without controller — rejected: non-JSON
      requests ended in an unexplained 404 and the spec would have no code to live on.
      | Consequences: GET/PUT/DELETE /api/sessions are 405 before the firewall; /api/sessions/current stays
      in the authenticated api firewall. The 204/400/401 responses are proven against the spec by tests.

ADR-3 | Status: accepted | Context: The spec must be generated from code, OpenAPI 3.1, include the
      firewall-handled sign-in and the API-wide errors, and work with PHP 8.5 / Symfony 7.3 (FR-9, FR-10, NFR-12).
      | Decision: zircote/swagger-php ^5 attributes on the controllers and two Shared classes; a dev-only
      OpenApiDocumentFactory runs its Generator with version 3.1.0 over src/. The package is in require
      because the attributes sit on production classes.
      | Alternatives: NelmioApiDocBundle — rejected: needs Twig and Asset, serves its UI from /bundles
      (outside /api, so not 404 in prod behind nginx and not proxied by Vite), and still needs attributes
      for the firewall operation. A hand-written YAML spec — rejected: not "from code" (FR-9). PHP arrays
      per context — rejected: a hand-written spec in another syntax.
      require-dev for swagger-php — rejected: production classes would reference absent attribute classes.
      | Consequences: Paths appear both in routes.yaml and in #[OA\...]; the two-way route test (FR-11)
      fails on any drift. A few hundred KB of unused library in the prod image.

ADR-4 | Status: accepted | Context: Swagger UI in dev only, assets under /api, no third-party origin (FR-12, FR-13).
      | Decision: swagger-api/swagger-ui (Composer, require-dev) dist files streamed by a dev-only controller
      from an allow-list of two files under /api/docs/assets/; HTML page as a class constant with validatorUrl null.
      | Alternatives: CDN — rejected: third-party script on the API origin. Copying dist into public/ —
      rejected: outside /api and served in prod by any web server pointing at public/. Twig — rejected: new
      bundle for one static page.
      | Consequences: An inline script on a dev-only page (no CSP exists yet; accepted gap from app-shell).

ADR-5 | Status: accepted | Context: Docs must be closed by default outside dev; security.access_control
      cannot be redefined per environment (Symfony forbids overwriting it) and firewall order is fixed (NFR-3, NFR-4).
      | Decision: Three dev allow-lists: routes only under when@dev in routes.yaml; Shared/Infrastructure/ApiDocs
      services excluded from App\ and registered under when@dev; one anchored access rule whose role is the
      parameter app.api_docs_access (IS_AUTHENTICATED_FULLY by default, PUBLIC_ACCESS in when@dev). No firewall
      change. Dockerfile prod stage sets APP_ENV=prod.
      | Alternatives: An unconditional PUBLIC_ACCESS rule — rejected: not an allow-list. allow_if with an
      expression — rejected: new dependency (symfony/expression-language). A separate security: false firewall —
      rejected: exists in every environment and bypasses the JSON error handling of the api firewall.
      | Consequences: Any non-dev environment (prod, test, an unset typo) has no docs route, service or
      public rule; proven by ApiDocsAbsentTest and the smoke test.

ADR-6 | Status: accepted | Context: Descriptions must live with the owning context; Shared may not depend
      on any context and holds no business rule (NFR-7, FR-9).
      | Decision: Identity owns its three operations and the sessionCookie security scheme (SessionCookie).
      Shared owns the document root (ApiDefinition), the ApiError schema (on the class that produces the
      body), the generic responses and the generator, which scans the src/ directory without importing classes.
      | Alternatives: One central spec class in Shared — rejected: Shared would describe Identity's routes.
      | Consequences: A future context (Expense, Receipt) adds attributes to its own controllers and appears
      in the spec without touching Shared.

ADR-7 | Status: accepted | Context: An integration test must prove the spec matches the real API in both
      directions and validate bodies; the suite runs in test, the docs only in dev (FR-11, NFR-11).
      | Decision: Fetch the document from a dev kernel booted by the test (the exact served document);
      send the real requests to the test kernel; validate with opis/json-schema (require-dev, JSON Schema
      2020-12, which OAS 3.1 schemas are) and the official OAS 3.1 meta-schema committed under tests/.
      Route check compares the router's /api routes (exclusions listed explicitly: test_failure) with the
      spec's operations. tests/bootstrap.php sets APP_CACHE_DIR so extra kernels use their own cache.
      | Alternatives: league/openapi-psr7-validator — rejected: OpenAPI 3.0 only, needs PSR-7 bridges.
      Fetching the meta-schema at test time — rejected: network in tests. Registering docs in test —
      rejected: weakens the dev-only allow-list.
      | Consequences: Two extra kernel boots per run (dev, prod), a few seconds.

ADR-8 | Status: accepted | Context: The cookie name would be needed in services.yaml (Lexik, sign-out) and
      in the security scheme attribute, which accepts only constants (DRY, FR-10, NFR-1).
      | Decision: SessionCookie::NAME is the single owner; app.jwt_cookie is set from it with !php/const.
      | Alternatives: Repeating '__Host-jwt' in the attribute — rejected: two owners can drift.
      | Consequences: None beyond one small class.

ADR-9 | Status: accepted | Context: Deptrac's Framework layer covers Symfony, Doctrine and Lexik only;
      OpenApi\ would be an unchecked dependency (NFR-7, NFR-8).
      | Decision: Add OpenApi to the Framework collector in deptrac.yaml.
      | Alternatives: Leave it uncovered — rejected: a Domain class could use OpenAPI attributes unnoticed.
      | Consequences: A tool-config change that only adds restrictions; be-changes.md must state this.

ADR-10 | Status: accepted | Context: Sign-out without a session answers 401 today; the UI relies on it
       being in PUBLIC_PATHS (FR-2, FR-7, NFR-5).
       | Decision: Keep 401 for DELETE /api/sessions/current without a session; keep frontend function names
       and only change path constants and methods in api.ts.
       | Alternatives: Make sign-out public and always 204 — rejected: changes behaviour and widens public
       access (NFR-3).
       | Consequences: A repeated sign-out is 401 but changes no state, which satisfies NFR-5.
```

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| `zircote/swagger-php` ^5, `swagger-api/swagger-ui` ^5 or `opis/json-schema` ^2.4 do not install on PHP 8.5 | `composer check-platform-reqs` (NFR-12). If one fails, the implementer escalates to `architect` instead of switching libraries silently. |
| `opis/json-schema` does not support a keyword of the OAS 3.1 meta-schema (`$dynamicRef`) | Validate the document against the meta-schema; if opis cannot, escalate to `architect`. Body validation does not depend on it (the API schemas use no dynamic references). |
| swagger-php drops unused components or emits 3.0 | `version: 3.1.0` on both Generator and `ApiDefinition`; `OpenApiDocumentTest` asserts `openapi` 3.1.x and that `ApiError`, `NotFound`, `MethodNotAllowed` exist. |
| `json_login` behaviour differs from the analysis (e.g. a non-JSON body is not 415, or a GET reaches the authenticator) | `SessionTest` and `OpenApiContractTest` provoke every case; the spec follows observed behaviour, and a 500 or non-JSON response is fixed, not documented. |
| `!php/const` in `services.yaml` or `%app.api_docs_access%` in `access_control` is not resolved | Both resolve at container build (the existing `%app.jwt_cookie%` in Lexik config is the precedent); `AccessControlTest` and `ApiDocsDevTest`/`ApiDocsAbsentTest` fail otherwise. |
| `MicroKernelTrait` does not honour `APP_CACHE_DIR` | `EnvironmentKernel` then uses a dedicated environment name is not possible, so the implementer escalates to `architect`; the race with the dev server cache is otherwise only a local nuisance. |
| Lexik's 401 responses carry `WWW-Authenticate: Bearer`, which suggests a bearer scheme | Not documented as a header in the spec (only documented headers are checked); `Authorization` stays ignored (NFR-1). Accepted: changing it needs a custom entry point for no security gain. |
| Path drift between `routes.yaml` and the `#[OA\...]` attributes | Two-way route test (FR-11). |
| Docs exposed outside dev | Three dev allow-lists (ADR-5), `ApiDocsAbsentTest`, smoke checks (FR-15), `APP_ENV=prod` in the image. |
| The e2e suite fails between the BE and FE stages | Expected (plan); BE is judged by `composer qa` and the smoke test. |
| Swagger UI's "Try it out" fails on `http://localhost:8000` (Secure cookie) | Use `https://localhost:5173/api/docs`; recorded in `be-changes.md`. |
| `.claude/agents/*.md` still name the old endpoints | The task and this design override them; a human should update those files. |
