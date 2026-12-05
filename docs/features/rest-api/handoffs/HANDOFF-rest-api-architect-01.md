# Handoff: rest-api / architect / 01

## 1. Project goal

Architecture stage of feature `rest-api`: make the backend a REST API described by OpenAPI 3.1
(POST /api/sessions, DELETE /api/sessions/current, GET /api/users/me; old /api/login_check, /api/me,
/api/logout removed), spec generated from code, integration test proving spec = API, Swagger UI and
spec in dev only (404 in prod). Output: `docs/features/rest-api/architecture.md` (status DONE) and the
Mermaid diagram in `README.md` between the architecture-diagram markers.

## 2. Current implementation state

Both deliverables are written and complete.

- `README.md` diagram updated (developer node, Identity/Shared labels, edge identity → shared).
- `docs/features/rest-api/architecture.md` written with frontmatter `status: DONE` and all required
  sections (Overview, Architecture diagram, Backend components, Frontend components, Data contracts,
  Data flow, Architectural decisions ADR-1..ADR-10, Risks and mitigations).

## 3. Completed tasks

- Read research.md, plan.md, correctness-matrix.md, README.md and the relevant backend/frontend code.
- Designed the architecture and wrote both artifacts.

## 4. Changed files

- `README.md` (only between the architecture-diagram markers)
- `docs/features/rest-api/architecture.md` (new)

## 5. Important technical decisions

- Keep status codes 204/204/200. json_login stays; check_path = route name `api_sessions_create`
  (POST-only); anchored `^/api/sessions$` firewall + public rule; `CreateSessionController` answers 415
  for non-JSON and carries the OpenAPI operation.
- zircote/swagger-php ^5 in `require` (attributes on prod classes); swagger-api/swagger-ui ^5 and
  opis/json-schema ^2.4 in `require-dev`. No new bundle.
- Shared owns ApiDefinition (openapi 3.1.0, shared responses), ApiError (schema + body), and dev-only
  `Shared/Infrastructure/ApiDocs/` (factory + 3 controllers at /api/docs, /api/docs/openapi.json,
  /api/docs/assets/{swagger-ui-bundle.js|swagger-ui.css}).
- Dev-only via three allow-lists: routes when@dev, services excluded and re-registered when@dev, access
  rule role parameter `app.api_docs_access` (IS_AUTHENTICATED_FULLY default, PUBLIC_ACCESS in dev).
- `SessionCookie::NAME` single owner of cookie name, `app.jwt_cookie` via `!php/const`.
- deptrac.yaml Framework collector adds `OpenApi` (tightening). Dockerfile prod `ENV APP_ENV=prod APP_DEBUG=0`.
- Tests fetch spec from a dev kernel (EnvironmentKernel helper), real requests to test kernel;
  `tests/bootstrap.php` sets APP_CACHE_DIR=var/cache/tests.

## 6. Known bugs

- In `architecture.md`, section "Risks and mitigations", the row starting with
  "`MicroKernelTrait` does not honour `APP_CACHE_DIR`" has a garbled mitigation sentence
  ("`EnvironmentKernel` then uses a dedicated environment name is not possible, so ...").

## 7. Next tasks

- Replace that mitigation cell with: "`Kernel` is `final` and its environment names are fixed, so
  there is no other way to move the cache: the implementer escalates to `architect`. Otherwise the
  consequence is only a local race with the dev server's `var/cache/dev`, not test correctness."
- Then finish the turn (no other work needed).

## 8. Exact place where work was interrupted

Editing the APP_CACHE_DIR risk row in `docs/features/rest-api/architecture.md` (the Edit was blocked
by the handoff hook before it ran).
